import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { API_BASE } from '../../config/api';

const authHeader = () => ({ Authorization: `Bearer ${localStorage.getItem('auth_token')}` });

/** Bác sĩ tự cập nhật hồ sơ hiển thị trên trang "Bác sĩ": học vị, kinh nghiệm, giới thiệu, thế mạnh chuyên môn */
const MyDoctorProfile = () => {
  const [info, setInfo] = useState(null);
  const [form, setForm] = useState({ degree: '', experience_years: '', bio: '', expertise: '' });
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState({ type: '', text: '' });

  const fill = (d) => setForm({
    degree: d.degree || '',
    experience_years: d.experience_years === '' || d.experience_years == null ? '' : String(d.experience_years),
    bio: d.bio || '',
    expertise: (d.expertise || []).join(', ')
  });

  useEffect(() => {
    axios.get(`${API_BASE}/doctors/me/profile`, { headers: authHeader() })
      .then((r) => { setInfo(r.data.data); fill(r.data.data); })
      .catch(() => setInfo(null));
  }, []);

  if (!info) return null;

  const set = (k) => (e) => { setForm((f) => ({ ...f, [k]: e.target.value })); setMsg({ type: '', text: '' }); };

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMsg({ type: '', text: '' });
    try {
      const res = await axios.put(`${API_BASE}/doctors/me/profile`, form, { headers: authHeader() });
      setInfo(res.data.data);
      fill(res.data.data);
      setMsg({ type: 'ok', text: 'Đã lưu. Thông tin mới hiện ngay trên trang "Bác sĩ".' });
    } catch (err) {
      setMsg({ type: 'err', text: err.response?.data?.error?.message || 'Không lưu được, vui lòng thử lại.' });
    } finally {
      setSaving(false);
    }
  };

  const field = { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 14, fontWeight: 600 };
  const input = { padding: '9px 12px', border: '1px solid #cbd5e1', borderRadius: 8, font: 'inherit', fontWeight: 400 };

  return (
    <form onSubmit={save} style={{ margin: '16px 24px 0', padding: 16, border: '1px solid #e2e8f0', borderRadius: 12, display: 'grid', gap: 12 }}>
      <h3 style={{ margin: 0, fontSize: 17 }}>Hồ sơ bác sĩ hiển thị cho bệnh nhân</h3>
      <small style={{ color: '#64748b' }}>
        {info.department_name}{info.room ? ` · Phòng ${info.room}` : ''} – khoa và phòng do quản trị viên sắp xếp.
      </small>
      <label style={field}>Học hàm / học vị
        <input style={input} value={form.degree} onChange={set('degree')} maxLength={50} placeholder="VD: ThS.BS, Bác sĩ Chuyên khoa I" />
      </label>
      <label style={field}>Số năm kinh nghiệm
        <input style={input} type="number" min="0" max="70" value={form.experience_years} onChange={set('experience_years')} placeholder="VD: 8" />
      </label>
      <label style={field}>Thế mạnh chuyên môn <small style={{ fontWeight: 400, color: '#64748b' }}>(cách nhau bằng dấu phẩy)</small>
        <input style={input} value={form.expertise} onChange={set('expertise')} maxLength={255} placeholder="VD: Mụn trứng cá, Viêm da cơ địa" />
      </label>
      <label style={field}>Giới thiệu bản thân
        <textarea style={{ ...input, minHeight: 100, resize: 'vertical' }} value={form.bio} onChange={set('bio')} maxLength={2000} placeholder="Quá trình học tập, công tác, phương châm khám bệnh…" />
        <small style={{ fontWeight: 400, color: '#64748b', textAlign: 'right' }}>{form.bio.length}/2000</small>
      </label>
      {msg.text && <div role="status" style={{ color: msg.type === 'ok' ? '#0f766e' : '#b91c1c', fontSize: 14 }}>{msg.text}</div>}
      <div><button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Đang lưu…' : 'Lưu hồ sơ'}</button></div>
    </form>
  );
};

export default MyDoctorProfile;
