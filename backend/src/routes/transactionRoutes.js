const express = require('express');
const router = express.Router();
const {
  createTransaction,
  syncOfflineTransactions,
  getCategories,
  addCustomCategory,
  getTransactions,
  getTransactionById,
  updateTransaction,
  deleteTransaction,
  importBankStatement,
  exportTransactions,
} = require('../controllers/transactionController');
const { protect } = require('../middleware/authMiddleware');
const upload = require('../middleware/uploadMiddleware');
const { validateUploadedFile } = require('../middleware/uploadMiddleware');

router.get('/categories', protect, getCategories);
router.post('/categories', protect, addCustomCategory);
router.post('/sync', protect, syncOfflineTransactions);
router.get('/export', protect, exportTransactions);
router.post('/import-statement', protect, upload.single('statement'), validateUploadedFile, importBankStatement);

router.post('/', protect, upload.single('attachment'), validateUploadedFile, createTransaction);
router.get('/', protect, getTransactions);
router.get('/:id', protect, getTransactionById);
router.put('/:id', protect, upload.single('attachment'), validateUploadedFile, updateTransaction);
router.delete('/:id', protect, deleteTransaction);

module.exports = router;
