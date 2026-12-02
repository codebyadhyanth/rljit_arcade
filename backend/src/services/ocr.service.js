import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import sharp from 'sharp';
import ocrConfig from '../config/ocr.config.js';

let liteParseModulePromise = null;
let liteParseInstance = null;

async function getLiteParseSdk() {
  process.env.LITEPARSE_MODEL_DIR = ocrConfig.modelDir;
  if (!liteParseModulePromise) {
    liteParseModulePromise = import('@llamaindex/liteparse');
  }
  return liteParseModulePromise;
}

async function getLiteParseInstance() {
  if (!liteParseInstance) {
    const { LiteParse } = await getLiteParseSdk();
    liteParseInstance = new LiteParse({
      ...ocrConfig.liteparseOptions,
    });
  }
  return liteParseInstance;
}

const MIME_TO_EXT = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/tiff': 'tiff',
  'application/pdf': 'pdf',
};

const DIGIT_FIX_MAP = {
  O: '0',
  Q: '0',
  D: '0',
  I: '1',
  L: '1',
  '|': '1',
  Z: '2',
  S: '5',
  B: '8',
};

const LETTER_FIX_MAP = {
  '0': 'O',
  '1': 'I',
  '5': 'S',
  '8': 'B',
};

const HEADER_USN_HINTS = ['USN', 'REG', 'ROLL', 'UNIVERSITY SEAT', 'ID'];
const HEADER_NAME_HINTS = ['NAME', 'STUDENT'];
const HEADER_STATUS_HINTS = ['STATUS', 'ATTEND', 'REMARK', 'P/A', 'MARK', 'PRESENT'];

function detectBufferFormat(buffer, declaredMime) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) {
    return null;
  }

  // PDF: %PDF-
  if (buffer.subarray(0, 5).toString('ascii') === '%PDF-') {
    return { mimeType: 'application/pdf', ext: 'pdf' };
  }
  // PNG: 89 50 4E 47
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return { mimeType: 'image/png', ext: 'png' };
  }
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mimeType: 'image/jpeg', ext: 'jpg' };
  }
  // WEBP: RIFF....WEBP
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mimeType: 'image/webp', ext: 'webp' };
  }
  // TIFF: II*\0 or MM\0*
  if (
    (buffer[0] === 0x49 && buffer[1] === 0x49 && buffer[2] === 0x2a && buffer[3] === 0x00) ||
    (buffer[0] === 0x4d && buffer[1] === 0x4d && buffer[2] === 0x00 && buffer[3] === 0x2a)
  ) {
    return { mimeType: 'image/tiff', ext: 'tiff' };
  }

  if (MIME_TO_EXT[declaredMime]) {
    return null;
  }
  return null;
}

/**
 * Verifies model weights, ONNX runtime, and LiteParse model registration without DB calls.
 */
export async function getOcrHealth() {
  process.env.LITEPARSE_MODEL_DIR = ocrConfig.modelDir;
  const modelDirExists = fs.existsSync(ocrConfig.modelDir);
  const weightDir = fs.existsSync(ocrConfig.modelSubDir)
    ? ocrConfig.modelSubDir
    : ocrConfig.modelDir;

  const detOnnxPresent = fs.existsSync(path.join(weightDir, 'det.onnx'));
  const tablenetOnnxPresent = fs.existsSync(path.join(weightDir, 'tablenet.onnx'));
  const recLatinPresent = fs.existsSync(path.join(weightDir, 'rec_latin.onnx'));
  const onnxRuntimePresent =
    fs.existsSync(path.join(weightDir, 'runtime', 'onnxruntime.dll')) ||
    fs.existsSync(path.join(weightDir, 'onnxruntime.dll'));

  let installedModels = [];
  let sdkError = null;
  try {
    const { models } = await getLiteParseSdk();
    installedModels = typeof models?.list === 'function' ? models.list() : [];
  } catch (err) {
    sdkError = err.message;
  }

  const ocriaModel = installedModels.find(
    (m) => String(m.name || '').toLowerCase() === ocrConfig.modelName
  );
  const isReady =
    modelDirExists &&
    Boolean(ocriaModel?.complete) &&
    detOnnxPresent &&
    tablenetOnnxPresent &&
    !sdkError;

  return {
    status: isReady ? 'READY' : 'DEGRADED',
    modelDir: ocrConfig.modelDir,
    weightDir,
    installedModels,
    artifacts: {
      modelDirExists,
      ocriaNanoRegistered: Boolean(ocriaModel),
      ocriaNanoComplete: Boolean(ocriaModel?.complete),
      detOnnxPresent,
      tablenetOnnxPresent,
      recLatinPresent,
      onnxRuntimePresent,
    },
    activeConfig: ocrConfig.liteparseOptions,
    preprocessDefaults: ocrConfig.preprocessDefaults,
    ...(sdkError ? { sdkError } : {}),
  };
}

