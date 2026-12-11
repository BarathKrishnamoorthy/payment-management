const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/authMiddleware');
const { queryAssistant } = require('../controllers/assistantController');

router.post('/query', protect, queryAssistant);

module.exports = router;
