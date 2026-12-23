/**
 * Thông báo đẩy (Web Push) – UC 3.2.4.17 luồng phụ 3.1
 *  GET  /api/push/public-key   VAPID public key for pushManager.subscribe (public)
 *  POST /api/push/subscribe    { subscription }  register this browser for the logged-in user
 *  POST /api/push/unsubscribe  { endpoint }      stop notifications on this browser
 */
const express = require('express');
const { verifyToken } = require('../middleware/authMiddleware');
const pushService = require('../services/pushService');

const router = express.Router();

router.get('/public-key', async (req, res) => {
  try {
    res.json({ success: true, data: { publicKey: await pushService.getPublicKey() } });
  } catch (error) {
    console.error('Push public key error:', error.message);
    res.status(503).json({ success: false, error: { code: 'PUSH_UNAVAILABLE', message: 'Chưa bật được thông báo đẩy' } });
  }
});

router.post('/subscribe', verifyToken, async (req, res) => {
  try {
    await pushService.subscribe(req.user.id, req.body && req.body.subscription, req.get('User-Agent'));
    res.json({ success: true, message: 'Đã bật thông báo khi gần tới lượt trên thiết bị này' });
  } catch (error) {
    if (error.code === 'INVALID_SUBSCRIPTION') {
      return res.status(400).json({ success: false, error: { code: error.code, message: error.message } });
    }
    console.error('Push subscribe error:', error.message);
    res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Không lưu được đăng ký thông báo' } });
  }
});

router.post('/unsubscribe', verifyToken, async (req, res) => {
  try {
    await pushService.unsubscribe(req.user.id, req.body && req.body.endpoint);
    res.json({ success: true });
  } catch (error) {
    console.error('Push unsubscribe error:', error.message);
    res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Không huỷ được đăng ký thông báo' } });
  }
});

module.exports = router;
