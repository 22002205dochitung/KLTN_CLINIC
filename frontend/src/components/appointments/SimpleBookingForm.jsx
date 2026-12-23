import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import QRCodeDisplay from './QRCodeDisplay';
import BankTransferQR from '../payment/BankTransferQR';
import CalendarPicker from '../common/CalendarPicker';
import SearchSelect from '../common/SearchSelect';
import SmartSuggestions from './SmartSuggestions';
import HoldCountdown from './HoldCountdown';
import QueueTicket from './QueueTicket';
import CancelBookingButton from './CancelBookingButton';
import { printAppointmentSlip } from './printSlip';
import { bookingCodeOf } from './bookingCode';
import { useAuth } from '../../contexts/AuthContext';
import './SimpleBookingForm.css';

import { API_BASE } from '../../config/api';

import Icon from '../common/Icon';
const formatCurrency = (amount) =>
  new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 })
    .format(Number(amount) || 0);

/** YYYY-MM-DD in local time (toISOString() would give yesterday before 7am in Vietnam) */
const localDaysFromNow = (days) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const localToday = () => localDaysFromNow(0);

const formatDate = (value) => {
  if (!value) return '';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleDateString('vi-VN');
};

/**
 * SimpleBookingForm - Form đăng ký khám
 *
 * - Bệnh nhân đã đăng nhập: tự điền thông tin của mình, lịch hẹn gắn vào tài khoản.
 * - Khách / lễ tân đặt hộ: nhập họ tên + SĐT của người khám.
 * - Luồng đặt lịch (theo sơ đồ của phòng khám), bước đầu là chọn loại hình khám:
 *     KHÁM BHYT    : chuyên khoa -> ngày & giờ (cả khoa) -> hệ thống phân bác sĩ -> thẻ BHYT -> xác nhận & giữ chỗ
 *                    -> chuyển khoản phí giữ chỗ (admin cấu hình, mặc định 10.000đ) -> số tiếp nhận + mã QR
 *     KHÁM DỊCH VỤ : chuyên khoa -> bác sĩ -> ngày & giờ của bác sĩ -> xác nhận & giữ chỗ -> chuyển khoản (SePay / VietQR)
 * - Đặt online chỉ thanh toán chuyển khoản (lễ tân đặt hộ tại quầy vẫn được chọn thu tại quầy).
 * - Khám BHYT: chỉ trả phí giữ chỗ khi đặt lịch; phần BHYT lễ tân làm thủ tục tại bệnh viện.
 */
/**
 * prefill (optional): { departmentId, doctorId, appointmentDate, symptoms, reason }
 * e.g. a follow-up visit opened from "Lịch tái khám" on the patient dashboard.
 */
// Thẻ BHYT 15 ký tự: 2 chữ + mức hưởng (1–5) + 2 số tỉnh + 10 số BHXH
const INSURANCE_REGEX = /^[A-Z]{2}[1-5]\d{12}$/;

