const db = require('../config/database');
const paymentService = require('../services/paymentService');
const insuranceDiscount = require('../services/insuranceDiscountService');
const AuditLogService = require('../services/auditLogService');

const fail = (res, status, code, message) => res.status(status).json({ success: false, error: { code, message } });
const isYmd = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));

/** Date of birth the account was registered with (YYYY-MM-DD) or null */
const accountBirthDate = async (userId) => {
  if (!userId) return null;
  const [[u]] = await db.pool.execute("SELECT DATE_FORMAT(date_of_birth, '%Y-%m-%d') AS dob FROM users WHERE id = ?", [userId]);
  return u && u.dob ? u.dob : null;
};

/**
 * GET /api/appointments/insurance-quote?doctorId=|departmentId=&date=&birthDate=
 * What a BHYT visit costs the patient: fee - (fee x % the insurance pays for this age).
 * A logged-in patient's age comes from the birth date of their account; others send birthDate.
 */
exports.quote = async (req, res) => {
  try {
    const date = String(req.query.date || '');
    if (!isYmd(date)) return fail(res, 400, 'VALIDATION_ERROR', 'Thiếu ngày khám');
    const doctorId = parseInt(req.query.doctorId, 10);
    const departmentId = parseInt(req.query.departmentId, 10);
    if (!doctorId && !departmentId) return fail(res, 400, 'VALIDATION_ERROR', 'Thiếu bác sĩ hoặc chuyên khoa');
    const fee = doctorId
      ? await paymentService.getConsultationFeeByDoctor(doctorId)
      : await paymentService.getConsultationFee(departmentId);

    // A birth date typed on the booking form wins (the patient may be correcting it – it is then
    // saved to the account before booking); otherwise a logged-in patient's account birth date.
    let birthDate = isYmd(req.query.birthDate) ? String(req.query.birthDate) : null;
    let fromAccount = false;
    if (!birthDate && req.user && req.user.role === 'patient') {
      birthDate = await accountBirthDate(req.user.id);
      fromAccount = Boolean(birthDate);
    }

    const q = await insuranceDiscount.quote(fee, birthDate); // age = năm hiện tại − năm sinh
    res.json({
      success: true,
      data: {
        ...q,
        birthDate,
        birthDateFromAccount: fromAccount,
        ruleLabel: q.rule ? q.rule.label : null
      }
    });
  } catch (error) {
    console.error('Insurance quote error:', error);
    fail(res, 500, 'DATABASE_ERROR', 'Không tính được phần BHYT chi trả');
  }
};

/** GET /api/insurance-discounts - the age table (public: shown on the booking form) */
exports.list = async (req, res) => {
  try {
    res.json({ success: true, data: await insuranceDiscount.getRules() });
  } catch (error) {
    console.error('Insurance discounts list error:', error);
    fail(res, 500, 'DATABASE_ERROR', 'Không tải được bảng mức BHYT chi trả');
  }
};

/** PUT /api/insurance-discounts  { rules: [{ min_age, max_age|null, discount_percent, label }] } (admin) */
exports.save = async (req, res) => {
  try {
    const rules = await insuranceDiscount.saveRules(req.body && req.body.rules, req.user.id);
    AuditLogService.logActivity({
      userId: req.user.id,
      eventType: 'insurance_discounts_updated',
      eventDetails: { rules },
      ipAddress: req.ip,
      userAgent: req.get('user-agent')
    }).catch(() => undefined);
    res.json({ success: true, message: 'Đã lưu bảng mức BHYT chi trả theo tuổi', data: rules });
  } catch (error) {
    if (error.code === 'VALIDATION_ERROR') return fail(res, 400, 'VALIDATION_ERROR', error.message);
    console.error('Insurance discounts save error:', error);
    fail(res, 500, 'DATABASE_ERROR', 'Không lưu được bảng mức BHYT chi trả');
  }
};

exports.accountBirthDate = accountBirthDate;
