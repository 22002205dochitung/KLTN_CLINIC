/**
 * Thông báo đẩy (Web Push) – UC 3.2.4.17 "Theo dõi số thứ tự chờ khám", luồng phụ 3.1:
 * bệnh nhân đóng ứng dụng / tắt màn hình vẫn nhận thông báo khi gần tới lượt (nếu thiết bị hỗ trợ).
 *
 * - Each browser that allows notifications registers a push subscription (POST /api/push/subscribe).
 * - jobs/queuePushJob.js watches today's queues and sends: "sắp đến lượt" (≤ 2 người phía trước),
 *   "đến lượt bạn" (doctor calls the number, again on every re-call) and "mời đến quầy tiếp nhận" (BHYT desk).
 * - VAPID keys: VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY from the environment, otherwise generated once and kept in
 *   clinic_settings – never in the (public) repository.
 */
const webpush = require('web-push');
const db = require('../config/database');

const pool = () => db.pool;
let keysPromise = null;

const subject = () => {
  const url = String(process.env.APP_URL || '').trim();
  return /^https:\/\//i.test(url) ? url : 'mailto:noreply@thct-clinic.asia';
};

const ensureSchema = async () => {
  await pool().execute(`
    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      endpoint VARCHAR(500) NOT NULL,
      p256dh VARCHAR(255) NOT NULL,
      auth VARCHAR(100) NOT NULL,
      user_agent VARCHAR(255) NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      last_seen_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uq_push_endpoint (endpoint),
      KEY idx_push_user (user_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  // what was already pushed for a booking, so each notice goes out once (a re-call goes out again)
  const [cols] = await pool().execute('SHOW COLUMNS FROM appointments');
  const have = new Set(cols.map((c) => c.Field));
  const add = [
    ['push_near_at', 'DATETIME NULL'],
    ['push_called_count', 'INT NOT NULL DEFAULT 0'],
    ['push_desk_called_count', 'INT NOT NULL DEFAULT 0']
  ];
  for (const [name, def] of add) {
    if (!have.has(name)) {
      await pool().execute(`ALTER TABLE appointments ADD COLUMN ${name} ${def}`);
      console.log(`✅ Added missing column to appointments: ${name}`);
    }
  }
};

/** VAPID key pair: environment first, else the pair stored in clinic_settings (created on first use) */
const loadKeys = async () => {
  let publicKey = String(process.env.VAPID_PUBLIC_KEY || '').trim();
  let privateKey = String(process.env.VAPID_PRIVATE_KEY || '').trim();
  if (!publicKey || !privateKey) {
    const read = async () => {
      const [rows] = await pool().execute(
        `SELECT setting_key, setting_value FROM clinic_settings WHERE setting_key IN ('vapid_public_key', 'vapid_private_key')`
      );
      const map = Object.fromEntries(rows.map((r) => [r.setting_key, r.setting_value]));
      return [map.vapid_public_key, map.vapid_private_key];
    };
    [publicKey, privateKey] = await read();
    if (!publicKey || !privateKey) {
      const fresh = webpush.generateVAPIDKeys();
      // INSERT IGNORE: two backends starting together keep the same (first) pair
      await pool().execute(
        `INSERT IGNORE INTO clinic_settings (setting_key, setting_value) VALUES ('vapid_public_key', ?), ('vapid_private_key', ?)`,
        [fresh.publicKey, fresh.privateKey]
      );
      [publicKey, privateKey] = await read();
    }
  }
  webpush.setVapidDetails(subject(), publicKey, privateKey);
  return { publicKey };
};

const keys = () => {
  if (!keysPromise) keysPromise = loadKeys().catch((e) => { keysPromise = null; throw e; });
  return keysPromise;
};

const getPublicKey = async () => (await keys()).publicKey;

/** Validate and store a PushSubscription (JSON from the browser) for a user */
const subscribe = async (userId, sub, userAgent) => {
  const endpoint = String(sub?.endpoint || '');
  const p256dh = String(sub?.keys?.p256dh || '');
  const auth = String(sub?.keys?.auth || '');
  if (!/^https:\/\/[^\s]{10,490}$/.test(endpoint) || !/^[A-Za-z0-9_-]{40,200}$/.test(p256dh) || !/^[A-Za-z0-9_-]{8,60}$/.test(auth)) {
    const err = new Error('Thông tin đăng ký nhận thông báo không hợp lệ');
    err.code = 'INVALID_SUBSCRIPTION';
    throw err;
  }
  await pool().execute(
    `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, user_agent) VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE user_id = VALUES(user_id), p256dh = VALUES(p256dh), auth = VALUES(auth),
                             user_agent = VALUES(user_agent), last_seen_at = NOW()`,
    [userId, endpoint, p256dh, auth, String(userAgent || '').slice(0, 255) || null]
  );
  // keep the newest few devices per account
  await pool().execute(
    `DELETE FROM push_subscriptions WHERE user_id = ? AND id NOT IN (
       SELECT id FROM (SELECT id FROM push_subscriptions WHERE user_id = ? ORDER BY last_seen_at DESC, id DESC LIMIT 5) keep)`,
    [userId, userId]
  );
};

const unsubscribe = async (userId, endpoint) => {
  await pool().execute('DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?', [userId, String(endpoint || '')]);
};

const hasAnySubscription = async () => {
  const [rows] = await pool().execute('SELECT 1 FROM push_subscriptions LIMIT 1');
  return rows.length > 0;
};

/** user ids (of the given ones) that have at least one device registered */
const usersWithSubscriptions = async (userIds) => {
  const ids = [...new Set(userIds.map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  if (!ids.length) return new Set();
  const [rows] = await pool().execute(
    `SELECT DISTINCT user_id FROM push_subscriptions WHERE user_id IN (${ids.map(() => '?').join(',')})`,
    ids
  );
  return new Set(rows.map((r) => Number(r.user_id)));
};

/**
 * Send one notice to every device of a user. Gone subscriptions (404/410) are removed.
 * payload: { title, body, tag?, url? } – shown by public/sw.js. Returns how many devices accepted it.
 */
const sendToUser = async (userId, payload) => {
  await keys();
  const [subs] = await pool().execute('SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?', [userId]);
  let delivered = 0;
  for (const s of subs) {
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify(payload),
        { TTL: 15 * 60, urgency: 'high' }
      );
      delivered += 1;
    } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) {
        await pool().execute('DELETE FROM push_subscriptions WHERE id = ?', [s.id]).catch(() => {});
      } else {
        console.warn(`Push to user ${userId} failed: ${e.statusCode || ''} ${e.message}`);
      }
    }
  }
  return delivered;
};

module.exports = { ensureSchema, getPublicKey, subscribe, unsubscribe, hasAnySubscription, usersWithSubscriptions, sendToUser };
