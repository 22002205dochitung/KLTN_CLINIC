const aiBookingService = require('../services/aiBookingService');
const db = require('../config/database');

/**
 * Lịch sử trò chuyện với trợ lý AI (bảng 4.16 LichSuTroLyAI = ai_chat_messages).
 * Only a logged-in patient's turns are kept, and only the text shown in the chat
 * (no diagnosis, prescription or record data is ever sent to or stored from the assistant).
 */
const saveTurn = async (req, messages, reply) => {
  if (!req.user || req.user.role !== 'patient') return;
  const last = messages[messages.length - 1];
  const rows = [];
  if (last && last.role === 'user' && String(last.text || '').trim()) rows.push(['patient', String(last.text).trim().slice(0, 2000)]);
  if (String(reply || '').trim()) rows.push(['ai', String(reply).trim().slice(0, 4000)]);
  for (const [sender, content] of rows) {
    // eslint-disable-next-line no-await-in-loop
    await db.pool.execute('INSERT INTO ai_chat_messages (patient_id, sender, content) VALUES (?, ?, ?)', [req.user.id, sender, content]);
  }
};

/**
 * POST /api/ai-booking/chat
 * body: { messages: [{role:'user'|'assistant', text}], draft: {...}, action?: {field, value} }
 * -> { reply, draft, step: {step, question, options|summary}, mode: 'ai'|'basic' }
 */
exports.chat = async (req, res) => {
  try {
    const { messages, draft, action } = req.body || {};
    const list = Array.isArray(messages) ? messages.slice(-30) : [];
    const data = await aiBookingService.chat({
      messages: list,
      draft: draft && typeof draft === 'object' ? draft : {},
      action: action && typeof action === 'object' ? action : null
    });
    saveTurn(req, list, data.reply).catch((e) => console.warn('AI chat history not saved:', e.message));
    res.json({ success: true, data });
  } catch (error) {
    console.error('AI booking chat error:', error);
    res.status(500).json({
      success: false,
      error: { code: 'AI_BOOKING_ERROR', message: 'Trợ lý đang bận, bạn thử lại sau ít phút hoặc dùng chức năng "Đặt lịch khám" nhé.' }
    });
  }
};

/** GET /api/ai-booking/history?limit=50 -> the logged-in patient's last messages, oldest first */
exports.history = async (req, res) => {
  try {
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 200);
    const [rows] = await db.pool.query(
      `SELECT id, sender, content, created_at FROM ai_chat_messages
       WHERE patient_id = ? ORDER BY id DESC LIMIT ${limit}`,
      [req.user.id]
    );
    res.json({ success: true, data: rows.reverse() });
  } catch (error) {
    console.error('AI chat history error:', error);
    res.status(500).json({ success: false, error: { code: 'DATABASE_ERROR', message: 'Không tải được lịch sử trò chuyện' } });
  }
};

/** DELETE /api/ai-booking/history -> the patient clears their own chat history */
exports.clearHistory = async (req, res) => {
  try {
    await db.pool.execute('DELETE FROM ai_chat_messages WHERE patient_id = ?', [req.user.id]);
    res.json({ success: true, message: 'Đã xóa lịch sử trò chuyện' });
  } catch (error) {
    console.error('AI chat history clear error:', error);
    res.status(500).json({ success: false, error: { code: 'DATABASE_ERROR', message: 'Không xóa được lịch sử trò chuyện' } });
  }
};

/** GET /api/ai-booking/status -> whether Claude is configured (otherwise the basic mode answers) */
exports.status = (req, res) => {
  res.json({ success: true, data: { ai: aiBookingService.aiEnabled() } });
};
