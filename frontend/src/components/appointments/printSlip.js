import QRCode from 'qrcode';
import { bookingCodeOf } from './bookingCode';
import { ticketOf } from './QueueTicket';

const esc = (v) => String(v ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

const pad = (n) => String(n).padStart(2, '0');

/** 'YYYY-MM-DD' or an ISO timestamp -> 'Thứ ba, 12/11/2026' (local date) */
const formatDay = (value) => {
  if (!value) return '';
  const d = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value);
  const names = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'];
  return `${names[d.getDay()]}, ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
};

const money = (v) => `${Number(v || 0).toLocaleString('vi-VN')} đ`;

const payText = (a) => {
  const status = a.payment_status || a.paymentStatus;
  if (status === 'paid') return 'Đã thanh toán';
  if (status === 'refunded') return 'Đã hoàn tiền';
  return `Chưa thanh toán – trả tại quầy thu ngân hoặc chuyển khoản nội dung <b>THCT${esc(a.id)}</b>`;
};

/**
 * Opens a print-ready A5 appointment slip (with the check-in QR) in a new window.
 * Call it directly from a click handler so the browser does not block the window.
 * Returns false when the window could not be opened (pop-up blocked).
 */
export const printAppointmentSlip = (appointment) => {
  const a = appointment || {};
  const fee = Number(a.consultation_fee ?? a.consultationFee ?? 0);
  const paymentStatus = a.payment_status ?? a.paymentStatus;
  const paymentMethod = a.payment_method ?? a.paymentMethod;
  if (fee > 0 && paymentMethod === 'bank_transfer' && paymentStatus !== 'paid') return false;

  const token = a.qr_code_token || a.qrCodeToken;
  const win = window.open('', '_blank', 'width=560,height=820');
  if (!win) return false;
  win.document.write('<p style="font-family:sans-serif;padding:24px">Đang tạo phiếu khám…</p>');

  const printedAt = new Date();
  const ticket = ticketOf(a);           // số khám + phòng, or số tiếp nhận BHYT
  const insurance = a.exam_type === 'insurance';
  const atDesk = ticket && ticket.kind === 'desk';

  QRCode.toDataURL(String(token || ''), { width: 300, margin: 1 })
    .catch(() => '')
    .then((qr) => {
      const html = `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8" />
<title>Phiếu khám ${esc(bookingCodeOf(a))}</title>
<style>
  @page { size: A5 portrait; margin: 10mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: "Segoe UI", Arial, sans-serif; color: #0f172a; }
  .slip { max-width: 128mm; margin: 0 auto; padding: 6mm; border: 1px dashed #94a3b8; border-radius: 4mm; }
  .head { display: flex; align-items: center; gap: 10px; border-bottom: 2px solid #108578; padding-bottom: 8px; }
  .head img { width: 46px; height: 46px; }
  .head h1 { margin: 0; font-size: 18px; color: #108578; }
  .head p { margin: 2px 0 0; font-size: 11px; color: #475569; }
  h2 { text-align: center; margin: 12px 0 2px; font-size: 20px; letter-spacing: 1px; }
  .code { text-align: center; font-size: 13px; color: #475569; margin-bottom: 10px; }
  .code .bk { font-size: 17px; color: #0f172a; letter-spacing: 1px; }
  table { width: 100%; border-collapse: collapse; font-size: 13.5px; }
  td { padding: 5px 0; vertical-align: top; border-bottom: 1px dotted #cbd5e1; }
  td:first-child { width: 34%; color: #475569; }
  td b { font-size: 14.5px; }
  .when { font-size: 16px; font-weight: 700; color: #108578; }
  .ticket { margin: 6px auto 10px; padding: 6px 10px; width: fit-content; min-width: 55%; text-align: center; border: 2px solid #108578; border-radius: 3mm; }
  .ticket.desk { border-color: #b45309; }
  .ticket span { display: block; font-size: 11px; font-weight: 700; letter-spacing: 1.5px; color: #475569; }
  .ticket b { display: block; font-size: 40px; line-height: 1.1; color: #108578; }
  .ticket.desk b { color: #b45309; }
  .ticket em { display: block; font-style: normal; font-size: 15px; font-weight: 700; }
  .qr { text-align: center; margin: 12px 0 4px; }
  .qr img { width: 52mm; height: 52mm; }
  .qr p { margin: 4px 0 0; font-size: 12px; font-weight: 700; }
  .note { margin-top: 10px; padding: 8px 10px; background: #f1f5f9; border-radius: 3mm; font-size: 11.5px; line-height: 1.5; }
  .foot { margin-top: 8px; text-align: center; font-size: 10.5px; color: #64748b; }
  .actions { text-align: center; margin: 14px 0; }
  .actions button { padding: 8px 18px; font-size: 14px; cursor: pointer; }
  @media print { .actions { display: none; } .slip { border: none; } }
</style>
</head>
<body>
  <div class="actions"><button onclick="window.print()"> In phiếu</button></div>
  <div class="slip">
    <div class="head">
      <img src="${esc(window.location.origin)}/icons/icon-192.png" alt="" />
      <div>
        <h1>THCT CLINIC</h1>
        <p>Hotline 1900-1234 · Hệ thống đặt lịch khám bệnh</p>
      </div>
    </div>
    <h2>PHIẾU KHÁM BỆNH</h2>
    <div class="code">Mã lịch hẹn: <b class="bk">${esc(bookingCodeOf(a))}</b></div>
    ${ticket ? `<div class="ticket ${atDesk ? 'desk' : ''}"><span>${esc(ticket.label)}</span><b>${esc(ticket.number)}</b>${ticket.where ? `<em>${esc(ticket.where)}</em>` : ''}</div>` : ''}
    <table>
      <tr><td>Bệnh nhân</td><td><b>${esc(a.patient_name || a.patientName)}</b></td></tr>
      <tr><td>Số điện thoại</td><td>${esc(a.patient_phone || a.patientPhone)}</td></tr>
      <tr><td>Ngày khám</td><td class="when">${esc(formatDay(a.appointment_date || a.appointmentDate))}</td></tr>
      <tr><td>Khung giờ</td><td class="when">${esc(a.time_slot || a.timeSlot)}</td></tr>
      <tr><td>Bác sĩ</td><td>${esc(a.doctor_name || a.doctorName)}</td></tr>
      <tr><td>Chuyên khoa</td><td>${esc(a.department_name || a.departmentName)}</td></tr>
      <tr><td>Phòng khám</td><td>${esc(atDesk || (insurance && !ticket) ? 'Lễ tân cấp sau khi xác minh thẻ BHYT' : a.room ? `Phòng ${a.room}` : '—')}</td></tr>
      ${fee != null && !(insurance && !(Number(fee) > 0)) ? `<tr><td>${insurance ? 'Phí giữ chỗ' : 'Phí khám'}</td><td>${esc(money(fee))}<br/><small>${payText(a)}</small></td></tr>` : ''}
    </table>
    ${qr ? `<div class="qr"><img src="${qr}" alt="Mã QR check-in" /><p>${atDesk ? 'Đưa mã này cho lễ tân khi được gọi số tiếp nhận' : 'Mã đối chiếu lịch hẹn'}</p></div>` : ''}
    <div class="note">
      ${atDesk
        ? '• Đến quầy tiếp nhận BHYT trước giờ hẹn 15–30 phút, mang theo thẻ BHYT (hoặc CCCD gắn chip).<br/>• Chờ gọi số tiếp nhận; lễ tân xác minh thẻ rồi cấp số khám và phòng khám.<br/>'
        : '• Đến thẳng phòng khám trước giờ hẹn 10–15 phút và chờ gọi số thứ tự khám.<br/>• Vắng mặt khi được gọi: báo bác sĩ hoặc lễ tân để được gọi lại.<br/>'}
      • Cần đổi hoặc huỷ lịch: gọi hotline 1900-1234.
    </div>
    <div class="foot">In lúc ${pad(printedAt.getHours())}:${pad(printedAt.getMinutes())} ${pad(printedAt.getDate())}/${pad(printedAt.getMonth() + 1)}/${printedAt.getFullYear()}</div>
  </div>
  <script>
    window.addEventListener('load', function () { setTimeout(function () { window.focus(); window.print(); }, 300); });
  </script>
</body>
</html>`;
      win.document.open();
      win.document.write(html);
      win.document.close();
    });
  return true;
};

export default printAppointmentSlip;
