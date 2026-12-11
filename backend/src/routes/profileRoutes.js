const express = require('express');
const router = express.Router();
const {
  getProfile,
  updateProfile,
  updateTutorialStatus,
  resetTutorialStatus,
  getSmsPreferences,
  updateSmsPreferences,
  updatePreferences,
} = require('../controllers/profileController');
const { deleteAccount } = require('../controllers/authController');
const { protect } = require('../middleware/authMiddleware');

router.get('/', protect, getProfile);
router.put('/', protect, updateProfile);
router.put('/preferences', protect, updatePreferences);
router.get('/sms-preferences', protect, getSmsPreferences);
router.put('/sms-preferences', protect, updateSmsPreferences);
router.post('/tutorial-status', protect, updateTutorialStatus);
router.post('/reset-tutorial', protect, resetTutorialStatus);
router.delete('/account', protect, deleteAccount);

module.exports = router;
