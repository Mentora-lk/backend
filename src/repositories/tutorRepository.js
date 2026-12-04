const { pool } = require('../config/db');

const listDashboardCourses = (tutorId) => {
  return pool.query(
    `
       SELECT
         c.id, c.title, c.subject, c.location, c.mode, c.fee,
         c.average_rating as rating, c.status, c.max_students as "totalSlots",
         c.schedule, c.image,
         (SELECT COUNT(*) FROM enrollments e WHERE e.class_id = c.id AND e.status IN ('active', 'approved'))::int as "studentsEnrolled"
       FROM courses c
       WHERE c.tutor_id = $1
       ORDER BY c."createdAt" DESC
     `,
    [tutorId]
  );
};

const listDashboardRequests = (tutorId) => {
  return pool.query(
    `
       SELECT
         e.id, e.full_name as name, c.subject, e."createdAt"
       FROM enrollments e
       JOIN courses c ON e.class_id = c.id
       WHERE c.tutor_id = $1 AND e.status = 'pending'
       ORDER BY e."createdAt" DESC
       LIMIT 5
     `,
    [tutorId]
  );
};

const listTutorRequests = (tutorId) => {
  return pool.query(
    `
       SELECT
         e.id, e.full_name as name, c.subject, c.title as class,
         e."createdAt" as date, e.message, e.status,
         e.email, e.phone, e.school, e.grade, e.preferred_mode,
         e.selected_day, e.selected_time
       FROM enrollments e
       JOIN courses c ON e.class_id = c.id
       WHERE c.tutor_id = $1
       ORDER BY e."createdAt" DESC
     `,
    [tutorId]
  );
};

const getRevenueChart = (tutorId, months) => {
  return pool.query(
    `
       SELECT
         to_char(m.month, 'Mon') AS month,
         EXTRACT(YEAR FROM m.month)::int AS year,
         COALESCE(SUM(t.amount) FILTER (WHERE t.type = 'income'), 0)::float AS income,
         COALESCE(SUM(t.amount) FILTER (WHERE t.type = 'outcome'), 0)::float AS outcome
       FROM generate_series(
              date_trunc('month', NOW()) - ($2 - 1) * interval '1 month',
              date_trunc('month', NOW()),
              interval '1 month'
            ) AS m(month)
       LEFT JOIN tutor_transactions t
         ON t.tutor_id = $1 AND date_trunc('month', t.entry_date) = m.month
       GROUP BY m.month
       ORDER BY m.month
     `,
    [tutorId, months]
  );
};

const getRevenueTotals = (tutorId) => {
  return pool.query(
    `
       SELECT
         COALESCE(SUM(amount) FILTER (WHERE type = 'income'), 0)::float AS "totalRevenue",
         COALESCE(SUM(amount) FILTER (WHERE type = 'outcome'), 0)::float AS "totalOutcome"
       FROM tutor_transactions
       WHERE tutor_id = $1
     `,
    [tutorId]
  );
};

const listTransactions = (tutorId) => {
  return pool.query(
    `
       SELECT id, type, amount::float AS amount, description, entry_date AS date
       FROM tutor_transactions
       WHERE tutor_id = $1
       ORDER BY entry_date DESC, id DESC
       LIMIT 100
     `,
    [tutorId]
  );
};

const insertTransaction = (tutorId, type, amount, description, date) => {
  return pool.query(
    `INSERT INTO tutor_transactions (tutor_id, type, amount, description, entry_date, "createdAt", "updatedAt")
     VALUES ($1, $2, $3, $4, COALESCE($5, CURRENT_DATE), NOW(), NOW())
     RETURNING id, type, amount::float AS amount, description, entry_date AS date`,
    [tutorId, type, amount, description, date]
  );
};

const deleteTransaction = (transactionId, tutorId) => {
  return pool.query(
    'DELETE FROM tutor_transactions WHERE id = $1 AND tutor_id = $2 RETURNING id',
    [transactionId, tutorId]
  );
};

const findTutorProfile = (userId) => {
  return pool.query(
    `
       SELECT
         u.email,
         u.role,
         COALESCE(tp.full_name, '') as name,
         COALESCE(tp.city, '') as location,
         COALESCE(tp.experience, '') as experience,
         COALESCE(tp.university, '') as university,
         COALESCE(tp.degree_title, '') as degree,
         COALESCE(tp.description, '') as bio,
         COALESCE(tp.subject, '') as subject,
         COALESCE(tp.phone, '') as phone,
         COALESCE(tp.fee, '') as fee,
         tp.profile_picture_url,
         tp.status as verification_status
       FROM users u
       LEFT JOIN tutor_profiles tp ON u.id = tp.user_id
       WHERE u.id = $1
     `,
    [userId]
  );
};

