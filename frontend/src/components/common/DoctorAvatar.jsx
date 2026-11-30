import React, { useState } from 'react';
import { API_BASE } from '../../config/api';

/** Link ảnh bác sĩ; ?v= đổi mỗi khi tải ảnh mới nên trình duyệt không giữ ảnh cũ */
export const doctorPhotoUrl = (doctorId, version) =>
  (doctorId && version ? `${API_BASE}/doctors/${doctorId}/photo?v=${version}` : null);

/**
 * Ảnh thật của bác sĩ; chưa có ảnh (hoặc ảnh lỗi) thì hiện `fallback` (chữ viết tắt / biểu tượng) như cũ.
 * Giữ nguyên class khung tròn của từng trang (hs-doc-avatar, dd-avatar, ...).
 */
const DoctorAvatar = ({ doctorId, version, name, className = '', fallback = null, as: Tag = 'div' }) => {
  const src = doctorPhotoUrl(doctorId, version);
  const [broken, setBroken] = useState(null);
  const show = src && broken !== src;
  return (
    <Tag className={`${className}${show ? ' has-photo' : ''}`} aria-hidden={show ? undefined : 'true'}>
      {show
        ? <img className="doc-photo-img" src={src} alt={name ? `Ảnh ${name}` : 'Ảnh bác sĩ'} loading="lazy" onError={() => setBroken(src)} />
        : fallback}
    </Tag>
  );
};

export default DoctorAvatar;
