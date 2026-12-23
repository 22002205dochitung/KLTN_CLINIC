import React, { useRef, useState } from 'react';
import Icon from '../common/Icon';
import './PatientProfileCard.css';

const GENDER = { male: 'Nam', female: 'Nữ', other: 'Khác' };
const dmy = (v) => {
  if (!v) return '';
  const s = String(v);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s.split('-').reverse().join('/');
  return new Date(v).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
};
/** Tuổi = năm hiện tại − năm sinh (same rule as the BHYT discount) */
const ageOf = (dob) => (dob ? new Date().getFullYear() - Number(String(dob).slice(0, 4)) : null);
const maskPhone = (p) => (p && p.length >= 7 ? `${p.slice(0, 3)}***${p.slice(-4)}` : p || '');
const patientCode = (id) => `BN${String(id).padStart(6, '0')}`;

/**
 * Hồ sơ y tế điện tử of one patient, for staff (lễ tân, quản trị viên, bác sĩ).
 * Header: name, mã bệnh nhân, giới tính · tuổi. Tabs:
 *   Thông tin   – ngày sinh, SĐT (che bớt, bấm để hiện), CCCD, nhóm máu, dị ứng, bệnh nền, BHYT
 *   Lịch sử khám – one row per visit, "Chi tiết" opens the full record
 *   Đơn thuốc   – medicines grouped by visit
 * Props: patient, records, prescriptions, loading, onOpenRecord(id)
 */