/**
 * Optional image preprocessing via Sharp (auto-rotate EXIF, resize, grayscale, normalize, sharpen).
 */
export async function optimizeImage(buffer, mimeType, preprocess = true) {
  const startMs = performance.now();
  const isPdf = mimeType === 'application/pdf';
  const baseExt = MIME_TO_EXT[mimeType] || 'png';

  let originalMeta = {
    width: null,
    height: null,
    format: isPdf ? 'pdf' : baseExt,
    sizeBytes: buffer.length,
  };

  if (!isPdf) {
    try {
      const meta = await sharp(buffer).metadata();
      originalMeta = {
        width: meta.width || null,
        height: meta.height || null,
        format: meta.format || baseExt,
        sizeBytes: buffer.length,
      };
    } catch {
      const err = new Error('Invalid or corrupted image file buffer');
      err.statusCode = 400;
      throw err;
    }
  }

  if (isPdf || !preprocess || !ocrConfig.preprocessDefaults.enabled) {
    return {
      buffer,
      extension: baseExt,
      telemetry: {
        preprocessed: false,
        original: originalMeta,
        processed: null,
        preprocessMs: Number((performance.now() - startMs).toFixed(2)),
      },
    };
  }

  const opts = ocrConfig.preprocessDefaults;
  let pipeline = sharp(buffer).rotate();
  if (opts.maxWidth) {
    pipeline = pipeline.resize({ width: opts.maxWidth, withoutEnlargement: true });
  }
  if (opts.grayscale) {
    pipeline = pipeline.grayscale();
  }
  if (opts.normalize) {
    pipeline = pipeline.normalize();
  }
  if (opts.sharpenSigma) {
    pipeline = pipeline.sharpen(opts.sharpenSigma);
  }

  const processedBuffer = await pipeline.png().toBuffer();
  const procMeta = await sharp(processedBuffer).metadata();

  return {
    buffer: processedBuffer,
    extension: 'png',
    telemetry: {
      preprocessed: true,
      original: originalMeta,
      processed: {
        width: procMeta.width || null,
        height: procMeta.height || null,
        format: procMeta.format || 'png',
        sizeBytes: processedBuffer.length,
      },
      preprocessMs: Number((performance.now() - startMs).toFixed(2)),
    },
  };
}

function fixDigits(str) {
  return str
    .split('')
    .map((ch) => (/\d/.test(ch) ? ch : DIGIT_FIX_MAP[ch] || ch))
    .join('');
}

function fixLetters(str) {
  return str
    .split('')
    .map((ch) => (/[A-Z]/.test(ch) ? ch : LETTER_FIX_MAP[ch] || ch))
    .join('');
}

/**
 * Position-aware normalization for RLJIT USNs (1RL + 2 digits + 2..4 branch letters + 3 digits).
 */
export function normalizeUsnCandidate(rawToken) {
  if (!rawToken) return null;
  const compact = String(rawToken)
    .toUpperCase()
    .replace(/[\s\-_.:,;()[\]{}]/g, '');

  if (compact.length < 10 || compact.length > 12) {
    return null;
  }

  const prefixRaw = compact.slice(0, 3);
  if (!/^[1IL|]RL$/.test(prefixRaw)) {
    return null;
  }

  const yearPart = fixDigits(compact.slice(3, 5));
  const rollPart = fixDigits(compact.slice(-3));
  const branchPart = fixLetters(compact.slice(5, -3));

  if (!/^\d{2}$/.test(yearPart) || !/^\d{3}$/.test(rollPart) || !/^[A-Z]{2,4}$/.test(branchPart)) {
    return null;
  }

  const normalized = `1RL${yearPart}${branchPart}${rollPart}`;
  return {
    usn: normalized,
    rawUsn: String(rawToken).trim(),
    wasNormalized: normalized !== compact || String(rawToken).trim().toUpperCase() !== normalized,
  };
}

