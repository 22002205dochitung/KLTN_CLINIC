const express = require('express');
const controller = require('../controllers/insuranceDiscountController');
const { verifyToken, requireRole } = require('../middleware/authMiddleware');

const router = express.Router();

// Khám BHYT: % phí khám bảo hiểm chi trả theo tuổi
router.get('/', controller.list);
router.put('/', verifyToken, requireRole('admin'), controller.save);

module.exports = router;
