const db = require('../config/database');
const AuditLogService = require('../services/auditLogService');
const appointmentService = require('../services/appointmentService');
const { validateInsurance, LATE_GRACE_MINUTES, slotStart, localYmd } = require('../config/booking');

/**
 * Nghiệp vụ lễ tân ở bước check-in (đặc tả khóa luận):
 *  - UC 3.2.2.8  Xác minh thông tin BHYT: lịch khám BHYT phải được lễ tân đối chiếu thẻ + giấy tờ
 *                ("Xác nhận hợp lệ" / "Không hợp lệ" kèm lý do, sửa số thẻ nhập sai) trước khi check-in.
 *  - UC 3.2.2.23 Xử lý bệnh nhân đến trễ: trễ trong LATE_GRACE_MINUTES vẫn check-in (xếp hàng theo giờ
 *                đến thực tế); quá ngưỡng thì lễ tân đổi sang khung giờ trống khác hoặc hủy lịch.
 */

const fail = (res, status, code, message, extra = {}) =>
  res.status(status).json({ success: false, error: { code, message, ...extra } });

const audit = (req, eventType, eventDetails) =>
  AuditLogService.logActivity({
    userId: req.user.id,
    eventType,
    eventDetails,
    ipAddress: req.ip,
    userAgent: req.get('user-agent')
  }).catch(() => undefined);

/** What the desk needs to see about one booking */
const loadDeskInfo = async (appointmentId) => {
  const [[a]] = await db.pool.execute(
    `SELECT a.id, a.patient_id, a.doctor_id, a.status, a.exam_type, a.time_slot, a.booking_code,
            DATE_FORMAT(a.appointment_date, '%Y-%m-%d') AS appointment_date,
            a.insurance_number, DATE_FORMAT(a.insurance_expiry, '%Y-%m-%d') AS insurance_expiry,
            a.insurance_verify_status, a.insurance_verify_note, a.payment_status, a.consultation_fee,
            u.fullname AS patient_name, u.phone AS patient_phone,
            DATE_FORMAT(u.date_of_birth, '%Y-%m-%d') AS date_of_birth, u.citizen_id,
            du.fullname AS doctor_name, dep.name AS department_name
     FROM appointments a
     JOIN users u ON u.id = a.patient_id
     JOIN doctors d ON d.id = a.doctor_id
     JOIN users du ON du.id = d.user_id
     JOIN departments dep ON dep.id = d.department_id
     WHERE a.id = ?`,
    [appointmentId]
  );
  return a || null;
};

/** Minutes past the end of the grace period (> 0 = too late to check in), null if not today */
const minutesOverGrace = (a, now = new Date()) => {
  if (!a || a.appointment_date !== localYmd(now)) return null;
  const limit = slotStart(a.appointment_date, a.time_slot).getTime() + LATE_GRACE_MINUTES * 60000;
  return Math.floor((now.getTime() - limit) / 60000);
};

/**
 * Called by check-in after the QR / booking code is valid.
 * Returns null when the patient may be checked in, else { status, code, message, details }.
 */
