import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { API_BASE } from '../../config/api';
import Icon from '../common/Icon';

const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('auth_token')}` } });

/**
 * Admin dashboard: e-mail reminders (nhắc lịch khám qua email).
 * Shows whether real e-mail is configured, how many reminders went out today,
 * and lets the admin send the due reminders right away.
 */
const EmailReminderPanel = () => {
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);

  const load = useCallback(() => {
    axios.get(`${API_BASE}/admin/reminders`, auth())
      .then((res) => setStatus(res.data.data))
      .catch(() => setStatus(null));
  }, []);
  useEffect(() => { load(); }, [load]);

  const runNow = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const res = await axios.post(`${API_BASE}/admin/reminders/run`, null, auth());
      setMessage({ type: 'ok', text: res.data.message });
      setStatus(res.data.data.status);
    } catch (err) {
      setMessage({ type: 'error', text: err.response?.data?.error?.message || 'Không gửi được email nhắc lịch' });
    } finally {
      setBusy(false);
    }
  };

  if (!status) return null;
  const sent = status.sent_today;
  const box = { background: '#fff', border: '1px solid #e3ece9', borderRadius: 14, padding: '16px 18px', margin: '16px 0' };
  const stat = (n, label) => (
    <div style={{ flex: '1 1 120px', padding: '10px 12px', background: '#f6f9fa', borderRadius: 10 }}>
      <div style={{ fontSize: 22, fontWeight: 700, color: '#0f2a26' }}>{n}</div>
      <div style={{ fontSize: 13, color: '#64748b' }}>{label}</div>
    </div>
  );

  return (
    <section style={box} aria-label="Nhắc lịch khám qua email">
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <h3 style={{ margin: 0, fontSize: 17, color: '#0f2a26', display: 'flex', alignItems: 'center', gap: 8 }}>
          <Icon name="mail" size="1em" className="ic-inline" /> Nhắc lịch khám qua email
        </h3>
        <span style={{
          fontSize: 12.5, fontWeight: 700, padding: '3px 10px', borderRadius: 999,
          background: status.mode === 'email' ? '#ecfdf5' : '#fff7ed', color: status.mode === 'email' ? '#047857' : '#c2410c'
        }}>
          {status.mode === 'email' ? 'Đang gửi email thật' : 'Chế độ demo – chưa cấu hình SMTP'}
        </span>
        <button
          type="button"
          onClick={runNow}
          disabled={busy}
          style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 6, height: 36, padding: '0 14px', border: 'none', borderRadius: 9, background: '#108578', color: '#fff', fontWeight: 600, cursor: 'pointer' }}
        >
          <Icon name="mail" size="1em" className="ic-inline" /> {busy ? 'Đang gửi…' : 'Gửi nhắc lịch ngay'}
        </button>
      </div>
      <p style={{ margin: '8px 0 12px', fontSize: 13.5, color: '#64748b' }}>
        Tự động: trước 1 ngày, trước giờ khám {status.hours_before} giờ, và trước ngày tái khám {status.followup_days} ngày nếu bệnh nhân chưa đặt lịch
        (mail “trước 1 ngày” và “tái khám” chỉ gửi trong khung {status.send_window}).
      </p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {stat(sent.day, 'Nhắc trước 1 ngày (hôm nay)')}
        {stat(sent.soon, 'Nhắc trước giờ khám (hôm nay)')}
        {stat(sent.followup, 'Nhắc tái khám (hôm nay)')}
        {stat(status.waiting_tomorrow, 'Lịch ngày mai chờ nhắc')}
        {stat(status.without_email, 'Lịch không có email')}
      </div>
      {message && (
        <div style={{ marginTop: 10, padding: '8px 12px', borderRadius: 9, fontSize: 13.5, background: message.type === 'ok' ? '#ecfdf5' : '#fef2f2', color: message.type === 'ok' ? '#065f46' : '#b91c1c' }}>
          {message.text}
        </div>
      )}
    </section>
  );
};

export default EmailReminderPanel;
