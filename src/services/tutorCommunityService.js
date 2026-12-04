const ApplicationError = require('../utils/ApplicationError');
const validators = require('../validators/tutorCommunityValidator');
const tutorCommunityRepository = require('../repositories/tutorCommunityRepository');
const { uploadToCloudinary } = require('../utils/cloudinaryUpload');
const { toDownloadUrl } = require('../utils/cloudinaryDownloadUrl');
const { createNotification } = require('./notificationService');

// 1. Community Management

exports.getCommunityById = async (routeParams) => {
    try {
        const { id } = routeParams;
        validators.validateCommunityId(id);
        const result = await tutorCommunityRepository.findCommunity(id);

        if (result.rows.length === 0) {
            throw new ApplicationError('notFound', { status: 'error', message: 'Community not found' });
        }

        return { status: 'success', data: result.rows[0] };
    } catch (error) {
        if (error instanceof ApplicationError) throw error;
        console.error('Error fetching community by id:', error);
        throw new ApplicationError('internal', { status: 'error', message: error.message });
    }
};

exports.getCommunityPosts = async (routeParams) => {
    try {
        const { id } = routeParams;
        validators.validateCommunityId(id);
        const result = await tutorCommunityRepository.listCommunityPosts(id);
        return { status: 'success', data: result.rows };
    } catch (error) {
        if (error instanceof ApplicationError) throw error;
        console.error('Error fetching community posts:', error);
        throw new ApplicationError('internal', { status: 'error', message: error.message });
    }
};

exports.getCommunityMembers = async (routeParams) => {
    try {
        const { id } = routeParams;
        validators.validateCommunityId(id);
        // Also fetch the tutor's info as they are technically the admin
        const tutorResult = await tutorCommunityRepository.findCommunityTutor(id);

        const membersResult = await tutorCommunityRepository.listApprovedMembers(id);

        // Combine tutor and students
        const allMembers = [];
        if (tutorResult.rows.length > 0) {
            allMembers.push({ ...tutorResult.rows[0], role: 'Admin' });
        }

        const students = membersResult.rows.map(m => ({ ...m, role: 'Student' }));
        allMembers.push(...students);

        return { status: 'success', data: allMembers };
    } catch (error) {
        if (error instanceof ApplicationError) throw error;
        console.error('Error fetching community members:', error);
        throw new ApplicationError('internal', { status: 'error', message: error.message });
    }
};

exports.deleteCommunity = async (routeParams, actor) => {
    try {
        const { id } = routeParams;
        const tutorId = actor.id;

        validators.validateCommunityId(id);

        // Verify tutor owns the community
        const community = await tutorCommunityRepository.findOwnedCommunity(id, tutorId);
        if (community.rows.length === 0) {
            throw new ApplicationError('forbidden', { status: 'error', message: 'Not authorized to delete this community' });
        }

        // Manually cascade deletes to avoid foreign key violations if CASCADE is not configured in DB
        await tutorCommunityRepository.deleteCommunityMemberships(id);
        await tutorCommunityRepository.deleteCommunityPostReactions(id);
        await tutorCommunityRepository.deleteCommunityPosts(id);

        await tutorCommunityRepository.deleteCommunity(id);

        return { status: 'success', message: 'Community deleted successfully' };
    } catch (error) {
        if (error instanceof ApplicationError) throw error;
        console.error('Error deleting community:', error);
        throw new ApplicationError('internal', { status: 'error', message: error.message });
    }
};

exports.removeMember = async (routeParams, actor) => {
    try {
        const { id, memberId } = routeParams;
        const tutorId = actor.id;

        validators.validateMemberIds(id, memberId);

        // Verify tutor owns the community
        const community = await tutorCommunityRepository.findOwnedCommunity(id, tutorId);
        if (community.rows.length === 0) {
            throw new ApplicationError('forbidden', { status: 'error', message: 'Not authorized to manage this community' });
        }

        const result = await tutorCommunityRepository.deleteMembership(id, memberId);

        if (result.rows.length === 0) {
            throw new ApplicationError('notFound', { status: 'error', message: 'Member not found in community' });
        }

        return { status: 'success', message: 'Member removed successfully' };
    } catch (error) {
        if (error instanceof ApplicationError) throw error;
        console.error('Error removing community member:', error);
        throw new ApplicationError('internal', { status: 'error', message: error.message });
    }
};

exports.getCommunities = async (actor) => {
    try {
        const tutorId = actor.id;

        const communitiesResult = await tutorCommunityRepository.listTutorCommunities(tutorId);
        const communities = communitiesResult.rows;

        const statsResult = await tutorCommunityRepository.getCommunityStatistics(tutorId);
        const stats = {
            total_students: parseInt(statsResult.rows[0].total_students || 0),
            total_resources: parseInt(statsResult.rows[0].total_resources || 0)
        };

        return {
            status: 'success',
            data: { communities, stats }
        };
    } catch (error) {
        if (error instanceof ApplicationError) throw error;
        console.error('Error fetching communities:', error);
        throw new ApplicationError('internal', { status: 'error', message: error.message });
    }
};

