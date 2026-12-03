import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { API_BASE } from '../../config/api';
import Icon from '../common/Icon';
import './QueueManagement.css';

const pad = (n) => String(n).padStart(2, '0');
const hhmm = (v) => {
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? '' : `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const authHeaders = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('auth_token')}` } });

/**
 * QueueManagement – reception desk (4.2.3.6): every doctor's queue of today in one screen.
 * The doctor calls patients in; the desk can call the current number again, mark the called
 * patient absent, and put a "lỡ lượt" patient back into the waiting list.
 */
const QueueManagement = ({ onBack, onOpenBoard }) => {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await axios.get(`${API_BASE}/queue/overview`, authHeaders());
      setData(res.data.data);
      setError('');
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Không tải được hàng đợi. Đang thử lại…');
    }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [load]);

  const act = async (action, ticket, confirmText) => {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await axios.post(`${API_BASE}/queue/reception/${action}`, { appointmentId: ticket.appointment_id }, authHeaders());
      setMsg({ type: 'ok', text: res.data.message });
    } catch (err) {
      setMsg({ type: 'err', text: err.response?.data?.error?.message || 'Thao tác thất bại' });
    } finally {
      setBusy(false);
      load();
    }
  };

  const doctors = (data?.doctors || []).filter((d) => {
    const q = filter.trim().toLowerCase();
    return !q || `${d.doctor_name} ${d.department_name} ${d.room}`.toLowerCase().includes(q);
  });
  const totals = (data?.doctors || []).reduce((s, d) => ({
    waiting: s.waiting + d.waiting.length,
    serving: s.serving + (d.current ? 1 : 0),
    missed: s.missed + d.missed.length,
    done: s.done + d.done_count
  }), { waiting: 0, serving: 0, missed: 0, done: 0 });

  return (
    <div className="qm">
      <header className="qm-head">
        <div>
          {onBack && <button type="button" className="qm-btn is-ghost" onClick={onBack}>← Quay lại</button>}
          <h1><Icon name="queue" size="1em" className="ic-inline" /> Quản lý hàng đợi khám</h1>
          <p>Theo dõi hàng đợi của tất cả phòng khám hôm nay. Bác sĩ gọi số; lễ tân gọi lại, đánh dấu vắng mặt hoặc đưa người lỡ lượt trở lại hàng chờ.</p>
        </div>
        <div className="qm-head-actions">
          {onOpenBoard && <button type="button" className="qm-btn is-ghost" onClick={onOpenBoard}><Icon name="monitor" size="1em" className="ic-inline" /> Màn hình sảnh</button>}
          <button type="button" className="qm-btn is-ghost" onClick={load}><Icon name="refresh" size="1em" className="ic-inline" /> Làm mới</button>
        </div>
      </header>

      <div className="qm-totals" aria-label="Tổng quan hôm nay">
        <div><b>{totals.waiting}</b><span>Đang chờ</span></div>
        <div><b>{totals.serving}</b><span>Đang khám</span></div>
        <div className={totals.missed ? 'is-warn' : ''}><b>{totals.missed}</b><span>Lỡ lượt</span></div>
        <div><b>{totals.done}</b><span>Đã khám</span></div>
      </div>

      <input
        className="qm-filter"
        type="search"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        placeholder="Lọc theo bác sĩ, khoa hoặc số phòng…"
        aria-label="Lọc phòng khám"
      />

      {msg && <div className={`qm-msg is-${msg.type}`} role="status">{msg.text}</div>}
      {error && <div className="qm-msg is-err" role="alert">{error}</div>}
      {!data && !error && <div className="qm-empty">Đang tải…</div>}
      {data && doctors.length === 0 && (
        <div className="qm-empty">{data.doctors.length === 0 ? 'Hôm nay chưa có bệnh nhân nào check-in.' : 'Không có phòng khám nào khớp bộ lọc.'}</div>
      )}

      <div className="qm-grid">
        {doctors.map((d) => (
          <section key={d.doctor_id} className="qm-card" aria-label={`Phòng ${d.room} – ${d.doctor_name}`}>
            <div className="qm-card-head">
              <span className="qm-room">P.{d.room || '—'}</span>
              <div>
                <b>{d.doctor_name}</b>
                <small>{d.department_name}</small>
              </div>
              <span className="qm-count">{d.done_count}/{d.total} đã khám</span>
            </div>

            <div className="qm-block">
              <div className="qm-label">Đang mời vào khám</div>
              {d.current ? (
                <div className="qm-serving">
                  <span className="qm-no">{pad(d.current.number)}</span>
                  <div className="qm-who">
                    <b>{d.current.patient_name}</b>
                    <small>{d.current.patient_phone || ''} · gọi lúc {hhmm(d.current.called_at)}{d.current.call_count > 1 ? ` · ${d.current.call_count} lần` : ''}</small>
                  </div>
                  <div className="qm-row-actions">
                    <button type="button" className="qm-btn" disabled={busy} onClick={() => act('recall', d.current)}>Gọi lại</button>
                    <button
                      type="button"
                      className="qm-btn is-warn"
                      disabled={busy}
                      onClick={() => act('absent', d.current, `Đánh dấu số ${pad(d.current.number)} – ${d.current.patient_name} vắng mặt?`)}
                    >Vắng mặt</button>
                  </div>
                </div>
              ) : <div className="qm-none">Chưa gọi ai / bác sĩ đang chờ gọi số tiếp theo</div>}
            </div>

            <div className="qm-block">
              <div className="qm-label">Đang chờ ({d.waiting.length})</div>
              {d.waiting.length === 0 ? <div className="qm-none">Không có ai chờ</div> : (
                <ol className="qm-list">
                  {d.waiting.map((t) => (
                    <li key={t.appointment_id}>
                      <span className="qm-no is-small">{pad(t.number)}</span>
                      <span className="qm-who"><b>{t.patient_name}</b><small>{t.patient_phone || ''} · check-in {hhmm(t.checked_in_at)}</small></span>
                    </li>
                  ))}
                </ol>
              )}
            </div>

            {d.missed.length > 0 && (
              <div className="qm-block is-missed">
                <div className="qm-label">Lỡ lượt ({d.missed.length}) – báo bác sĩ hoặc đưa lại hàng chờ</div>
                <ul className="qm-list">
                  {d.missed.map((t) => (
                    <li key={t.appointment_id}>
                      <span className="qm-no is-small is-missed">{pad(t.number)}</span>
                      <span className="qm-who"><b>{t.patient_name}</b><small>{t.patient_phone || ''}</small></span>
                      <span className="qm-row-actions">
                        <button
                          type="button"
                          className="qm-btn"
                          disabled={busy || !!d.current}
                          title={d.current ? `Phòng đang mời số ${pad(d.current.number)} – chờ khám xong hoặc đưa lại hàng chờ` : 'Gọi bệnh nhân vào phòng ngay (màn hình sảnh + loa)'}
                          onClick={() => act('call', t, `Gọi lại số ${pad(t.number)} – ${t.patient_name} vào phòng ${d.room}?`)}
                        >Gọi lại vào phòng</button>
                        <button type="button" className="qm-btn is-ghost" disabled={busy} onClick={() => act('restore', t)}>Đưa lại hàng chờ</button>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        ))}
      </div>
    </div>
  );
};

export default QueueManagement;
