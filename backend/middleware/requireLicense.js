const path = require("path");

function createRequireLicense({ loadSavedLicense, getDataDir, allowPaths = [] }) {
  const allowSet = new Set(allowPaths);

  return function requireLicense(req, res, next) {
    if (allowSet.has(req.path)) {
      return next();
    }

    if (typeof loadSavedLicense !== "function") {
      return res.status(503).json({
        success: false,
        error: "LICENSE_VERIFIER_UNAVAILABLE",
        message: "License verifier is unavailable in this build.",
      });
    }

    const dataDir =
      typeof getDataDir === "function"
        ? getDataDir()
        : process.env.SCHOOL_DATA_DIR || path.join(process.cwd(), "school-data");

    let license;
    try {
      license = loadSavedLicense(dataDir);
    } catch (err) {
      return res.status(503).json({
        success: false,
        error: "LICENSE_CHECK_FAILED",
        message: err && err.message ? err.message : "Failed to verify saved license.",
      });
    }

    if (!license || !license.valid) {
      return res.status(403).json({
        success: false,
        error: "LICENSE_REQUIRED",
        message: license?.reason || "Valid license required to access API.",
      });
    }

    req.license = license;
    return next();
  };
}

module.exports = { createRequireLicense };