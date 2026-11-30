import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { API_BASE } from '../../config/api';

const authHeader = () => ({ Authorization: `Bearer ${localStorage.getItem('auth_token')}` });
const errorText = (err, fallback) => err?.response?.data?.error?.message || err?.response?.data?.message || fallback;

/** Gửi mã 6 số tới email của tài khoản rồi nhập mã ngay tại trang Hồ sơ */
const EmailVerifyBox = ({ email, onVerified }) => {
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState('');
  const [error, setError] = useState('');
  const [wait, setWait] = useState(0);

  useEffect(() => {
    if (wait <= 0) return undefined;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const send = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await axios.post(`${API_BASE}/users/profile/verify-email/send`, {}, { headers: authHeader() });
      if (res.data.alreadyVerified) { onVerified && onVerified(); return; }
      const dev = res.data.otp?.devCode;
      setInfo(dev ? `${res.data.message} (Chế độ demo – mã: ${dev})` : res.data.message);
      setSent(true);
      setWait(res.data.otp?.resendSeconds || 60);
    } catch (err) {
      const retry = err?.response?.data?.error?.retryAfter;
      if (retry) { setWait(retry); setSent(true); }
      setError(errorText(err, 'Không thể gửi email xác minh'));
    } finally {
      setBusy(false);
    }
  };

  const confirm = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await axios.post(`${API_BASE}/users/profile/verify-email/confirm`, { code: code.trim() }, { headers: authHeader() });
      setInfo(res.data.message);
      onVerified && onVerified();
    } catch (err) {
      setError(errorText(err, 'Mã không đúng'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="security-content">
      <p>
        Email <b>{email}</b> chưa được xác minh. Bấm nút bên dưới, hệ thống sẽ gửi mã 6 số tới email này để bạn nhập vào.
      </p>
      {info && <p className="ev-info">{info}</p>}
      {error && <p className="ev-error">{error}</p>}
      {sent && (
        <form className="ev-form" onSubmit={confirm}>
          <input className="ev-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="Nhập mã 6 số"
            value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} aria-label="Mã xác minh" />
          <button type="submit" className="btn-primary" disabled={busy || code.length !== 6}>Xác minh</button>
        </form>
      )}
      <button type="button" className="btn-warning" onClick={send} disabled={busy || wait > 0}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
          <polyline points="22,6 12,13 2,6" />
        </svg>
        {busy ? 'Đang gửi…' : wait > 0 ? `Gửi lại mã sau ${wait}s` : sent ? 'Gửi lại mã' : 'Gửi email xác minh'}
      </button>
    </div>
  );
};

export default EmailVerifyBox;
