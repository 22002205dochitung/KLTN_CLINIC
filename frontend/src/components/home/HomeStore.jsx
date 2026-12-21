import React, { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import DoctorAvatar from '../common/DoctorAvatar';
import { API_BASE } from '../../config/api';
import './HomeStore.css';
import Icon from '../common/Icon';

const SLIDES = ['bia.png', 'bia2.png', 'bia3.png'];
// quick promo shown next to the banner (was a strip of 4 boxes under it)
const PROMO = [
  ['zap', 'Đặt lịch 30 giây', 'Không cần xếp hàng lấy số'],
  ['sparkles', 'Gợi ý thông minh', 'Chuyên khoa & giờ phù hợp với bạn'],
  ['qr', 'Check-in bằng QR', 'Quét mã, nhận số thứ tự ngay'],
  ['card', 'Thanh toán VietQR', 'Chuyển khoản nhanh, an toàn']
];
// icon per specialty (matched on the name, works for specialties added later too)
// [match, icon, accent colour]
const DEPT_ICONS = [
  [/tim/i, 'heartPulse', '#e11d48'], [/nhi/i, 'baby', '#f59e0b'], [/sản|phụ/i, 'mother', '#db2777'],
  [/mắt/i, 'eye', '#2563eb'], [/da/i, 'skin', '#ea580c'], [/tai|mũi|họng/i, 'ear', '#7c3aed'],
  [/ngoại/i, 'bandage', '#0891b2'], [/răng|nha/i, 'tooth', '#0d9488'], [/thần kinh/i, 'brain', '#9333ea'],
  [/nội|khám bệnh/i, 'stethoscope', '#108578']
];
const deptIcon = (name) => {
  const [, icon, color] = DEPT_ICONS.find(([re]) => re.test(name)) || [null, 'hospital', '#108578'];
  return { icon, color };
};
const shortDept = (name) => String(name).replace(/^Khoa\s+/i, '').replace(/^Khám Bệnh - /i, '');
const initials = (name) => String(name || '').replace(/^(ThS\.)?\s*BS\.\s*/i, '').split(/\s+/).slice(-2).map((w) => w[0]).join('').toUpperCase();

/**
 * HomeStore - trang chủ kiểu thương mại điện tử: banner + lối tắt (đặt lịch do Trợ lý THCT đảm nhận), cam kết dịch vụ,
 * danh mục chuyên khoa, bác sĩ nổi bật, quy trình khám và số liệu.
 */
const HomeStore = ({ user, onNavigate, onBook }) => {
  const [slide, setSlide] = useState(0);
  const [promo, setPromo] = useState(0); // highlighted line of the promo card
  const [data, setData] = useState({ departments: [], doctors: [] });

  useEffect(() => {
    const t = setInterval(() => setSlide((s) => (s + 1) % SLIDES.length), 5000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    const t = setInterval(() => setPromo((p) => (p + 1) % PROMO.length), 2500);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    axios.get(`${API_BASE}/doctors`)
      .then((res) => setData({ departments: res.data.data.departments || [], doctors: res.data.data.doctors || [] }))
      .catch(() => {});
  }, []);

  const openDepartments = data.departments.filter((d) => d.doctor_count > 0);
  const featured = useMemo(() => [...data.doctors]
    .sort((a, b) => (b.avg_rating || 0) - (a.avg_rating || 0) || (b.experience_years || 0) - (a.experience_years || 0))
    .slice(0, 4), [data.doctors]);
  const stats = {
    doctors: data.doctors.length,
    departments: openDepartments.length,
    visits: data.doctors.reduce((s, d) => s + (d.patients_seen || 0), 0),
    rating: (() => {
      const rated = data.doctors.filter((d) => d.avg_rating !== null);
      return rated.length ? (rated.reduce((s, d) => s + d.avg_rating, 0) / rated.length).toFixed(1) : '5.0';
    })()
  };
  const canBook = !user || user.role !== 'doctor';

  return (
    <div className="hs">
      {/* ---------- Hero banner (booking is done with the Trợ lý THCT assistant) ---------- */}
      <section className="hs-hero">
        <div className="hs-banner" aria-label="Banner">
          {SLIDES.map((img, i) => (
            <div
              key={img}
              className={`hs-slide ${i === slide ? 'is-on' : ''}`}
              style={{ backgroundImage: `url(${process.env.PUBLIC_URL}/img/${img})` }}
              aria-hidden={i !== slide}
            />
          ))}
          <div className="hs-dots">
            {SLIDES.map((img, i) => (
              <button key={img} type="button" className={i === slide ? 'is-on' : ''} onClick={() => setSlide(i)} aria-label={`Ảnh ${i + 1}`} />
            ))}
          </div>
        </div>

        <aside className="hs-promo" aria-label="Vì sao chọn THCT Clinic">
          <div className="hs-promo-head">
            <span className="hs-promo-badge">THCT CLINIC</span>
            <h3>Đặt khám thông minh chỉ trong 30 giây</h3>
          </div>
          <ul className="hs-promo-list">
            {PROMO.map(([icon, title, text], i) => (
              <li key={title} className={i === promo ? 'is-on' : ''} onMouseEnter={() => setPromo(i)}>
                <span className="hs-promo-icon" aria-hidden="true"><Icon name={icon} size={18} strokeWidth={2} /></span>
                <span><b>{title}</b><small>{text}</small></span>
              </li>
            ))}
          </ul>
          {canBook && (
            <button type="button" className="hs-promo-cta" onClick={() => onBook({})}><Icon name="calendar" size={18} strokeWidth={2.2} /> Đặt lịch ngay</button>
          )}
        </aside>
      </section>

      {/* ---------- Shortcuts ---------- */}
      <nav className="hs-quick-links hs-shortcuts" aria-label="Lối tắt">
        {!canBook && <button type="button" onClick={() => onNavigate('doctor-queue')}><i><Icon name="megaphone" /></i><span>Bàn gọi số</span></button>}
        <button type="button" onClick={() => onNavigate(user ? 'appointment-history' : 'booking')}><i><Icon name="calendar" /></i><span>Lịch hẹn</span></button>
        <button type="button" onClick={() => onNavigate(user ? 'my-qr' : 'booking')}><i><Icon name="qr" /></i><span>Mã QR</span></button>
        <button type="button" onClick={() => onNavigate('queue-board')}><i><Icon name="queue" /></i><span>Hàng đợi</span></button>
        <button type="button" onClick={() => onNavigate('doctors')}><i><Icon name="doctor" /></i><span>Bác sĩ</span></button>
      </nav>

      {/* ---------- Specialties ---------- */}
      <section className="hs-section">
        <div className="hs-section-head">
          <h2>Chuyên khoa</h2>
          <button type="button" onClick={() => onNavigate('doctors')}>Xem tất cả →</button>
        </div>
        <div className="hs-depts">
          {data.departments.map((d) => (
            <button
              key={d.id}
              type="button"
              className={`hs-dept ${d.doctor_count ? '' : 'is-off'}`}
              onClick={() => onNavigate('doctors', { departmentId: d.id })}
              disabled={!d.doctor_count}
              title={d.description || ''}
            >
              <span className="hs-dept-icon" aria-hidden="true" style={{ '--dept': deptIcon(d.name).color }}>
                <Icon name={deptIcon(d.name).icon} size={26} />
              </span>
              <b>{shortDept(d.name)}</b>
              <small>{d.doctor_count ? `${d.doctor_count} bác sĩ` : 'Sắp mở'}</small>
            </button>
          ))}
        </div>
      </section>

      {/* ---------- Featured doctors ---------- */}
      {featured.length > 0 && (
        <section className="hs-section">
          <div className="hs-section-head">
            <h2>Bác sĩ nổi bật</h2>
            <button type="button" onClick={() => onNavigate('doctors')}>Tìm bác sĩ khác →</button>
          </div>
          <div className="hs-doctors">
            {featured.map((d) => (
              <article
                key={d.id}
                className="hs-doc is-clickable"
                role="button"
                tabIndex={0}
                aria-label={`Xem chi tiết ${d.name}`}
                onClick={() => onNavigate('doctors', { departmentId: d.department_id, openDoctorId: d.id })}
                onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onNavigate('doctors', { departmentId: d.department_id, openDoctorId: d.id }); } }}
              >
                <DoctorAvatar className="hs-doc-avatar" doctorId={d.id} version={d.photo_version} name={d.name} fallback={initials(d.name)} />
                <h3>{d.name}</h3>
                <div className="hs-doc-dept">{shortDept(d.department_name)}</div>
                <div className="hs-doc-meta">
                  {d.avg_rating !== null ? <span className="hs-star">★ {d.avg_rating}</span> : <span className="hs-new">Mới</span>}
                  {d.experience_years !== null && <span>{d.experience_years} năm KN</span>}
                  {d.room && <span>P.{d.room}</span>}
                </div>
                {d.expertise.length > 0 && <p className="hs-doc-exp">{d.expertise.slice(0, 2).join(' · ')}</p>}
                <div className="hs-doc-actions">
                  <button type="button" className="hs-btn-outline is-ghost" onClick={(e) => { e.stopPropagation(); onNavigate('doctors', { departmentId: d.department_id, openDoctorId: d.id }); }}>
                    Xem chi tiết
                  </button>
                  {canBook && (
                    <button type="button" className="hs-btn-outline" onClick={(e) => { e.stopPropagation(); onBook({ departmentId: d.department_id, doctorId: d.id }); }}>
                      Đặt lịch
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* ---------- How it works ---------- */}
      <section className="hs-section">
        <div className="hs-section-head"><h2>Khám bệnh chỉ với 4 bước</h2></div>
        <ol className="hs-steps">
          {[
            ['calendar', 'Đặt lịch online', 'Chọn chuyên khoa, bác sĩ, giờ trống – hoặc để hệ thống gợi ý.'],
            ['card', 'Thanh toán', 'Chuyển khoản VietQR, trả tại quầy hoặc khám BHYT.'],
            ['qr', 'Quét QR check-in', 'Đưa mã QR cho lễ tân, nhận số thứ tự.'],
            ['stethoscope', 'Vào khám', 'Theo dõi số trên điện thoại & màn hình, nghe loa gọi số.']
          ].map(([icon, title, text], i, all) => (
            <li key={title} className="hs-step">
              <div className="hs-step-icon" aria-hidden="true">
                <Icon name={icon} size={20} strokeWidth={2} />
              </div>
              <div className="hs-step-body">
                <b>{title}</b>
                <small>{text}</small>
              </div>
              {i < all.length - 1 && (
                <span className="hs-step-arrow" aria-hidden="true">
                  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M5 12h13M13 6l6 6-6 6" />
                  </svg>
                </span>
              )}
            </li>
          ))}
        </ol>
      </section>

      {/* ---------- Numbers ---------- */}
      <section className="hs-stats">
        <div><b>{stats.doctors}</b><span>Bác sĩ</span></div>
        <div><b>{stats.departments}</b><span>Chuyên khoa</span></div>
        <div><b>{stats.visits}+</b><span>Lượt khám</span></div>
        <div><b>★ {stats.rating}</b><span>Đánh giá trung bình</span></div>
      </section>
    </div>
  );
};

export default HomeStore;
