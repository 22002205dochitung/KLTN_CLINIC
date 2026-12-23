import React, { useState, useEffect } from 'react';
import { getPatientMedicalHistory } from '../../services/medicalRecordsService';
import './MedicalRecords.css';

import Icon from '../common/Icon';
/**
 * MedicalHistory Component
 * 
 * Displays list of patient's medical records from getPatientMedicalHistory API
 * Shows appointment date, doctor name, department, symptoms, diagnosis
 * Click record to view details
 * Order by appointment_date DESC
 * 
 * Requirements: 6.1, 6.2, 6.3, 6.4, 6.5
 */
const MedicalHistory = ({ onViewDetails }) => {
  const [medicalRecords, setMedicalRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    loadMedicalHistory();
  }, []);

  const loadMedicalHistory = async () => {
    try {
      setLoading(true);
      setError('');
      const response = await getPatientMedicalHistory();
      
      // Handle different response formats
      let records = [];
      if (Array.isArray(response)) {
        records = response;
      } else if (response && Array.isArray(response.data)) {
        records = response.data;
      } else if (response && Array.isArray(response.records)) {
        records = response.records;
      } else if (response && response.medicalRecords && Array.isArray(response.medicalRecords)) {
        records = response.medicalRecords;
      }
      
      // the API names the doctor doctor_fullname
      setMedicalRecords(records.map((r) => ({ ...r, doctor_name: r.doctor_name || r.doctor_fullname })));
    } catch (err) {
      console.error('Error loading medical history:', err);
      setError(err.message || 'Không thể tải hồ sơ y tế. Vui lòng thử lại sau.');
    } finally {
      setLoading(false);
    }
  };

  /** 09/11/2026 */
  const shortDate = (value) => {
    if (!value) return '';
    const ymd = String(value).slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(ymd) && String(value).length === 10) return ymd.split('-').reverse().join('/');
    return new Date(value).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
  };
  const money = (n) => `${Math.round(Number(n) || 0).toLocaleString('vi-VN')}đ`;


  if (loading) {
    return (
      <div className="medical-records-page">
        <div className="medical-records-container">
          <div className="loading-container">
            <div className="loading-spinner"></div>
            <p className="loading-text">Đang tải hồ sơ y tế...</p>
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="medical-records-page">
        <div className="medical-records-container">
          <div className="error-container">
            <div className="error-icon"><Icon name="alert" size="1em" className="ic-inline" /></div>
            <p className="error-text">{error}</p>
            <button className="btn btn-primary" onClick={loadMedicalHistory}>
              Thử lại
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (medicalRecords.length === 0) {
    return (
      <div className="medical-records-page">
        <div className="medical-records-container">
          <div className="medical-records-header">
            <h1><Icon name="clipboard" size="1em" className="ic-inline" /> Hồ Sơ Y Tế</h1>
            <p>Lịch sử khám bệnh và điều trị của bạn</p>
          </div>
          <div className="empty-state">
            <div className="empty-icon"><Icon name="file" size="1em" className="ic-inline" /></div>
            <h3>Chưa có lịch sử khám bệnh</h3>
            <p>Bạn chưa có lịch sử khám bệnh nào được hoàn thành.</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="medical-records-page">
      <div className="medical-records-container">
        <div className="medical-records-header">
          <h1><Icon name="clipboard" size="1em" className="ic-inline" /> Hồ Sơ Y Tế</h1>
          <p>Lịch sử khám bệnh và điều trị của bạn</p>
        </div>

        <div className="medical-records-content">
          <div className="records-stats">
            <div className="stat-card">
              <div className="stat-icon"><Icon name="chart" size="1em" className="ic-inline" /></div>
              <div className="stat-info">
                <div className="stat-value">{medicalRecords.length}</div>
                <div className="stat-label">Lượt khám</div>
              </div>
            </div>
            <div className="stat-card">
              <div className="stat-icon"><Icon name="hospital" size="1em" className="ic-inline" /></div>
              <div className="stat-info">
                <div className="stat-value">
                  {new Set(medicalRecords.map(r => r.department_name)).size}
                </div>
                <div className="stat-label">Chuyên khoa</div>
              </div>
            </div>
            <div className="stat-card">
              <div className="stat-icon"><Icon name="doctor" size="1em" className="ic-inline" /></div>
              <div className="stat-info">
                <div className="stat-value">
                  {new Set(medicalRecords.map(r => r.doctor_name)).size}
                </div>
                <div className="stat-label">Bác sĩ</div>
              </div>
            </div>
          </div>

          <div className="records-list">
            <h3 className="section-title">Lịch sử khám bệnh</h3>
            {/* One visit per row; the booking code opens the details */}
            <div className="mr-table-wrap">
              <table className="mr-table">
                <thead>
                  <tr>
                    <th>Mã lịch hẹn</th>
                    <th>Ngày khám</th>
                    <th>Chuyên khoa</th>
                    <th>Bác sĩ</th>
                    <th>Chẩn đoán</th>
                    <th>Loại hình</th>
                    <th className="num">Phí khám</th>
                    <th className="num">Đơn thuốc</th>
                    <th>Tái khám</th>
                  </tr>
                </thead>
                <tbody>
                  {medicalRecords.map((record) => {
                    const open = () => onViewDetails && onViewDetails(record.medical_record_id);
                    return (
                      <tr key={record.medical_record_id} onClick={open}>
                        <td>
                          <button type="button" className="mr-code" onClick={(e) => { e.stopPropagation(); open(); }}>
                            {record.booking_code || `HS-${record.medical_record_id}`}
                          </button>
                        </td>
                        <td className="nowrap">
                          {shortDate(record.appointment_ymd || record.appointment_date)}
                          {record.time_slot && <small>{String(record.time_slot).slice(0, 5)}</small>}
                        </td>
                        <td>{String(record.department_name || '').replace(/^Khoa\s+/, '')}</td>
                        <td>{record.doctor_name}</td>
                        <td className="mr-diag" title={[record.diagnosis, record.symptoms && `Triệu chứng: ${record.symptoms}`].filter(Boolean).join(' · ')}>
                          {record.diagnosis || '—'}
                        </td>
                        <td>{record.exam_type === 'insurance' ? 'BHYT' : 'Dịch vụ'}</td>
                        <td className="num">{record.consultation_fee != null ? money(record.consultation_fee) : '—'}</td>
                        <td className="num">{Number(record.prescription_count) || 0}</td>
                        <td className="nowrap">{record.reexamination_date ? shortDate(record.reexamination_ymd || record.reexamination_date) : '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default MedicalHistory;
