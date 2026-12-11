const { pool } = require('../config/database');
const mail = require('./mailService');
const { slotStart, localYmd, CANCEL_MIN_HOURS } = require('../config/booking');

/**
 * Nhắc lịch khám qua email (use case 3.2.2.13 + nhắc lịch hẹn):
 *   day   – the day before the visit ("Ngày mai bạn có lịch khám …")
 *   soon  – REMINDER_HOURS_BEFORE hours before the slot starts (default 2)
 *   followup – the doctor's follow-up date is in REMINDER_FOLLOWUP_DAYS days (default 2)
 *              and the patient has not booked it yet
 * Each reminder goes out once (reminder_day_sent_at / reminder_soon_sent_at / followup_reminded_at,
 * claimed with a conditional UPDATE so two backend instances never send the same mail twice).
 * "day" and "followup" mails are only sent between REMINDER_SEND_FROM_HOUR and REMINDER_SEND_UNTIL_HOUR.
 * Without SMTP settings mailService prints the mail in the console (demo mode) – free either way.
 */

const num = (v, d) => (Number.isFinite(Number(v)) && String(v).trim() !== '' ? Number(v) : d);
const settings = () => ({
  hoursBefore: num(process.env.REMINDER_HOURS_BEFORE, 2),
  followupDays: num(process.env.REMINDER_FOLLOWUP_DAYS, 2),
  fromHour: num(process.env.REMINDER_SEND_FROM_HOUR, 7),
  untilHour: num(process.env.REMINDER_SEND_UNTIL_HOUR, 21),
  appUrl: require('./mailLayout').appUrl(),
  // other addresses of the same site (e.g. phone on the same Wi-Fi, public tunnel): APP_URL_ALT=a,b
  altUrls: String(process.env.APP_URL_ALT || '').split(',').map((u) => u.trim().replace(/\/+$/, '')).filter((u) => /^https?:\/\//.test(u)),
  address: process.env.CLINIC_ADDRESS || 'THCT Clinic, TP. Hồ Chí Minh',
  hotline: process.env.CLINIC_HOTLINE || '1900-1234'
});

const dmy = (ymd) => String(ymd).slice(0, 10).split('-').reverse().join('/');
const WEEKDAYS = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
const weekday = (ymd) => { const [y, m, d] = String(ymd).split('-').map(Number); return WEEKDAYS[new Date(y, m - 1, d).getDay()]; };
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => `${Math.round(Number(n) || 0).toLocaleString('vi-VN')}đ`;
/** What a site address is for, shown next to the link in the mail */
const urlLabel = (u) => {
  if (/^https?:\/\/(localhost|127\.)/.test(u)) return 'Trên máy đang chạy hệ thống';
  if (/^https?:\/\/(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(u)) return 'Điện thoại / máy khác cùng Wi-Fi';
  return 'Qua Internet';
};
/** Same page on every configured address: [{ label, url }] (main address first) */
const linkSet = (path, s) => [s.appUrl, ...s.altUrls.filter((u) => u !== s.appUrl)].map((u) => ({ label: urlLabel(u), url: `${u}${path}` }));
const linksHtml = (links) => (links.length > 1
  ? `<p style="margin:14px 0 0;font-size:12.5px;color:#64748b">Mở bằng liên kết khác (tuỳ thiết bị bạn đang dùng):<br>${links.map((l) => `• ${esc(l.label)}: <a href="${esc(l.url)}" style="color:#108578;word-break:break-all">${esc(l.url)}</a>`).join('<br>')}</p>`
  : `<p style="margin:14px 0 0;font-size:12.5px;color:#64748b">Nếu nút không mở được, sao chép liên kết này vào trình duyệt:<br><a href="${esc(links[0].url)}" style="color:#108578;word-break:break-all">${esc(links[0].url)}</a></p>`);
const linksText = (links) => links.map((l) => (links.length > 1 ? `${l.label}: ${l.url}` : l.url));
/** Accounts made at the desk for walk-in guests have placeholder addresses */
const REAL_EMAIL = "u.email IS NOT NULL AND u.email <> '' AND u.email NOT LIKE '%@temp.com'";

/** One e-mail (subject, plain text, HTML) for an appointment reminder */
const appointmentMail = (a, kind, s = settings()) => {
  const time = String(a.time_slot).slice(0, 5);
  const when = `${time} ${weekday(a.ymd)}, ${dmy(a.ymd)}`;
  const department = String(a.department_name || '').replace(/^Khoa\s+/, '');
  const insurance = a.exam_type === 'insurance';
  // 'ticket' (= old 'booked'): mail sent when the queue number is issued
  const booked = kind === 'booked' || kind === 'ticket';
  const pad = (n) => String(n).padStart(2, '0');
  const examNo = a.queue_number ? pad(a.queue_number) : null;           // số thứ tự khám (phòng bác sĩ)
  const atDesk = insurance && !['checked_in', 'completed'].includes(a.status); // BHYT chưa xác minh tại quầy
  const deskNo = atDesk && a.reception_number ? pad(a.reception_number) : null; // số chờ quầy tiếp nhận BHYT
  const subject = booked
    ? (deskNo
      ? `[THCT Clinic] Đặt lịch khám BHYT – số tiếp nhận ${deskNo}, ${when}`
      : examNo
        ? `[THCT Clinic] Số thứ tự khám ${examNo}${a.room ? ` – Phòng ${a.room}` : ''}, ${when}`
        : `[THCT Clinic] Đặt lịch thành công – mã ${a.booking_code || a.id}, ${when}`)
    : kind === 'soon'
      ? `[THCT Clinic] Sắp đến giờ khám: ${time} hôm nay`
      : `[THCT Clinic] Nhắc lịch khám ${when}`;
  const lead = booked
    ? (deskNo
      ? `Bạn đã đặt lịch khám BHYT${Number(a.consultation_fee) > 0 && a.payment_status === 'paid' ? ' và thanh toán phí giữ chỗ' : ''} thành công. Dưới đây là số thứ tự tiếp nhận và mã QR để lễ tân đối chiếu khi bạn đến quầy.`
      : examNo
        ? 'Bạn đã đặt lịch và thanh toán phí khám thành công. Dưới đây là số thứ tự khám, phòng khám và mã QR của bạn.'
        : 'Bạn đã đặt lịch khám thành công tại THCT Clinic.')
    : kind === 'soon'
      ? `Còn khoảng ${s.hoursBefore} giờ nữa là đến giờ khám của bạn.`
      : 'Bạn có lịch khám vào ngày mai tại THCT Clinic.';
  // booking mail: what is left to do about the fee
  const fee = Number(a.consultation_fee) || 0;
  const awaitingPayment = booked && fee > 0 && a.payment_method === 'bank_transfer' && a.payment_status !== 'paid';
  const paymentNote = !booked ? null
    : awaitingPayment ? `Lịch đang được giữ chỗ ${Math.max(1, Number(a.hold_minutes_left) || 0)} phút. Vui lòng chuyển khoản ${insurance ? 'phí giữ chỗ' : 'phí khám'} (mục "Lịch sử thanh toán" hoặc "Lịch hẹn của tôi"), quá hạn chưa thanh toán lịch sẽ tự huỷ.`
      : insurance ? `Khám BHYT: ${fee > 0 && a.payment_status === 'paid' ? `đã thanh toán phí giữ chỗ ${money(fee)}. ` : ''}Bạn mang thẻ BHYT (hoặc CCCD gắn chip) đến bệnh viện, lễ tân sẽ làm thủ tục bảo hiểm tại quầy.`
        : null;
  const rows = [
    ...(examNo ? [['Số thứ tự khám', examNo]] : []),
    ...(deskNo ? [['Số tiếp nhận BHYT', deskNo]] : []),
    ['Mã lịch hẹn', a.booking_code || a.id],
    ['Thời gian', when],
    ['Bác sĩ', a.doctor_name],
    ['Chuyên khoa', department],
    ['Phòng khám', atDesk ? 'Lễ tân cấp sau khi xác minh thẻ BHYT' : a.room ? `Phòng ${a.room}` : 'Hỏi tại quầy lễ tân'],
    ['Loại hình', insurance ? 'Khám BHYT' : 'Khám dịch vụ'],
    ...(fee > 0 ? [[insurance ? 'Phí giữ chỗ' : 'Phí khám', `${money(fee)}${a.payment_status === 'paid' ? ' (đã thanh toán)' : ''}`]] : [])
  ];
  const notes = [
    paymentNote,
    // Khám BHYT: quầy tiếp nhận trước, lễ tân xác minh thẻ rồi cấp số khám + phòng
    atDesk ? 'Đến quầy tiếp nhận BHYT trước giờ hẹn 15–30 phút, mang theo thẻ BHYT (hoặc CCCD gắn chip).' : null,
    atDesk ? `Khi màn hình gọi đến số tiếp nhận${deskNo ? ` ${deskNo}` : ''} của bạn, đưa mã QR (hoặc đọc mã lịch hẹn) cho lễ tân để đối chiếu và xác minh thẻ BHYT. Xác minh xong, lễ tân cấp số khám và phòng khám.` : null,
    // Khám dịch vụ đã thanh toán: đến thẳng phòng khám
    !atDesk && examNo ? `Đến thẳng phòng khám${a.room ? ` ${a.room}` : ''} trước giờ hẹn 10–15 phút và chờ gọi số ${examNo} – không cần qua quầy tiếp nhận.` : null,
    !atDesk && examNo ? 'Nếu vắng mặt khi được gọi, báo bác sĩ hoặc lễ tân để được gọi lại.' : null,
    !insurance && !examNo ? 'Số thứ tự khám, phòng khám và mã QR được cấp ngay khi bạn thanh toán xong phí khám.' : null,
    !atDesk && !examNo ? 'Vui lòng đến trước giờ hẹn 10–15 phút.' : null,
    kind === 'day' && CANCEL_MIN_HOURS > 0 ? `Nếu không thể đến, vui lòng hủy lịch trước giờ khám ít nhất ${CANCEL_MIN_HOURS} giờ để nhường chỗ cho người khác.` : null
  ].filter(Boolean);

  const text = [
    `Xin chào ${a.patient_name},`, '', lead, '',
    ...rows.map(([k, v]) => `${k}: ${v}`), '',
    ...notes.map((n) => `- ${n}`), '',
    ...(s.altUrls.length ? ['Xem lịch hẹn:', ...linksText(linkSet('/', s))] : [`Xem lịch hẹn: ${s.appUrl}`]), `Địa chỉ: ${s.address} · Hotline: ${s.hotline}`, '', 'THCT Clinic'
  ].join('\n');

  const html = `<!doctype html><html><body style="margin:0;background:#f1f5f4;font-family:Arial,Helvetica,sans-serif;color:#0f172a">
  <div style="max-width:560px;margin:0 auto;padding:24px 12px">
    <div style="background:#108578;color:#fff;border-radius:14px 14px 0 0;padding:18px 22px">
      <div style="font-size:20px;font-weight:bold">THCT Clinic</div>
      <div style="font-size:14px;opacity:.9">${booked ? 'Đặt lịch thành công' : kind === 'soon' ? 'Sắp đến giờ khám' : 'Nhắc lịch khám'}</div>
    </div>
    <div style="background:#fff;border-radius:0 0 14px 14px;padding:22px;border:1px solid #e2e8f0;border-top:none">
      <p style="margin:0 0 6px">Xin chào <b>${esc(a.patient_name)}</b>,</p>
      <p style="margin:0 0 16px">${esc(lead)}</p>
      ${examNo || deskNo ? `<div style="text-align:center;margin:0 0 16px;padding:14px;border:2px solid #108578;border-radius:12px;background:#f0fdfa">
        <div style="font-size:12px;letter-spacing:1px;color:#0f766e;font-weight:bold">${deskNo ? 'SỐ TIẾP NHẬN BHYT' : 'SỐ THỨ TỰ KHÁM'}</div>
        <div style="font-size:44px;font-weight:bold;color:#0f766e;line-height:1.15">${deskNo || examNo}</div>
        <div style="font-size:14px;color:#334155">${deskNo ? 'Chờ gọi số tại quầy tiếp nhận' : esc(a.room ? `Phòng khám ${a.room}` : '')}</div>
      </div>` : ''}
      <table style="width:100%;border-collapse:collapse;font-size:14px">
        ${rows.map(([k, v]) => `<tr><td style="padding:8px 0;color:#64748b;width:120px;border-bottom:1px solid #eef2f4">${esc(k)}</td><td style="padding:8px 0;border-bottom:1px solid #eef2f4;${k === 'Mã lịch hẹn' ? 'color:#dc2626;font-weight:bold' : ''}">${esc(v)}</td></tr>`).join('')}
      </table>
      <ul style="margin:16px 0;padding-left:18px;font-size:14px;line-height:1.55;color:#334155">${notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>
      ${a.qr_cid ? `<div style="text-align:center;margin:0 0 18px"><img src="cid:${a.qr_cid}" width="180" height="180" alt="Mã QR check-in" style="border:1px solid #e2e8f0;border-radius:10px;padding:6px"><div style="font-size:13px;color:#64748b;margin-top:4px">Mã lịch hẹn: <b style="color:#dc2626">${esc(a.booking_code || a.id)}</b></div></div>` : ''}
      <a href="${esc(s.appUrl)}" style="display:inline-block;background:#108578;color:#fff;text-decoration:none;padding:10px 18px;border-radius:9px;font-weight:bold">Xem lịch hẹn của tôi</a>
      ${s.altUrls.length ? linksHtml(linkSet('/', s)) : ''}
      <p style="margin:18px 0 0;font-size:12.5px;color:#64748b">${esc(s.address)} · Hotline ${esc(s.hotline)}<br>Email này được gửi tự động, vui lòng không trả lời.</p>
    </div>
  </div></body></html>`;
  return { subject, text, html, ...(a.qr_cid ? { attachments: [{ filename: 'qr-check-in.png', content: a.qr_png, contentType: 'image/png', cid: a.qr_cid }] } : {}) };
};

/** Link in the follow-up mails: opens "Hồ sơ y tế" on the old visit, where "Đặt lịch tái khám" is */
const followupLink = (recordId, s) => `${s.appUrl}/?page=medical-records&record=${encodeURIComponent(recordId)}`;

/**
 * Follow-up (tái khám) e-mail.
 *   kind 'scheduled' – sent right after the doctor sets the follow-up date
 *   kind 'remind'    – sent REMINDER_FOLLOWUP_DAYS days before the date when the patient has not booked yet
 */
const followupMail = (f, s = settings(), kind = 'remind') => {
  const department = String(f.department_name || '').replace(/^Khoa\s+/, '');
  const link = followupLink(f.id, s);
  const links = linkSet(`/?page=medical-records&record=${encodeURIComponent(f.id)}`, s);
  const visit = f.visit_ymd ? ` ngày ${dmy(f.visit_ymd)}` : '';
  const subject = kind === 'scheduled'
    ? `[THCT Clinic] Bác sĩ hẹn bạn tái khám ngày ${dmy(f.ymd)}`
    : `[THCT Clinic] Nhắc tái khám ngày ${dmy(f.ymd)}`;
  const lead = kind === 'scheduled'
    ? `${f.doctor_name} đã hẹn bạn tái khám ${department ? `chuyên khoa ${department} ` : ''}vào ${weekday(f.ymd)}, ${dmy(f.ymd)}.`
    : `${f.doctor_name} hẹn bạn tái khám ${department ? `chuyên khoa ${department} ` : ''}vào ${weekday(f.ymd)}, ${dmy(f.ymd)}. Bạn chưa đặt lịch cho lần tái khám này.`;
  const steps = [
    'Bấm nút bên dưới và đăng nhập (nếu được hỏi).',
    `Trong mục "Hồ sơ y tế", tìm lần khám${visit} rồi bấm "Đặt lịch tái khám".`,
    'Chọn hình thức khám (BHYT hoặc dịch vụ). Chuyên khoa và bác sĩ đã được chọn sẵn, bạn vẫn có thể đổi.'
  ];
  const text = [
    `Xin chào ${f.patient_name},`, '', lead,
    f.diagnosis ? `Chẩn đoán lần trước: ${f.diagnosis}` : '', '',
    ...steps.map((t, i) => `${i + 1}. ${t}`), '',
    'Đặt lịch tái khám:', ...linksText(links),
    `Hotline: ${s.hotline}`, '', 'THCT Clinic'
  ].filter((l) => l !== null).join('\n');
  const html = `<!doctype html><html><body style="margin:0;background:#f1f5f4;font-family:Arial,Helvetica,sans-serif;color:#0f172a">
  <div style="max-width:560px;margin:0 auto;padding:24px 12px">
    <div style="background:#108578;color:#fff;border-radius:14px 14px 0 0;padding:18px 22px">
      <div style="font-size:20px;font-weight:bold">THCT Clinic</div><div style="font-size:14px;opacity:.9">${kind === 'scheduled' ? 'Lịch hẹn tái khám' : 'Nhắc tái khám'}</div>
    </div>
    <div style="background:#fff;border-radius:0 0 14px 14px;padding:22px;border:1px solid #e2e8f0;border-top:none">
      <p style="margin:0 0 6px">Xin chào <b>${esc(f.patient_name)}</b>,</p>
      <p style="margin:0 0 12px">${esc(lead)}</p>
      ${f.diagnosis ? `<p style="margin:0 0 14px;color:#475569;font-size:14px">Chẩn đoán lần trước: ${esc(f.diagnosis)}</p>` : ''}
      <ol style="margin:0 0 18px;padding-left:20px;font-size:14px;line-height:1.6;color:#334155">${steps.map((t) => `<li>${esc(t)}</li>`).join('')}</ol>
      <a href="${esc(link)}" style="display:inline-block;background:#f97316;color:#fff;text-decoration:none;padding:11px 20px;border-radius:9px;font-weight:bold">Xem hồ sơ &amp; đặt lịch tái khám</a>
      ${linksHtml(links)}
      <p style="margin:16px 0 0;font-size:12.5px;color:#64748b">Hotline ${esc(s.hotline)} · Email này được gửi tự động, vui lòng không trả lời.</p>
    </div>
  </div></body></html>`;
  return { subject, text, html };
};

const APPT_SELECT = `
  SELECT a.id, a.booking_code, a.time_slot, DATE_FORMAT(a.appointment_date, '%Y-%m-%d') AS ymd, a.created_at,
         a.status, a.queue_number, a.reception_number,
         a.exam_type, a.consultation_fee, a.payment_status, a.payment_method, a.qr_code_token,
         GREATEST(TIMESTAMPDIFF(MINUTE, NOW(), a.hold_expires_at), 0) AS hold_minutes_left,
         u.fullname AS patient_name, u.email,
         du.fullname AS doctor_name, d.room, dep.name AS department_name
  FROM appointments a
  JOIN users u ON u.id = a.patient_id
  JOIN doctors d ON d.id = a.doctor_id
  JOIN users du ON du.id = d.user_id
  JOIN departments dep ON dep.id = d.department_id`;
// A transfer booking still waiting for its money is either paid or auto-cancelled within the hold
const CONFIRMED = "a.status = 'booked' AND NOT (a.payment_method = 'bank_transfer' AND a.payment_status <> 'paid')";

/** Send one mail after claiming the row; a failed send releases the claim so the next run retries */
const claimAndSend = async (table, column, id, to, message) => {
  const [claim] = await pool.execute(`UPDATE ${table} SET ${column} = NOW() WHERE id = ? AND ${column} IS NULL`, [id]);
  if (!claim.affectedRows) return null;
  try {
    const result = await mail.sendMail({ to, ...message });
    return result.mode;
  } catch (error) {
    await pool.execute(`UPDATE ${table} SET ${column} = NULL WHERE id = ?`, [id]).catch(() => undefined);
    console.error(`Reminder mail to ${to} failed:`, error.message);
    return 'failed';
  }
};

const tally = () => ({ day: 0, soon: 0, followup: 0, failed: 0, mode: mail.isConfigured() ? 'email' : 'demo' });

/** One pass of all reminders. now is injectable for tests. Returns how many were sent. */
const runReminders = async (now = new Date(), { ignoreQuietHours = false } = {}) => {
  const s = settings();
  const out = tally();
  const hour = now.getHours();
  const daytime = ignoreQuietHours || (hour >= s.fromHour && hour < s.untilHour);
  const today = localYmd(now);
  const tomorrow = localYmd(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
  const count = (mode, key) => { if (mode === 'failed') out.failed += 1; else if (mode) out[key] += 1; };

  // 1) the day before
  if (daytime) {
    const [rows] = await pool.execute(
      `${APPT_SELECT} WHERE ${CONFIRMED} AND ${REAL_EMAIL} AND a.appointment_date = ? AND a.reminder_day_sent_at IS NULL
         AND a.created_at < ?`,
      [tomorrow, new Date(now.getTime() - 3600000)] // booked in the last hour: they know already
    );
    for (const a of rows) {
      // eslint-disable-next-line no-await-in-loop
      count(await claimAndSend('appointments', 'reminder_day_sent_at', a.id, a.email, appointmentMail(a, 'day', s)), 'day');
    }
  }

  // 2) a few hours before the slot
  if (s.hoursBefore > 0) {
    const [rows] = await pool.execute(
      `${APPT_SELECT} WHERE ${CONFIRMED} AND ${REAL_EMAIL} AND a.appointment_date = ? AND a.reminder_soon_sent_at IS NULL`,
      [today]
    );
    for (const a of rows) {
      const start = slotStart(a.ymd, a.time_slot).getTime();
      const ahead = start - now.getTime();
      const bookedInsideWindow = new Date(a.created_at).getTime() > start - s.hoursBefore * 3600000;
      if (ahead > 0 && ahead <= s.hoursBefore * 3600000 && !bookedInsideWindow) {
        // eslint-disable-next-line no-await-in-loop
        count(await claimAndSend('appointments', 'reminder_soon_sent_at', a.id, a.email, appointmentMail(a, 'soon', s)), 'soon');
      }
    }
  }

  // 3) follow-up visit coming and not booked yet
  if (daytime && s.followupDays >= 0) {
    const until = localYmd(new Date(now.getFullYear(), now.getMonth(), now.getDate() + s.followupDays));
    const [rows] = await pool.execute(
      `SELECT mr.id, mr.diagnosis, DATE_FORMAT(mr.reexamination_date, '%Y-%m-%d') AS ymd, DATE_FORMAT(a.appointment_date, '%Y-%m-%d') AS visit_ymd,
              u.fullname AS patient_name, u.email, du.fullname AS doctor_name, dep.name AS department_name
       FROM medical_records mr
       JOIN appointments a ON a.id = mr.appointment_id
       JOIN users u ON u.id = a.patient_id
       JOIN doctors d ON d.id = a.doctor_id
       JOIN users du ON du.id = d.user_id
       JOIN departments dep ON dep.id = d.department_id
       WHERE mr.reexamination_date BETWEEN ? AND ? AND mr.followup_reminded_at IS NULL AND ${REAL_EMAIL}
         AND NOT EXISTS (
           SELECT 1 FROM appointments b
           WHERE b.patient_id = a.patient_id AND b.id <> a.id AND b.created_at >= mr.created_at
             AND b.status IN ('booked', 'checked_in', 'completed') AND b.appointment_date >= ?
         )`,
      [today, until, today]
    );
    for (const f of rows) {
      // eslint-disable-next-line no-await-in-loop
      count(await claimAndSend('medical_records', 'followup_reminded_at', f.id, f.email, followupMail(f, s, 'remind')), 'followup');
    }
  }

  const sent = out.day + out.soon + out.followup;
  if (sent || out.failed) {
    await pool.execute(
      `INSERT INTO audit_logs (user_id, event_type, event_details, ip_address, user_agent)
       VALUES (NULL, 'email_reminders_sent', ?, 'system', 'reminder-job')`,
      [JSON.stringify(out)]
    ).catch(() => undefined);
  }
  return out;
};

/** What the admin panel shows: mail mode and how many reminders went out / are waiting */
const status = async (now = new Date()) => {
  const today = localYmd(now);
  const tomorrow = localYmd(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
  const [[r]] = await pool.execute(
    `SELECT
       (SELECT COUNT(*) FROM appointments WHERE DATE(reminder_day_sent_at) = ?) AS day_sent_today,
       (SELECT COUNT(*) FROM appointments WHERE DATE(reminder_soon_sent_at) = ?) AS soon_sent_today,
       (SELECT COUNT(*) FROM medical_records WHERE DATE(followup_reminded_at) = ?) AS followup_sent_today,
       (SELECT COUNT(*) FROM appointments a JOIN users u ON u.id = a.patient_id
          WHERE ${CONFIRMED} AND ${REAL_EMAIL} AND a.appointment_date = ? AND a.reminder_day_sent_at IS NULL) AS day_waiting,
       (SELECT COUNT(*) FROM appointments a JOIN users u ON u.id = a.patient_id
          WHERE ${CONFIRMED} AND NOT (${REAL_EMAIL}) AND a.appointment_date IN (?, ?)) AS no_email`,
    [today, today, today, tomorrow, today, tomorrow]
  );
  const s = settings();
  return {
    mode: mail.isConfigured() ? 'email' : 'demo',
    hours_before: s.hoursBefore,
    followup_days: s.followupDays,
    send_window: `${s.fromHour}:00–${s.untilHour}:00`,
    sent_today: { day: Number(r.day_sent_today), soon: Number(r.soon_sent_today), followup: Number(r.followup_sent_today) },
    waiting_tomorrow: Number(r.day_waiting),
    without_email: Number(r.no_email)
  };
};

/**
 * Right after the doctor sets (or changes) the follow-up date: tell the patient by e-mail with the link
 * to their medical record, where "Đặt lịch tái khám" is. Sent once per date (followup_notified_at).
 * Never throws: a mail problem must not break saving the medical record.
 */
const notifyFollowupScheduled = async (recordId) => {
  try {
    const s = settings();
    const [[f]] = await pool.execute(
      `SELECT mr.id, mr.diagnosis, DATE_FORMAT(mr.reexamination_date, '%Y-%m-%d') AS ymd,
              DATE_FORMAT(a.appointment_date, '%Y-%m-%d') AS visit_ymd,
              u.fullname AS patient_name, u.email, du.fullname AS doctor_name, dep.name AS department_name
       FROM medical_records mr
       JOIN appointments a ON a.id = mr.appointment_id
       JOIN users u ON u.id = a.patient_id
       JOIN doctors d ON d.id = a.doctor_id
       JOIN users du ON du.id = d.user_id
       JOIN departments dep ON dep.id = d.department_id
       WHERE mr.id = ? AND mr.reexamination_date IS NOT NULL AND mr.reexamination_date >= CURDATE() AND ${REAL_EMAIL}`,
      [recordId]
    );
    if (!f) return null;
    return await claimAndSend('medical_records', 'followup_notified_at', f.id, f.email, followupMail(f, s, 'scheduled'));
  } catch (error) {
    console.error('Follow-up notification failed:', error.message);
    return 'failed';
  }
};

// No confirmation e-mail right after booking: the booking shows up at once for the receptionist,
// the doctor and the admin (notification bell + appointment lists).

/**
 * When a queue number is issued (service: paid; BHYT: booked; or a new number after a schedule change):
 * e-mail the number, the room (service) and the QR code. Never throws: a mail problem must not break anything.
 */
const sendTicketMail = async (appointmentId) => {
  try {
    const [[a]] = await pool.execute(
      `${APPT_SELECT} WHERE a.id = ? AND a.status IN ('booked', 'checked_in') AND ${REAL_EMAIL}`,
      [appointmentId]
    );
    if (!a || !(a.queue_number || a.reception_number)) return null;
    try {
      const QRCode = require('qrcode');
      a.qr_png = await QRCode.toBuffer(String(a.qr_code_token), { width: 360, margin: 1 });
      a.qr_cid = `qr-${a.id}@thct`;
    } catch (qrError) {
      console.error('Ticket mail without QR image:', qrError.message);
    }
    const result = await mail.sendMail({ to: a.email, ...appointmentMail(a, 'ticket') });
    return result.mode;
  } catch (error) {
    console.error('Ticket mail failed:', error.message);
    return 'failed';
  }
};

module.exports = { runReminders, status, appointmentMail, followupMail, notifyFollowupScheduled, sendTicketMail, settings };
