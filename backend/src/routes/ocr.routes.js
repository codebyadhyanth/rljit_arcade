import { Router } from 'express';
import multer from 'multer';
import ocrConfig from '../config/ocr.config.js';
import { verifyJWT, requireFacultyOrHOD } from '../middlewares/auth.middleware.js';
import { checkOcrHealth, analyzeAttendanceSheet } from '../controllers/ocr.controller.js';

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: ocrConfig.upload.maxFileSizeBytes,
  },
  fileFilter: (req, file, cb) => {
    const mime = String(file?.mimetype || '').toLowerCase();
    if (!ocrConfig.upload.allowedMimeTypes.includes(mime)) {
      const err = new Error(
        `Invalid file type '${file?.mimetype}'. Allowed types: ${ocrConfig.upload.allowedMimeTypes.join(', ')}`
      );
      err.statusCode = 400;
      return cb(err, false);
    }
    return cb(null, true);
  },
});

function handleOcrUpload(req, res, next) {
  upload.single(ocrConfig.upload.fieldName)(req, res, (err) => {
    if (!err) return next();
    if (err instanceof multer.MulterError) {
      const msg =
        err.code === 'LIMIT_FILE_SIZE'
          ? `File exceeds maximum allowed size of ${Math.round(
              ocrConfig.upload.maxFileSizeBytes / (1024 * 1024)
            )} MB`
          : err.message || 'Upload validation error';
      return res.status(400).json({
        success: false,
        error: msg,
        code: err.code,
      });
    }
    return res.status(err.statusCode || 400).json({
      success: false,
      error: err.message || 'Invalid file upload request',
    });
  });
}

router.get('/attendance/ocr/health', verifyJWT, requireFacultyOrHOD, checkOcrHealth);
router.post(
  '/attendance/ocr/analyze',
  verifyJWT,
  requireFacultyOrHOD,
  handleOcrUpload,
  analyzeAttendanceSheet
);

export default router;