const checkInGate = async (appointmentId, now = new Date()) => {
  const a = await loadDeskInfo(appointmentId);
  if (!a) return null;
  // Khám dịch vụ đã thanh toán: đã có số khám + phòng, đến thẳng phòng khám (không bắt buộc qua quầy);
  // quét mã tại quầy chỉ để báo "đã có mặt" – trễ giờ thì bác sĩ gọi theo số như bình thường
  if (a.exam_type !== 'insurance' && (a.payment_status === 'paid' || !(Number(a.consultation_fee) > 0))) return null;
  const over = minutesOverGrace(a, now);
  if (over !== null && over > 0) {
    return {
      status: 409,
      code: 'LATE_EXPIRED',
      message: `Bệnh nhân đến trễ quá ${LATE_GRACE_MINUTES} phút so với giờ hẹn ${String(a.time_slot).slice(0, 5)}. `
        + 'Vui lòng đổi sang khung giờ trống khác hoặc hủy lịch.',
      details: { ...a, late_grace_minutes: LATE_GRACE_MINUTES }
    };
  }
  // Use case "Check-in": chỉ lịch "đã đặt" mới vào hàng đợi – khám dịch vụ phải thanh toán phí khám,
  // khám BHYT phải thanh toán phí giữ chỗ trước (chưa trả thì chưa có số tiếp nhận / mã QR)
  if (a.payment_status !== 'paid' && Number(a.consultation_fee) > 0) {
    const money = `${Number(a.consultation_fee).toLocaleString('vi-VN')}đ`;
    return {
      status: 409,
      code: 'PAYMENT_REQUIRED',
      message: a.exam_type === 'insurance'
        ? `Lịch khám BHYT chưa thanh toán phí giữ chỗ (${money}). `
          + 'Mời bệnh nhân hoàn tất chuyển khoản hoặc nộp phí giữ chỗ tại quầy thu ngân trước khi xác minh thẻ.'
        : `Lịch khám dịch vụ chưa thanh toán (${money}). `
          + 'Mời bệnh nhân hoàn tất chuyển khoản hoặc thanh toán tại quầy thu ngân trước khi check-in.',
      details: a
    };
  }
  if (a.exam_type === 'insurance' && a.insurance_verify_status !== 'verified') {
    const invalid = a.insurance_verify_status === 'invalid';
    return {
      status: 409,
      code: 'INSURANCE_NOT_VERIFIED',
      message: invalid
        ? `Thẻ BHYT đã bị đánh dấu không hợp lệ${a.insurance_verify_note ? ` (${a.insurance_verify_note})` : ''}. Sửa thẻ và xác minh lại trước khi check-in.`
        : 'Lịch khám BHYT: vui lòng đối chiếu thẻ BHYT và giấy tờ tùy thân rồi xác nhận trước khi check-in.',
      details: a
    };
  }
  return null;
};

/**
 * PUT /api/appointments/:id/insurance-verify
 * Body: { result: 'valid' | 'invalid', reason?, insuranceNumber?, insuranceExpiry? }
 * (insuranceNumber / insuranceExpiry = the desk fixes a card typed wrong at booking)
 */
const verifyInsurance = async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const { result } = req.body || {};
    if (!['valid', 'invalid'].includes(result)) {
      return fail(res, 400, 'VALIDATION_ERROR', 'Kết quả xác minh phải là "valid" hoặc "invalid"');
    }
    const a = await loadDeskInfo(id);
    if (!a) return fail(res, 404, 'APPOINTMENT_NOT_FOUND', 'Không tìm thấy lịch hẹn');
    if (a.exam_type !== 'insurance') return fail(res, 400, 'NOT_INSURANCE', 'Lịch hẹn này là khám dịch vụ, không cần xác minh BHYT');
    if (a.status !== 'booked') return fail(res, 400, 'INVALID_STATUS', 'Chỉ xác minh BHYT cho lịch hẹn chưa check-in');

    // Sửa số thẻ / hạn thẻ nhập sai trong lịch hẹn
    const fixing = req.body.insuranceNumber !== undefined || req.body.insuranceExpiry !== undefined;
    let number = a.insurance_number;
    let expiry = a.insurance_expiry;
    if (fixing) {
      number = req.body.insuranceNumber !== undefined ? req.body.insuranceNumber : number;
      expiry = req.body.insuranceExpiry !== undefined ? req.body.insuranceExpiry : expiry;
    }

    if (result === 'valid') {
      const card = validateInsurance(number, expiry, a.appointment_date);
      if (card.error) return fail(res, 400, 'INVALID_INSURANCE', card.error);
      await db.pool.execute(
        `UPDATE appointments SET insurance_number = ?, insurance_expiry = ?, insurance_verify_status = 'verified',
                insurance_verify_note = NULL, insurance_verified_by = ?, insurance_verified_at = NOW()
         WHERE id = ?`,
        [card.number, card.expiry, req.user.id, id]
      );
    } else {
      const reason = String(req.body.reason || '').trim().slice(0, 255);
      if (reason.length < 3) return fail(res, 400, 'REASON_REQUIRED', 'Vui lòng nhập lý do thẻ BHYT không hợp lệ');
      await db.pool.execute(
        `UPDATE appointments SET insurance_verify_status = 'invalid', insurance_verify_note = ?,
                insurance_verified_by = ?, insurance_verified_at = NOW()
         WHERE id = ?`,
        [reason, req.user.id, id]
      );
    }
    audit(req, 'insurance_verified', { appointmentId: id, result, fixedCard: fixing, reason: req.body.reason || null });
    const updated = await loadDeskInfo(id);
    res.json({
      success: true,
      message: result === 'valid'
        ? 'Đã xác minh thẻ BHYT hợp lệ – có thể check-in'
        : 'Đã ghi nhận thẻ BHYT không hợp lệ. Bệnh nhân cần cập nhật thẻ hoặc chuyển sang khám dịch vụ.',
      data: updated
    });
  } catch (error) {
    console.error('Insurance verify error:', error);
    fail(res, 500, 'DATABASE_ERROR', 'Không cập nhật được trạng thái xác minh BHYT');
  }
};

