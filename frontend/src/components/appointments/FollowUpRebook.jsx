import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { API_BASE } from '../../config/api';
import { useAuth } from '../../contexts/AuthContext';
import CalendarPicker from '../common/CalendarPicker';
import BankTransferQR from '../payment/BankTransferQR';
import QueueTicket from './QueueTicket';
import HoldCountdown from './HoldCountdown';
import Icon from '../common/Icon';
import './FollowUpRebook.css';

const pad = (n) => String(n).padStart(2, '0');
const ymdOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dmy = (ymd) => String(ymd || '').slice(0, 10).split('-').reverse().join('/');
const money = (n) => `${Math.round(Number(n) || 0).toLocaleString('vi-VN')}đ`;
const authHeaders = () => ({ Authorization: `Bearer ${localStorage.getItem('auth_token')}` });

/**
 * "Hẹn tái khám" form under a finished visit in "Lịch hẹn của tôi" – book and pay without leaving the page.
 *  - date starts at the day the doctor set (today if it has passed); the patient can change it
 *  - doctor starts as the one who examined; the patient can pick another doctor of the same department
 *  - free slots of that doctor on that date; "Xác nhận & thanh toán" books it and shows the VietQR box right here
 *  - khám BHYT (no payment, the system assigns the doctor) continues on the booking page
 * appointment: { id, doctor_id, department_id, doctor_name, department_name, reexamination_ymd, diagnosis }
 * Props: onBook(prefill) = open the booking page, onBooked() = refresh the list after booking / paying
 */
