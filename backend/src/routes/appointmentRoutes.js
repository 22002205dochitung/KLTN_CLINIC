const express = require('express');
const router = express.Router();
const appointmentController = require('../controllers/appointmentController');
const { completeAppointment } = require('../controllers/medicalRecordsController');
const { 
  verifyToken, 
  optionalAuth,
  requireRole,
  patientOnly,
  receptionistOnly,
  staffOnly 
} = require('../middleware/authMiddleware');
const { globalRateLimit } = require('../middleware/rateLimitMiddleware');

/**
 * Appointment Routes with Authentication Middleware
 * Configures appointment endpoints with proper authentication and role-based access control
 * 
 * Task 5.3: Apply authentication middleware to protected endpoints
 * 
 * Public Routes (no authentication required):
 * - GET /api/appointments/doctors - Get doctors and departments for booking
 * - GET /api/appointments/slots - Get available slots for booking
 * - POST /api/appointments/public/create - Create public appointment
 * 
 * Protected Routes (authentication required):
 * - POST /api/appointments/create - Create new appointment (patients only)
 * - GET /api/appointments/patient/:patientId - Get patient appointments (patient/staff only)
 * - POST /api/appointments/checkin - Check-in appointment (receptionist/admin only)
 * - GET /api/appointments/queue/:doctorId - Get doctor queue (doctor/admin only)
 * 
 * Requirements validated: 8.1, 8.2, 8.3, 8.4
 */

// Public Routes (Requirement 8.2: Allow access to public endpoints without token)

/**
 * GET /api/appointments/doctors
 * Get list of doctors and departments for appointment booking
 * - Public access (no authentication required)
 * - Used by both authenticated and unauthenticated users
 * - Essential for the booking flow
 * 
 * Validates Requirement 8.2: Public endpoints accessible without token
 */
router.get('/doctors', 
    globalRateLimit, // Basic rate limiting for public endpoint
    appointmentController.getDoctorsAndDepartments
);

/**
 * GET /api/appointments/slots
 * Get available slots for booking
 * - Public access (no authentication required)
 * - Used by both authenticated and unauthenticated users
 * - Essential for the booking flow
 * 
 * Validates Requirement 8.2: Public endpoints accessible without token
 */
router.get('/slots',
    globalRateLimit,
    appointmentController.getAvailableSlots
);

/**
 * GET /api/appointments/insurance-quote?doctorId=|departmentId=&date=&birthDate=
 * Khám BHYT: phí khám, phần bảo hiểm chi trả theo tuổi và số tiền bệnh nhân phải trả
 */
router.get('/insurance-quote', optionalAuth, globalRateLimit, require('../controllers/insuranceDiscountController').quote);

/**
 * GET /api/appointments/department-slots?departmentId=&date=
 * Khám BHYT: free times of the whole department (the system assigns the doctor at booking)
 */
router.get('/department-slots',
    globalRateLimit,
    async (req, res) => {
        try {
            const departmentId = parseInt(req.query.departmentId, 10);
            const date = String(req.query.date || '');
            if (!departmentId || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
                return res.status(400).json({ success: false, message: 'Thiếu chuyên khoa hoặc ngày khám' });
            }
            const { TIME_SLOTS } = require('../config/booking');
            const { departmentFreeSlots } = require('../services/aiBookingService');
            const { bySlot } = await departmentFreeSlots(departmentId, date);
            res.json({
                success: true,
                slots: TIME_SLOTS.map((slot) => ({
                    time_slot: slot,
                    free_doctors: (bySlot.get(slot) || []).length,
                    available: bySlot.has(slot)
                }))
            });
        } catch (error) {
            console.error('Department slots error:', error);
            res.status(500).json({ success: false, message: 'Không tải được giờ trống của chuyên khoa' });
        }
    }
);

/**
 * GET /api/appointments/insurance-doctor?departmentId=&date=&timeSlot=
 * Khám BHYT: the doctor the system assigns for that department + time (random among the free ones),
 * shown on the form under the time. Booking with it keeps it while it is still free.
 */
