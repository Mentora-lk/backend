const { pool } = require('../config/db');

const countUsers = () => {
  return pool.query("SELECT COUNT(*) FROM users");
};

const countTutors = () => {
  return pool.query("SELECT COUNT(*) FROM tutor_profiles");
};

const countStudents = () => {
  return pool.query("SELECT COUNT(*) FROM student_profiles");
};

const countCourses = () => {
  return pool.query("SELECT COUNT(*) FROM courses");
};

const listTutors = () => {
  return pool.query(
    `SELECT tp.id, tp.full_name, tp.email, tp.subject, tp.city, u.created_at,
            tp.university, tp.degree_title, tp.graduation_year, tp.experience,
            tp.credentials, tp.description,
            tp.dob, tp.gender, tp.phone, tp.address,
            tp.medium, tp.level, tp.grade_range, tp.class_type, tp.fee
     FROM tutor_profiles tp
     JOIN users u ON tp.user_id = u.id
     ORDER BY u.created_at DESC`
  );
};

const findUserIdByEmail = (email) => {
  return pool.query('SELECT id FROM users WHERE email = $1', [email]);
};

const insertTutorAccount = (email, passwordHash) => {
  return pool.query(
    `INSERT INTO users (email, password_hash, role, is_verified) VALUES ($1, $2, 'tutor', true) RETURNING id`,
    [email, passwordHash]
  );
};

const insertTutorProfile = ({ userId, fullName, email, subject, city, phone }) => {
  return pool.query(
    `INSERT INTO tutor_profiles (user_id, full_name, email, subject, city, phone)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [userId, fullName, email, subject, city, phone]
  );
};

const listStudents = () => {
  return pool.query(
    `SELECT sp.user_id, sp.full_name, sp.school_institute, sp.age, sp.language,
            sp.grade_level, sp.address, sp.phone, sp.bio, sp.profile_picture_url,
            u.email, u.created_at
     FROM student_profiles sp
     JOIN users u ON sp.user_id = u.id
     ORDER BY u.created_at DESC`
  );
};

const insertStudentAccount = (email, passwordHash) => {
  return pool.query(
    `INSERT INTO users (email, password_hash, role, is_verified) VALUES ($1, $2, 'student', true) RETURNING id`,
    [email, passwordHash]
  );
};

const insertStudentProfile = (userId, fullName, gradeLevel, schoolInstitute, phone) => {
  return pool.query(
    `INSERT INTO student_profiles (user_id, full_name, grade_level, school_institute, phone)
     VALUES ($1, $2, $3, $4, $5)`,
    [userId, fullName, gradeLevel, schoolInstitute, phone]
  );
};

const listSessions = () => {
  return pool.query(
    `SELECT
       e.id,
       e.full_name   AS student,
       e.preferred_mode AS mode,
       e.selected_day,
       e.selected_time,
       e.status,
       e.grade,
       e.school,
       e.sessions_attended,
       e."createdAt"
     FROM enrollments e
     ORDER BY e."createdAt" DESC`
  );
};

const insertSession = ({ classId, studentId, fullName, phone, school, grade, email, message, preferredMode, selectedDay, selectedTime }) => {
  return pool.query(
    `INSERT INTO enrollments
       (class_id, student_id, full_name, phone, school, grade, email, message, preferred_mode, selected_day, selected_time, status, sessions_attended, "createdAt", "updatedAt")
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'requested', 0, NOW(), NOW())`,
    [classId, studentId, fullName, phone, school, grade, email, message, preferredMode, selectedDay, selectedTime]
  );
};

const updateSessionStatus = (status, sessionId) => {
  return pool.query('UPDATE enrollments SET status = $1 WHERE id = $2 RETURNING *', [status, sessionId]);
};

const listEnrollmentPayments = () => {
  return pool.query(`SELECT * FROM enrollments ORDER BY "createdAt" DESC`);
};

const listTutorPayments = () => {
  return pool.query(
    `SELECT tp.*, tprof.full_name as tutor_name
     FROM tutor_payments tp
     LEFT JOIN tutor_profiles tprof ON tp.tutor_id = tprof.id
     ORDER BY tp."createdAt" DESC`
  );
};

const listAdvertisements = () => {
  return pool.query(
    `SELECT a.*, tp.full_name as tutor_name
     FROM advertisements a
     JOIN tutor_profiles tp ON a.tutor_id = tp.id
     ORDER BY a.created_at DESC`
  );
};

const insertAdvertisement = (tutorId, title, description, price) => {
  return pool.query(
    `INSERT INTO advertisements (tutor_id, title, description, price, status, created_at)
     VALUES ($1, $2, $3, $4, 'pending', NOW())`,
    [tutorId, title, description, price]
  );
};

const updateAdvertisementStatus = (status, advertisementId) => {
  return pool.query('UPDATE advertisements SET status = $1 WHERE id = $2', [status, advertisementId]);
};

const findAdminProfile = (adminId) => {
  return pool.query(
    `SELECT id, full_name, email, admin_code, contact_number, photo_url, created_at
     FROM admins WHERE id = $1`,
    [adminId]
  );
};

const updateAdminProfile = (fullName, contactNumber, photoUrl, adminId) => {
  return pool.query(
    `UPDATE admins SET full_name = $1, contact_number = $2, photo_url = $3
     WHERE id = $4
     RETURNING id, full_name, email, admin_code, contact_number, photo_url, created_at`,
    [fullName, contactNumber, photoUrl, adminId]
  );
};

const findAdminById = (adminId) => {
  return pool.query('SELECT * FROM admins WHERE id = $1', [adminId]);
};

const updateAdminPassword = (passwordHash, adminId) => {
  return pool.query('UPDATE admins SET password_hash = $1 WHERE id = $2', [passwordHash, adminId]);
};

module.exports = {
  countUsers,
  countTutors,
  countStudents,
  countCourses,
  listTutors,
  findUserIdByEmail,
  insertTutorAccount,
  insertTutorProfile,
  listStudents,
  insertStudentAccount,
  insertStudentProfile,
  listSessions,
  insertSession,
  updateSessionStatus,
  listEnrollmentPayments,
  listTutorPayments,
  listAdvertisements,
  insertAdvertisement,
  updateAdvertisementStatus,
  findAdminProfile,
  updateAdminProfile,
  findAdminById,
  updateAdminPassword,
};