function extractUsnFromText(text) {
  if (!text) return null;
  const cleanedText = String(text).toUpperCase();

  const primaryMatches = cleanedText.match(ocrConfig.parsing.usnPrimaryRegex);
  if (primaryMatches && primaryMatches.length > 0) {
    return normalizeUsnCandidate(primaryMatches[0]);
  }

  const fuzzyMatches = cleanedText.match(ocrConfig.parsing.usnCandidateRegex);
  if (fuzzyMatches && fuzzyMatches.length > 0) {
    for (const m of fuzzyMatches) {
      const normalized = normalizeUsnCandidate(m);
      if (normalized) return normalized;
    }
  }

  // Also test whitespace-collapsed tokens in case OCR split characters
  const tokens = cleanedText.split(/\s+/).filter(Boolean);
  for (const tok of tokens) {
    const norm = normalizeUsnCandidate(tok);
    if (norm) return norm;
  }
  return null;
}

function classifyMarkToken(rawMark, { heuristic = false } = {}) {
  const cleaned = String(rawMark || '')
    .trim()
    .replace(/^[\[\](){}.,:;'"`]+|[\[\](){}.,:;'"`]+$/g, '')
    .trim();

  if (!cleaned) {
    return { rawMark: '', status: 'REVIEW_REQUIRED', confidenceWeight: 0 };
  }

  const upper = cleaned.toUpperCase();
  if (ocrConfig.parsing.presentTokens.has(cleaned) || ocrConfig.parsing.presentTokens.has(upper)) {
    return { rawMark: cleaned, status: 'PRESENT', confidenceWeight: heuristic ? 1 : 2 };
  }
  if (ocrConfig.parsing.absentTokens.has(cleaned) || ocrConfig.parsing.absentTokens.has(upper)) {
    return { rawMark: cleaned, status: 'ABSENT', confidenceWeight: heuristic ? 1 : 2 };
  }
  if (ocrConfig.parsing.lateTokens.has(cleaned) || ocrConfig.parsing.lateTokens.has(upper)) {
    return { rawMark: cleaned, status: 'LATE', confidenceWeight: heuristic ? 1 : 2 };
  }

  // Fallback prefix checks e.g., "P (Signed)" or "AB*"
  const leadToken = upper.split(/[\s*]+/)[0];
  if (ocrConfig.parsing.presentTokens.has(leadToken)) {
    return { rawMark: cleaned, status: 'PRESENT', confidenceWeight: 1 };
  }
  if (ocrConfig.parsing.absentTokens.has(leadToken)) {
    return { rawMark: cleaned, status: 'ABSENT', confidenceWeight: 1 };
  }
  if (ocrConfig.parsing.lateTokens.has(leadToken)) {
    return { rawMark: cleaned, status: 'LATE', confidenceWeight: 1 };
  }

  return { rawMark: cleaned, status: 'REVIEW_REQUIRED', confidenceWeight: 0 };
}

function detectColumnsFromHeaders(headers = []) {
  let usnCol = -1;
  let nameCol = -1;
  let statusCol = -1;

  headers.forEach((cellText, idx) => {
    const upper = String(cellText || '').trim().toUpperCase();
    if (!upper) return;
    if (usnCol === -1 && HEADER_USN_HINTS.some((h) => upper.includes(h))) {
      usnCol = idx;
    } else if (nameCol === -1 && HEADER_NAME_HINTS.some((h) => upper.includes(h))) {
      nameCol = idx;
    } else if (HEADER_STATUS_HINTS.some((h) => upper.includes(h))) {
      statusCol = idx;
    }
  });

  return { usnCol, nameCol, statusCol };
}

function isLikelyNameCell(text) {
  const s = String(text || '').trim();
  if (!s || /^\d+$/.test(s)) return false;
  if (extractUsnFromText(s)) return false;
  if (classifyMarkToken(s).status !== 'REVIEW_REQUIRED') return false;
  return /[A-Za-z]{2,}/.test(s);
}

function parseTableCellsRow(cells, colMap, rawLine, sourceType) {
  if (!Array.isArray(cells) || cells.length === 0) return null;
  const trimmedCells = cells.map((c) => String(c ?? '').trim());

  let usnInfo = null;
  let detectedUsnIdx = -1;

  if (colMap.usnCol >= 0 && colMap.usnCol < trimmedCells.length) {
    usnInfo = extractUsnFromText(trimmedCells[colMap.usnCol]);
    if (usnInfo) detectedUsnIdx = colMap.usnCol;
  }

  if (!usnInfo) {
    for (let i = 0; i < trimmedCells.length; i += 1) {
      const candidate = extractUsnFromText(trimmedCells[i]);
      if (candidate) {
        usnInfo = candidate;
        detectedUsnIdx = i;
        break;
      }
    }
  }

  if (!usnInfo) return null;

  let extractedName = null;
  if (
    colMap.nameCol >= 0 &&
    colMap.nameCol < trimmedCells.length &&
    colMap.nameCol !== detectedUsnIdx
  ) {
    const candidateName = trimmedCells[colMap.nameCol];
    if (isLikelyNameCell(candidateName)) {
      extractedName = candidateName;
    }
  }
  if (!extractedName) {
    for (let i = 0; i < trimmedCells.length; i += 1) {
      if (i === detectedUsnIdx || i === colMap.statusCol) continue;
      if (isLikelyNameCell(trimmedCells[i])) {
        extractedName = trimmedCells[i];
        break;
      }
    }
  }

  let markInfo = { rawMark: '', status: 'REVIEW_REQUIRED', confidenceWeight: 0 };
  if (
    colMap.statusCol >= 0 &&
    colMap.statusCol < trimmedCells.length &&
    colMap.statusCol !== detectedUsnIdx
  ) {
    markInfo = classifyMarkToken(trimmedCells[colMap.statusCol], { heuristic: false });
  }

  if (markInfo.status === 'REVIEW_REQUIRED') {
    for (let i = trimmedCells.length - 1; i >= 0; i -= 1) {
      if (i === detectedUsnIdx || i === colMap.nameCol) continue;
      const attempt = classifyMarkToken(trimmedCells[i], { heuristic: true });
      if (attempt.status !== 'REVIEW_REQUIRED') {
        markInfo = attempt;
        break;
      }
    }
  }

  let confidence = 'LOW';
  if (markInfo.status !== 'REVIEW_REQUIRED') {
    confidence =
      !usnInfo.wasNormalized && markInfo.confidenceWeight >= 2 && sourceType !== 'LINE'
        ? 'HIGH'
        : 'MEDIUM';
  }

  return {
    usn: usnInfo.usn,
    rawUsn: usnInfo.rawUsn,
    wasNormalized: usnInfo.wasNormalized,
    extractedName,
    rawMark: markInfo.rawMark,
    status: markInfo.status,
    confidence,
    rawLine,
  };
}

function splitMarkdownPipeRow(line) {
  const trimmed = line.trim();
  if (!trimmed.includes('|')) return null;
  const parts = trimmed
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((p) => p.trim());
  return parts.length >= 2 ? parts : null;
}

function isMarkdownSeparatorRow(cells) {
  return cells.every((c) => /^:?-{2,}:?$/.test(c));
}

/**
 * Dual-strategy attendance row extractor from LiteParse Result (Layout table blocks -> Markdown tables -> lines).
 */
export function parseAttendanceFromOcrResult(parseResult, expectedStudents = null) {
  const pages = Array.isArray(parseResult?.pages) ? parseResult.pages : [];
  const rawMarkdown =
    pages
      .map((p) => p.markdown || p.text || '')
      .filter(Boolean)
      .join('\n\n') ||
    parseResult?.text ||
    '';

  const byUsn = new Map();

  const registerRecord = (rec) => {
    if (!rec) return;
    const rank = { HIGH: 3, MEDIUM: 2, LOW: 1 };
    const prev = byUsn.get(rec.usn);
    if (!prev || rank[rec.confidence] > rank[prev.confidence]) {
      byUsn.set(rec.usn, rec);
    }
  };

  // Strategy 1A: Structured LayoutBlock tables (from TableNet when available)
  for (const page of pages) {
    const blocks = Array.isArray(page.blocks) ? page.blocks : [];
    for (const block of blocks) {
      if (block?.kind !== 'table' || !Array.isArray(block.rows)) continue;
      const headerTexts = Array.isArray(block.header)
        ? block.header.map((c) => c?.text || '')
        : [];
      const colMap = detectColumnsFromHeaders(headerTexts);
      for (const row of block.rows) {
        const cellTexts = Array.isArray(row) ? row.map((c) => c?.text || '') : [];
        const rawLine = cellTexts.join(' | ');
        registerRecord(parseTableCellsRow(cellTexts, colMap, rawLine, 'BLOCK_TABLE'));
      }
    }
  }

  // Strategy 1B: Markdown pipe tables across rendered pages
  const lines = rawMarkdown.split(/\r?\n/);
  let currentHeaders = null;
  let currentColMap = { usnCol: -1, nameCol: -1, statusCol: -1 };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const cells = splitMarkdownPipeRow(line);
    if (!cells) {
      currentHeaders = null;
      currentColMap = { usnCol: -1, nameCol: -1, statusCol: -1 };
      continue;
    }

    if (isMarkdownSeparatorRow(cells)) {
      if (currentHeaders) {
        currentColMap = detectColumnsFromHeaders(currentHeaders);
      }
      continue;
    }

    const headerProbe = detectColumnsFromHeaders(cells);
    const hasAnyHeaderHint =
      headerProbe.usnCol !== -1 || headerProbe.statusCol !== -1 || headerProbe.nameCol !== -1;

    if (hasAnyHeaderHint && !extractUsnFromText(cells.join(' '))) {
      currentHeaders = cells;
      currentColMap = headerProbe;
      continue;
    }

    registerRecord(parseTableCellsRow(cells, currentColMap, line.trim(), 'MARKDOWN_TABLE'));
  }

  // Strategy 2: Line-by-line / spatial fallback outside clean pipe tables
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('|')) continue;
    const usnInfo = extractUsnFromText(trimmed);
    if (!usnInfo) continue;

    // Extract remainder after USN to parse name + trailing attendance mark
    const withoutUsn = trimmed
      .replace(new RegExp(usnInfo.rawUsn.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), ' ')
      .replace(/^\d+[.)\s-]+/, ' ')
      .trim();

    const tokens = withoutUsn.split(/[\s,;|\t]+/).filter(Boolean);
    let markInfo = { rawMark: '', status: 'REVIEW_REQUIRED', confidenceWeight: 0 };
    let markIdx = -1;

    for (let idx = tokens.length - 1; idx >= 0; idx -= 1) {
      const attempt = classifyMarkToken(tokens[idx], { heuristic: true });
      if (attempt.status !== 'REVIEW_REQUIRED') {
        markInfo = attempt;
        markIdx = idx;
        break;
      }
    }

    const nameTokens = markIdx >= 0 ? tokens.slice(0, markIdx) : tokens;
    const candidateName = nameTokens.join(' ').trim();
    const extractedName = isLikelyNameCell(candidateName) ? candidateName : null;

    let confidence = 'LOW';
    if (markInfo.status !== 'REVIEW_REQUIRED') {
      confidence = !usnInfo.wasNormalized && markInfo.confidenceWeight >= 2 ? 'HIGH' : 'MEDIUM';
    }

    registerRecord({
      usn: usnInfo.usn,
      rawUsn: usnInfo.rawUsn,
      wasNormalized: usnInfo.wasNormalized,
      extractedName,
      rawMark: markInfo.rawMark,
      status: markInfo.status,
      confidence,
      rawLine: trimmed,
    });
  }

  // Optional read-only roster cross-check
  const hasRoster = Array.isArray(expectedStudents);
  const rosterMap = new Map();
  if (hasRoster) {
    for (const s of expectedStudents) {
      const key = String(s.username || s.usn || '').trim().toUpperCase();
      if (key) rosterMap.set(key, s);
    }
  }

  const attendanceList = [];
  const unrecognizedUsns = [];
  const matchedUsns = new Set();

  let slNo = 1;
  let presentCount = 0;
  let absentCount = 0;
  let lateCount = 0;
  let reviewRequiredCount = 0;

  for (const item of byUsn.values()) {
    if (item.status === 'PRESENT') presentCount += 1;
    else if (item.status === 'ABSENT') absentCount += 1;
    else if (item.status === 'LATE') lateCount += 1;
    else reviewRequiredCount += 1;

    let matchedInRoster = null;
    let dbFullName = null;
    let studentId = null;

    if (hasRoster) {
      const rosterStudent = rosterMap.get(item.usn);
      if (rosterStudent) {
        matchedInRoster = true;
        dbFullName = rosterStudent.fullName || rosterStudent.full_name || null;
        studentId = rosterStudent.id || rosterStudent.user_id || null;
        matchedUsns.add(item.usn);
      } else {
        matchedInRoster = false;
        unrecognizedUsns.push({
          usn: item.usn,
          rawUsn: item.rawUsn,
          extractedName: item.extractedName,
          status: item.status,
        });
      }
    }

    attendanceList.push({
      slNo: slNo++,
      ...item,
      dbFullName,
      studentId,
      matchedInRoster,
    });
  }

  const missingFromSheet = hasRoster
    ? expectedStudents
        .filter((s) => !matchedUsns.has(String(s.username || s.usn || '').toUpperCase()))
        .map((s) => ({
          studentId: s.id || s.user_id || null,
          usn: String(s.username || s.usn || '').toUpperCase(),
          fullName: s.fullName || s.full_name || null,
        }))
    : [];

  const rosterMatchRate =
    hasRoster && expectedStudents.length > 0
      ? Number(((matchedUsns.size / expectedStudents.length) * 100).toFixed(2))
      : null;

  return {
    summary: {
      totalDetected: attendanceList.length,
      presentCount,
      absentCount,
      lateCount,
      reviewRequiredCount,
      rosterMatchRate,
    },
    attendanceList,
    missingFromSheet,
    unrecognizedUsns,
    rawMarkdown,
  };
}

