/**
 * Tự gọi số khi đến giờ khám: every few seconds, a free consulting room calls in its next patient whose
 * slot has started (see queueController.autoCallDue). The lobby screen shows and reads out the call.
 */
const startAutoCallJob = (intervalMs = 15000) => {
  const { autoCallDue } = require('../controllers/queueController');
  let running = false;
  const tick = async () => {
    if (running) return; // a slow database: never two passes at once
    running = true;
    try {
      await autoCallDue();
    } catch (error) {
      console.error('Auto call job failed:', error.message);
    } finally {
      running = false;
    }
  };
  const timer = setInterval(tick, intervalMs);
  if (timer.unref) timer.unref();
  setTimeout(tick, 5000); // first pass once the schema check at start-up is done
  return timer;
};

module.exports = { startAutoCallJob };
