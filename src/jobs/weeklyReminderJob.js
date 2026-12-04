const cron = require('node-cron');
const { sendWeeklySessionReminders } = require('../services/weeklyReminderService');

// Registers the weekly cron tick — Monday 8:00 AM Sri Lanka time. Kept
// separate from sendWeeklySessionReminders so tests can call the latter
// directly without ever registering a scheduled job.
function scheduleWeeklyReminderJob() {
  cron.schedule(
    '0 8 * * 1',
    () => {
      sendWeeklySessionReminders().catch((err) =>
        console.error('Weekly reminder job failed:', err)
      );
    },
    { timezone: 'Asia/Colombo' }
  );
}

module.exports = { sendWeeklySessionReminders, scheduleWeeklyReminderJob };
