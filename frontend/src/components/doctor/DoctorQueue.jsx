import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { API_BASE } from '../../config/api';
import './DoctorQueue.css';

import Icon from '../common/Icon';
const pad = (n) => String(n).padStart(2, '0');
const hhmm = (v) => {
  if (!v) return '';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? '' : `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const authHeaders = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('auth_token')}` } });

/**
 * DoctorQueue - the doctor's calling desk (hospital style).
 *
 *  Gọi số tiếp theo  -> the lowest waiting number is shown full screen on the lobby TV and read out
 *  Gọi lại           -> announce the same number again
 *  Vắng mặt          -> the patient did not come; moved to "Lỡ lượt", can be called again later
 *  Bắt đầu khám      -> opens the examination flow for the called patient
 * Only one patient can be called into the room at a time; the next call is possible after
 * the examination is completed or the patient is marked absent.
 * Tự gọi khi đến giờ (on by default): when the room is free and the next patient's slot has started, the
 * server calls them in by itself, exactly like "Gọi số tiếp theo". The doctor can pause it here.
 */
const DoctorQueue = ({ onStartExam, onOpenBoard }) => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  // counter the doctor opened: 'waiting' | 'missed' | 'done' | 'all' (list of those patients)
  const [listOf, setListOf] = useState(null);

  const load = useCallback(async () => {
    try {
      const res = await axios.get(`${API_BASE}/queue/console`, authHeaders());
      setData(res.data.data);
    } catch (err) {
      setMsg({ type: 'error', text: err.response?.data?.error?.message || 'Không thể tải hàng đợi' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [load]);

  const toggleAuto = async () => {
    const enabled = !(data && data.auto_call);
    setBusy(true);
    setMsg(null);
    try {
      const res = await axios.post(`${API_BASE}/queue/auto-call`, { enabled }, authHeaders());
      setData((d) => (d ? { ...d, auto_call: res.data.auto_call } : d));
      setMsg({ type: 'success', text: res.data.message });
    } catch (err) {
      setMsg({ type: 'error', text: err.response?.data?.error?.message || 'Không đổi được cài đặt tự gọi số' });
    } finally {
      setBusy(false);
    }
  };

  const act = async (path, confirmText) => {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await axios.post(`${API_BASE}/queue/${path}`, {}, authHeaders());
      setMsg({ type: 'success', text: res.data.message });
    } catch (err) {
      setMsg({ type: 'error', text: err.response?.data?.error?.message || 'Thao tác thất bại' });
    } finally {
      setBusy(false);
      load();
    }
  };

  if (loading) {
    return <div className="dq"><div className="dq-loading">Đang tải hàng đợi…</div></div>;
  }
  if (!data) {
    return (
      <div className="dq">
        {msg && <div className={`dq-msg is-${msg.type}`} role="alert">{msg.text}</div>}
        <button type="button" className="dq-btn" onClick={load}>Thử lại</button>
      </div>
    );
  }

  const { doctor, current, waiting, missed } = data;
  // "Gọi số tiếp theo" calls the first patient expected now: registered at the desk (BHYT) or a paid
  // service booking whose slot starts within a few minutes; later ones can still be called by hand
  const ready = waiting.filter((p) => p.ready !== false);
  const next = ready[0];
  const later = waiting.find((p) => p.ready === false);

  return (
    <div className="dq">
      <header className="dq-head">
        <div>
          <h1><Icon name="megaphone" size="1em" className="ic-inline" /> Gọi số khám bệnh</h1>
          <p>
            <span className="dq-room">Phòng {doctor.room || '—'}</span>
            {doctor.name}{doctor.department ? ` · ${doctor.department}` : ''}
          </p>
        </div>
        <div className="dq-head-actions">
          {data.auto_call_available && (
            <button
              type="button"
              className={`dq-btn dq-auto ${data.auto_call ? 'is-on' : ''}`}
              onClick={toggleAuto}
              disabled={busy}
              aria-pressed={Boolean(data.auto_call)}
              title="Đến giờ hẹn mà phòng đang trống, hệ thống tự mời bệnh nhân tiếp theo (màn hình chờ khám đọc tên và số)"
            >
              <Icon name="clock" size="1em" className="ic-inline" /> Tự gọi khi đến giờ: <b>{data.auto_call ? 'Bật' : 'Tắt'}</b>
            </button>
          )}
          {onOpenBoard && <button type="button" className="dq-btn is-ghost" onClick={onOpenBoard}><Icon name="monitor" size="1em" className="ic-inline" /> Màn hình sảnh</button>}
          <button type="button" className="dq-btn is-ghost" onClick={load}><Icon name="refresh" size="1em" className="ic-inline" /> Làm mới</button>
        </div>
      </header>

      <div className="dq-stats">
        <button type="button" onClick={() => setListOf('waiting')} title="Xem danh sách đang chờ (cả số chưa đến giờ)"><b>{ready.length}</b><span>Đang chờ{waiting.length > ready.length ? ` · ${waiting.length - ready.length} chưa đến giờ` : ''}</span></button>
        <button type="button" className={missed.length ? 'is-warn' : ''} onClick={() => setListOf('missed')} title="Xem bệnh nhân vắng mặt / lỡ lượt"><b>{missed.length}</b><span>Lỡ lượt</span></button>
        <button type="button" onClick={() => setListOf('done')} title="Xem bệnh nhân đã khám"><b>{data.done_count}</b><span>Đã khám</span></button>
        <button type="button" onClick={() => setListOf('all')} title="Xem tất cả số đã cấp hôm nay"><b>{data.total}</b><span>Đã cấp số</span></button>
      </div>

      {listOf && (() => {
        const TITLES = { waiting: 'Bệnh nhân đang chờ', missed: 'Bệnh nhân vắng mặt / lỡ lượt', done: 'Bệnh nhân đã khám', all: 'Tất cả số đã cấp hôm nay' };
        const STATE = { waiting: 'Đang chờ', missed: 'Vắng mặt', done: 'Đã khám', serving: 'Đang khám' };
        const rows = listOf === 'waiting' ? waiting : listOf === 'missed' ? missed : listOf === 'done' ? (data.done || []) : (data.all || []);
        return (
          <div className="dq-modal" role="dialog" aria-modal="true" aria-label={TITLES[listOf]} onMouseDown={(e) => e.target === e.currentTarget && setListOf(null)}>
            <div className="dq-modal-box">
              <div className="dq-modal-head">
                <h2>{TITLES[listOf]} ({rows.length})</h2>
                <button type="button" className="dq-btn is-ghost is-small" onClick={() => setListOf(null)}>Đóng</button>
              </div>
              {rows.length === 0 ? (
                <p className="dq-muted">Không có bệnh nhân nào.</p>
              ) : (
                <table className="dq-table">
                  <thead>
                    <tr><th>Số</th><th>Bệnh nhân</th><th>Khung giờ</th><th>Check-in</th><th>Gọi</th><th>Trạng thái</th><th /></tr>
                  </thead>
                  <tbody>
                    {rows.map((p) => (
                      <tr key={p.appointment_id} className={`is-${p.state || listOf}`}>
                        <td><span className="dq-num">{pad(p.number)}</span></td>
                        <td><b>{p.patient_name}</b><small>{p.patient_phone || ''}{p.symptoms ? ` · ${p.symptoms}` : ''}</small></td>
                        <td className="nowrap">{p.time_slot}</td>
                        <td className="nowrap">{hhmm(p.checked_in_at)}</td>
                        <td className="nowrap">{p.call_count ? `${p.call_count} lần · ${hhmm(p.called_at)}` : '—'}</td>
                        <td><span className={`dq-state is-${p.state || listOf}`}>{STATE[p.state || listOf] || p.state}</span></td>
                        <td>
                          {(p.state || listOf) === 'missed' && (
                            <button
                              type="button"
                              className="dq-btn is-small"
                              disabled={busy || !!current}
                              title={current ? 'Đang có bệnh nhân trong phòng' : 'Bệnh nhân đã quay lại'}
                              onClick={() => { setListOf(null); act(`call/${p.appointment_id}`); }}
                            >Gọi vào khám</button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        );
      })()}

      {msg && <div className={`dq-msg is-${msg.type}`} role="status">{msg.text}</div>}

      <section className={`dq-current ${current ? 'is-calling' : ''}`} aria-live="polite">
        {current ? (
          <>
            <div className="dq-current-label">ĐANG MỜI VÀO PHÒNG {doctor.room}</div>
            <div className="dq-current-main">
              <div className="dq-current-number">{pad(current.number)}</div>
              <div className="dq-current-info">
                <div className="dq-current-name">{current.patient_name}</div>
                <div className="dq-muted">
                  {current.patient_phone || 'Không có SĐT'} · Khung giờ {current.time_slot} · Check-in {hhmm(current.checked_in_at)}
                </div>
                {current.symptoms && <div className="dq-symptoms">Triệu chứng: {current.symptoms}</div>}
                <div className="dq-muted">Đã gọi {current.call_count} lần · lần cuối {hhmm(current.called_at)}</div>
              </div>
            </div>
            <div className="dq-actions">
              <button type="button" className="dq-btn is-primary is-big" disabled={busy} onClick={() => onStartExam && onStartExam(current)}>
                <Icon name="stethoscope" size="1em" className="ic-inline" /> Bắt đầu khám
              </button>
              <button type="button" className="dq-btn is-big" disabled={busy} onClick={() => act('recall')}>
                <Icon name="refresh" size="1em" className="ic-inline" /> Gọi lại
              </button>
              <button
                type="button"
                className="dq-btn is-danger is-big"
                disabled={busy}
                onClick={() => act('skip', `Số ${pad(current.number)} – ${current.patient_name} không có mặt?\nBệnh nhân sẽ chuyển sang danh sách "Lỡ lượt" và có thể gọi lại sau.`)}
              >
                <Icon name="ban" size="1em" className="ic-inline" /> Vắng mặt
              </button>
            </div>
          </>
        ) : (
          <div className="dq-empty-room">
            <div className="dq-current-label">PHÒNG {doctor.room} ĐANG TRỐNG</div>
            <button
              type="button"
              className="dq-btn is-primary is-call"
              disabled={busy || !next}
              onClick={() => act('call-next')}
            >
              <Icon name="megaphone" size="1em" className="ic-inline" /> Gọi số tiếp theo{next ? ` · ${pad(next.number)}` : ''}
            </button>
            {data.auto_call && (
              <div className="dq-auto-note">
                <Icon name="clock" size="1em" className="ic-inline" /> Tự gọi đang bật: đến giờ hẹn, hệ thống tự mời bệnh nhân tiếp theo vào phòng.
              </div>
            )}
            <div className="dq-muted">
              {next
                ? `${next.patient_name} · khung giờ ${next.time_slot}. Màn hình sảnh sẽ hiện số và đọc loa mời vào phòng.`
                : later
                  ? `Chưa có số nào đến giờ khám. Số tiếp theo ${pad(later.number)} (khung ${later.time_slot}) – nếu bệnh nhân đã có mặt, bấm "Gọi" ở danh sách bên dưới.`
                  : missed.length
                    ? 'Không còn ai chờ. Nếu bệnh nhân lỡ lượt đã quay lại, bấm "Gọi vào khám" bên dưới.'
                    : 'Chưa có bệnh nhân nào chờ khám.'}
            </div>
          </div>
        )}
      </section>

      <div className="dq-lists">
        <section className="dq-list">
          <h2>Đang chờ ({waiting.length})</h2>
          {waiting.length === 0 ? (
            <p className="dq-muted">Không có bệnh nhân chờ.</p>
          ) : (
            <ol>
              {waiting.map((p, i) => (
                <li key={p.appointment_id} className={`${next && p.appointment_id === next.appointment_id ? 'is-next' : ''} ${p.ready === false ? 'is-later' : ''}`}>
                  <span className="dq-num">{pad(p.number)}</span>
                  <span className="dq-who">
                    <b>{p.patient_name}</b>
                    <small>
                      {p.time_slot} · {p.exam_type === 'insurance' ? 'BHYT' : 'Dịch vụ'}
                      {p.present ? ` · có mặt ${hhmm(p.checked_in_at)}` : p.ready === false ? ' · chưa đến giờ' : ''}
                      {p.symptoms ? ` · ${p.symptoms}` : ''}
                    </small>
                  </span>
                  <button
                    type="button"
                    className="dq-btn is-small"
                    disabled={busy || !!current}
                    title={current ? 'Đang có bệnh nhân trong phòng' : 'Gọi trước (ưu tiên: người già, trẻ nhỏ, cấp cứu…)'}
                    onClick={() => act(`call/${p.appointment_id}`, i === 0 ? null : `Gọi ưu tiên số ${pad(p.number)} – ${p.patient_name} trước những người đang chờ?`)}
                  >
                    {i === 0 ? 'Gọi' : 'Gọi ưu tiên'}
                  </button>
                </li>
              ))}
            </ol>
          )}
        </section>

        <section className="dq-list is-missed">
          <h2>Lỡ lượt ({missed.length})</h2>
          {missed.length === 0 ? (
            <p className="dq-muted">Không có ai lỡ lượt.</p>
          ) : (
            <ol>
              {missed.map((p) => (
                <li key={p.appointment_id}>
                  <span className="dq-num">{pad(p.number)}</span>
                  <span className="dq-who">
                    <b>{p.patient_name}</b>
                    <small>Đã gọi {p.call_count} lần · lần cuối {hhmm(p.called_at)}</small>
                  </span>
                  <button
                    type="button"
                    className="dq-btn is-small"
                    disabled={busy || !!current}
                    title={current ? 'Đang có bệnh nhân trong phòng' : 'Bệnh nhân đã quay lại'}
                    onClick={() => act(`call/${p.appointment_id}`)}
                  >
                    Gọi vào khám
                  </button>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>

      <p className="dq-foot">Tự động cập nhật mỗi 5 giây · Chỉ mời một bệnh nhân vào phòng mỗi lần – khám xong (hoàn tất) hoặc bấm “Vắng mặt” để gọi số tiếp theo.</p>
    </div>
  );
};

export default DoctorQueue;
