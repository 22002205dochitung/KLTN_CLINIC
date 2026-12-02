import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { API_BASE } from '../../config/api';
import PatientProfileCard from './PatientProfileCard';
import MedicalRecordDetails from './MedicalRecordDetails';

/**
 * Bệnh nhân xem hồ sơ y tế điện tử của chính mình – cùng giao diện thẻ hồ sơ
 * mà lễ tân / quản trị viên / bác sĩ dùng (Thông tin · Lịch sử khám · Đơn thuốc).
 */
const MyMedicalProfile = ({ focusRecordId = null, onBookFollowUp = null }) => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [openId, setOpenId] = useState(null);

  useEffect(() => {
    let alive = true;
    axios.get(`${API_BASE}/medical-records/patient/me`, { headers: { Authorization: `Bearer ${localStorage.getItem('auth_token')}` } })
      .then((res) => { if (alive) setData(res.data.data); })
      .catch((err) => { if (alive) setError(err?.response?.data?.error?.message || 'Không thể tải hồ sơ y tế'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);

  if (openId) return <MedicalRecordDetails medicalRecordId={openId} onBack={() => setOpenId(null)} />;

  return (
    <div className="container" style={{ maxWidth: 1100, margin: '0 auto', padding: '24px 16px' }}>
      {error && <div className="ppc-empty" role="alert" style={{ color: '#c53030' }}>{error}</div>}
      {loading && !data && <div className="ppc-empty">Đang tải hồ sơ…</div>}
      {data && (
        <PatientProfileCard
          self
          patient={data.patient}
          records={data.records || []}
          prescriptions={data.prescriptions || []}
          loading={false}
          onOpenRecord={setOpenId}
          focusRecordId={focusRecordId}
          onBookFollowUp={onBookFollowUp}
        />
      )}
    </div>
  );
};

export default MyMedicalProfile;
