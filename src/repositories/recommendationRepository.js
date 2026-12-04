const { pool } = require('../config/db');

const listActiveCourses = () => {
  return pool.query(
    `SELECT c.*, tp.full_name, tp.university, tp.degree_title, tp.city AS tutor_city,
            tp.profile_picture_url, tp.experience
     FROM courses c
     LEFT JOIN tutor_profiles tp ON c.tutor_id = tp.user_id
     WHERE c.status = 'active'`
  );
};

module.exports = {
  listActiveCourses,
};
