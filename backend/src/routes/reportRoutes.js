const express = require('express');
const router = express.Router();
const { getReportAnalytics } = require('../controllers/reportController');
const { protect } = require('../middleware/authMiddleware');

router.get('/analytics', protect, getReportAnalytics);
router.get('/family', protect, (req, res, next) => {
  req.query.scope = 'family';
  next();
}, getReportAnalytics);

module.exports = router;