exports.createCommunity = async (payload, actor) => {
    try {
        const tutorId = actor.id;
        const { name, description, tags } = payload;

        const result = await tutorCommunityRepository.insertCommunity(tutorId, name, description, tags);

        return { status: 'success', data: result.rows[0] };
    } catch (error) {
        if (error instanceof ApplicationError) throw error;
        console.error('Error creating community:', error);
        throw new ApplicationError('internal', { status: 'error', message: error.message, stack: error.stack });
    }
};

// 2. Request Management

exports.getPendingRequests = async (actor) => {
    try {
        const tutorId = actor.id;

        const result = await tutorCommunityRepository.listPendingRequests(tutorId);

        return { status: 'success', data: result.rows };
    } catch (error) {
        if (error instanceof ApplicationError) throw error;
        console.error('Error fetching pending requests:', error);
        throw new ApplicationError('internal', { status: 'error', message: error.message });
    }
};

exports.updateRequestStatus = async (payload, routeParams, io) => {
    try {
        const { membership_id } = routeParams;
        const { status } = payload; // 'approved' or 'declined'

        validators.validateMembershipStatus(status);

        const result = await tutorCommunityRepository.updateMembershipStatus(status, membership_id);

        if (result.rows.length === 0) {
            throw new ApplicationError('notFound', { status: 'error', message: 'Membership request not found' });
        }

        const membership = result.rows[0];

        // Notify the student in real time so their "My Requests" widget
        // updates without a refresh (relies on the same user:<id> auto-join
        // used for new_membership_request on the tutor side).
        const communityResult = await tutorCommunityRepository.findCommunityName(membership.community_id);

        const communityName = communityResult.rows[0]?.name || 'the community';
        if (io && communityResult.rows.length > 0) {
            io.to(`user:${membership.student_id}`).emit('membership_request_updated', {
                membership_id: membership.id,
                community_id: membership.community_id,
                community_name: communityName,
                status: membership.status,
            });
        }

        // ── Notify student in-app (real-time via socket + persisted row) ───────
        try {
            await createNotification({
                io,
                userId: membership.student_id,
                type: 'community_status',
                title: status === 'approved' ? 'Community request approved' : 'Community request declined',
                body:
                    status === 'approved'
                        ? `Your request to join "${communityName}" was approved`
                        : `Your request to join "${communityName}" was declined`,
                related: {
                    related_membership_id: membership.id,
                    related_community_id: membership.community_id,
                },
            });
        } catch (notifErr) {
            // A notification failure must not fail the status update itself.
            console.warn('⚠️ Notification creation failed:', notifErr.message);
        }

        return { status: 'success', data: membership };
    } catch (error) {
        if (error instanceof ApplicationError) throw error;
        console.error('Error updating request status:', error);
        throw new ApplicationError('internal', { status: 'error', message: error.message });
    }
};

// 3. Content Publishing (WITH SOCKET.IO INTEGRATION)

