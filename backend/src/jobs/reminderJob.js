const { runReminders } = require('../services/reminderService');

/**
 * Nhắc lịch khám qua email – checks every REMINDER_INTERVAL_MINUTES (default 5) minutes.
 * Turn off with REMINDER_EMAILS=off in backend/.env.
 */
const startReminderJob = () => {
  if (String(process.env.REMINDER_EMAILS || '').toLowerCase() === 'off') {
    console.log('📧 Email reminders are off (REMINDER_EMAILS=off)');
    return null;
  }
  const minutes = Math.max(1, Number(process.env.REMINDER_INTERVAL_MINUTES) || 5);
  // Without SMTP nothing would really be sent, and marking bookings "reminded" would make them
  // miss their real mail once SMTP is set up – so the automatic job waits for SMTP.
  // (Admin → "Gửi nhắc lịch ngay" still works in demo mode and prints the mail in the console.)
  let warned = false;
  const tick = () => {
    if (!require('../services/mailService').isConfigured()) {
      if (!warned) console.log('📧 Email reminders wait for SMTP settings (SMTP_HOST, SMTP_USER, SMTP_PASS in backend/.env)');
      warned = true;
      return;
    }
    runReminders().catch((error) => console.error('Reminder job failed:', error.message));
  };
  setTimeout(tick, 15000); // let the server start first
  const timer = setInterval(tick, minutes * 60000);
  if (timer.unref) timer.unref();
  return timer;
};

module.exports = { startReminderJob };
