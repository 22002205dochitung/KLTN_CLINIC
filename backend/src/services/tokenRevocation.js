/**
 * Thu hồi token khi đăng xuất (use case "Đăng xuất": hủy phiên làm việc hiện tại).
 * JWT tự nó không hết hiệu lực trước hạn, nên mã của token đã đăng xuất (jti) được ghi vào
 * bảng user_sessions (session_id = 'revoked:<jti>', is_active = 0) đến khi token hết hạn.
 * Middleware xác thực từ chối mọi token nằm trong danh sách này.
 */
const { pool } = require('../config/database');

const PREFIX = 'revoked:';
const cache = new Map(); // jti -> thời điểm hết hạn (ms); tránh hỏi database lặp lại

const remember = (jti, expMs) => {
  cache.set(jti, expMs);
  if (cache.size > 5000) {
    const now = Date.now();
    for (const [k, v] of cache) if (v < now) cache.delete(k);
  }
};

/** Ghi nhận token (đã giải mã) là đã đăng xuất */
async function revoke(decoded) {
  if (!decoded || !decoded.jti) return;
  const expMs = decoded.exp ? decoded.exp * 1000 : Date.now() + 7 * 86400000;
  remember(decoded.jti, expMs);
  await pool.execute(
    `INSERT INTO user_sessions (session_id, user_id, token_hash, expires_at, is_active)
     VALUES (?, ?, ?, FROM_UNIXTIME(?), 0)
     ON DUPLICATE KEY UPDATE is_active = 0`,
    [PREFIX + decoded.jti, decoded.userId, decoded.jti, Math.floor(expMs / 1000)]
  );
  // dọn các bản ghi đã hết hạn
  pool.execute(`DELETE FROM user_sessions WHERE session_id LIKE 'revoked:%' AND expires_at < NOW()`).catch(() => undefined);
}

/** true nếu token có jti này đã đăng xuất */
async function isRevoked(jti) {
  if (!jti) return false;
  if (cache.has(jti)) return cache.get(jti) > Date.now();
  try {
    const [rows] = await pool.execute(
      'SELECT UNIX_TIMESTAMP(expires_at) AS exp FROM user_sessions WHERE session_id = ? AND is_active = 0',
      [PREFIX + jti]
    );
    if (!rows.length) return false;
    remember(jti, Number(rows[0].exp) * 1000);
    return Number(rows[0].exp) * 1000 > Date.now();
  } catch (e) {
    return false; // lỗi database không chặn người dùng hợp lệ
  }
}

module.exports = { revoke, isRevoked };
