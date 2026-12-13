const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const os = require("os");

// Replace with your Ed25519 SPKI PUBLIC KEY PEM from `keygen.js 
const PUBLIC_KEY_PEM =
  process.env.SCHOOL_LICENSE_PUBLIC_KEY ||
  `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAtTP9YLoTwcQKftrv1WqGqjW1bNxpgf8b0OOaraETLsA=
-----END PUBLIC KEY-----`;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_CLOCK_ROLLBACK_MS = 24 * 60 * 60 * 1000; // 24h tolerance

function getMachineFingerprint() {
  const raw = [
    os.platform(),
    os.arch(),
    (os.cpus()[0] && os.cpus()[0].model) || "",
  ].join("|");
  return crypto.createHash("sha256").update(raw).digest("hex").slice(0, 24);
}

function writeAtomicJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), "utf8");
  fs.renameSync(tmpPath, filePath);
}

function verifyLicenseKey(rawKey, { expectedMachine = getMachineFingerprint() } = {}) {
  if (typeof rawKey !== "string") {
    return { valid: false, reason: "License key is empty." };
  }

  const trimmed = rawKey.trim();
  if (!trimmed.startsWith("SM2-")) {
    return { valid: false, reason: "Unsupported or invalid license key format." };
  }

  const body = trimmed.slice(4);
  const dotIdx = body.lastIndexOf(".");
  if (dotIdx <= 0) {
    return { valid: false, reason: "Malformed license key." };
  }

  const payloadB64 = body.slice(0, dotIdx);
  const sigB64 = body.slice(dotIdx + 1);

  let sigBuf;
  try {
    sigBuf = Buffer.from(sigB64, "base64url");
  } catch {
    return { valid: false, reason: "Invalid license signature encoding." };
  }

  const okSig = crypto.verify(
    null,
    Buffer.from(payloadB64, "utf8"),
    PUBLIC_KEY_PEM,
    sigBuf
  );
  if (!okSig) {
    return { valid: false, reason: "Invalid license signature." };
  }

  let data;
  try {
    data = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
  } catch {
    return { valid: false, reason: "Corrupted license payload." };
  }

  if (!data || typeof data !== "object" || data.v !== 1) {
    return { valid: false, reason: "Unsupported license payload version." };
  }

  if (data.machine && data.machine !== expectedMachine) {
    return { valid: false, reason: "License is bound to another machine." };
  }

  if (data.exp !== null && data.exp !== undefined) {
    if (typeof data.exp !== "string" || !DATE_RE.test(data.exp)) {
      return { valid: false, reason: "Invalid expiration date." };
    }
    const today = new Date().toISOString().slice(0, 10);
    if (today > data.exp) {
      return { valid: false, reason: `License expired on ${data.exp}.` };
    }
  }

  return {
    valid: true,
    org: typeof data.org === "string" && data.org.trim() ? data.org.trim() : "Licensed Institution",
    expires: data.exp || "Lifetime",
    machineBound: Boolean(data.machine),
    jti: data.jti || null,
  };
}

function getLicenseFilePath(userDataDir) {
  return path.join(userDataDir, "license.json");
}

function loadSavedLicense(userDataDir) {
  const filePath = getLicenseFilePath(userDataDir);
  if (!fs.existsSync(filePath)) return null;

  try {
    const stored = JSON.parse(fs.readFileSync(filePath, "utf8"));
    if (!stored || typeof stored !== "object") return null;

    const nowMs = Date.now();
    if (typeof stored.lastSeenMs === "number" && nowMs + MAX_CLOCK_ROLLBACK_MS < stored.lastSeenMs) {
      return { valid: false, reason: "System clock rollback detected." };
    }

    const check = verifyLicenseKey(stored.key);
    if (!check.valid) return null;

    stored.lastSeenMs = Math.max(stored.lastSeenMs || 0, nowMs);
    writeAtomicJson(filePath, stored);

    return { key: stored.key, ...check };
  } catch {
    return null;
  }
}

function saveLicenseKey(userDataDir, key) {
  const check = verifyLicenseKey(key);
  if (!check.valid) return check;

  const trimmedKey = key.trim();
  const nowMs = Date.now();
  writeAtomicJson(getLicenseFilePath(userDataDir), {
    key: trimmedKey,
    activatedAt: new Date(nowMs).toISOString(),
    lastSeenMs: nowMs,
    machineId: getMachineFingerprint(),
  });
  return check;
}

module.exports = {
  getMachineFingerprint,
  verifyLicenseKey,
  loadSavedLicense,
  saveLicenseKey,
};