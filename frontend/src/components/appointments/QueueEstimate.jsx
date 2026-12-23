import React, { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { API_BASE } from '../../config/api';
import './QueueEstimate.css';

import Icon from '../common/Icon';
import { ensurePushSubscription } from '../../utils/pushNotifications';
/**
 * QueueEstimate - "when will I be seen?" for an appointment today (refreshes every 15s).
 * With notifications allowed, the browser is also registered for web push, so "sắp đến lượt" / "đến lượt bạn"
 * still arrive when the app is closed (UC 3.2.4.17, luồng phụ 3.1).
 */
// "Sắp đến lượt" when at most this many people are still ahead (use case 3.2.2.15, step 6)
const NEAR_AHEAD = 2;

/** System notification (works while the app is in the background; needs permission) */
const notify = (title, body) => {
  try {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    const options = { body, icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', tag: 'thct-queue', renotify: true, vibrate: [300, 150, 300] };
    if (navigator.serviceWorker && navigator.serviceWorker.controller) {
      navigator.serviceWorker.ready.then((reg) => reg.showNotification(title, options)).catch(() => {});
    } else {
      // eslint-disable-next-line no-new
      new Notification(title, options);
    }
  } catch (e) { /* notifications not available */ }
};

const pad2 = (n) => String(n).padStart(2, '0');

/**
 * Three situations (quy trình khám 12/2026):
 *  - mode 'room': has an exam number (paid service booking, or BHYT verified at the desk) – waiting at the room
 *  - mode 'desk': BHYT booking waiting at the reception desk with its reception number
 *  - mode 'none': no number yet (phí khám / phí giữ chỗ BHYT not paid) – nothing to show
 */
const QueueEstimate = ({ appointmentId, compact = false }) => {
  const [data, setData] = useState(null);
  const [permission, setPermission] = useState(() => ('Notification' in window ? Notification.permission : 'unsupported'));
  const wasServing = useRef(false);
  const wasDeskCalled = useRef(false);

  // vibrate + notify once when the doctor calls this patient in
  useEffect(() => {
    const serving = data?.mode === 'room' && data.queue_state === 'serving';
    if (serving && !wasServing.current) {
      if (navigator.vibrate) navigator.vibrate([400, 200, 400, 200, 400]);
      notify(`Đến lượt bạn – số ${pad2(data.ticket_number)}`, `Mời vào phòng khám ${data.room} (${data.doctor_name})`);
    }
    wasServing.current = serving;
  }, [data]);

  // BHYT: the reception desk calls the reception number
  useEffect(() => {
    const called = data?.mode === 'desk' && data.desk_state === 'called';
    if (called && !wasDeskCalled.current) {
      if (navigator.vibrate) navigator.vibrate([400, 200, 400]);
      notify(`Mời số ${pad2(data.desk_number)} đến quầy tiếp nhận`, 'Lễ tân đang gọi bạn để xác minh thẻ BHYT và đăng ký khám');
    }
    wasDeskCalled.current = called;
  }, [data]);

  // once per appointment: warn when only 1–2 people are left before the patient
  useEffect(() => {
    if (!data || data.mode !== 'room' || data.queue_state !== 'waiting') return;
    if (data.patients_ahead > NEAR_AHEAD) return;
    const key = `qe-near-${appointmentId}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, '1');
    } catch (e) { /* private mode: may repeat, harmless */ }
    if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
    notify('Sắp đến lượt bạn', data.patients_ahead === 0
      ? `Bạn là người tiếp theo – vui lòng ngồi trước phòng khám ${data.room}`
      : `Còn ${data.patients_ahead} người nữa – vui lòng ngồi gần phòng khám ${data.room}`);
  }, [data, appointmentId]);

  const askPermission = () => {
    if (!('Notification' in window)) return;
    Notification.requestPermission().then(setPermission).catch(() => {});
  };

  // notifications allowed → register this device for push (once per login; no-op when unsupported)
  useEffect(() => {
    if (permission === 'granted') ensurePushSubscription();
  }, [permission]);

  useEffect(() => {
    let cancelled = false;
    const load = () => {
      axios.get(`${API_BASE}/queue/estimate/${appointmentId}`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('auth_token')}` }
      })
        .then((res) => { if (!cancelled) setData(res.data.data); })
        .catch(() => { if (!cancelled) setData(null); });
    };
    load();
    const timer = setInterval(load, 15000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [appointmentId]);

  if (!data || !['room', 'desk'].includes(data.mode)) return null;

  const cls = `qe ${compact ? 'is-compact' : ''}`;
  const notifyButton = permission === 'default' && (
    <button type="button" className="qe-notify" onClick={askPermission}><Icon name="bell" size="1em" className="ic-inline" /> Bật thông báo khi tới lượt</button>
  );

  // ---- BHYT at the reception desk ----
  if (data.mode === 'desk') {
    const num = pad2(data.desk_number);
    if (data.desk_state === 'called') {
      return (
        <div className={`${cls} is-called`} role="alert">
          <div className="qe-number"><span>Số tiếp nhận</span><strong>{num}</strong></div>
          <div className="qe-text">
            <strong><Icon name="bell" size="1em" className="ic-inline" /> ĐẾN LƯỢT BẠN – mời đến quầy tiếp nhận BHYT</strong>
            <span>Đưa mã QR và thẻ BHYT (hoặc CCCD gắn chip) cho lễ tân để xác minh. Xác minh xong bạn nhận số khám và phòng khám.</span>
          </div>
        </div>
      );
    }
    if (data.desk_state === 'missed') {
      return (
        <div className={`${cls} is-missed`} role="alert">
          <div className="qe-number"><span>Số tiếp nhận</span><strong>{num}</strong></div>
          <div className="qe-text">
            <strong>Bạn đã lỡ lượt ở quầy tiếp nhận</strong>
            <span>Vui lòng báo lễ tân tại quầy để được gọi lại.</span>
          </div>
        </div>
      );
    }
    return (
      <div className={`${cls} is-desk`} role="status">
        <div className="qe-number"><span>Số tiếp nhận</span><strong>{num}</strong></div>
        <div className="qe-text">
          <strong>
            {data.desk_ahead === 0
              ? 'Bạn là người tiếp theo ở quầy tiếp nhận BHYT'
              : `Còn ${data.desk_ahead} người trước bạn ở quầy tiếp nhận BHYT`}
          </strong>
          <span>
            {data.desk_serving ? `Quầy đang gọi số ${pad2(data.desk_serving)} · ` : ''}Giờ hẹn {data.time_slot} · Lễ tân xác minh thẻ BHYT rồi cấp số khám và phòng khám.
          </span>
          {notifyButton}
        </div>
      </div>
    );
  }

  // ---- exam number at the doctor's room ----
  const pace = data.pace_source === 'today'
    ? `theo tốc độ khám hôm nay, ~${data.minutes_per_patient} phút/người`
    : `ước tính ~${data.minutes_per_patient} phút/người`;
  const num = pad2(data.ticket_number);

  if (data.queue_state === 'serving') {
    return (
      <div className={`${cls} is-called`} role="alert">
        <div className="qe-number"><span>Số của bạn</span><strong>{num}</strong></div>
        <div className="qe-text">
          <strong><Icon name="bell" size="1em" className="ic-inline" /> ĐẾN LƯỢT BẠN – mời vào phòng khám {data.room}</strong>
          <span>{data.doctor_name} đang gọi số {num}{data.call_count > 1 ? ` (lần ${data.call_count})` : ''}. Vui lòng vào phòng ngay.</span>
        </div>
      </div>
    );
  }

  if (data.queue_state === 'missed') {
    return (
      <div className={`${cls} is-missed`} role="alert">
        <div className="qe-number"><span>Số của bạn</span><strong>{num}</strong></div>
        <div className="qe-text">
          <strong>Bạn đã lỡ lượt khi được gọi</strong>
          <span>Vui lòng đến phòng khám {data.room} báo bác sĩ hoặc báo quầy lễ tân để được gọi lại.</span>
        </div>
      </div>
    );
  }

  const near = data.patients_ahead <= NEAR_AHEAD;
  return (
    <div className={`${cls} is-in-queue ${near ? 'is-near' : ''}`} role="status">
      <div className="qe-number"><span>Số thứ tự</span><strong>{num}</strong></div>
      <div className="qe-text">
        {data.patients_ahead === 0 ? (
          <strong><Icon name="clock" size="1em" className="ic-inline" /> Bạn là người tiếp theo – vui lòng ngồi chờ trước phòng khám {data.room}</strong>
        ) : near ? (
          <strong><Icon name="clock" size="1em" className="ic-inline" /> Sắp đến lượt – còn {data.patients_ahead} người, vui lòng ngồi gần phòng khám {data.room}</strong>
        ) : (
          <strong>Dự kiến khám lúc {data.estimated_time} (khoảng {data.estimated_wait_minutes} phút nữa)</strong>
        )}
        <span>
          Còn {data.patients_ahead} người trước bạn{data.serving_number ? ` · đang khám số ${pad2(data.serving_number)}` : ''} · Phòng {data.room} · {data.doctor_name} · {pace}
        </span>
        {notifyButton}
      </div>
    </div>
  );
};

export default QueueEstimate;
