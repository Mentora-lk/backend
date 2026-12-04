const ApplicationError = require('../utils/ApplicationError');
// User Controller
const userRepository = require('../repositories/userRepository');
const { uploadToCloudinary } = require('../utils/cloudinaryUpload');

const getProfile = async (actor) => {
    try {
        const userId = actor.id;

        if (actor.role === 'tutor') {
            const profile = await userRepository.getTutorProfile(userId);
            if (!profile) {
                throw new ApplicationError('notFound', { message: 'Profile not found' });
            }
            return profile;
        }

        const profile = await userRepository.getStudentProfile(userId);
        if (!profile) {
            throw new ApplicationError('notFound', { message: 'Profile not found' });
        }

        // Get live stats for class counts
        const enrollmentsResult = await userRepository.countEnrollments(userId);
        const enrolledCount = parseInt(enrollmentsResult.rows[0].count);

        return {
            ...profile,
            stats: {
                enrolledCount
            }
        };
    } catch (error) {
        if (error instanceof ApplicationError) throw error;
        console.error('[getProfile] Error:', error.message);
        throw new ApplicationError('internal', { message: 'Server error' });
    }
};

const updateProfile = async (payload, actor, uploadFile) => {
    try {
        const userId = actor.id;

        let profilePictureUrl = null;
        if (uploadFile) {
            try {
                profilePictureUrl = await uploadToCloudinary(uploadFile.buffer, 'mentora/profiles');
            } catch (uploadErr) {
                console.warn('[updateProfile] Profile picture upload failed:', uploadErr.message);
            }
        }

        if (actor.role === 'tutor') {
            const {
                fullName, dob, gender, city, address, phone, university, degreeTitle,
                graduationYear, experience, subject, gradeRange, level, medium,
                classType, description
            } = payload;

            const data = {
                fullName: fullName || null,
                dob: dob || null,
                gender: gender || null,
                city: city || null,
                address: address || null,
                phone: phone || null,
                university: university || null,
                degreeTitle: degreeTitle || null,
                graduationYear: graduationYear ? parseInt(graduationYear) : null,
                experience: experience || null,
                subject: subject || null,
                gradeRange: gradeRange || null,
                level: level || null,
                medium: medium || null,
                classType: classType || null,
                description: description || null,
                profilePictureUrl
            };

            const updatedProfile = await userRepository.updateTutorProfile(userId, data);
            return {
                message: 'Profile updated successfully',
                profile: updatedProfile
            };
        }

        const { fullName, school, age, language, gradeLevel, address, phone, bio } = payload;

        const data = {
            fullName: fullName || null,
            school: school || null,
            age: age ? parseInt(age) : null,
            language: language || null,
            gradeLevel: gradeLevel || null,
            address: address || null,
            phone: phone || null,
            bio: bio || null,
            profilePictureUrl
        };

        const updatedProfile = await userRepository.updateStudentProfile(userId, data);
        return {
            message: 'Profile updated successfully',
            profile: updatedProfile
        };
    } catch (error) {
        if (error instanceof ApplicationError) throw error;
        console.error('[updateProfile] Error:', error.message);
        throw new ApplicationError('internal', { message: 'Server error' });
    }
};

module.exports = {
  getProfile,
  updateProfile
};