const RESCHEDULE_ERRORS = {
  SLOT_NOT_AVAILABLE: 'Khung giờ này đã đủ chỗ, vui lòng chọn khung giờ khác',
  DUPLICATE_BOOKING: 'Bệnh nhân đã có lịch với bác sĩ này ở khung giờ đó',
  CLINIC_CLOSED: 'Phòng khám không làm việc ngày này',
  DOCTOR_ON_LEAVE: 'Bác sĩ nghỉ ngày này',
  NO_SHIFT: 'Bác sĩ không có ca trực ngày này',
  OUTSIDE_SHIFT: 'Khung giờ nằm ngoài ca trực của bác sĩ'
};

/**
 * POST /api/appointments/:id/late
 * Body: { action: 'reschedule', appointmentDate, timeSlot } | { action: 'cancel', reason? }
 * Only for a booking whose check-in window (slot start + LATE_GRACE_MINUTES) has passed.
 */
const handleLate = async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const { action } = req.body || {};
    if (!['reschedule', 'cancel'].includes(action)) {
      return fail(res, 400, 'VALIDATION_ERROR', 'Chọn "Đổi sang khung giờ trống khác" hoặc "Hủy lịch"');
    }
    const a = await loadDeskInfo(id);
    if (!a) return fail(res, 404, 'APPOINTMENT_NOT_FOUND', 'Không tìm thấy lịch hẹn');
    if (a.status !== 'booked') return fail(res, 400, 'INVALID_STATUS', 'Lịch hẹn không còn ở trạng thái chờ check-in');

    const over = minutesOverGrace(a);
    const pastDay = a.appointment_date < localYmd();
    if (!pastDay && (over === null || over <= 0)) {
      return fail(res, 400, 'NOT_LATE', `Bệnh nhân chưa trễ quá ${LATE_GRACE_MINUTES} phút – có thể check-in bình thường`);
    }

    if (action === 'cancel') {
      await appointmentService.updateAppointmentStatus(id, 'cancelled');
      audit(req, 'late_appointment_cancelled', { appointmentId: id, reason: req.body.reason || null });
      return res.json({ success: true, message: 'Đã hủy lịch hẹn của bệnh nhân đến trễ', data: { id, status: 'cancelled' } });
    }

    const { appointmentDate, timeSlot } = req.body;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(appointmentDate || '')) || !/^\d{2}:\d{2}/.test(String(timeSlot || ''))) {
      return fail(res, 400, 'VALIDATION_ERROR', 'Vui lòng chọn ngày và khung giờ mới');
    }
    if (slotStart(appointmentDate, timeSlot).getTime() <= Date.now()) {
      return fail(res, 400, 'SLOT_PASSED', 'Khung giờ này đã qua, vui lòng chọn khung giờ sau');
    }
    try {
      const updated = await appointmentService.rescheduleAppointment(id, a.patient_id, { appointmentDate, timeSlot });
      audit(req, 'late_appointment_rescheduled', {
        appointmentId: id, from: `${a.appointment_date} ${a.time_slot}`, to: `${appointmentDate} ${timeSlot}`
      });
      const sameDay = appointmentDate === localYmd();
      return res.json({
        success: true,
        message: `Đã đổi lịch sang ${timeSlot} ngày ${appointmentDate.split('-').reverse().join('/')}`
          + (sameDay ? ' – có thể check-in ngay' : ''),
        data: { ...(await loadDeskInfo(id)), qr_code_token: updated.qr_code_token }
      });
    } catch (err) {
      const key = Object.keys(RESCHEDULE_ERRORS).find((k) => String(err.message).includes(k));
      if (key) return fail(res, 409, key, RESCHEDULE_ERRORS[key]);
      throw err;
    }
  } catch (error) {
    console.error('Late handling error:', error);
    fail(res, 500, 'DATABASE_ERROR', 'Không xử lý được lịch hẹn đến trễ');
  }
};

module.exports = { verifyInsurance, handleLate, checkInGate, loadDeskInfo, minutesOverGrace };