/**
 * Ephemeral stateless attendance sheet analyzer: memory -> optimize -> os.tmpdir() -> LiteParse -> unlink.
 */
export async function analyzeAttendanceImage({
  buffer,
  originalName = 'attendance-sheet.png',
  mimeType = 'image/png',
  preprocess = true,
  includeRaw = true,
  expectedStudents = null,
}) {
  const totalStartMs = performance.now();

  const detected = detectBufferFormat(buffer, mimeType);
  if (!detected) {
    const err = new Error('Uploaded file bytes do not match an allowed JPEG, PNG, WEBP, TIFF, or PDF format');
    err.statusCode = 400;
    throw err;
  }

  const optResult = await optimizeImage(buffer, detected.mimeType, preprocess);
  const tempPath = path.join(
    os.tmpdir(),
    `rljit_ocr_${crypto.randomUUID()}.${optResult.extension}`
  );

  let tempFileCleaned = false;
  let parseResult;
  let ocrInferenceMs = 0;

  try {
    await fs.promises.writeFile(tempPath, optResult.buffer);
    const parser = await getLiteParseInstance();
    const ocrStartMs = performance.now();
    parseResult = await parser.parse(tempPath);
    ocrInferenceMs = Number((performance.now() - ocrStartMs).toFixed(2));
  } finally {
    try {
      await fs.promises.unlink(tempPath);
    } catch {
      // Ignore if file was never written
    }
    tempFileCleaned = !fs.existsSync(tempPath);
  }

  const parseStartMs = performance.now();
  const parsed = parseAttendanceFromOcrResult(parseResult, expectedStudents);
  const parseMs = Number((performance.now() - parseStartMs).toFixed(2));
  const totalMs = Number((performance.now() - totalStartMs).toFixed(2));

  const responsePayload = {
    success: true,
    storage: {
      storedInDb: false,
      storedOnDisk: false,
      tempFileCleaned,
    },
    engine: {
      backend: ocrConfig.modelName,
      modelDir: ocrConfig.modelDir,
      dpi: ocrConfig.liteparseOptions.dpi,
    },
    imageTelemetry: {
      originalName,
      mimeType: detected.mimeType,
      preprocessed: optResult.telemetry.preprocessed,
      original: optResult.telemetry.original,
      processed: optResult.telemetry.processed,
    },
    timingsMs: {
      preprocessMs: optResult.telemetry.preprocessMs,
      ocrInferenceMs,
      parseMs,
      totalMs,
    },
    summary: parsed.summary,
    attendanceList: parsed.attendanceList,
    missingFromSheet: parsed.missingFromSheet,
    unrecognizedUsns: parsed.unrecognizedUsns,
  };

  if (includeRaw) {
    responsePayload.debug = {
      rawMarkdown: parsed.rawMarkdown,
      pageCount: Array.isArray(parseResult?.pages) ? parseResult.pages.length : 0,
      totalPages: parseResult?.totalPages || 0,
    };
  }

  return responsePayload;
}

export default {
  getOcrHealth,
  optimizeImage,
  normalizeUsnCandidate,
  parseAttendanceFromOcrResult,
  analyzeAttendanceImage,
};
