import React, { useState } from 'react';
import axios from 'axios';
import { API_BASE } from '../../config/api';

/**
 * "Huỷ lịch hẹn" right on the booking result (form and AI assistant): ask once, then
 * PUT /appointments/:id/cancel with the patient's token. Works whether the fee is paid or not;
 * the server still applies the "at least 2 hours before" rule and its message is shown.
 * paid = the exam fee was actually paid (not BHYT / free) → warn it is not refunded.
 */
const CancelBookingButton = ({ appointmentId, paid = false, onCancelled, compact = false }) => {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const cancel = async () => {
    setBusy(true);
    setError('');
    try {
      await axios.put(`${API_BASE}/appointments/${appointmentId}/cancel`, {}, {
        headers: { Authorization: `Bearer ${localStorage.getItem('auth_token')}` }
      });
      setAsking(false);
      if (onCancelled) onCancelled();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Không thể huỷ lịch hẹn, vui lòng thử lại.');
    } finally {
      setBusy(false);
    }
  };

  const btn = {
    padding: compact ? '4px 10px' : '8px 16px',
    borderRadius: 8,
    cursor: busy ? 'wait' : 'pointer',
    fontWeight: 600,
    fontSize: compact ? '0.85rem' : '0.95rem'
  };

  if (!asking) {
    return (
      <div style={{ textAlign: 'center' }}>
        <button
          type="button"
          onClick={() => { setAsking(true); setError(''); }}
          style={{ ...btn, border: '1px solid #fca5a5', background: '#fff', color: '#dc2626' }}
        >
          Huỷ lịch hẹn
        </button>
      </div>
    );
  }

  return (
    <div role="alertdialog" style={{ border: '1px solid #fecaca', background: '#fef2f2', borderRadius: 10, padding: compact ? 10 : 14, textAlign: 'left' }}>
      <strong style={{ color: '#991b1b' }}>Huỷ lịch hẹn này?</strong>
      <div style={{ fontSize: '0.88rem', color: '#374151', marginTop: 4 }}>
        {paid
          ? <b style={{ color: '#b91c1c' }}>Phí khám đã thanh toán sẽ không được hoàn lại. </b>
          : 'Lịch chưa thanh toán sẽ được huỷ ngay, không mất phí. '}
        <span style={{ color: '#6b7280' }}>Chỉ huỷ được trước giờ khám ít nhất 2 giờ.</span>
      </div>
      {error && <div style={{ color: '#b91c1c', fontSize: '0.88rem', marginTop: 6 }}>{error}</div>}
      <div style={{ display: 'flex', gap: 8, marginTop: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
        <button type="button" onClick={() => setAsking(false)} disabled={busy}
          style={{ ...btn, border: '1px solid #d1d5db', background: '#fff', color: '#374151' }}>
          Không huỷ
        </button>
        <button type="button" onClick={cancel} disabled={busy}
          style={{ ...btn, border: 'none', background: '#dc2626', color: '#fff' }}>
          {busy ? 'Đang huỷ…' : 'Xác nhận huỷ'}
        </button>
      </div>
    </div>
  );
};

export default CancelBookingButton;
