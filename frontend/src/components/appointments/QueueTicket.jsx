import React from 'react';
import './QueueTicket.css';

/**
 * Số thứ tự của một lịch hẹn (quy trình khám 12/2026):
 *  - Khám dịch vụ đã thanh toán: SỐ THỨ TỰ KHÁM + phòng khám – đến thẳng phòng khám chờ gọi số.
 *  - Khám BHYT chưa xác minh: SỐ TIẾP NHẬN – chờ gọi số ở quầy để lễ tân kiểm tra thẻ; xác minh xong mới
 *    có số khám và phòng.
 *  - Khám BHYT đã xác minh (check-in): SỐ THỨ TỰ KHÁM + phòng.
 * Renders nothing when the booking has no number yet (phí khám / phí giữ chỗ BHYT not paid).
 */
const pad2 = (n) => String(n).padStart(2, '0');

export const ticketOf = (a) => {
  if (!a || a.status === 'cancelled' || a.status === 'completed') return null;
  const insurance = a.exam_type === 'insurance';
  if (insurance && a.status !== 'checked_in' && a.reception_number) {
    return {
      kind: 'desk',
      label: 'SỐ TIẾP NHẬN BHYT',
      number: pad2(a.reception_number),
      where: 'Quầy tiếp nhận',
      hint: 'Đến quầy tiếp nhận trước giờ hẹn 15–30 phút, chờ gọi số. Lễ tân đối chiếu mã QR, xác minh thẻ BHYT rồi cấp số khám và phòng khám.'
    };
  }
  if (a.queue_number) {
    return {
      kind: 'room',
      label: 'SỐ THỨ TỰ KHÁM',
      number: pad2(a.queue_number),
      where: a.room ? `Phòng khám ${a.room}` : '',
      hint: insurance
        ? 'Đã xác minh BHYT. Mời đến ngồi chờ trước phòng khám, bác sĩ sẽ gọi số.'
        : 'Đến thẳng phòng khám trước giờ hẹn 10–15 phút và chờ gọi số – không cần qua quầy tiếp nhận.'
    };
  }
  return null;
};

const QueueTicket = ({ appointment, compact = false, showHint = true }) => {
  const t = ticketOf(appointment);
  if (!t) return null;
  return (
    <div className={`queue-ticket is-${t.kind} ${compact ? 'is-compact' : ''}`} role="status">
      <div className="queue-ticket-main">
        <span className="queue-ticket-label">{t.label}</span>
        <strong className="queue-ticket-number">{t.number}</strong>
        {t.where && <span className="queue-ticket-where">{t.where}</span>}
      </div>
      {showHint && <p className="queue-ticket-hint">{t.hint}</p>}
    </div>
  );
};

export default QueueTicket;
