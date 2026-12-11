import React, { useState, useEffect } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import axios from 'axios';
import QRCode from 'qrcode';
import { bookingCodeOf } from '../appointments/bookingCode';
import './MyQRCode.css';
import { API_BASE } from '../../config/api';

import Icon from '../common/Icon';
import QueueTicket from '../appointments/QueueTicket';
const MyQRCode = () => {
  const { user } = useAuth();
  const [appointments, setAppointments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedAppointment, setSelectedAppointment] = useState(null);
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState('');

  useEffect(() => {
    if (user) {
      loadMyAppointments();
    }
  }, [user]);

  // Generate QR code when appointment is selected
  useEffect(() => {
    if (selectedAppointment && selectedAppointment.qr_code_token) {
      generateQRCode(selectedAppointment.qr_code_token);
    }
  }, [selectedAppointment]);

  const generateQRCode = async (token) => {
    try {
      const dataUrl = await QRCode.toDataURL(token, {
        width: 300,
        margin: 2,
        color: {
          dark: '#000000',
          light: '#FFFFFF'
        }
      });
      setQrCodeDataUrl(dataUrl);
    } catch (err) {
      console.error('Error generating QR code:', err);
      setError('Không thể tạo mã QR');
    }
  };

  const loadMyAppointments = async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem('auth_token');
      const response = await axios.get(
        `${API_BASE}/appointments/my-appointments`,
        { headers: { 'Authorization': `Bearer ${token}` } }
      );

      if (response.data.success) {
        // API returns { upcoming, past, total }; a QR is only useful for upcoming, not-yet-checked-in visits
        const data = response.data.appointments || {};
        const list = Array.isArray(data) ? data : (data.upcoming || []);
        // the number + check-in QR come once the fee is paid (khám dịch vụ: phí khám, khám BHYT: phí giữ chỗ)
        setAppointments(list.filter((apt) => ['booked', 'checked_in'].includes(apt.status)
          && (apt.status === 'checked_in' || apt.payment_status === 'paid' || !(Number(apt.consultation_fee) > 0))));
      }
    } catch (err) {
      setError('Không thể tải danh sách lịch hẹn');
      console.error('Load appointments error:', err);
    } finally {
      setLoading(false);
    }
  };

  const formatDate = (dateString) => {
    const date = new Date(dateString);
    return date.toLocaleDateString('vi-VN', { 
      weekday: 'long',
      year: 'numeric', 
      month: 'long', 
      day: 'numeric' 
    });
  };

  const getStatusBadge = (status) => {
    const statusMap = {
      'booked': { label: 'Đã đặt', class: 'status-booked' },
      'checked_in': { label: 'Đã check-in', class: 'status-checked-in' },
      'completed': { label: 'Hoàn thành', class: 'status-completed' },
      'cancelled': { label: 'Đã hủy', class: 'status-cancelled' }
    };
    const info = statusMap[status] || { label: status, class: '' };
    return <span className={`status-badge ${info.class}`}>{info.label}</span>;
  };

  // Generate QR Code URL (using qrcode library from booking)
  const generateQRDataUrl = (qrToken) => {
    // This assumes QR was generated during booking
    // In real app, regenerate or fetch from backend
    return `data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==`;
  };

  if (!user || user.role !== 'patient') {
    return (
      <div className="my-qr-container">
        <div className="access-denied">
          <h2><Icon name="ban" size="1em" className="ic-inline" /> Không có quyền truy cập</h2>
          <p>Chức năng này chỉ dành cho bệnh nhân.</p>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="my-qr-container">
        <div className="loading">
          <div className="spinner"></div>
          <p>Đang tải lịch hẹn...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="my-qr-container">
      <div className="my-qr-card">
        <div className="qr-header">
          <h1><Icon name="phone" size="1em" className="ic-inline" /> Mã QR Của Tôi</h1>
          <p>Số thứ tự, phòng khám và mã QR của các lịch hẹn sắp tới</p>
        </div>

        {error && (
          <div className="alert alert-error">
            <span><Icon name="alert" size="1em" className="ic-inline" /></span>
            <span>{error}</span>
          </div>
        )}

        {appointments.length === 0 ? (
          <div className="no-appointments">
            <div className="empty-icon"><Icon name="calendar" size="1em" className="ic-inline" /></div>
            <h3>Chưa có lịch hẹn</h3>
            <p>Bạn chưa có lịch hẹn sắp tới. Mã QR hiện ở đây sau khi thanh toán (khám dịch vụ: phí khám, khám BHYT: phí giữ chỗ).</p>
            <p>Vui lòng đặt lịch khám trước khi đến phòng khám.</p>
          </div>
        ) : (
          <>
            {!selectedAppointment ? (
              <div className="appointments-list">
                <h3>Chọn lịch hẹn để hiển thị mã QR:</h3>
                <div className="appointments-grid">
                  {appointments.map((apt) => (
                    <div 
                      key={apt.id}
                      className="appointment-card"
                      onClick={() => setSelectedAppointment(apt)}
                    >
                      <div className="apt-header">
                        <span className="apt-id">{bookingCodeOf(apt)}</span>
                        {getStatusBadge(apt.status)}
                      </div>
                      <QueueTicket appointment={apt} compact showHint={false} />
                      <div className="apt-info">
                        <div className="info-row">
                          <span className="icon"><Icon name="doctor" size="1em" className="ic-inline" /></span>
                          <span>{apt.doctor_name}</span>
                        </div>
                        <div className="info-row">
                          <span className="icon"><Icon name="hospital" size="1em" className="ic-inline" /></span>
                          <span>{apt.department_name}</span>
                        </div>
                        <div className="info-row">
                          <span className="icon"><Icon name="calendar" size="1em" className="ic-inline" /></span>
                          <span>{formatDate(apt.appointment_date)}</span>
                        </div>
                        <div className="info-row">
                          <span className="icon"><Icon name="clock" size="1em" className="ic-inline" /></span>
                          <span>{apt.time_slot}</span>
                        </div>
                      </div>
                      <button className="btn-view-qr">
                        Xem mã QR →
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="qr-display">
                <button 
                  className="btn-back"
                  onClick={() => setSelectedAppointment(null)}
                >
                  ← Quay lại
                </button>

                <QueueTicket appointment={selectedAppointment} />
                <div className="qr-showcase">
                  <div className="qr-code-large">
                    {/* Display Real QR Code Image */}
                    <div className="qr-token-display">
                      {qrCodeDataUrl ? (
                        <div className="qr-visual">
                          <img 
                            src={qrCodeDataUrl} 
                            alt="QR Check-in Code" 
                            className="qr-image"
                          />
                        </div>
                      ) : (
                        <div className="qr-visual">
                          <div className="qr-loading">
                            <div className="spinner"></div>
                            <p>Đang tạo mã QR...</p>
                          </div>
                        </div>
                      )}
                      <p className="qr-token-text">{selectedAppointment.qr_code_token}</p>
                    </div>
                  </div>

                  <div className="appointment-details">
                    <h3>Thông tin lịch khám</h3>
                    <div className="detail-row">
                      <span className="label">Mã lịch hẹn:</span>
                      <span className="value">{bookingCodeOf(selectedAppointment)}</span>
                    </div>
                    <div className="detail-row">
                      <span className="label">Bác sĩ:</span>
                      <span className="value">{selectedAppointment.doctor_name}</span>
                    </div>
                    <div className="detail-row">
                      <span className="label">Khoa:</span>
                      <span className="value">{selectedAppointment.department_name}</span>
                    </div>
                    <div className="detail-row">
                      <span className="label">Ngày khám:</span>
                      <span className="value">{formatDate(selectedAppointment.appointment_date)}</span>
                    </div>
                    <div className="detail-row">
                      <span className="label">Khung giờ:</span>
                      <span className="value">{selectedAppointment.time_slot}</span>
                    </div>
                  </div>
                </div>

                <div className="qr-instructions-box">
                  <h4><Icon name="clipboard" size="1em" className="ic-inline" /> Hướng dẫn sử dụng:</h4>
                  {selectedAppointment.exam_type === 'insurance' && selectedAppointment.status !== 'checked_in' ? (
                    <ol>
                      <li>Đến <strong>quầy tiếp nhận BHYT</strong> trước giờ hẹn 15–30 phút, mang thẻ BHYT (hoặc CCCD gắn chip)</li>
                      <li>Chờ màn hình / loa gọi <strong>số tiếp nhận</strong> của bạn</li>
                      <li>Đưa mã QR này cho lễ tân để đối chiếu và xác minh thẻ BHYT</li>
                      <li>Lễ tân cấp <strong>số khám và phòng khám</strong> – đến phòng khám chờ gọi số</li>
                    </ol>
                  ) : (
                    <ol>
                      <li>Đến thẳng <strong>phòng khám {selectedAppointment.room || ''}</strong> trước giờ hẹn 10–15 phút</li>
                      <li>Ngồi chờ, bác sĩ gọi theo <strong>số thứ tự khám</strong> ở trên (không cần qua quầy tiếp nhận)</li>
                      <li>Vắng mặt khi được gọi: báo bác sĩ hoặc lễ tân để được gọi lại</li>
                      <li>Mã QR dùng để đối chiếu lịch hẹn khi cần</li>
                    </ol>
                  )}
                  <div className="tip-box">
                    <strong><Icon name="bulb" size="1em" className="ic-inline" /> Mẹo:</strong> Tăng độ sáng màn hình để dễ quét hơn
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default MyQRCode;