const FollowUpRebook = ({ appointment, onBook, onBooked }) => {
  const { user } = useAuth();
  const today = ymdOf(new Date());
  const planned = String(appointment.reexamination_ymd || '').slice(0, 10);
  const overdue = planned && planned < today;

  const [doctors, setDoctors] = useState([]);
  const [doctorId, setDoctorId] = useState(String(appointment.doctor_id));
  const [date, setDate] = useState(planned && planned >= today ? planned : today);
  const [timeSlot, setTimeSlot] = useState('');
  const [slots, setSlots] = useState({ loading: true, list: [], closed: null });
  const [off, setOff] = useState({ weekdays: [0], dates: [] });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [booked, setBooked] = useState(null); // the new appointment
  const [paid, setPaid] = useState(false);
  const [paidInfo, setPaidInfo] = useState(null);

  const doctor = doctors.find((d) => String(d.id) === String(doctorId));
  const doctorName = doctor ? doctor.name : appointment.doctor_name;

  // doctors of the same department
  useEffect(() => {
    let cancelled = false;
    axios.get(`${API_BASE}/doctors`, { params: { departmentId: appointment.department_id } })
      .then((res) => { if (!cancelled) setDoctors(res.data?.data?.doctors || []); })
      .catch(() => { if (!cancelled) setDoctors([]); });
    return () => { cancelled = true; };
  }, [appointment.department_id]);

  // days off of the chosen doctor
  useEffect(() => {
    let cancelled = false;
    axios.get(`${API_BASE}/doctor-leaves/public`, { params: { doctorId } })
      .then((res) => {
        if (cancelled) return;
        const d = res.data?.data || {};
        setOff({ weekdays: d.closed_weekdays || [], dates: d.leave_dates || [] });
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [doctorId]);

  // free slots of the chosen doctor on the chosen date
  useEffect(() => {
    let cancelled = false;
    setSlots({ loading: true, list: [], closed: null });
    setTimeSlot('');
    axios.get(`${API_BASE}/appointments/slots`, { params: { doctorId, date } })
      .then((res) => { if (!cancelled) setSlots({ loading: false, list: res.data?.slots || [], closed: res.data?.closed || null }); })
      .catch(() => { if (!cancelled) setSlots({ loading: false, list: [], closed: null }); });
    return () => { cancelled = true; };
  }, [doctorId, date]);

  const free = slots.list.filter((s) => s.available);
  // note kept on the new appointment so the doctor / reception see it is the doctor's follow-up
  const symptoms = `Tái khám theo lịch hẹn của bác sĩ (${appointment.diagnosis || 'lần khám trước'})`;

  // khám BHYT: the system assigns the doctor, continue on the booking page
  const goBookingPage = () => onBook({
    followup: true,
    departmentId: appointment.department_id,
    doctorId,
    appointmentDate: date,
    timeSlot,
    symptoms,
    reason: `Đặt lịch tái khám với ${doctorName}`
  });

  const confirm = async () => {
    if (!timeSlot) { setError('Vui lòng chọn khung giờ khám'); return; }
    setSaving(true);
    setError('');
    try {
      const res = await axios.post(`${API_BASE}/appointments/public/create`, {
        fullName: user?.fullName,
        phone: user?.phone,
        doctorId: Number(doctorId),
        departmentId: appointment.department_id,
        appointmentDate: date,
        timeSlot,
        symptoms,
        examType: 'service',
        paymentMethod: 'bank_transfer',
        bookingSource: 'followup'
      }, { headers: authHeaders() });
      setBooked(res.data.appointment);
      setPaid(res.data.appointment?.payment_status === 'paid');
      if (onBooked) onBooked();
    } catch (err) {
      const e = err.response?.data?.error;
      if (e?.code === 'NEED_BIRTH_DATE') setError('Tài khoản chưa có ngày sinh – bấm "Tiếp tục ở trang đặt lịch" bên dưới để nhập một lần.');
      else setError(e?.message || err.response?.data?.message || 'Không đặt được lịch, vui lòng thử lại.');
      if (err.response?.status === 409) setTimeSlot('');
    } finally {
      setSaving(false);
    }
  };

  // ---------------- after booking: pay right here
  if (booked) {
    const fee = Number(booked.consultation_fee ?? booked.consultationFee ?? 0);
    return (
      <div className="fu-rebook" style={{ borderTop: '1px solid #bbf7d0', background: '#f0fdf4', padding: '14px 16px' }}>
        <div style={{ color: '#166534', fontWeight: 700, marginBottom: 6 }}>
          <Icon name="checkCircle" size="1em" className="ic-inline" /> Đã đặt lịch tái khám – mã <span style={{ color: '#dc2626' }}>{booked.booking_code || booked.id}</span>
        </div>
        <div style={{ fontSize: 14, marginBottom: 8 }}>
          {doctorName} · {String(booked.time_slot || timeSlot).slice(0, 11)} ngày {dmy(date)}
          {fee > 0 && <> · Phí khám <b>{money(fee)}</b></>}
        </div>
        {!paid && fee > 0 ? (
          <>
            {booked.hold_seconds_left > 0 && <HoldCountdown seconds={booked.hold_seconds_left} />}
            <BankTransferQR appointmentId={booked.id} onPaid={(info) => { setPaid(true); setPaidInfo(info); if (onBooked) onBooked(); }} />
          </>
        ) : (
          <>
            <QueueTicket
              compact
              appointment={paidInfo && paidInfo.queue_number
                ? { ...booked, queue_number: paidInfo.queue_number, room: paidInfo.room || booked.room }
                : booked}
            />
            {booked.exam_type !== 'insurance' && fee > 0 && <div style={{ color: '#166534', fontSize: 14 }}>✓ Chuyển khoản thành công.</div>}
          </>
        )}
      </div>
    );
  }

  return (
    <div className="fu-rebook" style={{ borderTop: '1px solid #fed7aa', background: '#fff7ed', padding: '14px 16px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
        <strong style={{ color: '#c2410c' }}><Icon name="refresh" size="1em" className="ic-inline" /> Hẹn tái khám</strong>
        <span style={{ fontSize: 14 }}>
          {appointment.doctor_name} hẹn bạn tái khám ngày <b>{dmy(planned)}</b>
          {overdue && <span style={{ color: '#b91c1c' }}> (đã quá hạn – chọn ngày mới)</span>}
        </span>
      </div>
      {appointment.diagnosis && <div style={{ fontSize: 13, color: '#78716c', marginBottom: 8 }}>Chẩn đoán lần trước: {appointment.diagnosis}</div>}

      <div className="fu-grid">
        <div>
          <div style={{ marginBottom: 6, fontSize: 14 }}><strong>Ngày tái khám</strong> <small style={{ color: '#78716c' }}>(đã chọn theo lịch bác sĩ hẹn, bạn có thể đổi)</small></div>
          <CalendarPicker
            id={`followup-date-${appointment.id}`}
            value={date}
            min={today}
            max={ymdOf(new Date(Date.now() + 90 * 86400000))}
            onChange={setDate}
            disabledWeekdays={off.weekdays}
            disabledDates={off.dates}
          />
        </div>

        <label style={{ fontSize: 14, display: 'grid', gap: 6 }}>
          <strong>Bác sĩ</strong>
          <select
            value={doctorId}
            onChange={(e) => setDoctorId(e.target.value)}
            aria-label="Chọn bác sĩ tái khám"
            style={{ padding: '10px 12px', borderRadius: 8, border: '1px solid #cbd5e1', font: 'inherit', background: '#fff' }}
          >
            {doctors.length === 0 && <option value={appointment.doctor_id}>{appointment.doctor_name}</option>}
            {doctors.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}{String(d.id) === String(appointment.doctor_id) ? ' (bác sĩ đã khám bạn)' : ''}{d.room ? ` · Phòng ${d.room}` : ''}
              </option>
            ))}
          </select>
          <small style={{ color: '#78716c' }}>{String(appointment.department_name || '').replace(/^Khoa\s+/, '')} · bạn có thể chọn bác sĩ khác cùng khoa</small>
        </label>

        <div>
          <div style={{ marginBottom: 6, fontSize: 14 }}><strong>Lịch trống của {doctorName} ngày {dmy(date)}</strong></div>
          {slots.loading ? (
            <small>Đang tải khung giờ…</small>
          ) : free.length === 0 ? (
            <small style={{ color: '#b91c1c' }}>{slots.closed ? slots.closed.message : 'Bác sĩ không còn khung trống ngày này, hãy chọn ngày hoặc bác sĩ khác.'}</small>
          ) : (
            <div className="fu-slots">
              {free.map((slot) => (
                <button
                  key={slot.time_slot}
                  type="button"
                  onClick={() => setTimeSlot(timeSlot === slot.time_slot ? '' : slot.time_slot)}
                  style={{
                    padding: '6px 4px',
                    borderRadius: 6,
                    border: timeSlot === slot.time_slot ? '2px solid #108578' : '1px solid #d1d5db',
                    background: timeSlot === slot.time_slot ? '#d9f5f0' : '#fff',
                    color: '#111827',
                    cursor: 'pointer',
                    fontSize: 13
                  }}
                >
                  {slot.time_slot}
                </button>
              ))}
            </div>
          )}
        </div>

        {error && <div role="alert" style={{ color: '#b91c1c', fontSize: 14 }}>{error}</div>}

        <div className="fu-actions">
          <button
            type="button"
            onClick={goBookingPage}
            disabled={saving}
            style={{ padding: '9px 14px', borderRadius: 8, border: '1px solid #fdba74', background: '#fff', color: '#c2410c', fontWeight: 600, cursor: 'pointer' }}
            title="Chọn khám BHYT, hoặc đổi thông tin ở trang đặt lịch đầy đủ"
          >
            Khám BHYT / trang đặt lịch
          </button>
          <button
            type="button"
            onClick={confirm}
            disabled={saving || !timeSlot}
            style={{ padding: '9px 18px', borderRadius: 8, border: 'none', background: timeSlot ? '#f97316' : '#9ca3af', color: '#fff', fontWeight: 700, cursor: timeSlot ? 'pointer' : 'not-allowed' }}
          >
            {saving ? 'Đang đặt lịch…' : 'Xác nhận & thanh toán'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default FollowUpRebook;
