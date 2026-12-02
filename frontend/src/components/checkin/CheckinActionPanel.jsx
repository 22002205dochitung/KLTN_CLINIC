import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { API_BASE } from '../../config/api';
import Icon from '../common/Icon';
import ModalBrand from '../common/ModalBrand';

const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('auth_token')}` } });
const dmy = (ymd) => (ymd ? String(ymd).slice(0, 10).split('-').reverse().join('/') : '');
const todayYmd = () => {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
const CARD_RE = /^[A-Z]{2}[1-5]\d{12}$/;
/** Live check of the typed BHYT card: { ok, text } */
const checkCard = (card, expiry, visitYmd) => {
  if (!card) return { ok: false, tone: 'idle', text: 'Nhập 15 ký tự trên thẻ BHYT (VD: DN4797915396725).' };
  if (card.length < 15) return { ok: false, tone: 'idle', text: `Mới nhập ${card.length}/15 ký tự.` };
  if (!/^[A-Z]{2}/.test(card)) return { ok: false, tone: 'err', text: 'Hai ký tự đầu phải là chữ cái (mã đối tượng, VD: DN).' };
  if (!/^[A-Z]{2}[1-5]/.test(card)) return { ok: false, tone: 'err', text: 'Ký tự thứ 3 là mức hưởng, phải là số từ 1 đến 5.' };
  if (!CARD_RE.test(card)) return { ok: false, tone: 'err', text: '12 ký tự cuối phải là chữ số.' };
  if (!expiry) return { ok: false, tone: 'idle', text: 'Đủ 15 ký tự, đúng định dạng. Nhập thêm hạn thẻ.' };
  if (visitYmd && expiry < visitYmd) return { ok: false, tone: 'err', text: 'Thẻ hết hạn trước ngày khám.' };
  return { ok: true, tone: 'ok', text: `Đủ 15 ký tự, đúng định dạng · mức hưởng ${card[2]} · hạn thẻ còn hiệu lực.` };
};
const errText = (err, fallback) => err.response?.data?.error?.message || fallback;

/**
 * Check-in could not go straight through; the receptionist decides here.
 *  - INSURANCE_NOT_VERIFIED (đặc tả 3.2.2.8): đối chiếu thẻ BHYT + giấy tờ tùy thân,
 *    sửa số thẻ nhập sai, "Xác nhận hợp lệ" (rồi check-in luôn) hoặc "Không hợp lệ" + lý do.
 *  - LATE_EXPIRED (đặc tả 3.2.2.23): đến trễ quá ngưỡng -> "Đổi sang khung giờ trống khác" hoặc "Hủy lịch".
 * Props: issue = { code, message, details, token }, onCheckIn(token), onClose(message?)
 */
const CheckinActionPanel = ({ issue, onCheckIn, onClose }) => {
  const a = issue.details || {};
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  // BHYT
  const [card, setCard] = useState(a.insurance_number || '');
  const [expiry, setExpiry] = useState(a.insurance_expiry || '');
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');

  // Đến trễ
  const [date, setDate] = useState(todayYmd());
  const [slots, setSlots] = useState(null);
  const [slot, setSlot] = useState('');

  const late = issue.code === 'LATE_EXPIRED';
  const cardCheck = checkCard(card, expiry, String(a.appointment_date || '').slice(0, 10));

  useEffect(() => {
    if (!late || !a.doctor_id) return undefined;
    let off = false;
    setSlots(null);
    setSlot('');
    axios.get(`${API_BASE}/appointments/slots`, { params: { doctorId: a.doctor_id, date } })
      .then((res) => {
        if (off) return;
        // only slots that have not started yet (test mode CLINIC_OPEN_24H keeps today's past slots bookable)
        const now = new Date();
        const nowMin = now.getHours() * 60 + now.getMinutes();
        const startMin = (s) => Number(s.time_slot.slice(0, 2)) * 60 + Number(s.time_slot.slice(3, 5));
        setSlots((res.data?.slots || []).filter((s) => s.available && !s.past && (date !== todayYmd() || startMin(s) > nowMin)));
      })
      .catch(() => { if (!off) setSlots([]); });
    return () => { off = true; };
  }, [late, a.doctor_id, date]);

  const verify = async (result) => {
    setBusy(true);
    setMsg('');
    try {
      const body = { result };
      if (card !== (a.insurance_number || '') || expiry !== (a.insurance_expiry || '')) {
        body.insuranceNumber = card;
        body.insuranceExpiry = expiry;
      }
      if (result === 'invalid') body.reason = reason;
      const res = await axios.put(`${API_BASE}/appointments/${a.id}/insurance-verify`, body, auth());
      if (result === 'valid') await onCheckIn(issue.token);
      else onClose(res.data.message);
    } catch (err) {
      setMsg(errText(err, 'Không lưu được kết quả xác minh BHYT'));
    } finally {
      setBusy(false);
    }
  };

  const lateAction = async (action) => {
    if (action === 'cancel' && !window.confirm(`Hủy lịch hẹn ${a.booking_code || ''} của ${a.patient_name}?`)) return;
    setBusy(true);
    setMsg('');
    try {
      const body = action === 'cancel' ? { action } : { action, appointmentDate: date, timeSlot: slot };
      const res = await axios.post(`${API_BASE}/appointments/${a.id}/late`, body, auth());
      // Moved to a later slot today -> no longer late, check in now
      if (action === 'reschedule' && date === todayYmd()) await onCheckIn(issue.token);
      else onClose(res.data.message);
    } catch (err) {
      setMsg(errText(err, 'Không xử lý được lịch hẹn'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="ck-action" role="dialog" aria-modal="true" aria-labelledby="ck-action-title">
      <div className="ck-action-box">
        <ModalBrand />
        <h2 id="ck-action-title">
          <Icon name={late ? 'clock' : 'idCard'} size="1em" className="ic-inline" />
          {late ? ' Bệnh nhân đến trễ' : ' Xác minh thông tin BHYT'}
        </h2>
        <p className="ck-action-reason">{issue.message}</p>

        <dl className="ck-action-info">
          <div><dt>Bệnh nhân</dt><dd><b>{a.patient_name}</b>{a.date_of_birth ? ` · sinh ${dmy(a.date_of_birth)}` : ''}</dd></div>
          {a.citizen_id && <div><dt>CCCD</dt><dd>{a.citizen_id}</dd></div>}
          <div><dt>Lịch hẹn</dt><dd>{a.booking_code} · {String(a.time_slot || '').slice(0, 5)} {dmy(a.appointment_date)}</dd></div>
          <div><dt>Bác sĩ</dt><dd>{a.doctor_name} · {String(a.department_name || '').replace(/^Khoa\s+/, '')}</dd></div>
        </dl>

        {!late && (
          <>
            {!a.insurance_number && (
              <p className="ck-action-hint is-info">Bệnh nhân chưa nhập số thẻ BHYT khi đặt lịch – hãy nhập từ thẻ BHYT của bệnh nhân.</p>
            )}
            <div className="ck-action-fields">
              <label>Số thẻ BHYT
                <input value={card} onChange={(e) => setCard(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 15))} />
              </label>
              <label>Hạn thẻ
                <input type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} />
              </label>
            </div>
            <p className={`ck-card-check is-${cardCheck.tone}`} role="status">
              {cardCheck.ok ? '✓ ' : cardCheck.tone === 'err' ? '✕ ' : ''}{cardCheck.text}
            </p>
            <p className="ck-action-hint">Đối chiếu họ tên, ngày sinh, số thẻ và hạn thẻ với thẻ BHYT và giấy tờ tùy thân. Số thẻ nhập sai thì sửa trực tiếp ở trên.</p>
            {rejecting ? (
              <div className="ck-action-reject">
                <label>Lý do không hợp lệ
                  <input value={reason} autoFocus placeholder="VD: thẻ hết hạn, thông tin không khớp giấy tờ" onChange={(e) => setReason(e.target.value)} />
                </label>
                <div className="ck-action-btns">
                  <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => setRejecting(false)}>Quay lại</button>
                  <button type="button" className="btn btn-danger" disabled={busy || reason.trim().length < 3} onClick={() => verify('invalid')}>Lưu: không hợp lệ</button>
                </div>
              </div>
            ) : (
              <div className="ck-action-btns">
                <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => onClose()}>Đóng</button>
                <button type="button" className="btn btn-danger" disabled={busy} onClick={() => setRejecting(true)}>Không hợp lệ</button>
                <button type="button" className="btn btn-primary" disabled={busy || !cardCheck.ok} onClick={() => verify('valid')}>
                  <Icon name="checkCircle" size="1em" className="ic-inline" /> Xác nhận hợp lệ &amp; check-in
                </button>
              </div>
            )}
          </>
        )}

        {late && (
          <>
            <div className="ck-action-fields">
              <label>Đổi sang ngày
                <input type="date" value={date} min={todayYmd()} onChange={(e) => setDate(e.target.value)} />
              </label>
            </div>
            <div className="ck-action-slots">
              {slots === null && <span className="ck-action-hint">Đang tải khung giờ trống…</span>}
              {slots && slots.length === 0 && <span className="ck-action-hint">Bác sĩ không còn khung giờ trống ngày này – chọn ngày khác.</span>}
              {slots && slots.map((s) => (
                <button type="button" key={s.time_slot} className={`ck-slot ${slot === s.time_slot ? 'is-on' : ''}`} onClick={() => setSlot(s.time_slot)}>
                  {s.time_slot.slice(0, 5)}
                </button>
              ))}
            </div>
            <div className="ck-action-btns">
              <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => onClose()}>Đóng</button>
              <button type="button" className="btn btn-danger" disabled={busy} onClick={() => lateAction('cancel')}>Hủy lịch</button>
              <button type="button" className="btn btn-primary" disabled={busy || !slot} onClick={() => lateAction('reschedule')}>
                <Icon name="calendar" size="1em" className="ic-inline" /> {date === todayYmd() ? 'Đổi giờ & check-in' : 'Đổi sang khung giờ này'}
              </button>
            </div>
          </>
        )}
        {msg && <p className="ck-action-err">{msg}</p>}
      </div>
    </div>
  );
};

export default CheckinActionPanel;