const SimpleBookingForm = ({ isModal = false, onClose = null, prefill = null }) => {
  const { user } = useAuth();
  const isPatient = user?.role === 'patient';
  const isStaff = user && ['receptionist', 'admin'].includes(user.role);

  const [formData, setFormData] = useState({
    fullName: '',
    email: '',
    birthDate: '',
    phone: '',
    gender: '',
    address: '',
    departmentId: '',
    doctorId: '',
    appointmentDate: '',
    timeSlot: '',
    symptoms: '',
    paymentMethod: 'bank_transfer', // khám dịch vụ: chuyển khoản (SePay / VietQR); only staff may pick 'cash'
    // a follow-up visit lets the patient choose BHYT / dịch vụ again; other prefills (doctor card) go straight to dịch vụ
    examType: prefill && prefill.doctorId && !prefill.followup ? 'service' : '', // chosen first: 'insurance' = khám BHYT, 'service' = khám dịch vụ
    insuranceNumber: '',
    insuranceExpiry: ''
  });

  const [departments, setDepartments] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [prefillApplied, setPrefillApplied] = useState(false);
  // Smart recommendation: which suggestion the patient applied (sent with the booking)
  const [suggestion, setSuggestion] = useState(null); // { key, departmentId, source }
  const [slotRecs, setSlotRecs] = useState([]);

  // Apply the prefill once departments/doctors are loaded (so the selects have those options)
  useEffect(() => {
    if (!prefill || prefillApplied || doctors.length === 0) return;
    const doctor = doctors.find((d) => Number(d.doctor_id ?? d.id) === Number(prefill.doctorId));
    const departmentId = prefill.departmentId || doctor?.department_id || '';
    const today = localToday();
    const date = prefill.appointmentDate && prefill.appointmentDate >= today && prefill.appointmentDate <= localDaysFromNow(90)
      ? prefill.appointmentDate
      : '';
    setFormData((prev) => ({
      ...prev,
      departmentId: departmentId ? String(departmentId) : prev.departmentId,
      doctorId: doctor ? String(doctor.doctor_id ?? doctor.id) : prev.doctorId,
      appointmentDate: date || prev.appointmentDate,
      timeSlot: date && prefill.timeSlot ? prefill.timeSlot : '',
      symptoms: prefill.symptoms || prev.symptoms
    }));
    if (prefill.reason && departmentId) {
      setSuggestion({ key: `${departmentId}-`, departmentId: String(departmentId), source: 'followup' });
    }
    setPrefillApplied(true);
  }, [prefill, prefillApplied, doctors]);
  const [slots, setSlots] = useState([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [slotsNonce, setSlotsNonce] = useState(0); // bump to reload the slots (after a 409)
  // Patient's birth date from the account: null = loading, '' = the account has none (asked once)
  const [accountBirth, setAccountBirth] = useState(null);
  useEffect(() => {
    if (!isPatient) return undefined;
    let cancelled = false;
    axios.get(`${API_BASE}/auth/profile`, { headers: { Authorization: `Bearer ${localStorage.getItem('auth_token')}` } })
      .then((res) => {
        if (cancelled) return;
        const v = res.data?.user?.dateOfBirth;
        if (!v) { setAccountBirth(''); return; }
        const d = new Date(v);
        const pad = (n) => String(n).padStart(2, '0');
        setAccountBirth(/^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? String(v) : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`);
      })
      .catch(() => { if (!cancelled) setAccountBirth(''); });
    return () => { cancelled = true; };
  }, [isPatient]);
  // Why the chosen day has no slots (clinic closed / doctor on leave), from the slots API
  const [dayClosed, setDayClosed] = useState(null);
  // Days to grey out in the calendar
  const [offDays, setOffDays] = useState({ weekdays: [0], dates: [] });

  // Clinic closing weekdays + the chosen doctor's days off
  useEffect(() => {
    let cancelled = false;
    axios.get(`${API_BASE}/doctor-leaves/public`, { params: formData.doctorId ? { doctorId: formData.doctorId } : {} })
      .then((res) => {
        if (cancelled) return;
        const d = res.data?.data || {};
        setOffDays({ weekdays: d.closed_weekdays || [], dates: d.leave_dates || [] });
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [formData.doctorId]);

  // A date chosen before picking the doctor may be one of the doctor's days off
  useEffect(() => {
    const ymd = formData.appointmentDate;
    if (!ymd) return;
    const [y, m, d] = ymd.split('-').map(Number);
    const weekday = new Date(y, m - 1, d).getDay();
    if (offDays.weekdays.includes(weekday) || offDays.dates.includes(ymd)) {
      setFormData((prev) => ({ ...prev, appointmentDate: '', timeSlot: '' }));
    }
  }, [offDays, formData.appointmentDate]);
  const [fee, setFee] = useState(null);
  // phí giữ chỗ khám BHYT (admin setting): null = loading
  const [deposit, setDeposit] = useState(null);
  useEffect(() => {
    let alive = true;
    axios.get(`${API_BASE}/payments/insurance-deposit`)
      .then((res) => { if (alive) setDeposit(Number(res.data?.data?.amount) || 0); })
      .catch(() => { if (alive) setDeposit(null); });
    return () => { alive = false; };
  }, []);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  // exam number + room issued when the transfer arrives (khám dịch vụ)
  const [paidInfo, setPaidInfo] = useState(null);
  const [success, setSuccess] = useState(false);
  const [appointmentResult, setAppointmentResult] = useState(null);
  const [paidNow, setPaidNow] = useState(false); // the transfer arrived while the result page was open
  const [cancelled, setCancelled] = useState(false); // the patient cancelled it from the result page
  const payRef = useRef(null);

  // Bank transfer chosen: bring the payment panel into view as soon as the booking succeeds
  useEffect(() => {
    if (success && payRef.current && payRef.current.scrollIntoView) {
      payRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [success]);

  const filteredDoctors = formData.departmentId
    ? doctors.filter(doc => Number(doc.department_id) === Number(formData.departmentId))
    : [];

  useEffect(() => {
    loadDepartments();
    // Only a patient books for themselves; staff fill in the patient's details
    if (isPatient) {
      setFormData(prev => ({
        ...prev,
        fullName: user.fullName || '',
        email: user.email || '',
        phone: user.phone || ''
      }));
    }
  }, [user, isPatient]);

  // Consultation fee of the selected department
  useEffect(() => {
    if (!formData.departmentId) {
      setFee(null);
      return;
    }
    axios.get(`${API_BASE}/payments/consultation-fees/${formData.departmentId}`)
      .then(res => setFee(res.data?.fee_amount ?? null))
      .catch(() => setFee(null));
  }, [formData.departmentId]);

  // Available time slots: khám BHYT = any doctor of the department (the system assigns one),
  // khám dịch vụ = the doctor the patient chose
  const insuranceFlow = formData.examType === 'insurance';
  useEffect(() => {
    const ready = formData.appointmentDate && (insuranceFlow ? formData.departmentId : formData.doctorId);
    if (!ready) {
      setSlots([]);
      return;
    }
    let cancelled = false;
    setSlotsLoading(true);
    const request = insuranceFlow
      ? axios.get(`${API_BASE}/appointments/department-slots`, {
        params: { departmentId: formData.departmentId, date: formData.appointmentDate }
      })
      : axios.get(`${API_BASE}/appointments/slots`, {
        params: { doctorId: formData.doctorId, date: formData.appointmentDate }
      });
    request
      .then(res => {
        if (!cancelled) {
          setSlots(res.data?.slots || []);
          setDayClosed(res.data?.closed || null);
        }
      })
      .catch(err => {
        if (!cancelled) {
          setSlots([]);
          setError(err.response?.data?.error?.message || 'Không thể tải khung giờ');
        }
      })
      .finally(() => { if (!cancelled) setSlotsLoading(false); });
    return () => { cancelled = true; };
  }, [insuranceFlow, formData.departmentId, formData.doctorId, formData.appointmentDate, slotsNonce]);

  // Khám BHYT: once department + day + time are chosen, the system assigns the doctor
  // (the least booked one of the department at that time) and shows it under the times
  const [assigned, setAssigned] = useState({ loading: false, doctor: null, error: '' });
  useEffect(() => {
    if (!insuranceFlow || !formData.departmentId || !formData.appointmentDate || !formData.timeSlot) {
      setAssigned({ loading: false, doctor: null, error: '' });
      return undefined;
    }
    let cancelled = false;
    setAssigned({ loading: true, doctor: null, error: '' });
    axios.get(`${API_BASE}/appointments/insurance-doctor`, {
      params: { departmentId: formData.departmentId, date: formData.appointmentDate, timeSlot: formData.timeSlot }
    })
      .then((res) => { if (!cancelled) setAssigned({ loading: false, doctor: res.data?.doctor || null, error: '' }); })
      .catch((err) => {
        if (!cancelled) setAssigned({ loading: false, doctor: null, error: err.response?.data?.message || 'Không phân được bác sĩ, vui lòng chọn lại giờ' });
      });
    return () => { cancelled = true; };
  }, [insuranceFlow, formData.departmentId, formData.appointmentDate, formData.timeSlot, slotsNonce]);

  const askBirth = Boolean(isStaff || (isPatient && accountBirth === ''));

  // Recommended slots for the chosen doctor/day (patient habit, fewer people, earliest)
  useEffect(() => {
    if (!formData.doctorId || !formData.appointmentDate) {
      setSlotRecs([]);
      return;
    }
    let cancelled = false;
    const token = localStorage.getItem('auth_token');
    const params = { doctorId: formData.doctorId, date: formData.appointmentDate };
    if (isStaff && /^0\d{9}$/.test(formData.phone)) params.phone = formData.phone;
    axios.get(`${API_BASE}/recommendations/slots`, { params, headers: token ? { Authorization: `Bearer ${token}` } : {} })
      .then((res) => { if (!cancelled) setSlotRecs(res.data?.data?.slots || []); })
      .catch(() => { if (!cancelled) setSlotRecs([]); });
    return () => { cancelled = true; };
  }, [formData.doctorId, formData.appointmentDate, formData.phone, isStaff]);

  const applySuggestion = (s) => {
    setFormData((prev) => ({
      ...prev,
      departmentId: String(s.departmentId),
      doctorId: s.doctorId && prev.examType !== 'insurance' ? String(s.doctorId) : '',
      appointmentDate: s.appointmentDate || prev.appointmentDate,
      timeSlot: s.timeSlot || ''
    }));
    setSuggestion({ key: s.key, departmentId: String(s.departmentId), source: s.source });
    setError('');
  };

  const loadDepartments = async () => {
    try {
      const response = await axios.get(`${API_BASE}/appointments/doctors`);
      if (response.data.success) {
        // Only departments that actually have doctors can be booked
        setDepartments((response.data.departments || []).filter(d => d.doctor_count > 0));
        setDoctors(response.data.doctors || []);
      }
    } catch (err) {
      setError('Không thể tải danh sách chuyên khoa. Vui lòng thử lại.');
    }
  };

  const handleChange = (field, value) => {
    setFormData(prev => {
      const next = { ...prev, [field]: value };
      if (field === 'departmentId' && suggestion && String(value) !== suggestion.departmentId) {
        setSuggestion(null); // patient moved away from the suggested specialty
      }
      if (field === 'departmentId') {
        next.doctorId = '';
        next.timeSlot = '';
      }
      if (field === 'doctorId' || field === 'appointmentDate') {
        next.timeSlot = '';
      }
      if (field === 'examType') {
        next.doctorId = '';
        // follow-up: keep the slot already picked for the planned date
        next.timeSlot = prefill && prefill.followup && prefill.timeSlot && String(next.appointmentDate) === String(prefill.appointmentDate) ? prefill.timeSlot : '';
        next.paymentMethod = 'bank_transfer';
        // follow-up: dịch vụ gets the doctor of the old visit again (BHYT: the system assigns the doctor)
        if (value === 'service' && prefill && prefill.followup && prefill.doctorId
          && String(next.departmentId) === String(prefill.departmentId)) {
          next.doctorId = String(prefill.doctorId);
        }
      }
      return next;
    });
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!formData.fullName.trim()) return setError('Vui lòng nhập họ tên');
    if (!/^0[0-9]{9}$/.test(formData.phone.trim())) return setError('Số điện thoại không hợp lệ (10 chữ số, bắt đầu bằng 0)');
    if (!formData.examType) return setError('Vui lòng chọn loại hình khám: BHYT hay dịch vụ');
    if (askBirth && !formData.birthDate) return setError(isStaff ? 'Vui lòng nhập ngày sinh của bệnh nhân' : 'Vui lòng nhập ngày sinh của bạn (chỉ cần nhập một lần)');
    if (!formData.departmentId) return setError('Vui lòng chọn chuyên khoa');
    if (!insuranceFlow && !formData.doctorId) return setError('Vui lòng chọn bác sĩ');
    if (!formData.appointmentDate) return setError('Vui lòng chọn ngày khám');
    if (!formData.timeSlot) return setError('Vui lòng chọn khung giờ khám');
    // the card is optional online (the receptionist enters it at the desk); when typed it must be right
    if (formData.examType === 'insurance' && formData.insuranceNumber) {
      if (!INSURANCE_REGEX.test(formData.insuranceNumber)) return setError('Số thẻ BHYT không hợp lệ (15 ký tự, VD: DN4797915396725)');
      if (!formData.insuranceExpiry) return setError('Vui lòng nhập hạn sử dụng thẻ BHYT');
      if (formData.insuranceExpiry < formData.appointmentDate) return setError('Thẻ BHYT hết hạn trước ngày khám');
    }

    try {
      setLoading(true);
      setError('');

      const token = localStorage.getItem('auth_token');
      const response = await axios.post(
        `${API_BASE}/appointments/public/create`,
        {
          fullName: formData.fullName.trim(),
          phone: formData.phone.trim(),
          // BHYT: the doctor the system assigned (shown above); the server re-assigns if it is no longer free
          doctorId: insuranceFlow ? (assigned.doctor ? assigned.doctor.id : undefined) : Number(formData.doctorId),
          departmentId: Number(formData.departmentId),
          appointmentDate: formData.appointmentDate,
          timeSlot: formData.timeSlot,
          symptoms: formData.symptoms.trim() || null,
          // online: bank transfer only (khám dịch vụ: phí khám, BHYT: phí giữ chỗ). Staff at the desk may take cash.
          paymentMethod: isStaff ? formData.paymentMethod : 'bank_transfer',
          birthDate: askBirth ? formData.birthDate : undefined,
          examType: formData.examType,
          insuranceNumber: formData.examType === 'insurance' ? formData.insuranceNumber : undefined,
          insuranceExpiry: formData.examType === 'insurance' ? formData.insuranceExpiry : undefined,
          bookingSource: suggestion && suggestion.departmentId === String(formData.departmentId)
            ? suggestion.source
            : (slotRecs.some((r) => r.time_slot === formData.timeSlot) ? 'slot' : undefined)
        },
        // Sending the token lets the server attach the booking to the logged-in patient
        token ? { headers: { Authorization: `Bearer ${token}` } } : {}
      );

      if (response.data.success) {
        setAppointmentResult(response.data.appointment);
        setSuccess(true);
      } else {
        setError(response.data.message || 'Đặt lịch không thành công');
      }
    } catch (err) {
      const data = err.response?.data;
      setError(data?.message || data?.error?.message || 'Có lỗi xảy ra. Vui lòng thử lại.');
      if (err.response?.status === 409) {
        // Slot was taken meanwhile: refresh the slot list
        setFormData(prev => ({ ...prev, timeSlot: '' }));
        setSlotsNonce((n) => n + 1);
      }
    } finally {
      setLoading(false);
    }
  };

  const resetForm = () => {
    setSuccess(false);
    setAppointmentResult(null);
    setPaidNow(false);
    setPaidInfo(null);
    setCancelled(false);
    setFormData(prev => ({
      ...prev,
      ...(isPatient ? {} : { fullName: '', email: '', phone: '', birthDate: '', gender: '', address: '' }),
      doctorId: '',
      appointmentDate: '',
      timeSlot: '',
      symptoms: '',
      examType: '',
      paymentMethod: 'bank_transfer'
    }));
  };

  // An account is required to book (the date of birth comes from it)
  if (!user) {
    return (
      <div className={`simple-booking-form ${isModal ? 'modal-style' : ''}`}>
        {isModal && <button type="button" className="btn-close-modal btn-close-text" onClick={onClose} aria-label="Đóng">Đóng</button>}
        <div className="booking-login-gate">
          <div className="booking-login-icon" aria-hidden="true"><Icon name="lock" size="1em" className="ic-inline" /></div>
          <h2>Đăng nhập để đặt lịch khám</h2>
          <p>Mỗi người khám cần có tài khoản (cha mẹ có thể đăng ký tài khoản cho con). Mỗi người khám dùng tài khoản riêng của mình.</p>
          <div className="booking-login-actions">
            <button type="button" className="btn-submit" onClick={() => window.dispatchEvent(new CustomEvent('app:login', { detail: 'login' }))}>Đăng nhập</button>
            <button type="button" className="btn btn-secondary" onClick={() => window.dispatchEvent(new CustomEvent('app:login', { detail: 'register' }))}>Đăng ký tài khoản</button>
          </div>
        </div>
      </div>
    );
  }

  if (success && appointmentResult) {
    const fee = Number(appointmentResult.consultation_fee ?? appointmentResult.consultationFee ?? 0);
    const paidByTransfer = (appointmentResult.payment_method || appointmentResult.paymentMethod) === 'bank_transfer'
      && (appointmentResult.payment_status || appointmentResult.paymentStatus) !== 'paid';
    // No check-in QR (screen or printed slip) until the exam fee is paid
    const awaitingPay = paidByTransfer && !paidNow;
    const feePaid = fee > 0
      && (paidNow || (appointmentResult.payment_status || appointmentResult.paymentStatus) === 'paid');
    const insurance = appointmentResult.exam_type === 'insurance';
    // what the money is for: khám dịch vụ = phí khám, khám BHYT = phí giữ chỗ
    const feeName = insurance ? 'phí giữ chỗ' : 'phí khám';
    // the booking with the number issued after payment (if any)
    const ticketAppt = paidInfo && (paidInfo.queue_number || paidInfo.reception_number)
      ? {
        ...appointmentResult,
        queue_number: paidInfo.queue_number || appointmentResult.queue_number,
        reception_number: paidInfo.reception_number || appointmentResult.reception_number,
        room: paidInfo.room || appointmentResult.room
      }
      : appointmentResult;
    const hasNumber = Boolean(ticketAppt.queue_number || (insurance && ticketAppt.reception_number));
    // paid at the cashier later (staff booking, cash)
    const payAtDesk = !paidByTransfer && !feePaid && fee > 0;

    if (cancelled) {
      return (
        <div className={`simple-booking-form ${isModal ? 'modal-style' : ''}`}>
          <div className="success-message">
            <div className="success-icon" style={{ background: '#fee2e2', color: '#b91c1c' }}>✕</div>
            <h2>Đã huỷ lịch hẹn</h2>
            <p>
              Lịch {bookingCodeOf(appointmentResult)} ({appointmentResult.time_slot} · {formatDate(appointmentResult.appointment_date)})
              đã được huỷ, chỗ đã trả lại cho người khác đặt.
              {feePaid && <> {insurance ? 'Phí giữ chỗ' : 'Phí khám'} đã thanh toán không được hoàn lại.</>}
            </p>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
              <button className="btn-close-success" onClick={resetForm}>Đặt lịch khác</button>
              {isModal && <button className="btn-close-success" onClick={onClose}>Đóng</button>}
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className={`simple-booking-form ${isModal ? 'modal-style' : ''}`}>
        <div className="success-message">
          <div className="success-icon">✓</div>
          <h2>Đặt lịch thành công!</h2>
          {appointmentResult.booking_code && (
            <div className="booking-code-ticket" role="status">
              <span>MÃ LỊCH HẸN CỦA BẠN</span>
              <strong>{appointmentResult.booking_code}</strong>
              <small>
                Số thứ tự đặt lịch <b>{Number(appointmentResult.booking_code.split('-').pop())}</b> của {appointmentResult.department || appointmentResult.department_name || 'khoa'} trong ngày ·
                đọc mã này cho lễ tân nếu không quét được QR
              </small>
            </div>
          )}
          {/* Khám BHYT: the doctor is assigned by the system (the patient only chose department + time) */}
          {insurance && appointmentResult.doctor_name && (
            <div className="assigned-doctor" role="status" style={{ margin: '0 auto 14px', maxWidth: 520, textAlign: 'left' }}>
              <span className="assigned-doctor-icon" aria-hidden="true"><Icon name="doctor" size="1.4em" /></span>
              <div>
                <small>Bác sĩ khám (hệ thống phân)</small>
                <strong>{appointmentResult.doctor_name}</strong>
                <span>{[appointmentResult.department_name, `${appointmentResult.time_slot} · ${formatDate(appointmentResult.appointment_date)}`].filter(Boolean).join(' · ')}</span>
                <span>Đến quầy tiếp nhận xác minh thẻ BHYT, rồi đến phòng khám của bác sĩ chờ gọi số trên màn hình chờ khám.</span>
              </div>
            </div>
          )}
          {!awaitingPay && <QueueTicket appointment={ticketAppt} />}
          {hasNumber && !awaitingPay && (
            <p className="queue-ticket-mail-note">Số thứ tự{insurance ? '' : ', phòng khám'} và mã QR cũng được gửi tới email của bạn.</p>
          )}
          {paidByTransfer ? (
            <>
              {awaitingPay
                ? (insurance
                  ? <p>Thanh toán <strong>phí giữ chỗ {formatCurrency(fee)}</strong> bằng mã QR bên dưới. <strong>Thanh toán xong hệ thống cấp số tiếp nhận BHYT và mã QR check-in</strong> (gửi kèm email).</p>
                  : <p>Thanh toán phí khám ngay bằng mã QR bên dưới. <strong>Thanh toán xong hệ thống cấp ngay số thứ tự khám, phòng khám và mã QR</strong> (gửi kèm email).</p>)
                : (insurance
                  ? <p>Đã thanh toán phí giữ chỗ. Đến <strong>quầy tiếp nhận</strong> trước giờ hẹn 15–30 phút và chờ gọi số tiếp nhận; lễ tân đối chiếu mã QR, xác minh thẻ BHYT rồi <strong>cấp số khám và phòng khám</strong>. Nhớ mang thẻ BHYT hoặc CCCD gắn chip.</p>
                  : <p>Đã thanh toán phí khám. Đến thẳng phòng khám trước giờ hẹn 10–15 phút và chờ gọi số, <strong>không cần qua quầy tiếp nhận</strong>.</p>)}
              {awaitingPay && appointmentResult.hold_seconds_left > 0 && <HoldCountdown seconds={appointmentResult.hold_seconds_left} />}
              {awaitingPay && (
                <div ref={payRef} style={{ scrollMarginTop: 90 }}>
                  <BankTransferQR appointmentId={appointmentResult.id} onPaid={(info) => { setPaidNow(true); setPaidInfo(info); }} />
                </div>
              )}
            </>
          ) : (
            <p>
              Lịch hẹn đã được <strong>xác nhận tự động</strong>.{' '}
              {payAtDesk ? (
                insurance
                  ? <>Nộp <strong>phí giữ chỗ {formatCurrency(fee)}</strong> tại quầy thu ngân để nhận <strong>số tiếp nhận BHYT</strong> và mã QR.</>
                  : <>Thanh toán phí khám tại quầy thu ngân để nhận <strong>số thứ tự khám và phòng khám</strong>.</>
              ) : insurance ? (
                <>
                  Khám <strong>BHYT</strong>{appointmentResult.insurance_number ? ` (thẻ ${appointmentResult.insurance_number})` : ''}: đến <strong>quầy tiếp nhận</strong> trước giờ hẹn 15–30 phút và chờ gọi số tiếp nhận.
                  Lễ tân đối chiếu mã QR, xác minh thẻ BHYT rồi <strong>cấp số khám và phòng khám</strong>. Nhớ mang thẻ BHYT hoặc CCCD gắn chip.
                </>
              ) : (
                <>Đến thẳng phòng khám trước giờ hẹn 10–15 phút và chờ gọi số, <strong>không cần qua quầy tiếp nhận</strong>.</>
              )}
            </p>
          )}

          <div className="appointment-details">
            <h3><Icon name="clipboard" size="1em" className="ic-inline" /> Thông tin lịch hẹn</h3>
            <div className="detail-row">
              <span className="detail-label">Mã lịch hẹn:</span>
              <span className="detail-value booking-code-value">{bookingCodeOf(appointmentResult)}</span>
            </div>
            <div className="detail-row">
              <span className="detail-label">Họ tên:</span>
              <span className="detail-value">{appointmentResult.patient_name}</span>
            </div>
            <div className="detail-row">
              <span className="detail-label">Số điện thoại:</span>
              <span className="detail-value">{appointmentResult.patient_phone}</span>
            </div>
            <div className="detail-row">
              <span className="detail-label">Bác sĩ:</span>
              <span className="detail-value">{appointmentResult.doctor_name} – {appointmentResult.department_name}</span>
            </div>
            <div className="detail-row">
              <span className="detail-label">Phòng khám:</span>
              <span className="detail-value">
                {insurance && appointmentResult.status !== 'checked_in'
                  ? 'Lễ tân cấp sau khi xác minh thẻ BHYT'
                  : ticketAppt.queue_number && ticketAppt.room ? `Phòng ${ticketAppt.room}` : 'Cấp cùng số thứ tự khi thanh toán xong'}
              </span>
            </div>
            <div className="detail-row">
              <span className="detail-label">Ngày khám:</span>
              <span className="detail-value">{formatDate(appointmentResult.appointment_date)}</span>
            </div>
            <div className="detail-row">
              <span className="detail-label">Giờ khám:</span>
              <span className="detail-value">{appointmentResult.time_slot}</span>
            </div>
            <div className="detail-row">
              <span className="detail-label">{insurance ? 'Phí giữ chỗ:' : 'Phí khám:'}</span>
              <span className="detail-value">
                {insurance && fee <= 0
                  ? 'Khám BHYT – không thu phí giữ chỗ, lễ tân làm thủ tục BHYT tại bệnh viện'
                  : `${formatCurrency(fee)} – ${(appointmentResult.payment_method || appointmentResult.paymentMethod) === 'bank_transfer' ? 'chuyển khoản ngân hàng' : 'thanh toán tại quầy'}${feePaid ? ' (đã thanh toán)' : ''}`}
              </span>
            </div>
            <div className="detail-row">
              <span className="detail-label">Trạng thái:</span>
              <span className="detail-value status-pending">
                {awaitingPay ? 'Chờ thanh toán – giữ chỗ đến khi nhận được chuyển khoản'
                  : payAtDesk ? `Đã xác nhận – thanh toán ${feeName} tại quầy để nhận số thứ tự`
                    : insurance ? 'Đã xác nhận – đến quầy tiếp nhận chờ gọi số'
                      : 'Đã xác nhận – đến thẳng phòng khám chờ gọi số'}
              </span>
            </div>
          </div>

          <div className="qr-section">
            <h3><Icon name="phone" size="1em" className="ic-inline" /> Mã QR lịch hẹn</h3>
            {awaitingPay || payAtDesk ? (
              <p className="qr-instruction">
                Mã QR sẽ hiện tại đây ngay khi thanh toán {feeName} thành công
                (cũng xem lại được ở mục "Mã QR của tôi").
              </p>
            ) : (
              <>
                <p className="qr-instruction">
                  {insurance
                    ? 'Khi được gọi số tiếp nhận, đưa mã này cho lễ tân để đối chiếu và xác minh thẻ BHYT'
                    : 'Mã để đối chiếu lịch hẹn khi cần (lễ tân / bác sĩ quét để xem thông tin)'}
                </p>
                <QRCodeDisplay appointment={appointmentResult} size={200} />
              </>
            )}
          </div>

          <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
            {!awaitingPay && !payAtDesk && (
              <button
                className="btn-close-success"
                onClick={() => {
                  if (!printAppointmentSlip(ticketAppt)) {
                    setError('Trình duyệt đang chặn cửa sổ in. Hãy cho phép pop-up rồi bấm lại.');
                  }
                }}
              >
                <Icon name="printer" size="1em" className="ic-inline" /> In phiếu khám
              </button>
            )}
            {isStaff && (
              <button className="btn-close-success" onClick={resetForm}>Đặt lịch cho bệnh nhân khác</button>
            )}
            {isModal && (
              <button className="btn-close-success" onClick={onClose}>Đóng</button>
            )}
          </div>

          {isPatient && (
            <div style={{ marginTop: 16 }}>
              <CancelBookingButton appointmentId={appointmentResult.id} paid={feePaid} feeLabel={insurance ? 'Phí giữ chỗ' : 'Phí khám'} onCancelled={() => setCancelled(true)} />
            </div>
          )}
        </div>
      </div>
    );
  }

  const availableCount = slots.filter(s => s.available).length;
  // Why nothing can be picked: day off, today's hours are over, or every slot is full
  const allOver = slots.length > 0 && slots.every((s) => s.past);
  const nextOpenDay = (() => {
    for (let i = 1; i <= 14; i++) {
      const ymd = localDaysFromNow(i);
      const [y, m, d] = ymd.split('-').map(Number);
      if (!offDays.weekdays.includes(new Date(y, m - 1, d).getDay()) && !offDays.dates.includes(ymd)) return ymd;
    }
    return null;
  })();

  return (
    <div className={`simple-booking-form ${isModal ? 'modal-style' : ''}`}>
      {isModal && (
        <button type="button" className="btn-close-modal btn-close-text" onClick={onClose} aria-label="Đóng">Đóng</button>
      )}

      <div className="booking-container">
        {/* Left Panel - Instructions */}
        <div className="instructions-panel">
          <h3>Lưu ý:</h3>
          <div className="instruction-item">
            <span className="instruction-icon"><Icon name="clipboard" size="1em" className="ic-inline" /></span>
            <p><b>Khám BHYT:</b> chọn chuyên khoa, ngày giờ – hệ thống tự phân bác sĩ còn trống – xác minh thẻ BHYT – xác nhận. <b>Khám dịch vụ:</b> chọn chuyên khoa, bác sĩ, ngày giờ – xác nhận &amp; giữ chỗ – chuyển khoản. Đến nơi quét QR, ai check-in trước được khám trước.</p>
          </div>
          <div className="instruction-item">
            <span className="instruction-icon"><Icon name="phone" size="1em" className="ic-inline" /></span>
            <p>Sau khi đặt lịch, bạn nhận được mã QR. Đưa mã này cho lễ tân khi đến khám để check-in và vào hàng đợi.</p>
          </div>
          <div className="instruction-item">
            <span className="instruction-icon"><Icon name="card" size="1em" className="ic-inline" /></span>
            <p>Khám dịch vụ thanh toán <b>chuyển khoản</b> (cổng SePay hoặc mã VietQR, quét bằng app ngân hàng bất kỳ) ngay sau khi xác nhận. Khám BHYT: bảo hiểm chi trả, không phải thanh toán.</p>
          </div>
          <div className="instruction-item">
            <span className="instruction-icon"><Icon name="clock" size="1em" className="ic-inline" /></span>
            <p>Vui lòng đến trước giờ hẹn 10–15 phút. Trường hợp khẩn cấp, gọi hotline 1900-1234 để được hỗ trợ ngay.</p>
          </div>
        </div>

        {/* Right Panel - Form */}
        <div className="form-panel">
          <div className="form-header">
            <h2>ĐĂNG KÝ KHÁM</h2>
            <p>
              {isStaff
                ? 'Đặt lịch hộ bệnh nhân: nhập họ tên và số điện thoại của người đến khám.'
                : 'Vui lòng điền thông tin vào form dưới đây để đăng ký khám bệnh.'}
            </p>
          </div>

          {prefill && prefill.reason && (
            <div className="booking-prefill-note" role="status">
              <Icon name="refresh" size="1em" className="ic-inline" /> {prefill.reason}. {prefill.followup ? 'Hãy chọn hình thức khám (BHYT hoặc dịch vụ); khoa, bác sĩ và ngày đã được điền sẵn, bạn vẫn có thể đổi.' : 'Khoa, bác sĩ và ngày đã được điền sẵn – bạn chỉ cần chọn khung giờ.'}
            </div>
          )}

          {error && (
            <div className="alert-error">
              <span className="alert-icon"><Icon name="alert" size="1em" className="ic-inline" /></span>
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit}>
            <fieldset className="form-group full-width" style={{ border: 'none', padding: 0, margin: 0 }}>
              <legend className="form-label">Bước 1 · Chọn loại hình khám <span className="required">*</span></legend>
              <div className="payment-options">
                {[
                  { value: 'insurance', icon: <Icon name="card" size="1em" className="ic-inline" />, title: 'Khám BHYT', desc: `Chọn khoa, ngày giờ – hệ thống phân bác sĩ – xác minh thẻ BHYT${deposit > 0 ? ` – phí giữ chỗ ${formatCurrency(deposit)}` : ''}` },
                  { value: 'service', icon: <Icon name="stethoscope" size="1em" className="ic-inline" />, title: 'Khám dịch vụ', desc: `Tự chọn bác sĩ, ngày giờ – thanh toán chuyển khoản${fee != null ? ` ${formatCurrency(fee)}` : ''}` }
                ].map((opt) => {
                  const selected = formData.examType === opt.value;
                  return (
                    <label key={opt.value} className={`payment-option ${selected ? 'is-selected' : ''}`}>
                      <input
                        type="radio"
                        name="booking-exam-type"
                        value={opt.value}
                        checked={selected}
                        onChange={() => handleChange('examType', opt.value)}
                        className="payment-option-input"
                      />
                      <span className="payment-option-icon" aria-hidden="true">{opt.icon}</span>
                      <span className="payment-option-text">
                        <span className="payment-option-title">{opt.title}</span>
                        <span className="payment-option-desc">{opt.desc}</span>
                      </span>
                      <span className="payment-option-check" aria-hidden="true">{selected ? '✓' : ''}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>


            {formData.examType && (<>
            <div className="form-row">
              <div className="form-group">
                <label className="form-label" htmlFor="booking-fullname">Họ và tên <span className="required">*</span></label>
                <input
                  id="booking-fullname"
                  type="text"
                  placeholder="Họ và tên"
                  value={formData.fullName}
                  onChange={(e) => handleChange('fullName', e.target.value)}
                  readOnly={isPatient}
                  required
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="booking-phone">Số điện thoại <span className="required">*</span></label>
                <input
                  id="booking-phone"
                  type="tel"
                  placeholder="0xxxxxxxxx"
                  value={formData.phone}
                  onChange={(e) => handleChange('phone', e.target.value.replace(/\D/g, '').slice(0, 10))}
                  readOnly={isPatient}
                  pattern="0[0-9]{9}"
                  required
                />
              </div>
            </div>
            {askBirth && (
              <div className="form-group">
                <label className="form-label" htmlFor="booking-birthdate">
                  Ngày sinh {isStaff ? 'bệnh nhân' : 'của bạn'} <span className="required">*</span>
                </label>
                <input
                  id="booking-birthdate"
                  type="date"
                  value={formData.birthDate}
                  max={localToday()}
                  onChange={(e) => handleChange('birthDate', e.target.value)}
                  required
                />
                {!isStaff && <small style={{ color: '#6b7280' }}>Tài khoản của bạn chưa có ngày sinh – nhập một lần, hệ thống sẽ lưu lại.</small>}
              </div>
            )}

            <div className="form-group full-width">
              <label className="form-label" htmlFor="booking-symptoms">Bạn đang gặp triệu chứng gì?</label>
              <textarea
                id="booking-symptoms"
                placeholder="VD: ho, đau họng, sốt nhẹ 2 ngày… (không bắt buộc – giúp hệ thống gợi ý chuyên khoa)"
                value={formData.symptoms}
                onChange={(e) => handleChange('symptoms', e.target.value)}
                rows="3"
                maxLength="500"
              />
            </div>

            <SmartSuggestions
              symptoms={formData.symptoms}
              patientPhone={isStaff ? formData.phone : ''}
              appliedKey={suggestion ? suggestion.key : null}
              onApply={applySuggestion}
            />

            <div className="form-group full-width">
              <label className="form-label" htmlFor="booking-department">Chuyên khoa <span className="required">*</span></label>
              <SearchSelect
                id="booking-department"
                value={formData.departmentId}
                onChange={(v) => handleChange('departmentId', v)}
                options={departments.map((dept) => ({ value: dept.id, label: dept.name }))}
                placeholder="Gõ để tìm chuyên khoa (VD: tim, nhi, mắt…)"
                emptyText="Không có chuyên khoa phù hợp"
                required
              />
              {fee !== null && !insuranceFlow && (
                <small style={{ display: 'block', marginTop: 6, color: '#4b5563' }}>
                  Phí khám: <strong>{formatCurrency(fee)}</strong> (chuyển khoản sau khi xác nhận)
                </small>
              )}
            </div>

            {formData.departmentId && !insuranceFlow && (
              <div className="form-group full-width">
                <label className="form-label" htmlFor="booking-doctor">Bác sĩ <span className="required">*</span></label>
                <SearchSelect
                  id="booking-doctor"
                  value={formData.doctorId}
                  onChange={(v) => handleChange('doctorId', v)}
                  options={filteredDoctors.map((doctor) => ({
                    value: doctor.doctor_id,
                    label: doctor.full_name,
                    hint: [
                      doctor.degree,
                      Number(doctor.review_count) > 0 ? `★${Number(doctor.avg_rating).toFixed(1)} (${doctor.review_count} đánh giá)` : null
                    ].filter(Boolean).join(' · ')
                  }))}
                  placeholder={`Gõ tên bác sĩ (${filteredDoctors.length} bác sĩ)`}
                  emptyText="Không có bác sĩ phù hợp"
                  required
                />
              </div>
            )}

            {(insuranceFlow ? formData.departmentId : formData.doctorId) && (
            <div className="form-group full-width">
              <label className="form-label" htmlFor="booking-date">
                Ngày khám <span className="required">*</span>
              </label>
              <CalendarPicker
                id="booking-date"
                placeholder="Bấm để chọn ngày khám"
                value={formData.appointmentDate}
                onChange={(ymd) => handleChange('appointmentDate', ymd)}
                min={localToday()}
                max={localDaysFromNow(90)}
                disabledWeekdays={offDays.weekdays}
                disabledDates={offDays.dates}
              />
            </div>
            )}

            {formData.appointmentDate && (insuranceFlow ? formData.departmentId : formData.doctorId) && (
              <div className="form-group full-width">
                <label className="form-label">
                  Khung giờ <span className="required">*</span>
                  {!slotsLoading && slots.length > 0 && (
                    <span style={{ fontWeight: 400, color: '#6b7280' }}> – còn {availableCount} khung trống</span>
                  )}
                </label>
                {slotsLoading ? (
                  <p style={{ color: '#6b7280', margin: '6px 0' }}>Đang tải khung giờ…</p>
                ) : availableCount === 0 ? (
                  <div style={{ margin: '6px 0' }}>
                    <p style={{ color: '#b91c1c', margin: '0 0 8px' }}>
                      {dayClosed
                        ? dayClosed.message
                        : allOver
                          ? `Hôm nay đã hết giờ nhận khám (ca cuối kết thúc lúc ${slots[slots.length - 1].time_slot.split('-')[1]}). Vui lòng chọn ngày khác.`
                          : insuranceFlow
                            ? 'Chuyên khoa đã kín lịch ngày này. Vui lòng chọn ngày khác.'
                            : 'Bác sĩ đã kín lịch ngày này (mỗi khung giờ tối đa đủ người). Vui lòng chọn ngày khác.'}
                    </p>
                    {nextOpenDay && nextOpenDay !== formData.appointmentDate && (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => handleChange('appointmentDate', nextOpenDay)}
                      >
                        <Icon name="calendar" size="1em" className="ic-inline" /> Chọn ngày {formatDate(nextOpenDay)}
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                  {slotRecs.length > 0 && (
                    <p className="slot-rec-note">
                      <Icon name="star" size="1em" className="ic-inline" /> Gợi ý <b>{slotRecs[0].time_slot}</b>: {slotRecs[0].reasons.join(' · ') || 'khung giờ phù hợp'}
                    </p>
                  )}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))', gap: 8 }}>
                    {/* full / past slots are hidden: only bookable times are listed */}
                    {slots.filter((slot) => slot.available).map(slot => {
                      const selected = formData.timeSlot === slot.time_slot;
                      return (
                        <button
                          key={slot.time_slot}
                          type="button"
                          onClick={() => handleChange('timeSlot', slot.time_slot)}
                          title={slot.capacity ? `Còn ${slot.remaining}/${slot.capacity} chỗ` : 'Còn trống'}
                          style={{
                            padding: '8px 6px',
                            borderRadius: 8,
                            border: selected ? '2px solid #108578' : '1px solid #d1d5db',
                            background: selected ? '#d9f5f0' : '#fff',
                            color: '#111827',
                            cursor: 'pointer',
                            fontWeight: selected ? 700 : 500,
                            fontSize: 14
                          }}
                        >
                          {slotRecs.some((r) => r.time_slot === slot.time_slot) && (
                            <span className="slot-star"><Icon name="star" size="1em" className="ic-inline" /> Gợi ý</span>
                          )}
                          {slot.time_slot}
                          {slot.free_doctors != null && (
                            <span className="slot-remaining">{slot.free_doctors} BS trống</span>
                          )}
                          {slot.capacity > 1 && (
                            <span className="slot-remaining">còn {slot.remaining}/{slot.capacity}</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                  </>
                )}
                {insuranceFlow && formData.timeSlot && (
                  assigned.loading ? (
                    <p className="insurance-note">Đang phân bác sĩ…</p>
                  ) : assigned.doctor ? (
                    <div className="assigned-doctor" role="status">
                      <span className="assigned-doctor-icon" aria-hidden="true"><Icon name="doctor" size="1.4em" /></span>
                      <div>
                        <small>Bác sĩ khám (hệ thống phân)</small>
                        <strong>{assigned.doctor.fullname}</strong>
                        <span>
                          {[assigned.doctor.degree, assigned.doctor.room ? `Phòng ${assigned.doctor.room}` : null, `${formData.timeSlot} · ${formatDate(formData.appointmentDate)}`]
                            .filter(Boolean).join(' · ')}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <p className="insurance-note is-error">{assigned.error}</p>
                  )
                )}
              </div>
            )}

            {insuranceFlow && formData.timeSlot && (
              <fieldset className="form-group full-width" style={{ border: 'none', padding: 0, margin: 0 }}>
                <legend className="form-label">Thẻ BHYT <small style={{ fontWeight: 400, color: '#64748b' }}>(không bắt buộc – có thể nhập tại quầy lễ tân)</small></legend>
                <div className="insurance-fields">
                  <div className="form-group">
                    <label className="form-label" htmlFor="booking-insurance">Số thẻ BHYT</label>
                    <input
                      id="booking-insurance"
                      type="text"
                      placeholder="VD: DN4797915396725"
                      value={formData.insuranceNumber}
                      onChange={(e) => handleChange('insuranceNumber', e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 15))}
                      maxLength={15}
                      autoComplete="off"
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="booking-insurance-expiry">Hạn sử dụng thẻ</label>
                    <input
                      id="booking-insurance-expiry"
                      type="date"
                      value={formData.insuranceExpiry}
                      min={formData.appointmentDate || localToday()}
                      onChange={(e) => handleChange('insuranceExpiry', e.target.value)}
                    />
                  </div>
                  {INSURANCE_REGEX.test(formData.insuranceNumber) ? (
                    <p className="insurance-note">✓ Số thẻ BHYT hợp lệ</p>
                  ) : formData.insuranceNumber ? (
                    <p className="insurance-note is-error">Số thẻ gồm 15 ký tự: 2 chữ cái, 1 số mức hưởng (1–5), 12 chữ số.</p>
                  ) : (
                    <p className="insurance-note">Chưa nhập cũng được: khi bạn đến, lễ tân sẽ nhập số thẻ BHYT và xác nhận.</p>
                  )}
                </div>
              </fieldset>
            )}

            {insuranceFlow && (
              <div className="bhyt-bill" role="note">
                <div className="bhyt-bill-title"><Icon name="card" size="1em" className="ic-inline" /> Khám BHYT{deposit > 0 ? <> · phí giữ chỗ <b>{formatCurrency(deposit)}</b></> : null}</div>
                <small>
                  {deposit > 0
                    ? (isStaff
                      ? 'Bệnh nhân nộp phí giữ chỗ (tại quầy hoặc chuyển khoản) rồi mới có số tiếp nhận BHYT và mã QR check-in. Phần BHYT lễ tân làm thủ tục khi xác minh thẻ.'
                      : 'Bấm "Xác nhận & giữ chỗ": lịch được giữ 15 phút và hiện mã VietQR / cổng SePay để chuyển khoản phí giữ chỗ. Thanh toán xong bạn nhận số tiếp nhận BHYT và mã QR check-in. Phần BHYT lễ tân làm thủ tục tại bệnh viện, nhớ mang thẻ BHYT hoặc CCCD gắn chip.')
                    : 'Bạn mang thẻ BHYT hoặc CCCD gắn chip đến bệnh viện, lễ tân sẽ làm thủ tục và thu bảo hiểm.'}
                </small>
              </div>
            )}
            {insuranceFlow && !(isStaff && deposit > 0) ? null : isStaff ? (
            <fieldset className="form-group full-width" style={{ border: 'none', padding: 0, margin: 0 }}>
              <legend className="form-label">
                Hình thức thanh toán {insuranceFlow ? 'phí giữ chỗ' : 'phí khám'}
                {(insuranceFlow ? deposit : fee) != null && (
                  <span style={{ fontWeight: 400, color: '#6b7280' }}> – {formatCurrency(insuranceFlow ? deposit : fee)}</span>
                )}
              </legend>
              <div className="payment-options">
                {[
                  { value: 'cash', icon: <Icon name="money" size="1em" className="ic-inline" />, title: 'Thanh toán tại quầy', desc: 'Tiền mặt hoặc thẻ khi đến khám' },
                  { value: 'bank_transfer', icon: <Icon name="bank" size="1em" className="ic-inline" />, title: 'Chuyển khoản VietQR', desc: 'Quét mã bằng app ngân hàng ngay sau khi đặt – giữ chỗ 15 phút, quá hạn chưa thanh toán lịch tự huỷ', badge: 'Nhanh' }
                ].map((opt) => {
                  const selected = formData.paymentMethod === opt.value;
                  return (
                    <label key={opt.value} className={`payment-option ${selected ? 'is-selected' : ''}`}>
                      <input
                        type="radio"
                        name="booking-payment-method"
                        value={opt.value}
                        checked={selected}
                        onChange={() => handleChange('paymentMethod', opt.value)}
                        className="payment-option-input"
                      />
                      <span className="payment-option-icon" aria-hidden="true">{opt.icon}</span>
                      <span className="payment-option-text">
                        <span className="payment-option-title">
                          {opt.title}
                          {opt.badge && <span className="payment-option-badge">{opt.badge}</span>}
                        </span>
                        <span className="payment-option-desc">{opt.desc}</span>
                      </span>
                      <span className="payment-option-check" aria-hidden="true">{selected ? '✓' : ''}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
            ) : (
              <div className="transfer-only-note" role="note">
                <Icon name="bank" size="1em" className="ic-inline" /> <b>Thanh toán chuyển khoản{fee != null ? ` ${formatCurrency(fee)}` : ''}</b>
                <span>Bấm "Xác nhận &amp; giữ chỗ": lịch được giữ 15 phút và hiện ngay cổng SePay / mã VietQR để chuyển khoản. Quá hạn chưa chuyển khoản, lịch tự huỷ.</span>
              </div>
            )}

            </>)}


            <button type="submit" className="btn-submit" disabled={loading || !formData.examType}>
              {loading ? 'Đang gửi...' : !formData.examType ? 'CHỌN LOẠI HÌNH KHÁM' : insuranceFlow && !(deposit > 0) ? 'XÁC NHẬN LỊCH' : 'XÁC NHẬN & THANH TOÁN'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};

export default SimpleBookingForm;
