import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { API_BASE } from '../../config/api';
import MedicalRecordDetails from './MedicalRecordDetails';
import PatientProfileCard from './PatientProfileCard';
import { useAuth } from '../../contexts/AuthContext';
import '../payment/CashierDesk.css';

import Icon from '../common/Icon';
const authHeader = () => ({ Authorization: `Bearer ${localStorage.getItem('auth_token')}` });
const errorText = (err, fallback) =>
  err?.response?.data?.error?.message || err?.response?.data?.message || fallback;
const formatDate = (value) => (value ? new Date(value).toLocaleDateString('vi-VN') : '—');

/**
 * PatientRecordsLookup - Tra cứu hồ sơ y tế cho nhân viên (lễ tân, bác sĩ, admin)
 *   1. Tìm bệnh nhân theo tên / SĐT / email
 *   2. Xem danh sách hồ sơ khám của bệnh nhân
 *   3. Mở chi tiết hồ sơ (chẩn đoán, đơn thuốc)
 *
 * Trước đây trang "Hồ sơ y tế" luôn gọi API dành cho bệnh nhân nên nhân viên chỉ thấy lỗi 403.
 */
const PatientRecordsLookup = ({ initialPatient = null }) => {
  const { user } = useAuth();
  const role = user?.role;
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false);
  const [patient, setPatient] = useState(initialPatient);
  const [records, setRecords] = useState([]);
  const [prescriptions, setPrescriptions] = useState([]);
  const [profile, setProfile] = useState(null); // hồ sơ hành chính: ngày sinh, nhóm máu, dị ứng, BHYT…
  const [loadingRecords, setLoadingRecords] = useState(false);
  const [selectedRecordId, setSelectedRecordId] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(null); // patient id waiting for "Xác nhận xoá"
  const [deleting, setDeleting] = useState(false);
  const isAdmin = role === 'admin';

  const search = async (e) => {
    e?.preventDefault();
    if (query.trim().length < 2) {
      setError('Nhập ít nhất 2 ký tự để tìm kiếm');
      return;
    }
    try {
      setSearching(true);
      setError('');
      setMessage('');
      setConfirmDelete(null);
      const res = await axios.get(`${API_BASE}/users/search`, { params: { query: query.trim() }, headers: authHeader() });
      setResults(res.data.users || []);
      setSearched(true);
    } catch (err) {
      setError(errorText(err, 'Không thể tìm kiếm bệnh nhân'));
    } finally {
      setSearching(false);
    }
  };

  // Admin only. The server refuses patients with appointments or payments so no visit history is lost.
  const removePatient = async (u) => {
    try {
      setDeleting(true);
      setError('');
      setMessage('');
      await axios.delete(`${API_BASE}/users/${u.id}`, { headers: authHeader() });
      setResults((list) => list.filter((x) => x.id !== u.id));
      setMessage(`Đã xoá bệnh nhân ${u.fullName} (${u.phone || 'không có SĐT'})`);
    } catch (err) {
      setError(errorText(err, 'Không thể xoá bệnh nhân'));
    } finally {
      setDeleting(false);
      setConfirmDelete(null);
    }
  };

  useEffect(() => {
    if (!patient) return;
    let cancelled = false;
    (async () => {
      try {
        setLoadingRecords(true);
        setError('');
        const res = await axios.get(`${API_BASE}/medical-records/patient/${patient.id}`, { headers: authHeader() });
        if (!cancelled) {
          setRecords(res.data.data?.records || []);
          setPrescriptions(res.data.data?.prescriptions || []);
          setProfile(res.data.data?.patient || null);
        }
      } catch (err) {
        if (!cancelled) setError(errorText(err, 'Không thể tải hồ sơ bệnh nhân'));
      } finally {
        if (!cancelled) setLoadingRecords(false);
      }
    })();
    return () => { cancelled = true; };
  }, [patient]);

  if (selectedRecordId) {
    return <MedicalRecordDetails medicalRecordId={selectedRecordId} onBack={() => setSelectedRecordId(null)} />;
  }

  return (
    <div className="cashier-container">
      <div className="cashier-header">
        <div>
          <h1><Icon name="search" size="1em" className="ic-inline" /> Tra cứu hồ sơ bệnh nhân</h1>
          <p className="cashier-subtitle">
            {role === 'doctor'
              ? 'Tìm bệnh nhân đã khám hoặc có lịch hẹn với bạn – theo họ tên, số điện thoại hoặc email'
              : role === 'receptionist'
                ? 'Lễ tân: tìm bệnh nhân theo họ tên, số điện thoại hoặc email để xem thông tin, lịch sử khám và đơn thuốc'
                : 'Quản trị viên: tìm mọi bệnh nhân theo họ tên, số điện thoại hoặc email'}
          </p>
        </div>
        {patient && (
          <button className="cashier-btn cashier-btn-secondary" onClick={() => { setPatient(null); setRecords([]); setPrescriptions([]); setProfile(null); }}>
            ← Danh sách tìm kiếm
          </button>
        )}
      </div>

      {error && <div className="cashier-alert cashier-alert-error"><Icon name="alert" size="1em" className="ic-inline" /> {error}</div>}
      {message && !patient && <div className="cashier-alert cashier-alert-success">✓ {message}</div>}

      {!patient && (
        <>
          <form className="cashier-filters" onSubmit={search}>
            <input
              type="search"
              className="cashier-input cashier-search"
              placeholder="VD: Nguyễn Văn An, 0912345678…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoFocus
            />
            <button type="submit" className="cashier-btn cashier-btn-primary" disabled={searching}>
              {searching ? 'Đang tìm…' : 'Tìm kiếm'}
            </button>
          </form>

          {searched && results.length === 0 && (
            <div className="cashier-empty">Không tìm thấy bệnh nhân phù hợp</div>
          )}

          {results.length > 0 && isAdmin && (
            <p className="cashier-hint" style={{ margin: '0 0 8px' }}>
              Chỉ xoá được bệnh nhân chưa có lịch hẹn hay giao dịch (vd. hồ sơ tạo trùng). Bệnh nhân đã khám được giữ lại để không mất lịch sử khám.
            </p>
          )}

          {results.length > 0 && (
            <div className="cashier-table-wrap">
              <table className="cashier-table">
                <thead>
                  <tr>
                    <th>Bệnh nhân</th>
                    <th>Số điện thoại</th>
                    <th className="num">Lịch hẹn</th>
                    <th>Lần khám gần nhất</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {results.map((u) => (
                    <tr key={u.id}>
                      <td>
                        <div className="cell-main">{u.fullName}</div>
                        <div className="cell-sub">{u.isGuest ? 'Khách (chưa có tài khoản)' : u.email}</div>
                      </td>
                      <td>{u.phone}</td>
                      <td className="num">{u.appointmentCount}</td>
                      <td>{formatDate(u.lastAppointmentDate)}</td>
                      <td className="actions">
                        {confirmDelete === u.id ? (
                          <>
                            <button className="cashier-btn cashier-btn-secondary cashier-btn-sm" onClick={() => setConfirmDelete(null)} disabled={deleting}>
                              Không
                            </button>{' '}
                            <button className="cashier-btn cashier-btn-danger cashier-btn-sm" onClick={() => removePatient(u)} disabled={deleting}>
                              {deleting ? 'Đang xoá…' : 'Xác nhận xoá'}
                            </button>
                          </>
                        ) : (
                          <>
                            <button className="cashier-btn cashier-btn-primary cashier-btn-sm" onClick={() => setPatient(u)}>
                              Xem hồ sơ
                            </button>
                            {isAdmin && (
                              <>
                                {' '}
                                <button
                                  className="cashier-btn cashier-btn-danger cashier-btn-sm"
                                  disabled={u.appointmentCount > 0}
                                  title={u.appointmentCount > 0 ? 'Bệnh nhân đã có lịch hẹn – giữ lại để không mất lịch sử khám' : 'Xoá bệnh nhân này'}
                                  onClick={() => { setConfirmDelete(u.id); setMessage(''); setError(''); }}
                                >
                                  Xoá
                                </button>
                              </>
                            )}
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
      )}

      {patient && (
        <PatientProfileCard
          patient={profile || { id: patient.id, fullname: patient.fullName, phone: patient.phone, date_of_birth: patient.dateOfBirth }}
          records={records}
          prescriptions={prescriptions}
          loading={loadingRecords}
          onOpenRecord={setSelectedRecordId}
        />
      )}
    </div>
  );
};

export default PatientRecordsLookup;
