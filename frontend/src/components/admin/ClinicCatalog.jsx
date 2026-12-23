import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { API_BASE } from '../../config/api';
import '../payment/CashierDesk.css';

import Icon from '../common/Icon';
import DoctorAvatar from '../common/DoctorAvatar';
import DoctorPhotoUploader from '../common/DoctorPhotoUploader';
import ModalBrand from '../common/ModalBrand';
import { DoctorProfile } from '../doctors/DoctorDirectory';
const authHeader = () => ({ Authorization: `Bearer ${localStorage.getItem('auth_token')}` });
const errorText = (err, fallback) =>
  err?.response?.data?.error?.message || err?.response?.data?.message || fallback;
// so "nguyen" finds "Nguyễn" and "dung" finds "Dũng"
const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
const isActive = (row) => row.is_active === undefined || row.is_active === null || Number(row.is_active) === 1;
const ymdVi = (ymd) => (ymd ? ymd.split('-').reverse().join('/') : '');

/** "Không thể xoá ... Hãy vô hiệu hoá thay vì xoá" + the button that does it (UC alt flow 6.2) */
const DeactivateSuggestion = ({ text, busy, onDeactivate, onCancel }) => (
  <div className="cashier-alert cashier-alert-error" role="alert">
    <Icon name="alert" size="1em" className="ic-inline" /> {text}{' '}
    <button type="button" className="cashier-btn cashier-btn-danger cashier-btn-sm" disabled={busy} onClick={onDeactivate}>
      {busy ? 'Đang xử lý…' : 'Vô hiệu hoá'}
    </button>{' '}
    <button type="button" className="cashier-btn cashier-btn-ghost cashier-btn-sm" onClick={onCancel}>Đóng</button>
  </div>
);

/** Upcoming bookings of a doctor / department just deactivated: not cancelled, the staff calls these patients */
const UpcomingToCall = ({ info, onClose }) => {
  if (!info) return null;
  return (
    <div className="cashier-alert cashier-alert-success" role="status">
      {info.rows.length === 0 ? (
        <>✓ {info.title}: không có lịch hẹn sắp tới nào bị ảnh hưởng.</>
      ) : (
        <>
          <strong>{info.title}: còn {info.rows.length} lịch hẹn sắp tới.</strong> Các lịch này không bị huỷ tự động — vui lòng gọi báo bệnh nhân đổi bác sĩ hoặc đổi lịch:
          <ul style={{ margin: '6px 0 0', paddingLeft: 20 }}>
            {info.rows.map((r) => (
              <li key={r.id}>
                {ymdVi(r.appointment_date)} {String(r.time_slot || '').slice(0, 5)} – {r.patient_name} ({r.patient_phone || 'không có SĐT'})
                {r.doctor_name ? ` · BS ${r.doctor_name}` : ''}
              </li>
            ))}
          </ul>
        </>
      )}{' '}
      <button type="button" className="cashier-btn cashier-btn-ghost cashier-btn-sm" onClick={onClose}>Đóng</button>
    </div>
  );
};

/**
 * ClinicCatalog - Quản lý chuyên khoa & bác sĩ (Admin) – UC 3.2.4.24 / 3.2.4.25
 * API: /api/admin/departments (CRUD + /:id/active), /api/admin/doctors (GET, PUT, DELETE + /:id/active).
 * Khoa / bác sĩ còn lịch hẹn hoặc ca trực thì không xoá được: hệ thống đề xuất vô hiệu hoá (ẩn khỏi đặt lịch,
 * bác sĩ không đăng nhập được, lịch sử giữ nguyên).
 * Thêm bác sĩ mới: đổi vai trò tài khoản thành "Bác sĩ" trong Quản lý người dùng, sau đó gán chuyên khoa tại đây.
 */