router.get('/insurance-doctor',
    globalRateLimit,
    async (req, res) => {
        try {
            const departmentId = parseInt(req.query.departmentId, 10);
            const date = String(req.query.date || '');
            const timeSlot = String(req.query.timeSlot || '');
            const { TIME_SLOTS } = require('../config/booking');
            if (!departmentId || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !TIME_SLOTS.includes(timeSlot)) {
                return res.status(400).json({ success: false, message: 'Thiếu chuyên khoa, ngày hoặc giờ khám' });
            }
            const doc = await require('../services/aiBookingService').pickDoctorForSlot(departmentId, date, timeSlot);
            if (!doc) {
                return res.status(409).json({ success: false, message: 'Khung giờ này của chuyên khoa đã hết chỗ, vui lòng chọn giờ khác' });
            }
            res.json({
                success: true,
                doctor: { id: doc.id, fullname: doc.fullname, degree: doc.degree, room: doc.room, experience_years: doc.experience_years }
            });
        } catch (error) {
            console.error('Insurance doctor error:', error);
            res.status(500).json({ success: false, message: 'Không phân được bác sĩ, vui lòng thử lại' });
        }
    }
);

/**
 * POST /api/appointments/public/create
 * Create public appointment
 * - Public access (no authentication required)
 * - Used by both authenticated and unauthenticated users
 * - Essential for the booking flow
 * 
 * Validates Requirement 8.2: Public endpoints accessible without token
 */
router.post('/public/create',
    optionalAuth,
    globalRateLimit,
    appointmentController.createPublicAppointment
);

// Protected Appointment Management Routes

/**
 * POST /api/appointments/create
 * Create new appointment booking
 * - Requires authentication (JWT token)
 * - Patient role preferred but allows all authenticated users
 * - Rate limited to prevent appointment spam
 * 
 * Validates Requirements:
 * - 8.1: Auth middleware protects appointments endpoints requiring authentication
 * - 8.3: Return 401 with "Token not provided" when no token
 * - 8.4: Return 401 with "Invalid token" when invalid token
 */
router.post('/create', 
    verifyToken, // Validates Requirements 8.1, 8.3, 8.4
    globalRateLimit,
    appointmentController.createAppointment
);

/**
 * GET /api/appointments/patient/:patientId
 * Get appointments for a specific patient
 * - Requires authentication (JWT token)
 * - Patients can only access their own appointments
 * - Staff (doctors, receptionists, admins) can access any patient's appointments
 * 
 * Validates Requirements:
 * - 8.1: Auth middleware protects appointments endpoints requiring authentication
 * - 8.3: Return 401 with "Token not provided" when no token
 * - 8.4: Return 401 with "Invalid token" when invalid token
 */
router.get('/patient/:patientId', 
    verifyToken, // Validates Requirements 8.1, 8.3, 8.4
    // Note: Additional role checking is handled in controller to allow:
    // - Patients to access their own appointments
    // - Staff to access any patient's appointments
    appointmentController.getPatientAppointments
);

/**
 * GET /api/appointments/my-appointments
 * Get appointments for the currently logged-in user
 * - Requires authentication (JWT token)
 * - Returns appointments for the authenticated user only
 * 
 * Validates Requirements:
 * - 8.1: Auth middleware protects appointments endpoints requiring authentication
 * - 8.3: Return 401 with "Token not provided" when no token
 * - 8.4: Return 401 with "Invalid token" when invalid token
 */
router.get('/my-appointments', 
    verifyToken, // Validates Requirements 8.1, 8.3, 8.4
    async (req, res) => {
        // Use the existing controller but pass the user's own ID
        req.params.patientId = req.user.id;
        return appointmentController.getPatientAppointments(req, res);
    }
);

/**
 * POST /api/appointments/checkin
 * Check-in appointment using QR code
 * - Requires authentication (JWT token)
 * - Restricted to receptionist and admin roles
 * - Used for appointment check-in process
 * 
 * Validates Requirements:
 * - 8.1: Auth middleware protects appointments endpoints requiring authentication
 * - 8.3: Return 401 with "Token not provided" when no token
 * - 8.4: Return 401 with "Invalid token" when invalid token
 * - 3.3: Receptionist role access to check-in functionality
 * - 3.4: Admin role access to all functions
 */
