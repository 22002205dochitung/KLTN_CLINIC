import React, { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { API_BASE } from '../../config/api';
import { useAuth } from '../../contexts/AuthContext';
import MonkeyMascot, { MonkeySvg } from './MonkeyMascot';
import DoctorAvatar from '../common/DoctorAvatar';
import BankTransferQR from '../payment/BankTransferQR';
import QueueTicket from '../appointments/QueueTicket';
import { gatewayStatus, submitToSepay } from '../payment/SepayGateway';
import QRCode from 'qrcode';
import HoldCountdown from '../appointments/HoldCountdown';
import { bookingCodeOf } from '../appointments/bookingCode';
import CancelBookingButton from '../appointments/CancelBookingButton';
import './AIBookingAssistant.css';

import Icon from '../common/Icon';
const STORE_KEY = 'ai_booking_chat_v1';
const INSURANCE_REGEX = /^[A-Z]{2}[1-5]\d{12}$/;
const HIDDEN_PAGES = ['queue-board', 'desk-board'];
const STAFF = ['doctor', 'receptionist', 'admin'];
const EDITABLE = [
  ['departmentId', 'Chuyên khoa'], ['examType', 'BHYT / dịch vụ'], ['date', 'Ngày'],
  ['timeSlot', 'Giờ'], ['doctorId', 'Bác sĩ']
];

const money = (n) => `${Number(n || 0).toLocaleString('vi-VN')}đ`;
// '2026-11-28' or a timestamp like '2026-11-27T17:00:00.000Z' (= 28/11 in Vietnam) -> '28/11/2026'
const dmy = (value) => {
  const v = String(value || '');
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v.split('-').reverse().join('/');
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? v : d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
};
let idSeq = 0;
const newId = () => `${Date.now()}-${idSeq++}`;

const load = () => {
  try { return JSON.parse(sessionStorage.getItem(STORE_KEY)) || null; } catch (e) { return null; }
};
const save = (value) => {
  try { sessionStorage.setItem(STORE_KEY, JSON.stringify(value)); } catch (e) { /* private mode: keep in memory */ }
};

/* ---------------------------------------------------------------- step widgets */

const Chips = ({ options, onPick, render }) => (
  <div className="aib-chips">
    {options.map((o) => (
      <button type="button" key={o.value} className={`aib-chip ${o.suggested ? 'is-suggested' : ''}`} onClick={() => onPick(o)}>
        {render ? render(o) : o.label}
      </button>
    ))}
  </div>
);

const Cards = ({ options, onPick }) => (
  <div className="aib-cards">
    {options.map((o) => (
      <button type="button" key={o.value} className="aib-card" onClick={() => onPick(o)}>
        <strong>{o.icon && <Icon name={o.icon} size="1.05em" className="ic-inline" />} {o.label}</strong>
        {o.desc && <span>{o.desc}</span>}
      </button>
    ))}
  </div>
);

const DoctorList = ({ options, onPick }) => (
  <div className="aib-doctors">
    {options.map((d) => (
      <button type="button" key={d.value} className="aib-doctor" onClick={() => onPick(d)}>
        <DoctorAvatar as="span" className="aib-doctor-avatar" doctorId={d.value} version={d.photoVersion} name={d.label}
          fallback={<Icon name="stethoscope" size="1em" className="ic-inline" />} />
        <span className="aib-doctor-info">
          <strong>{d.label}</strong>
          <small>
            {[d.degree, d.experience ? `${d.experience} năm KN` : null, d.room ? `Phòng ${d.room}` : null].filter(Boolean).join(' · ')}
          </small>
          {d.expertise && <small className="aib-muted">{d.expertise}</small>}
        </span>
        <span className="aib-doctor-side">
          {d.rating != null && <span className="aib-rating">★ {Number(d.rating).toFixed(1)}</span>}
          {d.remaining != null && <span className="aib-free">còn {d.remaining} chỗ</span>}
        </span>
      </button>
    ))}
  </div>
);

const ConfirmCard = ({ summary, user, onBooked, onEdit }) => {
  // a logged-in patient books for themselves: name + phone come from the account, nothing to type.
  // Staff (lễ tân/admin) book on behalf of a patient, so they type the patient's details.
  const self = user && user.role === 'patient' ? user : null;
  const selfName = self ? String(self.fullName || self.fullname || self.full_name || '').trim() : '';
  const selfPhone = self ? String(self.phone || '').trim() : '';
  const hasSelf = Boolean(selfName && /^0\d{9}$/.test(selfPhone));
  const staff = Boolean(user && STAFF.includes(user.role));
  const [form, setForm] = useState({
    fullName: selfName,
    phone: selfPhone,
    insuranceNumber: '',
    insuranceExpiry: '',
    symptoms: summary.symptoms || ''
  });
  const forOther = false; // each person examined has an own account (parents register their children)
  const [birthDate, setBirthDate] = useState('');
  const [editSelf, setEditSelf] = useState(false); // "Sửa" on the account details
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const insurance = summary.examType === 'insurance';
  const askPerson = !hasSelf || forOther;

  // BHYT: no card in the account yet -> reuse the card of the patient's latest BHYT visit
  useEffect(() => {
    if (!hasSelf || !insurance) return undefined;
    let alive = true;
    const token = localStorage.getItem('auth_token');
    axios.get(`${API_BASE}/appointments/my-appointments`, { headers: { Authorization: `Bearer ${token}` } })
      .then((res) => {
        const a = res.data.appointments || {};
        const card = [...(a.upcoming || []), ...(a.past || [])]
          .filter((x) => x.insurance_number && INSURANCE_REGEX.test(x.insurance_number) && x.insurance_expiry && x.insurance_expiry >= summary.date)
          .sort((x, y) => String(y.insurance_expiry).localeCompare(String(x.insurance_expiry)))[0];
        if (alive && card) setForm((f) => (f.insuranceNumber ? f : { ...f, insuranceNumber: card.insurance_number, insuranceExpiry: card.insurance_expiry }));
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [hasSelf, insurance, summary.date]);
  const cardKnown = Boolean(insurance && INSURANCE_REGEX.test(form.insuranceNumber) && form.insuranceExpiry);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const fee = summary.fee != null ? Number(summary.fee) : null;

  // The logged-in patient's own record fills the card in; "Sửa" changes it and saves it to the account
  const [profile, setProfile] = useState(null); // null = loading
  useEffect(() => {
    if (!self) return undefined;
    let alive = true;
    axios.get(`${API_BASE}/users/profile`, { headers: { Authorization: `Bearer ${localStorage.getItem('auth_token')}` } })
      .then((res) => {
        if (!alive) return;
        const p = res.data?.user || {};
        const dob = p.dateOfBirth ? String(p.dateOfBirth).slice(0, 10) : '';
        setProfile({ fullName: p.fullName || selfName, phone: p.phone || selfPhone, dateOfBirth: dob, insuranceNumber: p.insuranceNumber || '', insuranceExpiry: p.insuranceExpiry || '' });
        setForm((cur) => ({
          ...cur,
          fullName: p.fullName || cur.fullName,
          phone: p.phone || cur.phone,
          insuranceNumber: p.insuranceNumber || cur.insuranceNumber,
          insuranceExpiry: p.insuranceExpiry || cur.insuranceExpiry
        }));
        if (dob) setBirthDate(dob);
      })
      .catch(() => { if (alive) setProfile({ fullName: selfName, phone: selfPhone, dateOfBirth: '', insuranceNumber: '', insuranceExpiry: '' }); });
    return () => { alive = false; };
  }, [self, selfName, selfPhone]);
  const missingBirth = Boolean(self && profile && !profile.dateOfBirth);
  const selfFields = Boolean(hasSelf && (editSelf || missingBirth));
  const askBirth = Boolean(staff || (self && (editSelf || missingBirth)));
  // khám dịch vụ: phí khám; khám BHYT: phí giữ chỗ (0 / null = nothing to pay online)
  const amount = fee;
  const online = summary.paymentMethod === 'bank_transfer' && !(insurance && !(fee > 0));

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (forOther && (form.fullName === selfName || form.phone === selfPhone)) {
      return setError('Nhập họ tên và số điện thoại của người đi khám');
    }
    if (!form.fullName.trim()) return setError('Vui lòng nhập họ tên');
    if (askBirth && !birthDate) return setError(staff ? 'Vui lòng nhập ngày sinh của bệnh nhân' : 'Vui lòng nhập ngày sinh của bạn (chỉ cần nhập một lần)');
    if (!/^0\d{9}$/.test(form.phone.trim())) return setError('Số điện thoại gồm 10 chữ số, bắt đầu bằng 0');
    // the card is optional online (the receptionist enters it at the desk); when typed it must be right
    if (insurance && form.insuranceNumber) {
      if (!INSURANCE_REGEX.test(form.insuranceNumber)) return setError('Số thẻ BHYT gồm 15 ký tự (VD: DN4797915396725)');
      if (!form.insuranceExpiry) return setError('Vui lòng nhập hạn sử dụng thẻ BHYT');
      if (form.insuranceExpiry < summary.date) return setError('Thẻ BHYT hết hạn trước ngày khám – chọn khám dịch vụ hoặc gia hạn thẻ');
    }
    setBusy(true);
    try {
      const token = localStorage.getItem('auth_token');
      // a logged-in patient: what they changed here is saved to their account (họ tên, SĐT, ngày sinh, thẻ BHYT)
      if (hasSelf && profile) {
        const changes = {};
        if (form.fullName.trim() !== profile.fullName) changes.fullName = form.fullName.trim();
        if (form.phone.trim() !== profile.phone) changes.phone = form.phone.trim();
        if (birthDate && birthDate !== profile.dateOfBirth) changes.dateOfBirth = birthDate;
        if (insurance && form.insuranceNumber && (form.insuranceNumber !== profile.insuranceNumber || form.insuranceExpiry !== profile.insuranceExpiry)) {
          changes.insuranceNumber = form.insuranceNumber;
          changes.insuranceExpiry = form.insuranceExpiry;
        }
        if (Object.keys(changes).length) {
          try {
            await axios.put(`${API_BASE}/users/profile`, changes, { headers: { Authorization: `Bearer ${token}` } });
            setProfile((p) => ({ ...p, ...changes }));
          } catch (saveErr) {
            const details = saveErr.response?.data?.error?.details;
            setBusy(false);
            return setError((details && Object.values(details)[0]) || saveErr.response?.data?.error?.message || 'Không lưu được thông tin tài khoản');
          }
        }
      }
      const res = await axios.post(`${API_BASE}/appointments/public/create`, {
        fullName: form.fullName.trim(),
        phone: form.phone.trim(),
        doctorId: summary.doctorId,
        appointmentDate: summary.date,
        timeSlot: summary.timeSlot,
        symptoms: form.symptoms.trim() || null,
        paymentMethod: 'bank_transfer', // online bookings are paid online only
        birthDate: askBirth ? birthDate : undefined,
        examType: summary.examType,
        insuranceNumber: insurance ? form.insuranceNumber : undefined,
        insuranceExpiry: insurance ? form.insuranceExpiry : undefined,
        bookingSource: 'ai' // nguồn đặt: Trợ lý AI (bảng 4.8 nguonDat)
      // with the token a patient's booking is always put on their own account, so booking for a
      // relative goes without it (the relative's phone number identifies them)
      }, token && !forOther ? { headers: { Authorization: `Bearer ${token}` } } : {});
      const appointment = res.data.appointment;
      const mustPay = appointment.payment_method === 'bank_transfer' && appointment.payment_status !== 'paid';
      // card gateway off: pay right in the chat with the VietQR box (confirmed automatically)
      const gw = mustPay ? await gatewayStatus() : { enabled: false };
      onBooked(appointment, { redirecting: mustPay && gw.enabled });
      if (!mustPay || !gw.enabled) return;
      // card gateway on: go straight to the SePay checkout page (the chat is kept and shows the result on return)
      try {
        const pay = await axios.post(`${API_BASE}/payments/sepay/checkout/${appointment.id}`);
        submitToSepay(pay.data.data);
      } catch (payErr) {
        onBooked(appointment, {
          redirecting: false,
          payError: payErr.response?.data?.error?.message || 'Không mở được SePay – bạn quét mã VietQR bên dưới để thanh toán nhé.'
        });
      }
    } catch (err) {
      setError(err.response?.data?.message || err.response?.data?.error?.message || 'Không đặt được lịch, bạn thử lại nhé.');
      setBusy(false);
    }
  };

  return (
    <form className="aib-confirm" onSubmit={submit}>
      <dl className="aib-summary">
        <dt>Chuyên khoa</dt><dd>{summary.department}</dd>
        <dt>Bác sĩ</dt>
        <dd>
          {summary.doctor}{summary.room ? ` · Phòng ${summary.room}` : ''}
          {summary.autoAssigned && <small className="aib-auto"> (hệ thống phân)</small>}
        </dd>
        <dt>Thời gian</dt><dd>{summary.timeSlot} · {summary.dateLabel}</dd>
        <dt>Hình thức</dt><dd>{insurance ? 'Khám BHYT' : 'Khám dịch vụ'}</dd>
        <dt>Thanh toán</dt>
        <dd>{online ? `Chuyển khoản ${insurance ? 'phí giữ chỗ ' : ''}(SePay / VietQR)` : 'Lễ tân làm thủ tục BHYT tại bệnh viện'}</dd>
      </dl>
      {insurance && !online ? (
        <div className="aib-fee aib-bill is-free">
          <small className="aib-bill-note">Bạn mang thẻ BHYT hoặc CCCD gắn chip đến bệnh viện, lễ tân sẽ làm thủ tục và thu bảo hiểm.</small>
        </div>
      ) : fee != null && (
        <div className="aib-fee">
          <span>{insurance ? 'Phí giữ chỗ khám BHYT' : 'Số tiền thanh toán'}</span>
          <strong>{money(fee)}</strong>
          {insurance && <small className="aib-bill-note">Thanh toán xong bạn nhận số tiếp nhận và mã QR check-in. Phần BHYT lễ tân làm thủ tục tại quầy.</small>}
        </div>
      )}
      {hasSelf && !forOther && !editSelf && (
        <div className="aib-person aib-person-full">
          <span aria-hidden="true"><Icon name="user" size="1em" className="ic-inline" /></span>
          <div>
            <b>{form.fullName}</b>
            <small>{form.phone} · tài khoản của bạn</small>
            <small>Ngày sinh: {birthDate ? dmy(birthDate) : <em>chưa có</em>}</small>
            {insurance && (
              <small>Thẻ BHYT: {cardKnown ? <>{form.insuranceNumber} · hạn {dmy(form.insuranceExpiry)}</> : <em>chưa nhập – lễ tân nhập tại quầy</em>}</small>
            )}
          </div>
          <button type="button" className="aib-link" onClick={() => setEditSelf(true)}>Sửa</button>
        </div>
      )}
      {selfFields && (
        <p className="aib-note">
          {editSelf ? 'Sửa thông tin của bạn – thay đổi được lưu vào tài khoản khi bấm xác nhận.' : 'Bổ sung thông tin còn thiếu – chỉ cần nhập một lần, lần sau hệ thống tự điền.'}
        </p>
      )}
      {staff && <p className="aib-note">Bạn đang đặt hộ bệnh nhân – nhập họ tên và số điện thoại của người đi khám.</p>}
      {(askPerson || askBirth || insurance) && (
        <div className="aib-fields">
          {hasSelf && editSelf && (
            <>
              <label>Họ và tên<input value={form.fullName} onChange={(e) => set('fullName', e.target.value)} autoComplete="name" /></label>
              <label>Số điện thoại<input value={form.phone} inputMode="numeric" onChange={(e) => set('phone', e.target.value.replace(/\D/g, '').slice(0, 10))} autoComplete="tel" /></label>
            </>
          )}
          {askPerson && (
            <>
              <label>Họ và tên người khám<input value={forOther && form.fullName === selfName ? '' : form.fullName} onChange={(e) => set('fullName', e.target.value)} autoComplete="name" /></label>
              <label>Số điện thoại<input value={forOther && form.phone === selfPhone ? '' : form.phone} inputMode="numeric" onChange={(e) => set('phone', e.target.value.replace(/\D/g, '').slice(0, 10))} autoComplete="tel" /></label>
            </>
          )}
          {askBirth && (
            <label>{staff ? 'Ngày sinh bệnh nhân' : 'Ngày sinh của bạn'}<input type="date" value={birthDate} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setBirthDate(e.target.value)} /></label>
          )}
          {insurance && (
            <>
              <label>Số thẻ BHYT (không bắt buộc)<input value={form.insuranceNumber} placeholder="15 ký tự – hoặc nhập tại quầy" onChange={(e) => set('insuranceNumber', e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 15))} /></label>
              <label>Hạn thẻ<input type="date" value={form.insuranceExpiry} onChange={(e) => set('insuranceExpiry', e.target.value)} /></label>
            </>
          )}
          {askPerson && (
            <label className="aib-wide">Triệu chứng (không bắt buộc)<input value={form.symptoms} onChange={(e) => set('symptoms', e.target.value)} /></label>
          )}
        </div>
      )}
      {hasSelf && editSelf && (
        <button type="button" className="aib-link aib-undo" onClick={() => {
          setEditSelf(false);
          if (profile) {
            setForm((cur) => ({ ...cur, fullName: profile.fullName, phone: profile.phone, insuranceNumber: profile.insuranceNumber || cur.insuranceNumber, insuranceExpiry: profile.insuranceExpiry || cur.insuranceExpiry }));
            setBirthDate(profile.dateOfBirth || '');
          }
        }}>↩ Huỷ sửa, dùng lại thông tin tài khoản</button>
      )}
      {error && <p className="aib-error" role="alert">{error}</p>}
      {editing && (
        <div className="aib-chips aib-edit">
          {EDITABLE.filter(([f]) => !(insurance && f === 'doctorId')).map(([field, label]) => (
            <button type="button" key={field} className="aib-chip" onClick={() => onEdit(field, label)}>{label}</button>
          ))}
        </div>
      )}
      {!user ? (
        <div className="aib-login">
          <p><Icon name="lock" size="1em" className="ic-inline" /> Bạn cần <b>đăng nhập</b> để đặt lịch (chưa có tài khoản thì đăng ký – cha mẹ có thể đăng ký cho con).</p>
          <div className="aib-confirm-actions">
            <button type="button" className="aib-btn-ghost" onClick={() => window.dispatchEvent(new CustomEvent('app:login', { detail: 'register' }))}>Đăng ký</button>
            <button type="button" className="aib-btn" onClick={() => window.dispatchEvent(new CustomEvent('app:login', { detail: 'login' }))}>Đăng nhập</button>
          </div>
        </div>
      ) : (
      <div className="aib-confirm-actions">
        <button type="button" className="aib-btn-ghost" onClick={() => setEditing((v) => !v)} disabled={busy}>
          {editing ? 'Giữ nguyên' : 'Đổi thông tin'}
        </button>
        <button type="submit" className="aib-btn" disabled={busy}>{busy ? (online ? 'Đang chuyển sang SePay…' : 'Đang đặt…') : online ? (amount != null ? `Xác nhận & thanh toán ${money(amount)}` : 'Xác nhận & thanh toán') : 'Xác nhận lịch'}</button>
      </div>
      )}
    </form>
  );
};

/** Small check-in QR for the chat (the full QRCodeDisplay is 300px with a duplicate details table) */
const ChatQR = ({ appointment }) => {
  const ref = useRef(null);
  useEffect(() => {
    if (ref.current && appointment.qr_code_token) {
      QRCode.toCanvas(ref.current, appointment.qr_code_token, { width: 150, margin: 1 }, () => {});
    }
  }, [appointment.qr_code_token]);
  if (!appointment.qr_code_token) return null;
  const save = () => {
    const link = document.createElement('a');
    link.download = `QR-${bookingCodeOf(appointment) || appointment.id}.png`;
    link.href = ref.current.toDataURL('image/png');
    link.click();
  };
  return (
    <div className="aib-qr">
      <canvas ref={ref} width="150" height="150" aria-label="Mã QR check-in" />
      <div>
        <b>Mã QR lịch hẹn</b>
        <small>{appointment.exam_type === 'insurance'
          ? 'Khi được gọi số tiếp nhận, đưa mã này cho lễ tân để xác minh thẻ BHYT.'
          : 'Mã đối chiếu lịch hẹn khi cần (lễ tân / bác sĩ quét).'}</small>
        <button type="button" className="aib-link" onClick={save}><Icon name="download" size="1em" className="ic-inline" /> Lưu ảnh QR</button>
      </div>
    </div>
  );
};

const ResultCard = ({ appointment, redirecting = false, payError = '', canCancel = false, onCancelled }) => {
  const [paid, setPaid] = useState(appointment.payment_status === 'paid');
  // exam number + room issued when the transfer arrives
  const [paidInfo, setPaidInfo] = useState(null);
  const online = (appointment.payment_method || appointment.paymentMethod) === 'bank_transfer';
  const insurance = appointment.exam_type === 'insurance';
  const fee = Number(appointment.consultation_fee ?? appointment.consultationFee ?? 0);
  const feePaid = fee > 0 && paid;

  if (appointment.status === 'cancelled') {
    return (
      <div className="aib-result">
        <div className="aib-result-head" style={{ opacity: 0.7 }}>
          <span>MÃ LỊCH HẸN</span>
          <strong style={{ textDecoration: 'line-through' }}>{bookingCodeOf(appointment)}</strong>
          <small>{appointment.doctor_name}<br />{appointment.time_slot} · {dmy(appointment.appointment_date)}</small>
        </div>
        <p className="aib-note" style={{ color: '#b91c1c' }}>
          <b>Đã huỷ lịch hẹn này.</b>{feePaid ? ` ${insurance ? 'Phí giữ chỗ' : 'Phí khám'} đã thanh toán không được hoàn lại.` : ''} Bấm ↻ để đặt lịch mới.
        </p>
      </div>
    );
  }

  return (
    <div className="aib-result">
      <div className="aib-result-head">
        <span>MÃ LỊCH HẸN</span>
        <strong>{bookingCodeOf(appointment)}</strong>
        <small>
          {appointment.doctor_name}{appointment.room && !insurance ? ` · Phòng ${appointment.room}` : ''}
          <br />{appointment.time_slot} · {dmy(appointment.appointment_date)}
        </small>
      </div>
      {(!online || paid) && (
        <QueueTicket
          appointment={paidInfo && (paidInfo.queue_number || paidInfo.reception_number)
            ? {
              ...appointment,
              queue_number: paidInfo.queue_number || appointment.queue_number,
              reception_number: paidInfo.reception_number || appointment.reception_number,
              room: paidInfo.room || appointment.room
            }
            : appointment}
        />
      )}
      {insurance ? (
        <p className="aib-result-fee">
          <Icon name="card" size="1em" className="ic-inline" /> Khám BHYT
          {fee > 0 && <> · phí giữ chỗ <b>{money(fee)}</b> {paid ? <b style={{ color: '#166534' }}>✓ đã thanh toán</b> : '(chuyển khoản qua SePay / VietQR)'}</>}
          {' '}– đến quầy tiếp nhận, lễ tân xác minh thẻ rồi cấp số khám và phòng khám.
        </p>
      ) : fee > 0 && (
        <p className="aib-result-fee">
          Phí khám <b>{money(fee)}</b> · {paid && online ? <b style={{ color: '#166534' }}>✓ Chuyển khoản thành công</b> : online ? 'chuyển khoản qua SePay / VietQR' : 'trả tại quầy'}
        </p>
      )}
      {online && (redirecting ? (
        <p className="aib-redirect"><span className="aib-spin" /> Đang chuyển sang cổng thanh toán SePay…</p>
      ) : (
        <>
          {payError && <p className="aib-error">{payError}</p>}
          {!paid && appointment.hold_seconds_left > 0 && <HoldCountdown seconds={appointment.hold_seconds_left} />}
          {/* same box as the booking page: VietQR + bank apps (+ card gateway button when enabled) */}
          <BankTransferQR appointmentId={appointment.id} onPaid={(info) => { setPaid(true); setPaidInfo(info); }} />
        </>
      ))}
      {insurance && <p className="aib-note">Nhớ mang thẻ BHYT hoặc CCCD gắn chip.</p>}
      {/* no number / QR until the exam fee is paid */}
      {online && !paid
        ? <p className="aib-note">{insurance
          ? 'Thanh toán phí giữ chỗ xong, số tiếp nhận BHYT và mã QR check-in hiện tại đây (gửi kèm email).'
          : 'Thanh toán xong, số thứ tự khám, phòng khám và mã QR hiện tại đây (gửi kèm email).'}</p>
        : <ChatQR appointment={appointment} />}
      {canCancel && !redirecting && (
        <div style={{ marginTop: 10 }}>
          <CancelBookingButton compact appointmentId={appointment.id} paid={feePaid} feeLabel={insurance ? 'Phí giữ chỗ' : 'Phí khám'} onCancelled={() => onCancelled && onCancelled({ feePaid })} />
        </div>
      )}
    </div>
  );
};

/* ---------------------------------------------------------------- main */

const AIBookingAssistant = () => {
  const { user } = useAuth();
  const saved = useRef(load());
  const [open, setOpen] = useState(Boolean(saved.current?.open));
  const [messages, setMessages] = useState(() => (saved.current?.messages || [])
    .map((m) => (m.redirecting ? { ...m, redirecting: false } : m)));
  const [draft, setDraft] = useState(saved.current?.draft || {});
  const [mode, setMode] = useState(saved.current?.mode || null);
  // "Quay lại": ảnh chụp hội thoại + lựa chọn trước mỗi bước người dùng chọn/nhắn
  const [past, setPast] = useState(() => (Array.isArray(saved.current?.past) ? saved.current.past : []));
  // Is Claude configured on the server? (button presses never call the AI, so the last reply's mode is not enough)
  const [aiReady, setAiReady] = useState(null);
  useEffect(() => {
    let alive = true;
    axios.get(`${API_BASE}/ai-booking/status`).then((res) => { if (alive) setAiReady(Boolean(res.data?.data?.ai)); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  const aiOn = aiReady !== null ? aiReady : mode === 'ai';
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState(() => document.body.dataset.page || '');
  const listRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => { save({ open, messages: messages.slice(-40), draft, mode, past: past.slice(-8) }); }, [open, messages, draft, mode, past]);

  useEffect(() => {
    const onPage = (e) => setPage(e.detail || '');
    window.addEventListener('app:page', onPage);
    setPage(document.body.dataset.page || 'home'); // the first page was announced before we listened
    return () => window.removeEventListener('app:page', onPage);
  }, []);

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages, busy, open]);

  const send = useCallback(async ({ text = null, action = null, label = null }) => {
    const shown = text || label;
    // nhớ trạng thái trước bước này để bấm "Quay lại" (lời chào / reset ban đầu thì không cần)
    if (shown) setPast((list) => [...list, { messages, draft }].slice(-15));
    const history = shown ? [...messages, { id: newId(), role: 'user', text: shown }] : messages;
    if (shown) setMessages(history);
    setBusy(true);
    try {
      const token = localStorage.getItem('auth_token');
      const res = await axios.post(`${API_BASE}/ai-booking/chat`, {
        messages: history.filter((m) => m.text).map((m) => ({ role: m.role, text: m.text })).slice(-20),
        draft,
        action
      }, token ? { headers: { Authorization: `Bearer ${token}` } } : {});
      const data = res.data.data;
      setDraft(data.draft);
      setMode(data.mode);
      setMessages((list) => [...list, { id: newId(), role: 'assistant', text: data.reply, step: data.step }]);
    } catch (err) {
      const msg = err.response?.data?.error?.message || 'Mình đang mất kết nối, bạn thử lại sau ít giây nhé.';
      setMessages((list) => [...list, { id: newId(), role: 'assistant', text: msg, error: true }]);
    } finally {
      setBusy(false);
    }
  }, [messages, draft]);

  const start = useCallback(() => {
    setMessages([{ id: newId(), role: 'assistant', text: 'Chào bạn! Mình là Trợ lý THCT, giúp bạn đặt lịch khám. Bạn cứ nhắn tự nhiên, VD: "Mai 9 giờ khám tai mũi họng bằng BHYT".' }]);
    setDraft({});
  }, []);

  // first open: greeting + the department choices
  useEffect(() => {
    if (open && messages.length === 0) {
      start();
      setTimeout(() => send({ action: { field: 'reset' } }), 0);
    }
  }, [open]); // first open only

  if (HIDDEN_PAGES.includes(page)) return null;
  // Home page: every role sees the monkey. Staff work pages (dashboard, cashier, QR…): hidden.
  if (user && STAFF.includes(user.role) && page !== 'home') return null;

  const restart = () => {
    setMessages([]);
    setDraft({});
    setPast([]);
    setTimeout(() => {
      start();
      send({ action: { field: 'reset' } });
    }, 0);
  };

  /** Quay lại bước trước: khôi phục câu hỏi và các lựa chọn của bước đó để chọn lại */
  const goBack = () => {
    if (busy || past.length === 0) return;
    const prev = past[past.length - 1];
    setPast((list) => list.slice(0, -1));
    setMessages(prev.messages);
    setDraft(prev.draft || {});
  };

  const submitText = (e) => {
    e.preventDefault();
    const text = input.trim();
    if (!text || busy) return;
    setInput('');
    send({ text });
  };

  const pick = (field, labelOf = (o) => o.label) => (o) => send({ action: { field, value: o.value }, label: labelOf(o) });

  const booked = (appointment, info = {}) => {
    setMessages((list) => {
      const existing = list.find((m) => m.result && m.result.id === appointment.id);
      if (existing) return list.map((m) => (m === existing ? { ...m, ...info } : m));
      return [
        ...list,
        { id: newId(), role: 'assistant', text: `Đặt lịch thành công! Mã lịch hẹn của bạn là ${bookingCodeOf(appointment)}.`, result: appointment, ...info }
      ];
    });
    setDraft({});
    setPast([]); // lịch đã đặt xong: không quay lại các bước trước nữa
  };

  const lastBot = [...messages].reverse().find((m) => m.role === 'assistant');

  const renderStep = (m) => {
    const s = m.step;
    if (!s || m !== lastBot || busy) return null;
    switch (s.step) {
      case 'department':
        return (
          <Chips
            options={s.options}
            onPick={pick('departmentId')}
            render={(o) => <>{o.suggested && <Icon name="star" size="1em" className="ic-inline" />}{o.label.replace(/^Khoa\s+/, '')}</>}
          />
        );
      case 'exam_type':
        return <Cards options={s.options} onPick={pick('examType')} />;
      case 'payment':
        return <Cards options={s.options} onPick={pick('paymentMethod')} />;
      case 'date':
        return <Chips options={s.options} onPick={pick('date')} />;
      case 'time':
        return (
          <Chips
            options={s.options}
            onPick={pick('timeSlot', (o) => `Lúc ${o.label}`)}
            render={(o) => <>{o.label.slice(0, 5)}{o.doctors != null ? <small> · {o.doctors} BS</small> : o.remaining != null ? <small> · còn {o.remaining}</small> : null}</>}
          />
        );
      case 'doctor':
        return <DoctorList options={s.options} onPick={pick('doctorId')} />;
      case 'confirm':
        return (
          <ConfirmCard
            key={m.id}
            summary={s.summary}
            user={user}
            onBooked={booked}
            onEdit={(field, label) => send({ action: { field: 'clear', value: field }, label: `Đổi ${label.toLowerCase()}` })}
          />
        );
      default:
        return null;
    }
  };

  return (
    <>
      <MonkeyMascot hidden={open} onOpen={() => setOpen(true)} />
      {open && (
        <section className="aib-panel" role="dialog" aria-label="Trợ lý AI đặt lịch khám">
          <header className="aib-head">
            <span className="aib-head-avatar"><MonkeySvg pose="idle" /></span>
            <span className="aib-head-title">
              <strong>Trợ lý THCT</strong>
              <small>Trợ lý {aiOn ? 'AI ' : ''}đặt lịch khám{aiOn ? '' : ' · chế độ cơ bản'}</small>
            </span>
            <img className="aib-head-logo" src={`${process.env.PUBLIC_URL}/icons/icon-192.png`} alt="THCT Clinic" title="THCT Clinic" width="28" height="28" />
            <button type="button" className="aib-icon" onClick={goBack} disabled={busy || past.length === 0}
              title="Quay lại bước trước để chọn lại" aria-label="Quay lại bước trước">
              <Icon name="arrowLeft" size="18" />
            </button>
            <button type="button" className="aib-icon" onClick={restart} title="Đặt lịch mới" aria-label="Đặt lịch mới">↻</button>
            <button type="button" className="aib-icon" onClick={() => setOpen(false)} title="Thu nhỏ" aria-label="Đóng trợ lý">✕</button>
          </header>

          <div className="aib-list" ref={listRef}>
            {messages.map((m) => (
              <div key={m.id} className={`aib-msg is-${m.role} ${m.error ? 'is-error' : ''}`}>
                {m.role === 'assistant' && <span className="aib-avatar"><MonkeySvg pose="idle" /></span>}
                <div className="aib-msg-body">
                  {m.text && <p className="aib-bubble">{m.text}</p>}
                  {m.result && (
                    <ResultCard
                      appointment={m.result}
                      redirecting={Boolean(m.redirecting)}
                      payError={m.payError}
                      canCancel={user?.role === 'patient'}
                      // kept in the saved chat, so a reload still shows it as cancelled
                      onCancelled={({ feePaid }) => setMessages((list) => list.map((x) => (x.id === m.id
                        ? { ...x, result: { ...x.result, status: 'cancelled', payment_status: feePaid ? 'paid' : x.result.payment_status } }
                        : x)))}
                    />
                  )}
                  {renderStep(m)}
                </div>
              </div>
            ))}
            {busy && (
              <div className="aib-msg is-assistant">
                <span className="aib-avatar"><MonkeySvg pose="idle" /></span>
                <p className="aib-bubble aib-typing" aria-label="Đang trả lời"><i /><i /><i /></p>
              </div>
            )}
          </div>

          <form className="aib-input" onSubmit={submitText}>
            <input
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Nhắn cho Trợ lý THCT… (VD: đau họng, mai 9h, BHYT)"
              maxLength={500}
              aria-label="Tin nhắn"
            />
            <button type="submit" className="aib-send" disabled={busy || !input.trim()} aria-label="Gửi">➤</button>
          </form>
          <p className="aib-foot">Trợ lý không thay thế bác sĩ. Cấp cứu gọi 115.</p>
        </section>
      )}
    </>
  );
};

export default AIBookingAssistant;
