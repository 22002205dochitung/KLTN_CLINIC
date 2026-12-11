const { pool } = require('../config/database');
const bank = require('../config/bank');
const paymentService = require('./paymentService');

const { PaymentError } = paymentService;

/**
 * THUOC<medical record id>: the patient paid the medicines with the cashier's VietQR. The money is
 * only noted on the record - the cashier's "Tiền thuốc" screen shows it arrived and the cashier
 * still confirms (medicines handed over, then the payment is recorded).
 */
const noteMedicationTransfer = async ({ recordId, amount, reference }) => {
  const [rows] = await pool.execute(
    'SELECT id, medication_payment_status, medication_transfer_ref FROM medical_records WHERE id = ?',
    [recordId]
  );
  if (rows.length === 0) return { matched: false, reason: 'unknown medical record' };
  const record = rows[0];
  if (record.medication_payment_status === 'paid') return { matched: false, reason: 'medication already paid' };
  if (reference && record.medication_transfer_ref === reference) return { matched: false, reason: 'already recorded' };
  await pool.execute(
    `UPDATE medical_records
     SET medication_transfer_amount = COALESCE(medication_transfer_amount, 0) + ?,
         medication_transfer_ref = ?, medication_transfer_at = NOW()
     WHERE id = ?`,
    [amount, reference, recordId]
  );
  return { matched: true, medical_record_id: recordId };
};

/**
 * Match one incoming bank transfer to a booking and mark it paid.
 * Shared by the SePay webhook (SePay pushes to us, needs a public URL) and the SePay
 * polling job (we ask SePay, works on localhost).
 *
 * A transfer is applied when its description contains THCT<appointmentId>, the booking is
 * still unpaid and not cancelled, and the amount covers the fee. The bank reference is
 * unique in payment_transactions, so the same transfer seen twice (webhook + polling, or
 * a retry) is recorded only once.
 *
 * Returns { matched: true, appointment_id, transaction_id } or { matched: false, reason }.
 */
const applyIncomingTransfer = async ({ amount, content, accountNumber, reference, source, ipAddress, userAgent }) => {
  const ignore = (reason) => ({ matched: false, reason });

  amount = Number(amount);
  content = String(content || '');
  accountNumber = String(accountNumber || '');
  reference = String(reference || '').trim() || null;

  if (accountNumber && accountNumber !== bank.BANK.accountNo) return ignore('different account');
  if (!Number.isFinite(amount) || amount <= 0) return ignore('invalid amount');

  const appointmentId = bank.parseTransferContent(content);
  if (!appointmentId) {
    const recordId = bank.parseMedicationTransferContent(content);
    if (recordId) return noteMedicationTransfer({ recordId, amount, reference });
    return ignore('no THCT / THUOC code in description');
  }

  const [rows] = await pool.execute(
    'SELECT id, doctor_id, status, payment_status, consultation_fee, exam_type FROM appointments WHERE id = ?',
    [appointmentId]
  );
  if (rows.length === 0) return ignore('unknown appointment');
  const appointment = rows[0];
  if (appointment.payment_status === 'paid') return ignore('already paid');
  if (appointment.status === 'cancelled') return ignore('appointment cancelled');

  let fee = Number(appointment.consultation_fee);
  // BHYT: the stored phí giữ chỗ only
  if ((!fee || fee <= 0) && appointment.exam_type !== 'insurance') {
    fee = Number(await paymentService.getConsultationFeeByDoctor(appointment.doctor_id));
  }
  if (amount < fee) return ignore(`amount ${amount} is less than fee ${fee}`);

  try {
    const result = await paymentService.processConsultationPayment({
      appointment_id: appointmentId,
      amount,
      payment_method: 'bank_transfer',
      // no note: the bank reference already has its own column, the notes are for staff/patients
      notes: null,
      bank_reference: reference,
      user_id: null,
      ipAddress: ipAddress || 'sepay',
      userAgent: userAgent || `sepay-${source}`
    });
    return { matched: true, appointment_id: appointmentId, transaction_id: result.transaction_id };
  } catch (error) {
    // Same bank reference delivered twice, or a race with the cashier: already recorded
    if (error.code === 'ER_DUP_ENTRY' || (error instanceof PaymentError && error.code === 'ALREADY_PAID')) {
      return ignore('already recorded');
    }
    throw error;
  }
};

module.exports = { applyIncomingTransfer };
