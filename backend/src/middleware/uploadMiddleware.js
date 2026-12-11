const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { verifyFileMagicBytes } = require('../utils/security');

const uploadDir = path.join(__dirname, '../../uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, uploadDir);
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    const ext = path.extname(file.originalname).toLowerCase();
    const cleanBase = path.basename(file.originalname, ext).replace(/[^a-zA-Z0-9_-]/g, '_');
    cb(null, `${cleanBase}-${uniqueSuffix}${ext}`);
  },
});

const ALLOWED_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp', '.pdf', '.csv', '.xlsx', '.xls'];
const ALLOWED_MIME_PREFIXES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
  'text/csv',
  'text/plain',
  'application/csv',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/octet-stream', // some mobile pickers send generic octet-stream; magic byte check validates actual bytes
];

const fileFilter = (req, file, cb) => {
  const ext = path.extname(file.originalname).toLowerCase();
  const mime = String(file.mimetype || '').toLowerCase();

  if (ALLOWED_EXTENSIONS.includes(ext) && (!mime || ALLOWED_MIME_PREFIXES.includes(mime))) {
    cb(null, true);
  } else {
    cb(new Error(`File type not allowed. Allowed types: ${ALLOWED_EXTENSIONS.join(', ')}`), false);
  }
};

const upload = multer({
  storage: storage,
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB limit
  },
  fileFilter: fileFilter,
});

// Middleware to verify file content magic bytes after multer saves to disk
const validateUploadedFile = (req, res, next) => {
  if (!req.file) return next();
  const ext = path.extname(req.file.originalname || req.file.filename).toLowerCase();
  const valid = verifyFileMagicBytes(req.file.path, ext);
  if (!valid) {
    try {
      if (fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    } catch (e) {}
    return res.status(400).json({
      success: false,
      message: `Uploaded file content does not match its ${ext} extension.`,
    });
  }
  next();
};

module.exports = upload;
module.exports.validateUploadedFile = validateUploadedFile;
