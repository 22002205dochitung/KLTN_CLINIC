import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { API_BASE } from '../../config/api';
import Icon from '../common/Icon';
import './ReceptionDesk.css';

/**
 * Quầy tiếp nhận BHYT (quy trình khám 12/2026): bệnh nhân BHYT đặt lịch xong có SỐ TIẾP NHẬN.
 * Lễ tân gọi số (màn hình sảnh + loa đọc), đối chiếu mã QR, xác minh thẻ BHYT, đăng ký khám ->
 * bệnh nhân nhận số khám và phòng. Khám dịch vụ đã thanh toán không qua quầy này.
 * Props: onVerify(bookingCode) opens the verify + check-in flow of the page; onScan() turns the page's
 * QR camera on (the called patient shows their code); refreshKey reloads the list.
 */
const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('auth_token')}` } });
const pad2 = (n) => String(n).padStart(2, '0');
const errText = (err, fallback) => err.response?.data?.error?.message || fallback;

const ReceptionDesk = ({ onVerify, onScan, refreshKey = 0 }) => {
  const [desk, setDesk] = useState(null);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState(null);       // { type, text }
  const [showLater, setShowLater] = useState(false);

  const load = useCallback(() => {
    axios.get(`${API_BASE}/queue/desk`, auth())
      .then((res) => setDesk(res.data.data))
      .catch(() => setDesk((d) => d)); // keep the last list on a network blip
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 10000);
    return () => clearInterval(t);
  }, [load, refreshKey]);

  const act = async (action, appointmentId) => {
    setBusy(`${action}-${appointmentId || ''}`);
    setMsg(null);
    try {
      const res = await axios.post(`${API_BASE}/queue/desk/${action}`, appointmentId ? { appointmentId } : {}, auth());
      setMsg({ type: 'success', text: res.data.message });
    } catch (err) {
      setMsg({ type: err.response?.status === 404 ? 'info' : 'error', text: errText(err, 'Thao tác thất bại') });
    } finally {
      setBusy('');
      load();
    }
  };

  if (!desk) return null;
  const ready = desk.waiting.filter((t) => t.ready);
  const later = desk.waiting.filter((t) => !t.ready);

  const row = (t, actions) => (
    <li key={t.appointment_id} className={`rd-row is-${t.state}`}>
      <span className="rd-no">{pad2(t.number)}</span>
      <span className="rd-who">
        <b>{t.patient_name}</b>
        <small>{t.time_slot} · {t.department_name}{t.call_count > 1 ? ` · đã gọi ${t.call_count} lần` : ''}</small>
      </span>
      <span className="rd-actions">{actions}</span>
    </li>
  );

  return (
    <section className="rd" aria-labelledby="rd-title">
      <div className="rd-head">
        <h2 id="rd-title"><Icon name="idCard" size="1em" className="ic-inline" /> Quầy tiếp nhận BHYT</h2>
        <span className="rd-stats">
          Chờ: <b>{ready.length}</b>{later.length ? <> · Chưa đến giờ: <b>{later.length}</b></> : null} · Lỡ lượt: <b>{desk.missed.length}</b> · Đã đăng ký: <b>{desk.done_count}</b>
        </span>
        <button type="button" className="btn btn-primary rd-next" onClick={() => act('call-next')} disabled={Boolean(busy)}>
          <Icon name="volume" size="1em" className="ic-inline" /> Gọi số tiếp theo
        </button>
      </div>
      <p className="rd-help">
        Bệnh nhân BHYT chờ ở quầy theo <b>số tiếp nhận</b>. Gọi số → <b>quét mã QR</b> bệnh nhân đưa (hoặc bấm "Xác minh &amp; đăng ký")
        → xác minh thẻ BHYT → đăng ký khám (hệ thống cấp số khám và phòng). Khám dịch vụ đã thanh toán đến thẳng phòng khám, không qua quầy.
      </p>
      {msg && <div className={`alert alert-${msg.type === 'success' ? 'success' : msg.type === 'info' ? 'info' : 'error'} rd-msg`}>{msg.text}</div>}

      {desk.called.length > 0 && (
        <>
          <h3 className="rd-sub">Đang gọi</h3>
          <ul className="rd-list">
            {desk.called.map((t) => row(t, (
              <>
                {onScan && (
                  <button type="button" className="rd-btn is-main" onClick={onScan} disabled={Boolean(busy)} title="Bật camera để quét mã QR bệnh nhân đưa">
                    <Icon name="camera" size="1em" className="ic-inline" /> Quét QR
                  </button>
                )}
                <button type="button" className="rd-btn is-main" onClick={() => onVerify && onVerify(t.booking_code)} disabled={Boolean(busy)}>
                  Xác minh &amp; đăng ký
                </button>
                <button type="button" className="rd-btn" onClick={() => act('recall', t.appointment_id)} disabled={Boolean(busy)}>Gọi lại</button>
                <button type="button" className="rd-btn" onClick={() => act('uncall', t.appointment_id)} disabled={Boolean(busy)} title="Gọi nhầm: ngắt tiếng gọi trên màn hình, số trở lại hàng chờ">Hủy gọi</button>
                <button type="button" className="rd-btn is-warn" onClick={() => act('absent', t.appointment_id)} disabled={Boolean(busy)}>Vắng mặt</button>
              </>
            )))}
          </ul>
        </>
      )}

      <h3 className="rd-sub">Đang chờ ({ready.length})</h3>
      {ready.length === 0 ? (
        <p className="rd-empty">Chưa có số nào đến giờ{later.length ? ` – số tiếp theo ${pad2(later[0].number)} (khung ${later[0].time_slot})` : ''}.</p>
      ) : (
        <ul className="rd-list">
          {ready.slice(0, 12).map((t) => row(t, (
            <button type="button" className="rd-btn" onClick={() => act('call', t.appointment_id)} disabled={Boolean(busy)}>Gọi</button>
          )))}
        </ul>
      )}

      {later.length > 0 && (
        <>
          <button type="button" className="rd-toggle" onClick={() => setShowLater((v) => !v)}>
            {showLater ? 'Ẩn' : 'Xem'} {later.length} số chưa đến giờ (gọi trước được nếu bệnh nhân đã có mặt)
          </button>
          {showLater && (
            <ul className="rd-list is-later">
              {later.map((t) => row(t, (
                <button type="button" className="rd-btn" onClick={() => act('call', t.appointment_id)} disabled={Boolean(busy)}>Gọi</button>
              )))}
            </ul>
          )}
        </>
      )}

      {desk.missed.length > 0 && (
        <>
          <h3 className="rd-sub">Lỡ lượt</h3>
          <ul className="rd-list">
            {desk.missed.map((t) => row(t, (
              <>
                <button type="button" className="rd-btn" onClick={() => act('call', t.appointment_id)} disabled={Boolean(busy)}>Gọi</button>
                <button type="button" className="rd-btn" onClick={() => act('restore', t.appointment_id)} disabled={Boolean(busy)}>Đưa lại hàng chờ</button>
              </>
            )))}
          </ul>
        </>
      )}
    </section>
  );
};

export default ReceptionDesk;