const ClinicCatalog = ({ initialTab = 'departments', onBack, onNavigate }) => {
  const [tab, setTab] = useState(initialTab);

  return (
    <div className="cashier-container">
      <div className="cashier-header">
        <div>
          <h1><Icon name="hospital" size="1em" className="ic-inline" /> Chuyên khoa & Bác sĩ</h1>
          <p className="cashier-subtitle">Quản lý danh mục khoa phòng và phân công bác sĩ</p>
        </div>
        {onBack && <button className="cashier-btn cashier-btn-secondary" onClick={onBack}>← Về Dashboard</button>}
      </div>

      <div className="cashier-tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'departments'} className={`cashier-tab ${tab === 'departments' ? 'active' : ''}`} onClick={() => setTab('departments')}>
          Chuyên khoa
        </button>
        <button role="tab" aria-selected={tab === 'doctors'} className={`cashier-tab ${tab === 'doctors' ? 'active' : ''}`} onClick={() => setTab('doctors')}>
          Bác sĩ
        </button>
      </div>

      {tab === 'departments' ? <DepartmentsTab /> : <DoctorsTab onNavigate={onNavigate} />}
    </div>
  );
};

const DepartmentsTab = () => {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [form, setForm] = useState({ id: null, name: '', description: '' });
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [suggest, setSuggest] = useState(null);   // { dept, text } – cannot delete, deactivate instead
  const [upcoming, setUpcoming] = useState(null); // { title, rows } after a deactivation
  const [busy, setBusy] = useState(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const res = await axios.get(`${API_BASE}/admin/departments`, { headers: authHeader() });
      setItems(res.data.data || []);
    } catch (err) {
      setError(errorText(err, 'Không thể tải danh sách chuyên khoa'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const save = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) {
      setError('Tên chuyên khoa không được để trống');
      return;
    }
    try {
      setSaving(true);
      setError('');
      const body = { name: form.name.trim(), description: form.description.trim() || null };
      if (form.id) {
        await axios.put(`${API_BASE}/admin/departments/${form.id}`, body, { headers: authHeader() });
        setMessage(`Đã cập nhật "${body.name}"`);
      } else {
        await axios.post(`${API_BASE}/admin/departments`, body, { headers: authHeader() });
        setMessage(`Đã thêm "${body.name}"`);
      }
      setForm({ id: null, name: '', description: '' });
      load();
    } catch (err) {
      setError(errorText(err, 'Không thể lưu chuyên khoa'));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (dept) => {
    try {
      setError('');
      setSuggest(null);
      await axios.delete(`${API_BASE}/admin/departments/${dept.id}`, { headers: authHeader() });
      setMessage(`Đã xoá "${dept.name}"`);
      setConfirmDelete(null);
      load();
    } catch (err) {
      setConfirmDelete(null);
      if (err?.response?.data?.error?.canDeactivate && isActive(dept)) {
        setSuggest({ dept, text: errorText(err, 'Không thể xoá chuyên khoa') });
      } else {
        setError(errorText(err, 'Không thể xoá chuyên khoa'));
      }
    }
  };

  const setActive = async (dept, active) => {
    try {
      setBusy(dept.id);
      setError('');
      setSuggest(null);
      const res = await axios.put(`${API_BASE}/admin/departments/${dept.id}/active`, { active }, { headers: authHeader() });
      setMessage(res.data.message || '');
      setUpcoming(active ? null : { title: `Khoa ${dept.name}`, rows: res.data.data?.upcoming || [] });
      load();
    } catch (err) {
      setError(errorText(err, 'Không thể cập nhật trạng thái khoa'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      {message && <div className="cashier-alert cashier-alert-success">✓ {message}</div>}
      {error && <div className="cashier-alert cashier-alert-error"><Icon name="alert" size="1em" className="ic-inline" /> {error}</div>}
      {suggest && (
        <DeactivateSuggestion text={suggest.text} busy={busy === suggest.dept.id}
          onDeactivate={() => setActive(suggest.dept, false)} onCancel={() => setSuggest(null)} />
      )}
      <UpcomingToCall info={upcoming} onClose={() => setUpcoming(null)} />

      <form className="cashier-filters" onSubmit={save}>
        <input
          className="cashier-input"
          style={{ flex: '1 1 220px' }}
          placeholder="Tên chuyên khoa"
          value={form.name}
          onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
        />
        <input
          className="cashier-input"
          style={{ flex: '2 1 300px' }}
          placeholder="Mô tả (không bắt buộc)"
          value={form.description}
          onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
        />
        <button type="submit" className="cashier-btn cashier-btn-primary" disabled={saving}>
          {form.id ? 'Lưu thay đổi' : '+ Thêm chuyên khoa'}
        </button>
        {form.id && (
          <button type="button" className="cashier-btn cashier-btn-ghost" onClick={() => setForm({ id: null, name: '', description: '' })}>
            Huỷ sửa
          </button>
        )}
      </form>

      {loading ? (
        <div className="cashier-empty">Đang tải…</div>
      ) : (
        <div className="cashier-table-wrap">
          <table className="cashier-table">
            <thead>
              <tr>
                <th>Chuyên khoa</th>
                <th className="num">Số bác sĩ</th>
                <th>Trạng thái</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {items.map((d) => (
                <tr key={d.id} style={isActive(d) ? undefined : { opacity: 0.65 }}>
                  <td>
                    <div className="cell-main">{d.name}</div>
                    <div className="cell-sub">{d.description}</div>
                  </td>
                  <td className="num">{d.doctor_count}</td>
                  <td>{isActive(d) ? 'Đang hoạt động' : <strong>Đã vô hiệu hoá</strong>}</td>
                  <td className="actions">
                    {confirmDelete === d.id ? (
                      <>
                        <button className="cashier-btn cashier-btn-secondary cashier-btn-sm" onClick={() => setConfirmDelete(null)}>Không</button>{' '}
                        <button className="cashier-btn cashier-btn-danger cashier-btn-sm" onClick={() => remove(d)}>Xác nhận xoá</button>
                      </>
                    ) : (
                      <>
                        <button
                          className="cashier-btn cashier-btn-secondary cashier-btn-sm"
                          onClick={() => { setForm({ id: d.id, name: d.name, description: d.description || '' }); setMessage(''); }}
                        >
                          Sửa
                        </button>{' '}
                        <button
                          className="cashier-btn cashier-btn-ghost cashier-btn-sm"
                          disabled={busy === d.id}
                          title={isActive(d) ? 'Ẩn khoa khỏi đặt lịch, giữ nguyên lịch sử' : 'Cho khoa nhận lịch khám trở lại'}
                          onClick={() => { setMessage(''); setActive(d, !isActive(d)); }}
                        >
                          {isActive(d) ? 'Vô hiệu hoá' : 'Kích hoạt lại'}
                        </button>{' '}
                        <button
                          className="cashier-btn cashier-btn-danger cashier-btn-sm"
                          onClick={() => { setConfirmDelete(d.id); setMessage(''); setSuggest(null); }}
                        >
                          Xoá
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
};

const DoctorsTab = ({ onNavigate }) => {
  const [doctors, setDoctors] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [saving, setSaving] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [profileOf, setProfileOf] = useState(null);
  const [viewOf, setViewOf] = useState(null); // doctor shown as the patient sees it (read-only)
  const [query, setQuery] = useState('');
  const [deptFilter, setDeptFilter] = useState(''); // '' = all, 'none' = no department yet, else department id
  const [confirmDelete, setConfirmDelete] = useState(null); // doctor_id waiting for "Xác nhận xoá"
  const [suggest, setSuggest] = useState(null);             // { doc, text } – cannot delete, deactivate instead
  const [upcoming, setUpcoming] = useState(null);           // { title, rows } after a deactivation
  const [busy, setBusy] = useState(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const [docRes, depRes] = await Promise.all([
        axios.get(`${API_BASE}/admin/doctors`, { headers: authHeader() }),
        axios.get(`${API_BASE}/admin/departments`, { headers: authHeader() })
      ]);
      setDoctors(docRes.data.data || []);
      setDepartments(depRes.data.data || []);
      setDrafts({});
    } catch (err) {
      setError(errorText(err, 'Không thể tải danh sách bác sĩ'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const draftOf = (doc) => drafts[doc.doctor_id] || { department_id: doc.department_id ?? '', degree: doc.degree ?? '' };
  const setDraft = (doc, patch) => setDrafts((d) => ({ ...d, [doc.doctor_id]: { ...draftOf(doc), ...patch } }));

  const save = async (doc) => {
    const draft = draftOf(doc);
    if (!draft.department_id) {
      setError('Vui lòng chọn chuyên khoa cho bác sĩ');
      return;
    }
    try {
      setSaving(doc.doctor_id);
      setError('');
      await axios.put(
        `${API_BASE}/admin/doctors/${doc.doctor_id}`,
        { department_id: Number(draft.department_id), degree: draft.degree.trim() || null },
        { headers: authHeader() }
      );
      setMessage(`Đã cập nhật ${doc.fullname}`);
      load();
    } catch (err) {
      setError(errorText(err, 'Không thể cập nhật bác sĩ'));
    } finally {
      setSaving(null);
    }
  };

  const remove = async (doc) => {
    try {
      setBusy(doc.doctor_id);
      setError('');
      setSuggest(null);
      const res = await axios.delete(`${API_BASE}/admin/doctors/${doc.doctor_id}`, { headers: authHeader() });
      setMessage(res.data.message || `Đã xoá bác sĩ ${doc.fullname}`);
      load();
    } catch (err) {
      if (err?.response?.data?.error?.canDeactivate && isActive(doc)) {
        setSuggest({ doc, text: errorText(err, 'Không thể xoá bác sĩ') });
      } else {
        setError(errorText(err, 'Không thể xoá bác sĩ'));
      }
    } finally {
      setConfirmDelete(null);
      setBusy(null);
    }
  };

  const setActive = async (doc, active) => {
    try {
      setBusy(doc.doctor_id);
      setError('');
      setSuggest(null);
      const res = await axios.put(`${API_BASE}/admin/doctors/${doc.doctor_id}/active`, { active }, { headers: authHeader() });
      setMessage(res.data.message || '');
      setUpcoming(active ? null : { title: `Bác sĩ ${doc.fullname}`, rows: res.data.data?.upcoming || [] });
      load();
    } catch (err) {
      setError(errorText(err, 'Không thể cập nhật trạng thái bác sĩ'));
    } finally {
      setBusy(null);
    }
  };

  const unassigned = doctors.filter((d) => !d.department_id).length;

  const q = fold(query.trim());
  const digits = query.replace(/\D/g, '');
  const roomQ = q.replace(/^phong\s*/, ''); // "phòng 101" or "101"
  const shown = doctors.filter((d) => {
    if (deptFilter === 'none' && d.department_id) return false;
    if (deptFilter && deptFilter !== 'none' && String(d.department_id) !== deptFilter) return false;
    if (!q) return true;
    return fold(`${d.fullname} ${d.email} ${d.degree || ''}`).includes(q)
      || (Boolean(d.room) && Boolean(roomQ) && fold(d.room) === roomQ)
      || (digits.length >= 3 && String(d.phone || '').includes(digits));
  });
  const filtering = Boolean(query.trim() || deptFilter);

  return (
    <>
      <p className="cashier-subtitle" style={{ margin: '0 0 12px', fontSize: 14 }}>
        Thêm bác sĩ: vào{' '}
        <button type="button" className="cashier-btn cashier-btn-ghost cashier-btn-sm" onClick={() => onNavigate && onNavigate('user-management')}>
          Quản lý người dùng
        </button>{' '}
        đổi vai trò tài khoản thành "Bác sĩ", rồi gán chuyên khoa tại đây. Bác sĩ chưa có chuyên khoa sẽ không xuất hiện khi đặt lịch.
      </p>
      {unassigned > 0 && (
        <div className="cashier-alert cashier-alert-error">
          <Icon name="alert" size="1em" className="ic-inline" /> {unassigned} bác sĩ chưa được gán chuyên khoa{' '}
          {deptFilter !== 'none' && (
            <button type="button" className="cashier-btn cashier-btn-ghost cashier-btn-sm" onClick={() => { setDeptFilter('none'); setQuery(''); }}>
              Xem các bác sĩ này
            </button>
          )}
        </div>
      )}
      {message && <div className="cashier-alert cashier-alert-success">✓ {message}</div>}
      {error && <div className="cashier-alert cashier-alert-error"><Icon name="alert" size="1em" className="ic-inline" /> {error}</div>}
      {suggest && (
        <DeactivateSuggestion text={suggest.text} busy={busy === suggest.doc.doctor_id}
          onDeactivate={() => setActive(suggest.doc, false)} onCancel={() => setSuggest(null)} />
      )}
      <UpcomingToCall info={upcoming} onClose={() => setUpcoming(null)} />

      <div className="cashier-filters" role="search">
        <input
          type="search"
          className="cashier-input cashier-search"
          placeholder="Tìm theo tên, SĐT, email, phòng…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Tìm bác sĩ"
        />
        <select className="cashier-input" value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)} aria-label="Lọc theo chuyên khoa">
          <option value="">Tất cả chuyên khoa</option>
          <option value="none">— Chưa gán chuyên khoa —</option>
          {departments.map((dep) => <option key={dep.id} value={String(dep.id)}>{dep.name}</option>)}
        </select>
        {filtering && (
          <button type="button" className="cashier-btn cashier-btn-ghost" onClick={() => { setQuery(''); setDeptFilter(''); }}>
            Xoá lọc
          </button>
        )}
      </div>
      {!loading && filtering && (
        <p className="cashier-subtitle" style={{ margin: '-6px 0 12px', fontSize: 14 }} aria-live="polite">
          Tìm thấy {shown.length} / {doctors.length} bác sĩ
        </p>
      )}

      {loading ? (
        <div className="cashier-empty">Đang tải…</div>
      ) : shown.length === 0 ? (
        <div className="cashier-empty">Không tìm thấy bác sĩ phù hợp. Thử tên không dấu hoặc vài số cuối của số điện thoại.</div>
      ) : (
        <div className="cashier-table-wrap">
          <table className="cashier-table">
            <thead>
              <tr>
                <th>Bác sĩ</th>
                <th>Chuyên khoa</th>
                <th>Học vị</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {shown.map((doc) => {
                const draft = draftOf(doc);
                const changed = String(draft.department_id) !== String(doc.department_id ?? '') || (draft.degree || '') !== (doc.degree || '');
                return (
                  <tr key={doc.doctor_id} style={isActive(doc) ? undefined : { opacity: 0.65 }}>
                    <td>
                      <div className="cc-doc-name">
                        <DoctorAvatar className="cc-doc-thumb" doctorId={doc.doctor_id} version={doc.photo_version} name={doc.fullname}
                          fallback={<Icon name="user" size="55%" />} />
                        <div>
                          <div className="cell-main"><button type="button" className="cc-doc-link" onClick={() => setViewOf(doc)} title="Xem chi tiết bác sĩ">{doc.fullname}</button></div>
                          <div className="cell-sub">{doc.email} · {doc.phone}{doc.role !== 'doctor' ? ' · (không còn vai trò bác sĩ)' : ''}</div>
                          {!isActive(doc) && <div className="cell-sub"><strong>Đã vô hiệu hoá</strong> – không nhận lịch mới, không đăng nhập được</div>}
                        </div>
                      </div>
                    </td>
                    <td>
                      <select
                        className="cashier-input"
                        value={draft.department_id}
                        onChange={(e) => setDraft(doc, { department_id: e.target.value })}
                        aria-label={`Chuyên khoa của ${doc.fullname}`}
                      >
                        <option value="">— Chưa gán —</option>
                        {departments.map((dep) => <option key={dep.id} value={dep.id}>{dep.name}</option>)}
                      </select>
                    </td>
                    <td>
                      <input
                        className="cashier-input"
                        value={draft.degree}
                        placeholder="VD: Bác sĩ CKI"
                        onChange={(e) => setDraft(doc, { degree: e.target.value })}
                        aria-label={`Học vị của ${doc.fullname}`}
                      />
                    </td>
                    <td className="actions">
                      <button className="cashier-btn cashier-btn-primary cashier-btn-sm" disabled={!changed || saving !== null} onClick={() => save(doc)}>
                        {saving === doc.doctor_id ? 'Đang lưu…' : 'Lưu'}
                      </button>{' '}
                      <button className="cashier-btn cashier-btn-ghost cashier-btn-sm" onClick={() => setViewOf(doc)} title="Xem như bệnh nhân thấy ở trang Bác sĩ">
                        Xem chi tiết
                      </button>{' '}
                      <button className="cashier-btn cashier-btn-ghost cashier-btn-sm" disabled={!doc.department_id} onClick={() => setProfileOf(doc)}
                        title={doc.department_id ? 'Ảnh, giới thiệu, kinh nghiệm, phòng khám – hiện ở trang "Bác sĩ"' : 'Gán chuyên khoa trước'}>
                        Hồ sơ & ảnh
                      </button>{' '}
                      <button className="cashier-btn cashier-btn-ghost cashier-btn-sm" disabled={busy === doc.doctor_id}
                        title={isActive(doc) ? 'Ẩn khỏi đặt lịch và khoá đăng nhập, giữ nguyên lịch sử khám' : 'Cho bác sĩ nhận lịch và đăng nhập trở lại'}
                        onClick={() => { setMessage(''); setConfirmDelete(null); setActive(doc, !isActive(doc)); }}>
                        {isActive(doc) ? 'Vô hiệu hoá' : 'Kích hoạt lại'}
                      </button>{' '}
                      {confirmDelete === doc.doctor_id ? (
                        <>
                          <button className="cashier-btn cashier-btn-secondary cashier-btn-sm" onClick={() => setConfirmDelete(null)}>Không</button>{' '}
                          <button className="cashier-btn cashier-btn-danger cashier-btn-sm" disabled={busy === doc.doctor_id} onClick={() => remove(doc)}>
                            Xác nhận xoá
                          </button>
                        </>
                      ) : (
                        <button className="cashier-btn cashier-btn-danger cashier-btn-sm"
                          onClick={() => { setConfirmDelete(doc.doctor_id); setMessage(''); setSuggest(null); }}>
                          Xoá
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {viewOf && <DoctorProfile id={viewOf.doctor_id} onClose={() => setViewOf(null)} readOnly />}
      {profileOf && (
        <DoctorProfileDialog
          doc={profileOf}
          onClose={() => setProfileOf(null)}
          onSaved={(text) => { setProfileOf(null); setMessage(text); load(); }}
          onPhoto={(v) => {
            setDoctors((list) => list.map((x) => (x.doctor_id === profileOf.doctor_id ? { ...x, photo_version: v } : x)));
            setMessage(v ? `Đã cập nhật ảnh ${profileOf.fullname}` : `Đã xoá ảnh ${profileOf.fullname}`);
          }}
        />
      )}
    </>
  );
};

/** Public profile of a doctor (shown on the "Bác sĩ" page): room, bio, experience, expertise */
const DoctorProfileDialog = ({ doc, onClose, onSaved, onPhoto }) => {
  const [form, setForm] = useState({
    room: doc.room || '',
    experience_years: doc.experience_years ?? '',
    expertise: doc.expertise || '',
    bio: doc.bio || ''
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await axios.put(`${API_BASE}/admin/doctors/${doc.doctor_id}`, {
        department_id: doc.department_id,
        degree: doc.degree,
        room: form.room,
        experience_years: form.experience_years === '' ? null : Number(form.experience_years),
        expertise: form.expertise,
        bio: form.bio
      }, { headers: authHeader() });
      onSaved(`Đã cập nhật hồ sơ ${doc.fullname}`);
    } catch (err) {
      setError(errorText(err, 'Không thể lưu hồ sơ'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="cashier-modal-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="cashier-modal" role="dialog" aria-modal="true" aria-label={`Hồ sơ ${doc.fullname}`} onSubmit={submit}>
        <ModalBrand />
        <div className="cashier-modal-header">
          <h2>Hồ sơ: {doc.fullname}</h2>
          <button type="button" className="cashier-modal-close btn-close-text" onClick={onClose} aria-label="Đóng">Đóng</button>
        </div>
        <div className="cashier-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <DoctorPhotoUploader doctorId={doc.doctor_id} version={doc.photo_version} name={doc.fullname} onChanged={onPhoto} />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <label className="cashier-label">Phòng khám
              <input className="cashier-input" value={form.room} maxLength={20} onChange={(e) => set('room', e.target.value)} placeholder="VD: 101" />
            </label>
            <label className="cashier-label">Số năm kinh nghiệm
              <input className="cashier-input" type="number" min="0" max="70" value={form.experience_years} onChange={(e) => set('experience_years', e.target.value)} />
            </label>
          </div>
          <label className="cashier-label">Thế mạnh chuyên môn (cách nhau dấu phẩy)
            <input className="cashier-input" value={form.expertise} maxLength={255} onChange={(e) => set('expertise', e.target.value)} placeholder="VD: Tăng huyết áp, Suy tim" />
          </label>
          <label className="cashier-label">Giới thiệu
            <textarea className="cashier-input" rows="4" maxLength={2000} value={form.bio} onChange={(e) => set('bio', e.target.value)} />
          </label>
          {error && <div className="cashier-alert cashier-alert-error">{error}</div>}
        </div>
        <div className="cashier-modal-footer">
          <button type="button" className="cashier-btn cashier-btn-secondary" onClick={onClose} disabled={saving}>Huỷ</button>
          <button type="submit" className="cashier-btn cashier-btn-primary" disabled={saving}>{saving ? 'Đang lưu…' : 'Lưu hồ sơ'}</button>
        </div>
      </form>
    </div>
  );
};

export default ClinicCatalog;
