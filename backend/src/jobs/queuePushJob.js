/**
 * Thông báo đẩy theo hàng đợi (UC 3.2.4.17, bước 6 và luồng phụ 3.1) – every 15 s:
 *  - "Sắp đến lượt bạn": còn ≤ QUEUE_PUSH_NEAR_AHEAD (2) người phía trước ở phòng khám – once per booking
 *  - "Đến lượt bạn – số NN": the doctor (or the auto call) calls the number in – again on every re-call
 *  - "Mời số NN đến quầy tiếp nhận": the BHYT desk calls the reception number – again on every re-call
 * Uses the same queues as the lobby screens and the patient's page, so the numbers always agree.
 * Only patients with a registered device are looked at; QUEUE_PUSH=0 turns the job off.
 */
const db = require('../config/database');
const push = require('../services/pushService');

const NEAR_AHEAD = Math.max(0, Number(process.env.QUEUE_PUSH_NEAR_AHEAD ?? 2));
const ENABLED = String(process.env.QUEUE_PUSH ?? '1').trim() !== '0';
const OPEN_URL = '/?page=appointment-history';
const pad2 = (n) => String(n).padStart(2, '0');

const collectNotices = async () => {
  const { loadQueues, loadDeskQueue } = require('../controllers/queueController');
  const notices = [];
  for (const g of (await loadQueues()).values()) {
    if (g.current) {
      notices.push({
        id: g.current.id, patientId: g.current.patient_id, kind: 'called', count: Number(g.current.call_count) || 1,
        title: `Đến lượt bạn – số ${pad2(g.current.number)}`,
        body: `Mời vào phòng khám${g.room ? ` ${g.room}` : ''} (${g.doctor_name}).`
      });
    }
    g.waiting.forEach((t, i) => {
      const ahead = i + (g.current ? 1 : 0);           // same count as the patient's page (getTicketInfo)
      if (!t.ready || ahead > NEAR_AHEAD) return;      // only those expected now (registered or slot started)
      notices.push({
        id: t.id, patientId: t.patient_id, kind: 'near',
        title: 'Sắp đến lượt bạn',
        body: ahead === 0
          ? `Bạn là người tiếp theo – vui lòng ngồi trước phòng khám ${g.room || ''}.`
          : `Còn ${ahead} người nữa tới lượt bạn (số ${pad2(t.number)}) – vui lòng ngồi gần phòng khám ${g.room || ''}.`
      });
    });
  }
  const desk = await loadDeskQueue();
  for (const t of desk.called) {
    notices.push({
      id: t.id, patientId: t.patient_id, kind: 'desk', count: Number(t.reception_call_count) || 1,
      title: `Mời số ${pad2(t.number)} đến quầy tiếp nhận`,
      body: 'Lễ tân đang gọi bạn để xác minh thẻ BHYT và đăng ký khám. Mang theo mã QR và thẻ BHYT hoặc CCCD gắn chip.'
    });
  }
  return notices;
};

/** Claim a notice (conditional UPDATE, so two backends never send it twice); true = this pass sends it */
const claim = async (n) => {
  let sql;
  let params;
  if (n.kind === 'near') {
    sql = 'UPDATE appointments SET push_near_at = NOW() WHERE id = ? AND push_near_at IS NULL';
    params = [n.id];
  } else if (n.kind === 'called') {
    sql = `UPDATE appointments SET push_called_count = ?, push_near_at = COALESCE(push_near_at, NOW())
           WHERE id = ? AND push_called_count < ?`;
    params = [n.count, n.id, n.count];
  } else {
    sql = 'UPDATE appointments SET push_desk_called_count = ? WHERE id = ? AND push_desk_called_count < ?';
    params = [n.count, n.id, n.count];
  }
  const [res] = await db.pool.execute(sql, params);
  return res.affectedRows > 0;
};

const pushQueueNotices = async () => {
  if (!(await push.hasAnySubscription())) return 0;
  const notices = await collectNotices();
  if (!notices.length) return 0;
  const subscribed = await push.usersWithSubscriptions(notices.map((n) => n.patientId));
  let sent = 0;
  for (const n of notices) {
    if (!subscribed.has(Number(n.patientId))) continue;   // kept for later: they may still register a device
    if (!(await claim(n))) continue;
    const delivered = await push.sendToUser(n.patientId, { title: n.title, body: n.body, tag: 'thct-queue', url: OPEN_URL });
    if (delivered > 0) sent += 1;
  }
  return sent;
};

const startQueuePushJob = (intervalMs = 15000) => {
  if (!ENABLED) {
    console.log('🔕 Queue push notifications are off (QUEUE_PUSH=0)');
    return null;
  }
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await pushQueueNotices();
    } catch (error) {
      if (error.code !== 'ER_NO_SUCH_TABLE' && error.code !== 'ER_BAD_FIELD_ERROR') {
        console.error('Queue push job failed:', error.message);
      }
    } finally {
      running = false;
    }
  };
  const timer = setInterval(tick, intervalMs);
  if (timer.unref) timer.unref();
  setTimeout(tick, 7000); // after the schema check at start-up
  return timer;
};

module.exports = { startQueuePushJob, pushQueueNotices, collectNotices };
