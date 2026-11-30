import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { API_BASE } from '../../config/api';
import DoctorPhotoUploader from '../common/DoctorPhotoUploader';

/** Bác sĩ tự đổi ảnh của mình (trang Hồ sơ) */
const MyDoctorPhoto = ({ name }) => {
  const [info, setInfo] = useState(null);
  useEffect(() => {
    axios.get(`${API_BASE}/doctors/me/photo-info`, { headers: { Authorization: `Bearer ${localStorage.getItem('auth_token')}` } })
      .then((r) => setInfo(r.data.data))
      .catch(() => setInfo(null));
  }, []);
  if (!info) return null;
  return (
    <div style={{ padding: '0 24px', marginTop: 16 }}>
      <DoctorPhotoUploader doctorId={info.doctor_id} version={info.photo_version} name={name} />
    </div>
  );
};

export default MyDoctorPhoto;
