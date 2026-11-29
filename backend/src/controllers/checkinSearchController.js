const db = require('../config/database');
const AuditLogService = require('../services/auditLogService');
const { looksLikeBookingCode, normalizeBookingCode } = require('../services/bookingCodeService');

/**
 * Lễ tân tìm bệnh nhân để check-in khi bệnh nhân không mang điện thoại / không có mã QR.
 * One search box; what was typed decides how to search today's appointments:
 *   12 digits            -> CCCD
 *   10 digits (0...)     -> số điện thoại
 *   4-9 digits           -> đuôi số điện thoại
 *   261128-TMH-001       -> mã lịch hẹn
 *   DN4797915396725      -> số thẻ BHYT of the booking
 *   anything else        -> họ tên (accents and case ignored: "do chi tung" finds "Đỗ Chí Tùng")
 */

const fold = (text) => String(text || '')
  .toLowerCase()
  .normalize('NFD')
  .replace(/[̀-ͯ]/g, '')
  .replace(/đ/g, 'd')
  .replace(/\s+/g, ' ')
  .trim();

const CITIZEN_ID = /^\d{12}$/;
const INSURANCE = /^[A-Z]{2}[1-5]\d{12}$/;

/** What kind of value the receptionist typed */
const classify = (raw) => {
  const q = String(raw || '').trim();
  const compact = q.replace(/[\s.-]/g, '');
  if (/^\d+$/.test(compact)) {
    if (compact.length === 12) return { by: 'citizen_id', value: compact };
    if (compact.length === 10 && compact.startsWith('0')) return { by: 'phone', value: compact };
    if (compact.length >= 4 && compact.length <= 9) return { by: 'phone_tail', value: compact };
    return { by: 'invalid', value: compact };
  }
  if (looksLikeBookingCode(q)) return { by: 'booking_code', value: normalizeBookingCode(q) };
  if (INSURANCE.test(compact.toUpperCase())) return { by: 'insurance', value: compact.toUpperCase() };
  const name = fold(q);
  return name.replace(/[^a-z]/g, '').length >= 2 ? { by: 'name', value: name } : { by: 'invalid', value: q };
};

const BY_LABEL = {
  citizen_id: 'CCCD',
  phone: 'số điện thoại',
  phone_tail: 'đuôi số điện thoại',
  booking_code: 'mã lịch hẹn',
  insurance: 'số thẻ BHYT',
  name: 'họ tên'
};

const matches = (row, { by, value }) => {
  switch (by) {
    case 'citizen_id': return row.citizen_id === value;
    case 'phone': return row.patient_phone === value;
    case 'phone_tail': return String(row.patient_phone || '').endsWith(value);
    case 'booking_code': return row.booking_code === value;
    case 'insurance': return row.insurance_number === value;
    case 'name': {
      // every word typed must appear in the name ("tung do" finds "Đỗ Chí Tùng")
      const name = fold(row.patient_name);
      return value.split(' ').every((w) => name.split(' ').some((n) => n.startsWith(w)));
    }
    default: return false;
  }
};

/** GET /api/appointments/checkin-search?q=  (receptionist / admin) */
exports.search = async (req, res) => {
  try {
    const target = classify(req.query.q);
    if (target.by === 'invalid') {
      return res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Nhập họ tên, số điện thoại (10 số hoặc 4 số cuối), CCCD (12 số), mã lịch hẹn hoặc số thẻ BHYT'
        }
      });
    }

    // today's bookings that can still be checked in (and those already checked in, to tell the desk)
    const [rows] = await db.pool.execute(
      `SELECT a.id, a.booking_code, a.qr_code_token, a.status, a.time_slot, a.exam_type,
              a.insurance_number, a.payment_method, a.payment_status,
              u.id AS patient_id, u.fullname AS patient_name, u.phone AS patient_phone, u.citizen_id,
              DATE_FORMAT(u.date_of_birth, '%Y-%m-%d') AS date_of_birth, u.gender,
              ud.fullname AS doctor_name, d.room, dept.name AS department_name
       FROM appointments a
       JOIN users u ON u.id = a.patient_id
       JOIN doctors d ON d.id = a.doctor_id
       JOIN users ud ON ud.id = d.user_id
       JOIN departments dept ON dept.id = d.department_id
       WHERE a.appointment_date = CURDATE() AND a.status IN ('booked', 'checked_in')
       ORDER BY a.status = 'checked_in', a.time_slot, a.id`
    );

    const found = rows.filter((r) => matches(r, target)).slice(0, 20);
    res.json({
      success: true,
      data: {
        searchedBy: target.by,
        searchedByLabel: BY_LABEL[target.by],
        count: found.length,
        appointments: found.map((r) => ({
          ...r,
          can_check_in: r.status === 'booked',
          // online transfer booked but not paid yet: the desk should collect / check the payment
          unpaid_transfer: r.payment_method === 'bank_transfer' && r.payment_status !== 'paid'
        }))
      }
    });
  } catch (error) {
    console.error('Check-in search error:', error);
    res.status(500).json({ success: false, error: { code: 'DATABASE_ERROR', message: 'Không tìm được bệnh nhân. Vui lòng thử lại.' } });
  }
};

/** PUT /api/appointments/patients/:patientId/citizen-id  { citizenId }  (receptionist / admin) */
exports.saveCitizenId = async (req, res) => {
  try {
    const patientId = parseInt(req.params.patientId, 10);
    const citizenId = String((req.body && req.body.citizenId) || '').replace(/\s/g, '');
    if (!patientId) return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Thiếu bệnh nhân' } });
    if (!CITIZEN_ID.test(citizenId)) {
      return res.status(400).json({ success: false, error: { code: 'INVALID_CITIZEN_ID', message: 'Số CCCD gồm đúng 12 chữ số' } });
    }
    const [[patient]] = await db.pool.execute("SELECT id, fullname FROM users WHERE id = ? AND role = 'patient'", [patientId]);
    if (!patient) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Không tìm thấy bệnh nhân' } });

    const [[owner]] = await db.pool.execute('SELECT id, fullname FROM users WHERE citizen_id = ? AND id <> ?', [citizenId, patientId]);
    if (owner) {
      return res.status(409).json({
        success: false,
        error: { code: 'CITIZEN_ID_TAKEN', message: `CCCD này đã gắn với bệnh nhân khác (${owner.fullname}). Vui lòng kiểm tra lại giấy tờ.` }
      });
    }

    await db.pool.execute('UPDATE users SET citizen_id = ? WHERE id = ?', [citizenId, patientId]);
    AuditLogService.logActivity({
      userId: req.user.id,
      eventType: 'patient_citizen_id_saved',
      eventDetails: { patientId, by: req.user.role },
      ipAddress: req.ip,
      userAgent: req.get('user-agent')
    }).catch(() => undefined);
    res.json({ success: true, message: `Đã lưu CCCD cho ${patient.fullname}`, data: { patientId, citizenId } });
  } catch (error) {
    console.error('Save citizen id error:', error);
    res.status(500).json({ success: false, error: { code: 'DATABASE_ERROR', message: 'Không lưu được CCCD' } });
  }
};

exports.classify = classify;
exports.fold = fold;