const PatientProfileCard = ({ patient, records = [], prescriptions = [], loading = false, onOpenRecord, self = false, focusRecordId = null, onBookFollowUp = null }) => {
  // opened from the follow-up e-mail: land on the visit list with that visit highlighted
  const [tab, setTab] = useState(self && focusRecordId ? 'history' : 'info');
  const scrolled = useRef(false);
  const [showPhone, setShowPhone] = useState(self); // bệnh nhân xem hồ sơ của mình: hiện đủ số
  if (!patient) return null;

  const age = ageOf(patient.date_of_birth);
  const card = patient.insurance;
  const cardValid = card && card.insurance_expiry && card.insurance_expiry >= new Date().toISOString().slice(0, 10);

  // prescriptions grouped by visit, newest first
  const visits = [];
  prescriptions.forEach((p) => {
    let v = visits.find((x) => x.id === p.medical_record_id);
    if (!v) {
      v = { id: p.medical_record_id, date: p.appointment_ymd, code: p.booking_code, doctor: p.doctor_fullname, department: p.department_name, diagnosis: p.diagnosis, items: [] };
      visits.push(v);
    }
    v.items.push(p);
  });

  const info = [
    ['Ngày sinh', patient.date_of_birth ? dmy(patient.date_of_birth) : 'Chưa cập nhật'],
    ['Số điện thoại', (
      <button type="button" className="ppc-reveal" onClick={() => setShowPhone((s) => !s)} title={showPhone ? 'Ẩn bớt' : 'Hiện đầy đủ'}>
        {showPhone ? patient.phone : maskPhone(patient.phone)}
        <Icon name={showPhone ? 'eyeOff' : 'eye'} size="1em" className="ic-inline" />
      </button>
    )],
    ['CCCD', patient.citizen_id || 'Chưa cập nhật'],
    ['Nhóm máu', patient.blood_type || 'Chưa xác định'],
    ['Dị ứng', patient.allergies || 'Chưa ghi nhận'],
    ['Bệnh nền', patient.chronic_conditions || 'Chưa ghi nhận'],
    ['BHYT', card
      ? <>Có thẻ BHYT <small>{card.insurance_number} · hạn {dmy(card.insurance_expiry)}{cardValid ? '' : ' (đã hết hạn)'}</small></>
      : 'Chưa có thông tin thẻ']
  ];

  const tabs = [
    ['info', 'Thông tin'],
    ['history', `Lịch sử khám${records.length ? ` (${records.length})` : ''}`],
    ['rx', `Đơn thuốc${visits.length ? ` (${visits.length})` : ''}`]
  ];

  return (
    <section className="ppc" aria-label={`Hồ sơ y tế điện tử của ${patient.fullname}`}>
      <h2 className="ppc-title"><Icon name="heartPulse" size="1.1em" className="ic-inline" /> Hồ sơ y tế điện tử</h2>

      <div className="ppc-head">
        <div className="ppc-avatar" aria-hidden="true"><Icon name="user" size={30} /></div>
        <div>
          <div className="ppc-name">{patient.fullname}</div>
          <div className="ppc-sub">Mã bệnh nhân: {patientCode(patient.id)}</div>
          <div className="ppc-sub">
            {[GENDER[patient.gender], age !== null ? `${age} tuổi` : null].filter(Boolean).join(' · ') || 'Chưa cập nhật giới tính, tuổi'}
          </div>
        </div>
      </div>

      <div className="ppc-tabs" role="tablist">
        {tabs.map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} className={tab === key ? 'is-on' : ''} onClick={() => setTab(key)}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'info' && (
        <dl className="ppc-info" role="tabpanel">
          {info.map(([label, value]) => (
            <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
          ))}
        </dl>
      )}

      {tab === 'history' && (
        <div role="tabpanel">
          {loading ? <p className="ppc-empty">Đang tải…</p> : records.length === 0 ? (
            <p className="ppc-empty">{self ? 'Chưa có lịch sử khám bệnh.' : 'Đây là lần khám đầu tiên của bệnh nhân.'}</p>
          ) : (
            <div className="ppc-table-wrap">
              <table className="ppc-table">
                <thead>
                  <tr><th>Mã lịch hẹn</th><th>Ngày khám</th><th>Chuyên khoa</th><th>Bác sĩ</th><th>Chẩn đoán</th><th>Loại hình</th><th>Tái khám</th></tr>
                </thead>
                <tbody>
                  {records.map((r) => (
                    <tr
                      key={r.medical_record_id}
                      className={String(r.medical_record_id) === String(focusRecordId) ? 'is-focus' : ''}
                      ref={(el) => {
                        if (el && !scrolled.current && String(r.medical_record_id) === String(focusRecordId)) {
                          scrolled.current = true;
                          el.scrollIntoView({ block: 'center' });
                        }
                      }}
                      onClick={() => onOpenRecord && onOpenRecord(r.medical_record_id)}
                    >
                      <td><button type="button" className="ppc-code" onClick={(e) => { e.stopPropagation(); onOpenRecord && onOpenRecord(r.medical_record_id); }}>{r.booking_code || `HS-${r.medical_record_id}`}</button></td>
                      <td className="nowrap">{dmy(r.appointment_ymd || r.appointment_date)}{r.time_slot && <small>{String(r.time_slot).slice(0, 5)}</small>}</td>
                      <td>{String(r.department_name || '').replace(/^Khoa\s+/, '')}</td>
                      <td>{r.doctor_fullname}</td>
                      <td className="ppc-diag" title={r.diagnosis || ''}>{r.diagnosis || '—'}</td>
                      <td>{r.exam_type === 'insurance' ? 'BHYT' : 'Dịch vụ'}</td>
                      <td className="nowrap">
                        {r.reexamination_date ? dmy(r.reexamination_ymd || r.reexamination_date) : '—'}
                        {r.reexamination_date && self && onBookFollowUp && (
                          Number(r.followup_booked) ? (
                            <small className="ppc-followup-done">✓ Đã đặt lịch tái khám</small>
                          ) : (
                            <button
                              type="button"
                              className="ppc-followup-btn"
                              onClick={(e) => { e.stopPropagation(); onBookFollowUp(r); }}
                            >Đặt lịch tái khám</button>
                          )
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'rx' && (
        <div role="tabpanel">
          {loading ? <p className="ppc-empty">Đang tải…</p> : visits.length === 0 ? (
            <p className="ppc-empty">{self ? 'Chưa có đơn thuốc.' : 'Bệnh nhân chưa có đơn thuốc nào.'}</p>
          ) : visits.map((v) => (
            <div className="ppc-rx" key={v.id}>
              <div className="ppc-rx-head">
                <button type="button" className="ppc-code" onClick={() => onOpenRecord && onOpenRecord(v.id)}>{v.code || `HS-${v.id}`}</button>
                <span>{dmy(v.date)} · {v.doctor}{v.department ? ` · ${String(v.department).replace(/^Khoa\s+/, '')}` : ''}</span>
                {v.diagnosis && <em>Chẩn đoán: {v.diagnosis}</em>}
              </div>
              <table className="ppc-table ppc-rx-table">
                <thead><tr><th>Thuốc</th><th>Liều dùng</th><th className="num">Số lượng</th><th>Hướng dẫn</th></tr></thead>
                <tbody>
                  {v.items.map((p) => (
                    <tr key={p.id}>
                      <td><b>{p.medicine_name}</b></td>
                      <td>{p.dosage || '—'}</td>
                      <td className="num">{p.quantity} {p.unit || ''}</td>
                      <td>{p.instructions || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};

export default PatientProfileCard;
