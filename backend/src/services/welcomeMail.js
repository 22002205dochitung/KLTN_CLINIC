const { pool } = require('../config/database');
const mailService = require('./mailService');
const { layout, esc, appUrl } = require('./mailLayout');

const dmy = (ymd) => (ymd ? String(ymd).slice(0, 10).split('-').reverse().join('/') : '');

/** Subject, text and HTML of the "account activated" e-mail */
const welcomeMessage = (u) => {
  const rows = [
    ['Họ và tên', u.fullname],
    ['Email đăng nhập', u.email],
    ['Số điện thoại', u.phone],
    ['Ngày sinh', dmy(u.date_of_birth) || 'Chưa cập nhật'],
    ['Thẻ BHYT', u.insurance_number ? `${u.insurance_number}${u.insurance_expiry ? ` · hạn ${dmy(u.insurance_expiry)}` : ''}` : 'Chưa có (thêm khi đặt lịch khám BHYT)']
  ];
  const steps = [
    'Đặt lịch khám: chọn khám BHYT hoặc khám dịch vụ, chuyên khoa và giờ khám – hoặc nhắn cho Trợ lý THCT trên trang chủ.',
    'Thanh toán chuyển khoản online (nếu có phí) – lịch được giữ chỗ 15 phút.',
    'Đến khám: mở "Mã QR của tôi" để lễ tân check-in, theo dõi số thứ tự trên điện thoại.',
    'Xem lại kết quả khám và đơn thuốc trong mục "Hồ sơ y tế". Phòng khám sẽ gửi email nhắc trước ngày khám.'
  ];
  const subject = 'THCT Clinic – Tài khoản của bạn đã được kích hoạt';
  const text = [
    `Xin chào ${u.fullname},`, '',
    'Email của bạn đã được xác nhận và tài khoản THCT Clinic đã sẵn sàng sử dụng.', '',
    ...rows.map(([k, v]) => `${k}: ${v}`), '',
    'Bắt đầu sử dụng:', ...steps.map((s, i) => `${i + 1}. ${s}`), '',
    `Đăng nhập: ${appUrl()}`, '',
    'Nếu bạn không đăng ký tài khoản này, vui lòng liên hệ hotline của phòng khám.', '', 'THCT Clinic'
  ].join('\n');
  const html = layout({
    label: 'Chào mừng bạn đến với THCT Clinic',
    bodyHtml: `<p style="margin:0 0 6px">Xin chào <b>${esc(u.fullname)}</b>,</p>
      <p style="margin:0 0 14px">Email của bạn đã được <b style="color:#047857">xác nhận</b> và tài khoản THCT Clinic đã sẵn sàng sử dụng.</p>
      <table style="width:100%;border-collapse:collapse;font-size:14px;margin-bottom:14px">
        ${rows.map(([k, v]) => `<tr><td style="padding:7px 0;color:#64748b;width:130px;border-bottom:1px solid #eef2f4">${esc(k)}</td><td style="padding:7px 0;border-bottom:1px solid #eef2f4">${esc(v)}</td></tr>`).join('')}
      </table>
      <p style="margin:0 0 6px;font-weight:bold">Bắt đầu sử dụng</p>
      <ol style="margin:0 0 6px;padding-left:20px;color:#334155">${steps.map((s) => `<li style="margin-bottom:4px">${esc(s)}</li>`).join('')}</ol>
      <p style="margin:12px 0 0;font-size:13px;color:#64748b">Nếu bạn không đăng ký tài khoản này, vui lòng liên hệ hotline của phòng khám.</p>`,
    button: { text: 'Đăng nhập và đặt lịch khám', href: appUrl() }
  });
  return { subject, text, html };
};

/** Send the welcome e-mail to a user who just confirmed their e-mail address */
const sendWelcome = async (userId) => {
  const [[u]] = await pool.execute(
    `SELECT fullname, email, phone, DATE_FORMAT(date_of_birth, '%Y-%m-%d') AS date_of_birth,
            insurance_number, DATE_FORMAT(insurance_expiry, '%Y-%m-%d') AS insurance_expiry
     FROM users WHERE id = ?`,
    [userId]
  );
  if (!u || !u.email) return null;
  return mailService.sendMail({ to: u.email, ...welcomeMessage(u) });
};

module.exports = { sendWelcome, welcomeMessage };
