import pool, { ensureDatabaseExists } from '../config/db.js';
import { analyzeAttendanceImage, getOcrHealth } from '../services/ocr.service.js';

function parseBooleanFlag(value, defaultValue = true) {
  if (value === undefined || value === null || value === '') return defaultValue;
  const normalized = String(value).trim().toLowerCase();
  if (normalized === 'false' || normalized === '0' || normalized === 'no') return false;
  if (normalized === 'true' || normalized === '1' || normalized === 'yes') return true;
  return defaultValue;
}

function cleanStr(val) {
  if (val === undefined || val === null) return null;
  const trimmed = String(val).trim();
  return trimmed.length > 0 ? trimmed : null;
}

function cleanUpper(val) {
  const s = cleanStr(val);
  return s ? s.toUpperCase() : null;
}

function canCrossCheckDepartment(user, targetDept, targetSem) {
  if (!user) return false;
  if (user.adminTier === 'SUPER_ADMIN') return true;
  const callerDept = cleanUpper(user.department);
  if (!callerDept) return false;
  if (callerDept === targetDept) return true;
  if (callerDept === 'ALLIED_SCIENCE' && targetSem <= 2) return true;
  return false;
}

/**
 * GET /api/v1/attendance/ocr/health
 * Verifies local OCRia-nano weights, ONNX runtime, and LiteParse SDK readiness.
 */
export async function checkOcrHealth(req, res) {
  try {
    const health = await getOcrHealth();
    const statusCode = health.status === 'READY' ? 200 : 503;
    return res.status(statusCode).json({
      success: health.status === 'READY',
      ...health,
    });
  } catch (error) {
    console.error('checkOcrHealth error:', error);
    return res.status(503).json({
      success: false,
      status: 'DEGRADED',
      error: error.message || 'Failed to inspect OCR engine health',
    });
  }
}

/**
 * POST /api/v1/attendance/ocr/analyze
 * Ephemeral stateless attendance sheet OCR analyzer (JSON output only, zero DB image/row writes).
 */
export async function analyzeAttendanceSheet(req, res) {
  try {
    if (!req.file || !Buffer.isBuffer(req.file.buffer) || req.file.buffer.length === 0) {
      return res.status(400).json({
        success: false,
        error: "Missing attendance sheet file. Upload an image or PDF under form-data field 'sheetImage'.",
      });
    }

    const body = req.body || {};
    const query = req.query || {};

    const preprocess = parseBooleanFlag(body.preprocess ?? query.preprocess, true);
    const includeRaw = parseBooleanFlag(body.includeRaw ?? query.includeRaw, true);

    const department = cleanUpper(body.department ?? query.department);
    const semesterRaw = cleanStr(body.semester ?? query.semester);
    const section = cleanUpper(body.section ?? query.section);

    let expectedStudents = null;

    if (department || semesterRaw || section) {
      if (!department || !semesterRaw || !section) {
        return res.status(400).json({
          success: false,
          error:
            'department, semester, and section must all be provided together for optional roster cross-check',
        });
      }

      if (!/^\d+$/.test(semesterRaw)) {
        return res.status(400).json({
          success: false,
          error: 'semester must be an integer between 1 and 8',
        });
      }
      const semester = parseInt(semesterRaw, 10);
      if (semester < 1 || semester > 8) {
        return res.status(400).json({
          success: false,
          error: 'semester must be an integer between 1 and 8',
        });
      }

      if (!canCrossCheckDepartment(req.user, department, semester)) {
        return res.status(403).json({
          success: false,
          error: `Department Scope Violation: Cannot cross-check roster for department '${department}'`,
        });
      }

      // Read-only SELECT against student + users
      await ensureDatabaseExists();
      const rosterQuery = `
        SELECT
          u.id,
          UPPER(COALESCE(s.usn, u.username)) AS username,
          s.full_name AS "fullName"
        FROM student s
        JOIN users u ON u.id = s.user_id
        WHERE u.is_active = TRUE
          AND (
            UPPER(COALESCE(s.department, u.department)) = $1
            OR (UPPER(COALESCE(s.department, '')) = 'ALLIED_SCIENCE' AND UPPER(COALESCE(s.core_branch, '')) = $1 AND $2 <= 2)
          )
          AND COALESCE(s.semester, u.semester) = $2
          AND UPPER(COALESCE(s.section, 'A')) = $3
        ORDER BY username ASC;
      `;
      const rosterRes = await pool.query(rosterQuery, [department, semester, section]);
      expectedStudents = rosterRes.rows;
    }

    const analysis = await analyzeAttendanceImage({
      buffer: req.file.buffer,
      originalName: req.file.originalname,
      mimeType: req.file.mimetype,
      preprocess,
      includeRaw,
      expectedStudents,
    });

    if (department && semesterRaw && section) {
      analysis.rosterFilter = {
        department,
        semester: parseInt(semesterRaw, 10),
        section,
        rosterCount: Array.isArray(expectedStudents) ? expectedStudents.length : 0,
      };
    }

    return res.status(200).json(analysis);
  } catch (error) {
    console.error('analyzeAttendanceSheet error:', error);
    return res.status(error.statusCode || 500).json({
      success: false,
      error: error.message || 'Failed to analyze attendance sheet image',
    });
  }
}

export default {
  checkOcrHealth,
  analyzeAttendanceSheet,
};
