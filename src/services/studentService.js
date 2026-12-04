const ApplicationError = require('../utils/ApplicationError');
const validators = require('../validators/studentValidator');
const studentRepository = require('../repositories/studentRepository');
const { uploadToCloudinary } = require('../utils/cloudinaryUpload');

const getProfile = async (actor) => {
  try {
    const userId = actor.id;

    const result = await studentRepository.findStudentProfile(userId);

    if (result.rows.length === 0) {
      throw new ApplicationError('notFound', { message: 'User not found' });
    }

    const profile = result.rows[0];

    const statsResult = await studentRepository.getProfileStatistics(userId);

    const stats = statsResult.rows[0];

    return {
      name: profile.name || '',
      email: profile.email,
      phone: profile.phone || '',
      school: profile.school || '',
      grade: profile.grade || '',
      bio: profile.bio || '',
      address: profile.address || '',
      profilePicture: profile.profilePicture || null,
      stats: {
        classesEnrolled: stats.classesEnrolled,
        activeClasses: stats.activeClasses,
        pendingApprovals: stats.pendingApprovals,
        sessionsAttended: stats.sessionsAttended,
        subjectsStudying: stats.subjectsStudying,
        avgRatingGiven: Number(stats.avgRatingGiven) || 0,
      },
    };
  } catch (err) {
    if (err instanceof ApplicationError) throw err;
    console.error('Error in student getProfile:', err);
    throw err;
  }
};

// PUT /api/students/profile
const updateProfile = async (payload, actor, uploadFile) => {
  try {
    const userId = actor.id;
    const { name, phone, school, grade, bio, address } = payload;

    const validationError = validators.validateProfileFields({ name, phone });
    if (validationError) {
      throw new ApplicationError('invalidInput', { message: validationError });
    }

    let profilePictureUrl = null;
    if (uploadFile) {
      try {
        profilePictureUrl = await uploadToCloudinary(uploadFile.buffer, 'mentora/profiles');
      } catch (uploadErr) {
        console.warn('[student updateProfile] Profile picture upload failed:', uploadErr.message);
      }
    }

    const checkProfile = await studentRepository.findStudentProfileId(userId);

    if (checkProfile.rows.length > 0) {
      await studentRepository.updateStudentProfile({ name, phone, school, grade, bio, address, profilePictureUrl, userId });
    } else {
      await studentRepository.insertStudentProfile({ userId, name, phone, school, grade, bio, address, profilePictureUrl });
    }

    return { message: 'Profile updated successfully', profilePicture: profilePictureUrl };
  } catch (err) {
    if (err instanceof ApplicationError) throw err;
    console.error('Error in student updateProfile:', err);
    throw err;
  }
};

module.exports = {
  getProfile,
  updateProfile,
};
