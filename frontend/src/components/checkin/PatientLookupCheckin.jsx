import React, { useState } from 'react';
import axios from 'axios';
import { API_BASE } from '../../config/api';

import Icon from '../common/Icon';
const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('auth_token')}` } });
const dmy = (ymd) => (ymd ? String(ymd).slice(0, 10).split('-').reverse().join('/') : '');
const GENDER = { male: 'Nam', female: 'Nữ', other: 'Khác' };

/** One booking found: identity to compare with the patient's papers + the check-in button */
const ResultRow = ({ a, busy, onCheckIn, onSaved }) => {
  const [cccd, setCccd] = useState('');
  const [msg, setMsg] = useState('');
  const [saving, setSaving] = useState(false);

  const saveCccd = async () => {
    setSaving(true);
    setMsg('');
    try {
      await axios.put(`${API_BASE}/appointments/patients/${a.patient_id}/citizen-id`, { citizenId: cccd }, auth());
      onSaved(a.patient_id, cccd);
      setCccd('');
    } catch (err) {
      setMsg(err.response?.data?.error?.message || 'Không lưu được CCCD');
    } finally {
      setSaving(false);
    }
  };

  const insurance = a.exam_type === 'insurance';
  return (
    <li className={`pl-row ${a.can_check_in ? '' : 'is-done'}`}>
      <div className="pl-main">
        <div className="pl-head">
          <b className="pl-name">{a.patient_name}</b>
          <span className="pl-tags">
            <em>{a.booking_code}</em>
            <em className={insurance ? 'is-bhyt' : ''}>{insurance ? 'Khám BHYT' : 'Khám dịch vụ'}</em>
            {a.unpaid_transfer && <em className="is-warn">Chưa chuyển khoản</em>}
          </span>
        </div>

        <dl className="pl-info">
          <div><dt><Icon name="phone" size="1em" className="ic-inline" /> Điện thoại</dt><dd>{a.patient_phone || '—'}</dd></div>
          <div><dt><Icon name="cake" size="1em" className="ic-inline" /> Ngày sinh</dt><dd>{a.date_of_birth ? dmy(a.date_of_birth) : '—'}{a.gender && GENDER[a.gender] ? ` · ${GENDER[a.gender]}` : ''}</dd></div>
          <div><dt><Icon name="idCard" size="1em" className="ic-inline" /> CCCD</dt><dd>{a.citizen_id ? <b>{a.citizen_id}</b> : <i className="pl-missing">chưa có</i>}</dd></div>
          {insurance && <div><dt><Icon name="card" size="1em" className="ic-inline" /> Thẻ BHYT</dt><dd>{a.insurance_number ? <b>{a.insurance_number}</b> : <i className="pl-missing">chưa nhập – nhập khi check-in</i>}</dd></div>}
          <div><dt><Icon name="clock" size="1em" className="ic-inline" /> Giờ khám</dt><dd><b className="pl-time">{String(a.time_slot || '').slice(0, 11)}</b></dd></div>
          <div><dt><Icon name="doctor" size="1em" className="ic-inline" /> Bác sĩ</dt><dd>{a.doctor_name}{a.room ? ` · Phòng ${a.room}` : ''}</dd></div>
          <div><dt><Icon name="hospital" size="1em" className="ic-inline" /> Chuyên khoa</dt><dd>{String(a.department_name || '').replace(/^Khoa\s+/, '')}</dd></div>
        </dl>

        {!a.citizen_id && a.can_check_in && (
          <div className="pl-cccd">
            <input
              value={cccd}
              onChange={(e) => setCccd(e.target.value.replace(/\D/g, '').slice(0, 12))}
              inputMode="numeric"
              placeholder="Nhập CCCD (12 số) để lưu"
              aria-label={`CCCD của ${a.patient_name}`}
            />
            <button type="button" className="pl-save" disabled={cccd.length !== 12 || saving} onClick={saveCccd}>
              {saving ? 'Đang lưu…' : 'Lưu CCCD'}
            </button>
          </div>
        )}
        {msg && <span className="pl-err">{msg}</span>}
      </div>

      <div className="pl-side">
        {a.can_check_in ? (
          <button type="button" className="pl-go" disabled={busy} onClick={() => onCheckIn(a)}>
            ✓ Xác nhận check-in
          </button>
        ) : (
          <span className="pl-done">✓ Đã check-in</span>
        )}
      </div>
    </li>
  );
};

/**
 * "Bệnh nhân không mang điện thoại": the receptionist finds today's booking by
 * CCCD, phone number, name, booking code or BHYT card, checks the papers, then checks the patient in.
 */
const PatientLookupCheckin = ({ onCheckIn, busy }) => {
  const [q, setQ] = useState('');
  const [searching, setSearching] = useState(false);
  const [result, setResult] = useState(null); // { searchedByLabel, appointments }
  const [error, setError] = useState('');

  const search = async (e) => {
    if (e) e.preventDefault();
    const text = q.trim();
    if (!text) return;
    setSearching(true);
    setError('');
    try {
      const res = await axios.get(`${API_BASE}/appointments/checkin-search`, { params: { q: text }, ...auth() });
      setResult(res.data.data);
    } catch (err) {
      setResult(null);
      setError(err.response?.data?.error?.message || 'Không tìm được bệnh nhân');
    } finally {
      setSearching(false);
    }
  };

  const checkIn = async (a) => {
    const ok = await onCheckIn(a.qr_code_token);
    if (!ok) return; // BHYT chưa xác minh / đến trễ: the desk panel handles it, or check-in failed
    // refresh: the row now shows "Đã check-in"
    setResult((r) => r && { ...r, appointments: r.appointments.map((x) => (x.id === a.id ? { ...x, can_check_in: false, status: 'checked_in' } : x)) });
  };

  const saved = (patientId, cccd) => setResult((r) => r && {
    ...r,
    appointments: r.appointments.map((x) => (x.patient_id === patientId ? { ...x, citizen_id: cccd } : x))
  });

  return (
    <div className="manual-input-section pl">
      <h3><Icon name="search" size="1em" className="ic-inline" /> Bệnh nhân không mang điện thoại? Tìm theo thông tin</h3>
      <form onSubmit={search}>
        <div className="input-group">
          <input
            id="pl-search"
            type="search"
            className="form-control"
            placeholder="Họ tên, SĐT (hoặc 4 số cuối), CCCD 12 số, mã lịch hẹn, thẻ BHYT"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Tìm bệnh nhân để check-in"
          />
          <button type="submit" className="btn btn-primary" disabled={searching || !q.trim()}>
            {searching ? 'Đang tìm…' : 'Tìm'}
          </button>
        </div>
      </form>
      <p className="pl-hint">Chỉ tìm lịch hẹn <b>hôm nay</b>. Đối chiếu họ tên, ngày sinh với CCCD / thẻ BHYT của bệnh nhân trước khi xác nhận.</p>
      {error && <p className="pl-err">{error}</p>}
      {result && (
        result.appointments.length === 0 ? (
          <p className="pl-empty">Không có lịch hẹn hôm nay khớp {result.searchedByLabel} “{q.trim()}”.</p>
        ) : (
          <>
            <p className="pl-count">Tìm theo {result.searchedByLabel}: {result.appointments.length} lịch hẹn hôm nay</p>
            <ul className="pl-list">
              {result.appointments.map((a) => (
                <ResultRow key={a.id} a={a} busy={busy} onCheckIn={checkIn} onSaved={saved} />
              ))}
            </ul>
          </>
        )
      )}
    </div>
  );
};

export default PatientLookupCheckin;
