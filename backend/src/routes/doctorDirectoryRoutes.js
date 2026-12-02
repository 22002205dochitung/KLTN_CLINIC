const express = require('express');
const router = express.Router();
const doctorDirectoryController = require('../controllers/doctorDirectoryController');
const doctorPhotoController = require('../controllers/doctorPhotoController');
const { verifyToken, requireRole } = require('../middleware/authMiddleware');

// Public: search specialties / doctors and view a doctor's profile and free days
router.get('/', doctorDirectoryController.search);
router.get('/me/profile', verifyToken, requireRole('doctor'), doctorDirectoryController.myProfile);
router.put('/me/profile', verifyToken, requireRole('doctor'), doctorDirectoryController.updateMyProfile);
router.get('/me/photo-info', verifyToken, requireRole('doctor'), doctorPhotoController.mine);
router.get('/:id/photo', doctorPhotoController.get);
router.get('/:id', doctorDirectoryController.profile);

// Ảnh bác sĩ: admin tải cho mọi bác sĩ, bác sĩ tự đổi ảnh của mình
router.put('/:id/photo', verifyToken, requireRole(['admin', 'doctor']), doctorPhotoController.upload);
router.delete('/:id/photo', verifyToken, requireRole(['admin', 'doctor']), doctorPhotoController.remove);

module.exports = router;