router.post('/checkin', 
    verifyToken, // Validates Requirements 8.1, 8.3, 8.4
    requireRole(['receptionist', 'admin']), // Validates Requirements 3.3, 3.4
    globalRateLimit,
    appointmentController.checkInAppointment
);

/**
 * GET /api/appointments/checkin-search?q=   - find today's booking by CCCD / phone / name / booking code / BHYT
 * PUT /api/appointments/patients/:patientId/citizen-id - save the patient's CCCD at the desk
 * (patient came without a phone / QR code)
 */
const checkinSearch = require('../controllers/checkinSearchController');
router.get('/checkin-search',
    verifyToken,
    requireRole(['receptionist', 'admin']),
    globalRateLimit,
    checkinSearch.search
);
router.put('/patients/:patientId/citizen-id',
    verifyToken,
    requireRole(['receptionist', 'admin']),
    globalRateLimit,
    checkinSearch.saveCitizenId
);

/**
 * PUT  /api/appointments/:id/insurance-verify - lễ tân xác minh thẻ BHYT (hợp lệ / không hợp lệ + lý do, sửa số thẻ)
 * POST /api/appointments/:id/late             - bệnh nhân đến trễ quá ngưỡng: đổi sang khung giờ trống khác / hủy lịch
 */
const reception = require('../controllers/receptionController');
router.put('/:id/insurance-verify',
    verifyToken,
    requireRole(['receptionist', 'admin']),
    globalRateLimit,
    reception.verifyInsurance
);
router.post('/:id/late',
    verifyToken,
    requireRole(['receptionist', 'admin']),
    globalRateLimit,
    reception.handleLate
);

/**
 * POST /api/appointments/search
 * Search for patients by name or phone number
 * - Requires authentication (JWT token)
 * - Restricted to receptionist and admin roles
 * - Used for finding patients in the system
 * 
 * Validates Requirements:
 * - 8.1: Auth middleware protects appointments endpoints requiring authentication
 * - 8.3: Return 401 with "Token not provided" when no token
 * - 8.4: Return 401 with "Invalid token" when invalid token
 * - 3.3: Receptionist role access to search functionality
 * - 3.4: Admin role access to all functions
 */
router.post('/search', 
    verifyToken,
    requireRole(['receptionist', 'admin']),
    globalRateLimit,
    appointmentController.searchPatients
);

/**
 * GET /api/appointments/queue/:doctorId
 * Get doctor's appointment queue
 * - Requires authentication (JWT token)
 * - Restricted to doctor and admin roles
 */
router.get('/queue/:doctorId', 
    verifyToken,
    requireRole(['doctor', 'admin']),
    globalRateLimit,
    appointmentController.getDoctorQueue
);

/**
 * PUT /api/appointments/:id/complete
 * Complete appointment (change status from checked_in to completed)
 * - Requires authentication (JWT token)
 * - Restricted to doctor role
 * - Doctor must have created a medical record before completing
 * 
 * Part of Medical Records System workflow
 * Requirements: 5.1, 5.2, 5.3, 5.4, 10.3
 */
/**
 * PUT /api/appointments/:id/cancel      - Patient cancels own booked appointment
 * PUT /api/appointments/:id/reschedule  - Patient moves own booked appointment
 * (controller + service existed but the routes were never registered)
 */
router.put('/:id/cancel',
    verifyToken,
    requireRole('patient'),
    globalRateLimit,
    appointmentController.cancelAppointment
);

router.put('/:id/reschedule',
    verifyToken,
    requireRole('patient'),
    globalRateLimit,
    appointmentController.rescheduleAppointment
);

// Doctor's own schedule (date range + today's counters)
router.get('/doctor/schedule',
    verifyToken,
    requireRole('doctor'),
    appointmentController.getDoctorSchedule
);

router.put('/:id/complete',
    verifyToken,
    requireRole('doctor'),
    completeAppointment
);

module.exports = router;