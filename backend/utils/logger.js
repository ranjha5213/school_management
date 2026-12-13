const fs = require('fs');
const os = require('os');
const path = require('path');

const fallbackBase =
  process.env.SCHOOL_DATA_DIR ||
  process.env.APP_DATA_DIR ||
  path.join(os.tmpdir(), 'school-management');

const desiredLogDir = process.env.LOG_DIR || path.join(fallbackBase, 'logs');

function resolveLogDir(targetDir) {
  try {
    fs.mkdirSync(targetDir, { recursive: true });
    fs.accessSync(targetDir, fs.constants.W_OK);
    return targetDir;
  } catch {
    const tmpDir = path.join(os.tmpdir(), 'school-management', 'logs');
    fs.mkdirSync(tmpDir, { recursive: true });
    return tmpDir;
  }
}

const LOG_DIR = resolveLogDir(desiredLogDir);

function writeLog(filename, level, message, meta) {
  const line = [
    new Date().toISOString(),
    `[${level}]`,
    message,
    meta !== undefined ? (typeof meta === 'string' ? meta : JSON.stringify(meta)) : '',
  ]
    .filter(Boolean)
    .join(' ');

  if (level === 'ERROR') {
    console.error(line);
  } else {
    console.log(line);
  }

  try {
    fs.appendFileSync(path.join(LOG_DIR, filename), line + os.EOL, 'utf8');
  } catch {
    // Avoid crashing if log file write is blocked
  }
}

const logger = {
  logDir: LOG_DIR,
  info: (msg, meta) => writeLog('app.log', 'INFO', msg, meta),
  warn: (msg, meta) => writeLog('app.log', 'WARN', msg, meta),
  error: (msg, meta) => writeLog('error.log', 'ERROR', msg, meta),
  audit: (msg, meta) => writeLog('audit.log', 'AUDIT', msg, meta),
  access: (msg) => writeLog('access.log', 'ACCESS', msg),
};

module.exports = logger;