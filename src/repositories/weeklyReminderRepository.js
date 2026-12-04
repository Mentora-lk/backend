const { pool } = require('../config/db');

const listUpcomingSessions = () => {
  return pool.query(
    `SELECT
       u.id            AS student_id,
       u.email         AS student_email,
       COALESCE(sp.full_name, e.full_name) AS student_name,
       c.title         AS course_title,
       tp.full_name    AS tutor_name,
       e.selected_day,
       e.selected_time
     FROM enrollments e
     JOIN users u                  ON u.id = e.student_id
     LEFT JOIN student_profiles sp ON sp.user_id = u.id
     JOIN courses c                ON c.id = e.class_id
     LEFT JOIN tutor_profiles tp   ON tp.user_id = c.tutor_id
     WHERE e.status IN ('approved', 'active')`
  );
};

module.exports = {
  listUpcomingSessions,
};
