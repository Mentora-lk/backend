const { pool } = require('../config/db');

const findTutorBillingProfile = (tutorId) => {
  return pool.query(
    'SELECT full_name, phone, address, city, email FROM tutor_profiles WHERE user_id = $1',
    [tutorId]
  );
};

const findUserEmail = (userId) => {
  return pool.query('SELECT email FROM users WHERE id = $1', [userId]);
};

const findOwnedPaymentStatus = (orderId, tutorId) => {
  return pool.query(
    'SELECT status, course_id, ad_id FROM tutor_payments WHERE order_id = $1 AND tutor_id = $2',
    [orderId, tutorId]
  );
};

async function withTransaction(operation) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const transaction = {
      insertAdDraft({ tutorId, title, subject, description, fee, schedule, grade, medium, image, mode }) {
        return client.query(
          `INSERT INTO poatad
            (tutor_id, title, subject, description, fee, schedule, grade, medium, image, mode, status, "createdAt", "updatedAt")
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'pending_payment', NOW(), NOW())
           RETURNING *`,
          [tutorId, title, subject, description, fee, schedule, grade, medium, image, mode]
        );
      },

      insertPayment(tutorId, adId, orderId, amount, currency) {
        return client.query(
          `INSERT INTO tutor_payments (tutor_id, ad_id, order_id, amount, currency, status, "createdAt", "updatedAt")
           VALUES ($1, $2, $3, $4, $5, 'PENDING', NOW(), NOW())`,
          [tutorId, adId, orderId, amount, currency]
        );
      },

      findAdDraft(adId) {
        return client.query('SELECT * FROM poatad WHERE id = $1', [adId]);
      },

      insertPublishedCourse({ tutorId, title, subject, description, fee, schedule, mode, image, grade, medium }) {
        return client.query(
          `INSERT INTO courses
            (tutor_id, title, subject, description, fee, schedule, mode, location, max_students, status, image, grade, medium, "createdAt", "updatedAt")
           VALUES ($1, $2, $3, $4, $5, $6, $7, 'Remote', 50, 'active', $8, $9, $10, NOW(), NOW())
           RETURNING id`,
          [tutorId, title, subject, description, fee, schedule, mode, image, grade, medium]
        );
      },

      markAdPublished(adId) {
        return client.query(`UPDATE poatad SET status = 'published', "updatedAt" = NOW() WHERE id = $1`, [adId]);
      },

      completePayment(paymentId, courseId, orderRowId) {
        return client.query(
          `UPDATE tutor_payments SET status = 'COMPLETED', payment_id = $1, course_id = $2, "updatedAt" = NOW() WHERE id = $3`,
          [paymentId, courseId, orderRowId]
        );
      },

      lockPayment(orderId) {
        return client.query('SELECT * FROM tutor_payments WHERE order_id = $1 FOR UPDATE', [orderId]);
      },

      failPayment(paymentId, orderRowId) {
        return client.query(
          `UPDATE tutor_payments SET status = 'FAILED', payment_id = $1, "updatedAt" = NOW() WHERE id = $2`,
          [paymentId, orderRowId]
        );
      },

      markAdPaymentFailed(adId) {
        return client.query(`UPDATE poatad SET status = 'payment_failed', "updatedAt" = NOW() WHERE id = $1`, [adId]);
      },

      lockOwnedPayment(orderId, tutorId) {
        return client.query(
          'SELECT * FROM tutor_payments WHERE order_id = $1 AND tutor_id = $2 FOR UPDATE',
          [orderId, tutorId]
        );
      },
    };

    const result = await operation(transaction);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

module.exports = {
  findTutorBillingProfile,
  findUserEmail,
  findOwnedPaymentStatus,
  withTransaction,
};
