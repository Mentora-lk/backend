const weeklyReminderRepository = require('../repositories/weeklyReminderRepository');
const sendEmail = require('../utils/sendEmail');
const weeklyReminderEmailTemplate = require('../utils/weeklyReminderEmailTemplate');

// Gathers every student with an approved/active enrollment, groups their
// sessions by student (one digest email per student, not per enrollment),
// and sends one reminder to each student. The scheduler and admin service share this workflow.
async function sendWeeklySessionReminders() {
  const result = await weeklyReminderRepository.listUpcomingSessions();

  const recipients = new Map();
  for (const row of result.rows) {
    if (!recipients.has(row.student_id)) {
      recipients.set(row.student_id, {
        email: row.student_email,
        name: row.student_name,
        sessions: [],
      });
    }
    recipients.get(row.student_id).sessions.push({
      courseTitle: row.course_title,
      tutorName: row.tutor_name,
      selectedDay: row.selected_day,
      selectedTime: row.selected_time,
    });
  }

  let sent = 0;
  let failed = 0;

  // Sequential, not Promise.all — one bad send shouldn't take down the rest
  // of the batch, and Gmail SMTP shouldn't be hit with concurrent connections.
  for (const recipient of recipients.values()) {
    try {
      const html = weeklyReminderEmailTemplate({
        studentName: recipient.name,
        sessions: recipient.sessions,
      });

      await sendEmail({
        email: recipient.email,
        subject: '📅 Your week ahead on Mentora.lk',
        message: 'Here is a reminder of your upcoming sessions this week on Mentora.lk.',
        html,
      });

      sent++;
    } catch (err) {
      failed++;
      console.warn(`⚠️ Weekly reminder email failed for ${recipient.email}:`, err.message);
    }
  }

  return { sent, failed };
}

module.exports = { sendWeeklySessionReminders };
