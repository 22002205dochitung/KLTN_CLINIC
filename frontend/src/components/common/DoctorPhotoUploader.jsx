import React, { useRef, useState } from 'react';
import axios from 'axios';
import { API_BASE } from '../../config/api';
import DoctorAvatar from './DoctorAvatar';
import Icon from './Icon';

const SIZE = 480; // ảnh vuông 480x480 – đủ nét cho thẻ bác sĩ, chỉ ~40-80 KB
const authHeader = () => ({ Authorization: `Bearer ${localStorage.getItem('auth_token')}` });
const errorText = (err, fallback) => err?.response?.data?.error?.message || err?.response?.data?.message || fallback;

/** Cắt giữa thành hình vuông, thu nhỏ và nén JPEG ngay trên trình duyệt trước khi gửi */
const shrink = (file) => new Promise((resolve, reject) => {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const sx = (img.naturalWidth - side) / 2;
    // ảnh chân dung: lấy phần trên nhiều hơn để không mất đầu
    const sy = img.naturalHeight > img.naturalWidth ? (img.naturalHeight - side) * 0.2 : (img.naturalHeight - side) / 2;
    const out = Math.min(SIZE, side);
    const canvas = document.createElement('canvas');
    canvas.width = out;
    canvas.height = out;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, out, out);
    ctx.drawImage(img, sx, sy, side, side, 0, 0, out, out);
    URL.revokeObjectURL(url);
    resolve(canvas.toDataURL('image/jpeg', 0.85));
  };
  img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('bad image')); };
  img.src = url;
});

/**
 * Tải / đổi / xoá ảnh thật của bác sĩ.
 * Admin dùng trong "Hồ sơ" bác sĩ; bác sĩ dùng ở trang Hồ sơ của mình.
 */
const DoctorPhotoUploader = ({ doctorId, version, name, onChanged }) => {
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [current, setCurrent] = useState(version || null);

  const pick = async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (!/^image\//.test(file.type)) { setError('Hãy chọn file ảnh (JPG, PNG…)'); return; }
    if (file.size > 15 * 1024 * 1024) { setError('Ảnh quá lớn (tối đa 15 MB)'); return; }
    setBusy(true);
    setError('');
    try {
      const image = await shrink(file);
      const res = await axios.put(`${API_BASE}/doctors/${doctorId}/photo`, { image }, { headers: authHeader() });
      const v = res.data?.data?.photo_version || Date.now();
      setCurrent(v);
      onChanged && onChanged(v);
    } catch (err) {
      setError(err.message === 'bad image' ? 'Không đọc được ảnh này, hãy thử ảnh khác' : errorText(err, 'Không thể tải ảnh lên'));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!window.confirm('Xoá ảnh của bác sĩ này?')) return;
    setBusy(true);
    setError('');
    try {
      await axios.delete(`${API_BASE}/doctors/${doctorId}/photo`, { headers: authHeader() });
      setCurrent(null);
      onChanged && onChanged(null);
    } catch (err) {
      setError(errorText(err, 'Không thể xoá ảnh'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="doc-photo-uploader">
      <DoctorAvatar className="doc-photo-preview" doctorId={doctorId} version={current} name={name}
        fallback={<Icon name="user" size="40%" />} />
      <div className="doc-photo-actions">
        <strong>Ảnh bác sĩ</strong>
        <small>Hiện ở trang chủ, trang Bác sĩ và khi đặt lịch. Nên dùng ảnh chân dung, mặt ở giữa.</small>
        <div className="doc-photo-buttons">
          <button type="button" className="doc-photo-btn is-primary" disabled={busy} onClick={() => input.current && input.current.click()}>
            {busy ? 'Đang xử lý…' : current ? 'Đổi ảnh' : 'Tải ảnh lên'}
          </button>
          {current && (
            <button type="button" className="doc-photo-btn" disabled={busy} onClick={remove}>Xoá ảnh</button>
          )}
        </div>
        {error && <small className="doc-photo-error">{error}</small>}
      </div>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={pick} />
    </div>
  );
};

export default DoctorPhotoUploader;
