const { pool } = require('../config/db');

const findStudentProfile = (userId) => {
  return pool.query(
    `
       SELECT
         u.email,
         u.role,
         COALESCE(sp.full_name, '') as name,
         COALESCE(sp.phone, '') as phone,
         COALESCE(sp.school_institute, '') as school,
         COALESCE(sp.grade_level, '') as grade,
         COALESCE(sp.bio, '') as bio,
         COALESCE(sp.address, '') as address,
         sp.profile_picture_url as "profilePicture"
       FROM users u
       LEFT JOIN student_profiles sp ON u.id = sp.user_id
       WHERE u.id = $1
     `,
    [userId]
  );
};

const getProfileStatistics = (userId) => {
  return pool.query(
    `
       SELECT
         (SELECT COUNT(*) FROM enrollments WHERE student_id = $1)::int AS "classesEnrolled",
         (SELECT COUNT(*) FROM enrollments WHERE student_id = $1 AND status = 'active')::int AS "activeClasses",
         (SELECT COUNT(*) FROM enrollments WHERE student_id = $1 AND status = 'requested')::int AS "pendingApprovals",
         (SELECT COALESCE(SUM(sessions_attended), 0) FROM enrollments WHERE student_id = $1)::int AS "sessionsAttended",
         (SELECT COUNT(DISTINCT c.subject) FROM enrollments e JOIN courses c ON e.class_id = c.id
           WHERE e.student_id = $1 AND e.status IN ('active', 'approved'))::int AS "subjectsStudying",
         (SELECT COALESCE(AVG(rating), 0) FROM reviews WHERE student_id = $1)::float AS "avgRatingGiven"
     `,
    [userId]
  );
};

const findStudentProfileId = (userId) => {
  return pool.query('SELECT user_id FROM student_profiles WHERE user_id = $1', [userId]);
};

const updateStudentProfile = ({ name, phone, school, grade, bio, address, profilePictureUrl, userId }) => {
  return pool.query(
    `
       UPDATE student_profiles
       SET full_name = $1, phone = $2, school_institute = $3, grade_level = $4, bio = $5, address = $6,
           profile_picture_url = COALESCE($7, profile_picture_url)
       WHERE user_id = $8
     `,
    [name, phone, school, grade, bio, address, profilePictureUrl, userId]
  );
};

const insertStudentProfile = ({ userId, name, phone, school, grade, bio, address, profilePictureUrl }) => {
  return pool.query(
    `
       INSERT INTO student_profiles (user_id, full_name, phone, school_institute, grade_level, bio, address, profile_picture_url)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     `,
    [userId, name, phone, school, grade, bio, address, profilePictureUrl]
  );
};

module.exports = {
  findStudentProfile,
  getProfileStatistics,
  findStudentProfileId,
  updateStudentProfile,
  insertStudentProfile,
};
