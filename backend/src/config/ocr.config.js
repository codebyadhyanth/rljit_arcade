import path from 'path';

const DEFAULT_MODEL_DIR = 'E:\\Community_Based_Project_RLJIT_Arcade\\ai_models\\ocria_nano';
const resolvedModelDir = (process.env.LITEPARSE_MODEL_DIR || DEFAULT_MODEL_DIR).trim();

// Ensure LiteParse resolves local weights before module initialization
process.env.LITEPARSE_MODEL_DIR = resolvedModelDir;

const ocrConfig = {
  modelDir: resolvedModelDir,
  modelSubDir: path.join(resolvedModelDir, 'ocria-nano'),
  modelName: 'ocria-nano',
  liteparseOptions: {
    ocrEnabled: true,
    ocrBackend: 'ocria-nano',
    dpi: 250,
    outputFormat: 'markdown',
    keepHeadersFooters: true,
    extractBlocks: true,
  },
  upload: {
    fieldName: 'sheetImage',
    maxFileSizeBytes: 15 * 1024 * 1024,
    allowedMimeTypes: [
      'image/jpeg',
      'image/png',
      'image/webp',
      'image/tiff',
      'application/pdf',
    ],
  },
  preprocessDefaults: {
    enabled: true,
    maxWidth: 2000,
    grayscale: true,
    normalize: true,
    sharpenSigma: 1.1,
  },
  parsing: {
    usnPrimaryRegex: /\b1RL\d{2}[A-Z]{2,4}\d{3}\b/gi,
    usnCandidateRegex: /[1IL|][R][L1|][\s-]*[\dOILS]{2}[\s-]*[A-Z01]{2,4}[\s-]*[\dOILS]{3}/gi,
    presentTokens: new Set(['P', 'PRS', 'PRESENT', '✓', '✔', '√', '/', '1', 'YES']),
    absentTokens: new Set(['A', 'AB', 'ABS', 'ABSENT', 'X', '✗', '✘', '0', 'NO', '-']),
    lateTokens: new Set(['L', 'LATE']),
  },
};

export default ocrConfig;