const getProfileStatistics = (userId) => {
  return pool.query(
    `
       SELECT
         (SELECT COUNT(*) FROM courses WHERE tutor_id = $1)::int AS "classesCount",
         (SELECT COUNT(*) FROM courses WHERE tutor_id = $1 AND status = 'active')::int AS "activeClassesCount",
         (SELECT COALESCE(AVG(average_rating), 0) FROM courses WHERE tutor_id = $1 AND status = 'active')::float AS "avgRating",
         (SELECT COUNT(*) FROM enrollments e JOIN courses c ON e.class_id = c.id
           WHERE c.tutor_id = $1 AND e.status IN ('active', 'approved'))::int AS "totalStudents",
         (SELECT COUNT(*) FROM enrollments e JOIN courses c ON e.class_id = c.id
           WHERE c.tutor_id = $1 AND e.status = 'requested')::int AS "pendingRequests"
     `,
    [userId]
  );
};

const findTutorProfileId = (userId) => {
  return pool.query('SELECT id FROM tutor_profiles WHERE user_id = $1', [userId]);
};

const updateTutorProfile = ({ name, city, experience, bio, subject, phone, fee, university, userId }) => {
  return pool.query(
    `
       UPDATE tutor_profiles
       SET
         full_name = $1,
         city = $2,
         experience = $3,
         description = $4,
         subject = $5,
         phone = $6,
         fee = $7,
         university = $8
       WHERE user_id = $9
     `,
    [name, city, experience, bio, subject, phone, fee, university, userId]
  );
};

const insertTutorProfile = ({ userId, name, city, experience, bio, subject, phone, fee, university }) => {
  return pool.query(
    `
       INSERT INTO tutor_profiles (user_id, full_name, city, experience, description, subject, phone, fee, university)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     `,
    [userId, name, city, experience, bio, subject, phone, fee, university]
  );
};

const updateTutorPicture = (imageUrl, userId) => {
  return pool.query('UPDATE tutor_profiles SET profile_picture_url = $1 WHERE user_id = $2', [imageUrl, userId]);
};

const insertTutorPicture = (userId, imageUrl) => {
  return pool.query(
    'INSERT INTO tutor_profiles (user_id, profile_picture_url) VALUES ($1, $2)',
    [userId, imageUrl]
  );
};

const listTodos = (tutorId) => {
  return pool.query(
    `SELECT id, task, finish_time AS "finishTime", duration_minutes AS "durationMinutes", status
     FROM tutor_todos
     WHERE tutor_id = $1
     ORDER BY (status = 'completed') ASC, finish_time ASC NULLS LAST, id DESC`,
    [tutorId]
  );
};

const insertTodo = (tutorId, task, finishTime, durationMinutes) => {
  return pool.query(
    `INSERT INTO tutor_todos (tutor_id, task, finish_time, duration_minutes, status, "createdAt", "updatedAt")
     VALUES ($1, $2, $3, $4, 'pending', NOW(), NOW())
     RETURNING id, task, finish_time AS "finishTime", duration_minutes AS "durationMinutes", status`,
    [tutorId, task, finishTime, durationMinutes]
  );
};

const updateTodoStatus = (status, todoId, tutorId) => {
  return pool.query(
    `UPDATE tutor_todos SET status = $1, "updatedAt" = NOW()
     WHERE id = $2 AND tutor_id = $3
     RETURNING id, task, finish_time AS "finishTime", duration_minutes AS "durationMinutes", status`,
    [status, todoId, tutorId]
  );
};

const deleteTodo = (todoId, tutorId) => {
  return pool.query('DELETE FROM tutor_todos WHERE id = $1 AND tutor_id = $2 RETURNING id', [todoId, tutorId]);
};

module.exports = {
  listDashboardCourses,
  listDashboardRequests,
  listTutorRequests,
  getRevenueChart,
  getRevenueTotals,
  listTransactions,
  insertTransaction,
  deleteTransaction,
  findTutorProfile,
  getProfileStatistics,
  findTutorProfileId,
  updateTutorProfile,
  insertTutorProfile,
  updateTutorPicture,
  insertTutorPicture,
  listTodos,
  insertTodo,
  updateTodoStatus,
  deleteTodo,
};
