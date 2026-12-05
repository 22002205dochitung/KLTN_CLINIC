/**
 * Loại khám + tình trạng thanh toán của một lịch hẹn, cho các danh sách của lễ tân / bác sĩ / admin.
 * appointment: { exam_type, insurance_number, payment_status, payment_method, consultation_fee }
 * → { exam: 'Khám BHYT' | 'Khám dịch vụ', detail, pay, tone: 'insurance' | 'paid' | 'unpaid' | 'free' | 'refunded' }
 */
const money = (v) => `${Number(v || 0).toLocaleString('vi-VN')} đ`;

export function examPayment(a = {}) {
  if (a.exam_type === 'insurance') {
    return {
      exam: 'Khám BHYT',
      detail: a.insurance_number ? `Thẻ ${a.insurance_number}` : '',
      pay: 'BHYT chi trả',
      tone: 'insurance'
    };
  }
  const fee = Number(a.consultation_fee || 0);
  const base = { exam: 'Khám dịch vụ', detail: fee > 0 ? money(fee) : '' };
  if (a.payment_status === 'refunded') return { ...base, pay: 'Đã hoàn tiền', tone: 'refunded' };
  if (a.payment_status === 'paid') {
    return { ...base, pay: a.payment_method === 'bank_transfer' ? 'Đã thanh toán (CK)' : 'Đã thanh toán', tone: 'paid' };
  }
  if (fee <= 0) return { ...base, pay: 'Không thu phí', tone: 'free' };
  return {
    ...base,
    pay: a.payment_method === 'bank_transfer' ? 'Chưa thanh toán (chờ CK)' : 'Chưa thanh toán (tại quầy)',
    tone: 'unpaid'
  };
}

export default examPayment;
