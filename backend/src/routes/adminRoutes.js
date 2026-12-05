const express = require('express');
const router = express.Router();
const adminController = require('../controllers/adminController');
const { verifyToken, requireRole } = require('../middleware/authMiddleware');

/**
 * Admin Routes
 * All routes require admin role authentication
 * 
 * Routes:
 * - GET /api/admin/audit-logs - Get audit logs with pagination
 * - GET /api/admin/security-statistics - Get security statistics
 * - GET /api/admin/failed-logins - Get recent failed login attempts
 * - GET /api/admin/locked-accounts - Get currently locked accounts
 * - POST /api/admin/unlock-account/:userId - Unlock a user account
 * - GET /api/admin/audit-statistics - Get audit statistics for charts
 * - GET /api/admin/suspicious-activities - Get suspicious activities
 * - GET /api/admin/logs-by-ip/:ipAddress - Get logs by IP address
 * - GET /api/admin/departments - Get all departments
 * - POST /api/admin/departments - Create department
 * - PUT /api/admin/departments/:id - Update department
 * - DELETE /api/admin/departments/:id - Delete department
 * - GET /api/admin/doctors - Get all doctors
 * - POST /api/admin/doctors - Create doctor profile
 * - PUT /api/admin/doctors/:id - Update doctor profile
 * 
 * Requirements: 10.6 - Admin security dashboard, 16.1-16.7 - Department Management, 17.1-17.7 - Doctor Management
 */

// Apply authentication and admin role check to all routes
router.use(verifyToken);

// Read-only appointment list is shared with receptionists (front-desk work)
router.get('/appointments', requireRole(['admin', 'receptionist']), adminController.getAllAppointments);

// Everything below is admin-only
router.use(requireRole(['admin']));

// Edit / delete appointments
router.put('/appointments/:id', adminController.updateAppointment);
router.delete('/appointments/:id', adminController.deleteAppointment);

// Dashboard statistics
router.get('/dashboard-stats', adminController.getDashboardStats);

// CSV reports for Excel (appointments / revenue over a date range)
router.get('/reports/export', adminController.exportReport);

/**
 * Nhắc lịch khám qua email
 * GET  /api/admin/reminders      - mail mode (email / demo), sent today, waiting
 * POST /api/admin/reminders/run  - send the due reminders now (demo / testing)
 */
const reminderService = require('../services/reminderService');
router.get('/reminders', async (req, res) => {
  try { res.json({ success: true, data: await reminderService.status() }); }
  catch (e) { console.error('Reminder status error:', e); res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Không tải được trạng thái nhắc lịch' } }); }
});
router.post('/reminders/run', async (req, res) => {
  try {
    const sent = await reminderService.runReminders(new Date(), { ignoreQuietHours: true });
    const total = sent.day + sent.soon + sent.followup;
    const demo = sent.mode === 'demo' ? ' (chế độ demo: chưa cấu hình SMTP, nội dung in ở console backend)' : '';
    res.json({ success: true, message: `Đã gửi ${total} email nhắc lịch${demo}`, data: { sent, status: await reminderService.status() } });
  } catch (e) { console.error('Reminder run error:', e); res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Không gửi được email nhắc lịch' } }); }
});

/**
 * Cấu hình đặt lịch
 * GET /api/admin/booking-settings  - { slot_capacity, default_slot_capacity, min, max, updated_at }
 * PUT /api/admin/booking-settings  - { slotCapacity }: patients one doctor takes in one 30-minute slot
 */
const bookingSettings = require('../services/bookingSettingsService');
const auditLogService = require('../services/auditLogService');
router.get('/booking-settings', async (req, res) => {
  try { res.json({ success: true, data: await bookingSettings.getSettings() }); }
  catch (e) { console.error('Booking settings error:', e); res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Không tải được cấu hình đặt lịch' } }); }
});
router.put('/booking-settings', async (req, res) => {
  try {
    const before = await bookingSettings.getSlotCapacity();
    const value = await bookingSettings.setSlotCapacity(req.body?.slotCapacity, req.user.id);
    auditLogService.logActivity({
      userId: req.user.id,
      eventType: 'booking_settings_updated',
      eventDetails: { slot_capacity: { from: before, to: value } },
      ipAddress: req.ip,
      userAgent: req.get('user-agent')
    }).catch(() => undefined);
    res.json({ success: true, message: `Đã lưu: mỗi bác sĩ nhận tối đa ${value} bệnh nhân / khung giờ`, data: await bookingSettings.getSettings() });
  } catch (e) {
    if (e.code === 'VALIDATION_ERROR') return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: e.message } });
    console.error('Save booking settings error:', e);
    res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Không lưu được cấu hình đặt lịch' } });
  }
});

// Department management (Requirements 16.1-16.7)
router.get('/departments', adminController.getDepartments);
router.post('/departments', adminController.createDepartment);
router.put('/departments/:id', adminController.updateDepartment);
router.delete('/departments/:id', adminController.deleteDepartment);

// Doctor management (Requirements 17.1-17.7)
router.get('/doctors', adminController.getDoctors);
router.post('/doctors', adminController.createDoctor);
router.put('/doctors/:id', adminController.updateDoctor);

// Audit logs and security monitoring
router.get('/audit-logs', adminController.getAuditLogs);
router.get('/security-statistics', adminController.getSecurityStatistics);
router.get('/failed-logins', adminController.getFailedLogins);
router.get('/locked-accounts', adminController.getLockedAccounts);
router.get('/audit-statistics', adminController.getAuditStatistics);
router.get('/suspicious-activities', adminController.getSuspiciousActivities);
router.get('/logs-by-ip/:ipAddress', adminController.getLogsByIP);

// Account management
router.post('/unlock-account/:userId', adminController.unlockAccount);

module.exports = router;
