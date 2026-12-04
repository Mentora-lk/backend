const { pool } = require('../config/db');

const getCoursePage = async ({ q, subject, mode, location, minRatingNum, maxFeeNum, sortBy, limitNum, offset }) => {
  let where = [];
  let params = [];
  let index = 1;

  if (q) {
    where.push(`c.title ILIKE $${index++}`);
    params.push(`%${q}%`);
  }

  if (subject) {
    where.push(`c.subject = $${index++}`);
    params.push(subject);
  }

  if (mode) {
    where.push(`c.mode = $${index++}`);
    params.push(mode);
  }

  if (location) {
    where.push(`c.location = $${index++}`);
    params.push(location);
  }

  if (minRatingNum > 0) {
    where.push(`c.average_rating >= $${index++}`);
    params.push(minRatingNum);
  }

  if (maxFeeNum < 99999) {
    where.push(`c.fee <= $${index++}`);
    params.push(maxFeeNum);
  }

  where.push(`c.status = $${index++}`);
  params.push('active');

  if (where.length === 0) {
    where.push("1=1");
  }
  const orderMap = {
    rating: 'average_rating DESC',
    fee_asc: 'fee ASC',
    fee_desc: 'fee DESC',
    reviews: 'review_count DESC',
  };

  const orderBy = orderMap[sortBy] || orderMap.rating;
  const countResult = await pool.query(
    `SELECT COUNT(*) FROM courses c WHERE ${where.join(' AND ')}`,
    params
  );
  const count = countResult.rows[0].count;
  const coursesResult = await pool.query(
    `SELECT c.*, t.full_name as tutor_name
     FROM courses c
     LEFT JOIN tutor_profiles t ON c.tutor_id = t.user_id
     WHERE ${where.join(' AND ')}
     ORDER BY c.${orderBy}
     LIMIT $${index} OFFSET $${index + 1}`,
    [...params, limitNum, offset]
  );
  return { count, courses: coursesResult.rows };
};

const insertCourse = ({ tutorId, title, subject, description, fee, schedule, mode, location, maxStudents, status, image, grade, medium }) => {
  return pool.query(
    `INSERT INTO courses
     (tutor_id, title, subject, description, fee, schedule, mode, location, max_students, status, image, grade, medium, "createdAt", "updatedAt")
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, NOW(), NOW()) RETURNING *`,
    [tutorId, title, subject, description, fee, schedule, mode, location, maxStudents, status, image, grade, medium]
  );
};

const findOwnedCourse = (courseId, tutorId) => {
  return pool.query('SELECT * FROM courses WHERE id = $1 AND tutor_id = $2', [courseId, tutorId]);
};

const deleteCourseEnrollments = (courseId) => {
  return pool.query('DELETE FROM enrollments WHERE class_id = $1', [courseId]);
};

const deleteCourseReviews = (courseId) => {
  return pool.query('DELETE FROM reviews WHERE course_id = $1', [courseId]);
};

const deleteCourse = (courseId) => {
  return pool.query('DELETE FROM courses WHERE id = $1', [courseId]);
};

const findCourseById = (courseId) => {
  return pool.query('SELECT * FROM courses WHERE id = $1', [courseId]);
};

const findTutorProfile = (tutorId) => {
  return pool.query('SELECT * FROM tutor_profiles WHERE user_id = $1', [tutorId]);
};

const countEnrolledStudents = (courseId) => {
  return pool.query(
    `SELECT COUNT(*) FROM enrollments
     WHERE class_id = $1 AND status IN ('approved','active')`,
    [courseId]
  );
};

const listCourseReviews = (courseId) => {
  return pool.query(
    `SELECT
      r.*,
      sp.full_name AS student_name
     FROM reviews r
     LEFT JOIN student_profiles sp ON r.student_id = sp.user_id
     WHERE r.course_id = $1
     ORDER BY r."createdAt" DESC`,
    [courseId]
  );
};

const findCourseTutor = (courseId) => {
  return pool.query('SELECT tutor_id FROM courses WHERE id = $1', [courseId]);
};

const findStudentEnrollment = (studentId, courseId, approvedStatus, activeStatus) => {
  return pool.query(
    'SELECT * FROM enrollments WHERE student_id = $1 AND class_id = $2 AND status IN ($3,$4)',
    [studentId, courseId, approvedStatus, activeStatus]
  );
};

const findStudentReview = (studentId, courseId) => {
  return pool.query('SELECT id FROM reviews WHERE student_id = $1 AND course_id = $2', [studentId, courseId]);
};

const insertReview = (studentId, tutorId, courseId, rating, comment) => {
  return pool.query(
    `INSERT INTO reviews (student_id, tutor_id, course_id, rating, comment, "createdAt","updatedAt")
     VALUES ($1,$2,$3,$4,$5,NOW(),NOW()) RETURNING *`,
    [studentId, tutorId, courseId, rating, comment]
  );
};

const updateCourseRating = (courseId) => {
  return pool.query(
    `UPDATE courses
     SET average_rating = (SELECT COALESCE(AVG(rating), 0) FROM reviews WHERE course_id = $1),
         review_count = (SELECT COUNT(*) FROM reviews WHERE course_id = $1)
     WHERE id = $1`,
    [courseId]
  );
};

const updateCourse = ({ title, subject, description, fee, schedule, medium, mode, location, maxStudents, image, grade, courseId, tutorId }) => {
  return pool.query(
    `UPDATE courses
     SET title = $1, subject = $2, description = $3, fee = $4, schedule = $5,
         medium = $6, mode = $7, location = $8, max_students = $9, image = $10,
         grade = $11, "updatedAt" = NOW()
     WHERE id = $12 AND tutor_id = $13 RETURNING *`,
    [title, subject, description, fee, schedule, medium, mode, location, maxStudents, image, grade, courseId, tutorId]
  );
};

const findOwnedCourseId = (courseId, tutorId) => {
  return pool.query('SELECT id FROM courses WHERE id = $1 AND tutor_id = $2', [courseId, tutorId]);
};

const updateCourseFinancials = (fee, daysPerMonth, monthlySpend, courseId, tutorId) => {
  return pool.query(
    `UPDATE courses
     SET fee = COALESCE($1, fee),
         days_per_month = $2,
         monthly_expenses = COALESCE($3, 0),
         "updatedAt" = NOW()
     WHERE id = $4 AND tutor_id = $5
     RETURNING id, fee, days_per_month AS "daysPerMonth", monthly_expenses AS "monthlyExpenses"`,
    [fee, daysPerMonth, monthlySpend, courseId, tutorId]
  );
};

const getPlatformStatistics = (studentRole) => {
  return pool.query(
    `SELECT
     (SELECT COUNT(*) FROM courses) AS courses,
     (SELECT COUNT(*) FROM tutor_profiles) AS tutors,
     (SELECT COUNT(*) FROM users WHERE role = $1) AS students,
     (SELECT COUNT(*) FROM reviews) AS reviews,
     (SELECT COUNT(DISTINCT subject) FROM courses WHERE status = 'active') AS subjects`,
    [studentRole]
  );
};

module.exports = {
  getCoursePage,
  insertCourse,
  findOwnedCourse,
  deleteCourseEnrollments,
  deleteCourseReviews,
  deleteCourse,
  findCourseById,
  findTutorProfile,
  countEnrolledStudents,
  listCourseReviews,
  findCourseTutor,
  findStudentEnrollment,
  findStudentReview,
  insertReview,
  updateCourseRating,
  updateCourse,
  findOwnedCourseId,
  updateCourseFinancials,
  getPlatformStatistics,
};
