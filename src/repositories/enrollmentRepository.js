const { pool } = require('../config/db');

// Single enrollment joined with its course/tutor info — the same shape
// getMyEnrollments returns per row. Shared by getEnrollmentById and
// updateEnrollmentDetails so both stay in sync with GET /mine.
async function findEnrollmentWithCourse(id) {
  const result = await pool.query(
    `SELECT e.*, c.title, c.subject, c.mode, c.location, c.fee, c.image,
            c.average_rating, c.max_students, c.schedule, c.badge,
            tp.full_name AS tutor_name, tp.id AS tutor_id, tp.profile_picture_url AS tutor_avatar
     FROM enrollments e
     LEFT JOIN courses c ON e.class_id = c.id
     LEFT JOIN tutor_profiles tp ON c.tutor_id = tp.user_id
     WHERE e.id = $1`,
    [id]
  );
  return result.rows[0];
}

async function listStudentEnrollments(studentId, status) {
  let where = ['e.student_id = $1'];
  let params = [studentId];

  if (status && status !== 'all') {
    if (status === 'pending' || status === 'requested') {
      where.push(`e.status IN ('pending', 'requested')`);
    } else {
      where.push(`e.status = $2`);
      params.push(status);
    }
  }

  const result = await pool.query(
    `SELECT
      e.*,
      c.title,
      c.subject,
      c.mode,
      c.location,
      c.fee,
      c.image,
      c.average_rating,
      c.max_students,
      c.schedule,
      c.badge,
      tp.full_name AS tutor_name,
      tp.id   AS tutor_id,
      tp.profile_picture_url AS tutor_avatar
     FROM enrollments e
     LEFT JOIN courses c ON e.class_id = c.id
     LEFT JOIN tutor_profiles tp ON c.tutor_id = tp.user_id
     WHERE ${where.join(' AND ')}
     ORDER BY e."createdAt" DESC`,
    params
  );
  return result;
}

const findCourseById = (courseId) => {
  return pool.query('SELECT * FROM courses WHERE id = $1', [courseId]);
};

const findOpenTutorEnrollments = (studentId, tutorId) => {
  return pool.query(
    `SELECT e.* FROM enrollments e
     JOIN courses c ON e.class_id = c.id
     WHERE e.student_id = $1
       AND c.tutor_id = $2
       AND e.status IN ('pending', 'requested', 'approved', 'active')`,
    [studentId, tutorId]
  );
};

const countEnrolledStudents = (courseId) => {
  return pool.query(
    "SELECT COUNT(*) FROM enrollments WHERE class_id = $1 AND status IN ('approved', 'active')",
    [courseId]
  );
};

const insertEnrollment = ({ studentId, courseId, status, fullName, email, phone, school, grade, message, preferredMode, selectedDay, selectedTime }) => {
  return pool.query(
    `INSERT INTO enrollments
      (student_id, class_id, status, full_name, email, phone, school, grade, message, preferred_mode, selected_day, selected_time, "createdAt", "updatedAt")
     VALUES
      ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, NOW(), NOW())
     RETURNING *`,
    [studentId, courseId, status, fullName, email, phone, school, grade, message, preferredMode, selectedDay, selectedTime]
  );
};

const findCourseTutorContact = (courseId) => {
  return pool.query(
    `SELECT c.title, c.tutor_id, tp.email AS tutor_email, tp.full_name AS tutor_name
     FROM courses c
     LEFT JOIN tutor_profiles tp ON c.tutor_id = tp.user_id
     WHERE c.id = $1`,
    [courseId]
  );
};

const listStudentSchedule = (studentId) => {
  return pool.query(
    `SELECT
      e.id          AS enrollment_id,
      e.selected_day,
      e.selected_time,
      e.preferred_mode,
      e.status,
      c.id          AS course_id,
      c.title,
      c.subject,
      c.schedule,
      c.mode,
      c.location,
      tp.full_name  AS tutor_name
     FROM enrollments e
     JOIN courses c ON e.class_id = c.id
     LEFT JOIN tutor_profiles tp ON c.tutor_id = tp.user_id
     WHERE e.student_id = $1
       AND e.status IN ('approved', 'active')`,
    [studentId]
  );
};

const findEnrollmentById = (enrollmentId) => {
  return pool.query('SELECT * FROM enrollments WHERE id = $1', [enrollmentId]);
};

const updateEnrollmentStatus = (status, enrollmentId) => {
  return pool.query(
    `UPDATE enrollments
     SET status = $1, "updatedAt" = NOW()
     WHERE id = $2
     RETURNING *`,
    [status, enrollmentId]
  );
};

const findCourseAndTutorName = (courseId) => {
  return pool.query(
    `SELECT c.title, tp.full_name AS tutor_name
     FROM courses c
     LEFT JOIN tutor_profiles tp ON c.tutor_id = tp.user_id
     WHERE c.id = $1`,
    [courseId]
  );
};

const findCourseTitle = (courseId) => {
  return pool.query('SELECT title FROM courses WHERE id = $1', [courseId]);
};

const findEnrollmentWithTutor = (enrollmentId) => {
  return pool.query(
    `SELECT e.*, c.tutor_id
     FROM enrollments e
     JOIN courses c ON c.id = e.class_id
     WHERE e.id = $1`,
    [enrollmentId]
  );
};

const deleteEnrollment = (enrollmentId) => {
  return pool.query('DELETE FROM enrollments WHERE id = $1', [enrollmentId]);
};

const updatePendingEnrollment = ({ fullName, email, phone, school, grade, message, preferredMode, selectedDay, selectedTime, enrollmentId, studentId }) => {
  return pool.query(
    `UPDATE enrollments
     SET full_name = $1, email = $2, phone = $3, school = $4, grade = $5, message = $6,
         preferred_mode = $7, selected_day = $8, selected_time = $9, "updatedAt" = NOW()
     WHERE id = $10 AND student_id = $11 AND status = 'requested'
     RETURNING id`,
    [fullName, email, phone, school, grade, message, preferredMode, selectedDay, selectedTime, enrollmentId, studentId]
  );
};

module.exports = {
  findEnrollmentWithCourse,
  listStudentEnrollments,
  findCourseById,
  findOpenTutorEnrollments,
  countEnrolledStudents,
  insertEnrollment,
  findCourseTutorContact,
  listStudentSchedule,
  findEnrollmentById,
  updateEnrollmentStatus,
  findCourseAndTutorName,
  findCourseTitle,
  findEnrollmentWithTutor,
  deleteEnrollment,
  updatePendingEnrollment,
};