exports.createPost = async (payload, routeParams, actor, uploadFile, io) => {
    try {
        const tutorId = actor.id;
        const { id: community_id } = routeParams;
        let { type, content, is_pinned, poll_options } = payload;
        let media_url = null;
        let pollOptionsJson = null;

        // Debug logs
        console.log('🔧 DEBUG: createPost called');
        console.log('  community_id:', community_id);
        console.log('  tutorId:', tutorId);
        console.log('  payload keys:', Object.keys(payload));
        console.log('  has file?', !!uploadFile);
        console.log('  uploaded file:', uploadFile ? { fieldname: uploadFile.fieldname, originalname: uploadFile.originalname, size: uploadFile.size } : 'none');
        console.log('  Poll options string:', poll_options);

        // Validate and set type - only allow valid values
        const validTypes = ['announcement', 'poll', 'document', 'pdf', 'doc', 'image', 'video', 'text'];

        // Dynamically detect file type if generic type was provided.
        // Skip when the client explicitly sent type: 'poll' — a poll with an
        // attached file must stay a poll; media_url/poll_options are still
        // set below regardless, only the `type` column shouldn't be clobbered.
        if (uploadFile && type !== 'poll') {
            const ext = uploadFile.originalname.split('.').pop().toLowerCase();
            if (['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(ext)) type = 'image';
            else if (['mp4', 'avi', 'mov', 'webm'].includes(ext)) type = 'video';
            else if (ext === 'pdf') type = 'pdf';
            else if (['doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx'].includes(ext)) type = 'doc';
            else type = 'document'; // generic document
        }

        if (!type || !validTypes.includes(type)) {
            type = 'announcement'; // Default to announcement
            console.log('⚠️  Type not provided or invalid, using default: announcement');
        }

        validators.requirePostContent(uploadFile, content, poll_options);
        if (!content) {
            content = ''; // Fallback for DB schema if needed
        }

        // Handle file upload if material is attached
        if (uploadFile) {
            try {
                console.log('🔄 Uploading to Cloudinary...');
                media_url = await uploadToCloudinary(uploadFile.buffer, 'tutor_community_materials', uploadFile.originalname);
                console.log('✅ Upload successful:', media_url);
            } catch (uploadError) {
                if (uploadError instanceof ApplicationError) throw uploadError;
                console.error('❌ Error uploading to Cloudinary:', uploadError);
                throw new ApplicationError('internal', {
                    status: 'error',
                    message: 'Failed to upload material',
                    details: uploadError.message
                });
            }
        }

        // Parse poll options if provided
        if (poll_options) {
            try {
                console.log('📊 Parsing poll options:', poll_options);
                pollOptionsJson = typeof poll_options === 'string' ? JSON.parse(poll_options) : poll_options;
                console.log('✅ Poll options parsed:', pollOptionsJson);
            } catch (e) {
                console.error('❌ Error parsing poll options:', e);
                pollOptionsJson = null;
            }
        }

        console.log('💾 Inserting into database...');
        // Join author info in the same round-trip (same shape as getCommunityPosts'
        // author_name/author_role) so the Socket.io broadcast below carries a
        // correct author display, not just raw post columns.
        const result = await tutorCommunityRepository.insertPost({
          communityId: community_id,
          tutorId,
          type,
          content,
          mediaUrl: media_url,
          pollOptions: pollOptionsJson ? JSON.stringify(pollOptionsJson) : null,
          isPinned: is_pinned || false,
        });

        const newPostData = result.rows[0];
        console.log('✅ Post created with ID:', newPostData.id);

        if (io) {
            io.to(`community:${community_id}`).emit('new_community_post', newPostData);
        }

        return { status: 'success', data: newPostData };
    } catch (error) {
        if (error instanceof ApplicationError) throw error;
        console.error('❌ Error creating post:', error);
        throw new ApplicationError('internal', { status: 'error', message: error.message });
    }
};

exports.pinPost = async (payload, routeParams) => {
    try {
        const { id: post_id } = routeParams;
        const { is_pinned } = payload;

        const result = await tutorCommunityRepository.updatePostPinned(is_pinned, post_id);

        if (result.rows.length === 0) {
            throw new ApplicationError('notFound', { status: 'error', message: 'Post not found' });
        }

        return { status: 'success', data: result.rows[0] };
    } catch (error) {
        if (error instanceof ApplicationError) throw error;
        console.error('Error pinning post:', error);
        throw new ApplicationError('internal', { status: 'error', message: error.message });
    }
};

exports.createDeadline = async (payload, routeParams, io) => {
    try {
        const { id: community_id } = routeParams;
        const { title, due_date, link_url } = payload;

        const result = await tutorCommunityRepository.insertDeadline(community_id, title, due_date, link_url);

        const newDeadlineData = result.rows[0];

        if (io) {
            io.to(`community:${community_id}`).emit('new_deadline', newDeadlineData);
        }

        return { status: 'success', data: newDeadlineData };
    } catch (error) {
        if (error instanceof ApplicationError) throw error;
        console.error('Error creating deadline:', error);
        throw new ApplicationError('internal', { status: 'error', message: 'Internal server error' });
    }
};

// 4. Download Material
exports.downloadMaterial = async (routeParams, actor) => {
    try {
        const { id: post_id } = routeParams;
        const userId = actor.id;

        // Fetch post details
        const postResult = await tutorCommunityRepository.findPostMaterial(post_id);

        if (postResult.rows.length === 0) {
            throw new ApplicationError('notFound', { status: 'error', message: 'Post not found' });
        }

        const post = postResult.rows[0];

        if (!post.media_url) {
            throw new ApplicationError('notFound', { status: 'error', message: 'No material attached to this post' });
        }

        // Verify user is either the tutor or an approved student member
        const memberResult = await tutorCommunityRepository.findApprovedMembership(post.community_id, userId);

        const isTutor = post.tutor_id === userId;
        const isApprovedMember = memberResult.rows.length > 0;

        if (!isTutor && !isApprovedMember) {
            throw new ApplicationError('forbidden', {
                status: 'error',
                message: 'You do not have permission to download this material'
            });
        }

        // fl_attachment so the CDN sends Content-Disposition: attachment — a bare
        // Cloudinary URL renders inline in the browser instead of saving.
        return {
            status: 'success',
            data: {
                download_url: toDownloadUrl(post.media_url),
                view_url: post.media_url,
                message: 'Click the URL to download the material'
            }
        };
    } catch (error) {
        if (error instanceof ApplicationError) throw error;
        console.error('Error downloading material:', error);
        throw new ApplicationError('internal', { status: 'error', message: error.message });
    }
};
