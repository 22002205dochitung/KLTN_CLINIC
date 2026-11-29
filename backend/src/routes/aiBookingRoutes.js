const express = require('express');
const rateLimit = require('express-rate-limit');
const controller = require('../controllers/aiBookingController');
const { optionalAuth, verifyToken, requireRole } = require('../middleware/authMiddleware');

const router = express.Router();

// Free-text turns may call the paid AI: limit them per IP. Button presses (action) do not call the AI.
const aiTurnLimit = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: Number(process.env.AI_BOOKING_MAX_TURNS) || 40,
  skip: (req) => Boolean(req.body && req.body.action),
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => res.status(429).json({
    success: false,
    error: { code: 'TOO_MANY_MESSAGES', message: 'Bạn nhắn hơi nhanh, đợi vài phút rồi thử lại hoặc bấm các nút chọn nhé.' }
  })
});

router.get('/status', controller.status);
router.post('/chat', optionalAuth, aiTurnLimit, controller.chat);
// Lịch sử trò chuyện của bệnh nhân (bảng 4.16)
router.get('/history', verifyToken, requireRole(['patient']), controller.history);
router.delete('/history', verifyToken, requireRole(['patient']), controller.clearHistory);

module.exports = router;
