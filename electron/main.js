const path = require("path");
const fs = require("fs");
const os = require("os");
const http = require("http");
const { app, BrowserWindow, dialog, ipcMain } = require("electron");

const bootLogPath = path.join(os.tmpdir(), "school-boot.log");

function logBoot(msg) {
  const line = `[${new Date().toISOString()}] ${msg}\n`;
  try {
    fs.appendFileSync(bootLogPath, line, "utf8");
  } catch {
    // Ignore log write failures during shutdown
  }
  try {
    process.stdout.write(line);
  } catch {
    // Detached GUI builds may not have stdout
  }
}

function loadElectronLicenseModule() {
  const candidates = [
    path.join(__dirname, "license.js"),
    app.getAppPath ? path.join(app.getAppPath(), "license.js") : null,
    process.resourcesPath ? path.join(process.resourcesPath, "app.asar.unpacked", "license.js") : null,
    process.resourcesPath ? path.join(process.resourcesPath, "license.js") : null,
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (!fs.existsSync(candidate)) continue;
    try {
      const mod = require(candidate);
      if (mod && typeof mod.loadSavedLicense === "function") {
        return mod;
      }
    } catch {
      // Try next candidate
    }
  }

  return require("./license");
}

const {
  getMachineFingerprint,
  loadSavedLicense,
  saveLicenseKey,
} = loadElectronLicenseModule();

process.on("uncaughtException", (err) => {
  logBoot(`uncaughtException: ${err && err.stack ? err.stack : String(err)}`);
});

process.on("unhandledRejection", (reason) => {
  logBoot(
    `unhandledRejection: ${reason && reason.stack ? reason.stack : String(reason)}`
  );
});

let mainWindow = null;
let activationWindow = null;
let backendReadyPromise = null;
let openingMainApp = false;

function getDataDir() {
  return path.join(app.getPath("userData"), "school-data");
}

function resolveBackendServer() {
  const candidates = app.isPackaged
    ? [
        path.join(process.resourcesPath, "backend", "server.js"),
        path.join(app.getAppPath(), "..", "backend", "server.js"),
      ]
    : [
        path.join(__dirname, "../backend/server.js"),
        path.join(app.getAppPath(), "../backend/server.js"),
      ];

  const found = candidates.find((p) => fs.existsSync(p));
  if (!found) {
    throw new Error(
      `Backend server.js not found. Checked: ${candidates.join(", ")}`
    );
  }
  return found;
}

function resolveBundledSqliteCli() {
  const exeName = process.platform === "win32" ? "sqlite3.exe" : "sqlite3";
  const candidates = app.isPackaged
    ? [
        path.join(process.resourcesPath, "bin", exeName),
        path.join(app.getAppPath(), "..", "bin", exeName),
      ]
    : [
        path.join(__dirname, "resources-bin", exeName),
        path.join(__dirname, "../backend/bin", exeName),
      ];

  return candidates.find((p) => fs.existsSync(p)) || null;
}

function resolveFrontendDist() {
  const candidates = app.isPackaged
    ? [
        path.join(process.resourcesPath, "frontend", "dist"),
        path.join(app.getAppPath(), "frontend", "dist"),
        path.join(process.resourcesPath, "app.asar", "frontend", "dist"),
      ]
    : [
        path.join(__dirname, "../frontend/dist"),
        path.join(app.getAppPath(), "frontend/dist"),
      ];

  return candidates.find((p) => fs.existsSync(p)) || candidates[0];
}

function waitForPort(port, host = "127.0.0.1", timeoutMs = 45000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    let settled = false;

    const fail = (err) => {
      if (!settled) {
        settled = true;
        reject(err);
      }
    };

    const retry = (lastErr) => {
      if (Date.now() - start >= timeoutMs) {
        fail(
          new Error(
            `Timed out waiting for backend server on ${host}:${port} (${
              lastErr && lastErr.message ? lastErr.message : "unknown error"
            })`
          )
        );
      } else {
        setTimeout(attempt, 300);
      }
    };

    const attempt = () => {
      if (settled) return;

      const req = http.get(
        { host, port, path: "/api/health", timeout: 2000 },
        (res) => {
          res.resume();
          if (res.statusCode && res.statusCode >= 200 && res.statusCode < 500) {
            settled = true;
            resolve();
          } else {
            retry(new Error(`Health check returned HTTP ${res.statusCode}`));
          }
        }
      );

      req.on("timeout", () => {
        req.destroy();
        retry(new Error("Health check timed out"));
      });

      req.on("error", (err) => {
        retry(err);
      });
    };

    attempt();
  });
}

function startBackendOnce() {
  if (backendReadyPromise) return backendReadyPromise;

  const port = process.env.PORT || "5000";

  backendReadyPromise = (async () => {
    const dataDir = getDataDir();
    const backupDir = path.join(dataDir, "backups");
    const uploadDir = path.join(dataDir, "uploads");
    const logDir = path.join(dataDir, "logs");
    fs.mkdirSync(dataDir, { recursive: true });
    fs.mkdirSync(backupDir, { recursive: true });
    fs.mkdirSync(uploadDir, { recursive: true });
    fs.mkdirSync(logDir, { recursive: true });

    const frontendDist = resolveFrontendDist();
    process.env.NODE_ENV = app.isPackaged
      ? "production"
      : process.env.NODE_ENV || "development";
    process.env.PORT = port;
    process.env.HOST = process.env.HOST || "127.0.0.1";
    process.env.SCHOOL_DATA_DIR = dataDir;
    process.env.DB_PATH = path.join(dataDir, "school_management.db");
    process.env.BACKUP_DIR = backupDir;
    process.env.UPLOAD_DIR = uploadDir;
    process.env.LOG_DIR = logDir;
    process.env.LOGS_DIR = logDir;
    process.env.FRONTEND_DIST_DIR = frontendDist;

    const bundledSqlite = resolveBundledSqliteCli();
    if (bundledSqlite) {
      process.env.SQLITE3_BIN = bundledSqlite;
    }

    const backendEntry = resolveBackendServer();
    logBoot(
      `startBackendOnce: entry=${backendEntry}, port=${port}, dataDir=${dataDir}, logDir=${logDir}, frontendDist=${frontendDist}, sqlite3=${bundledSqlite || "PATH"}`
    );

    const backendMod = require(backendEntry);
    if (backendMod && typeof backendMod.ensureServerStarted === "function") {
      await backendMod.ensureServerStarted();
    }

    await waitForPort(Number(port), process.env.HOST, 45000);
    logBoot(`backend ready on http://${process.env.HOST}:${port}`);
    return port;
  })().catch((err) => {
    backendReadyPromise = null;
    logBoot(`startBackendOnce failed: ${err && err.stack ? err.stack : err}`);
    throw err;
  });

  return backendReadyPromise;
}

function attachWindowDiagnostics(win, label) {
  win.webContents.on(
    "did-fail-load",
    (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
      logBoot(
        `${label} did-fail-load: code=${errorCode} desc=${errorDescription} url=${validatedURL} mainFrame=${isMainFrame}`
      );
    }
  );

  win.webContents.on("render-process-gone", (_event, details) => {
    logBoot(
      `${label} render-process-gone: reason=${details.reason} exitCode=${details.exitCode}`
    );
  });
}

async function openMainApp() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.focus();
    return;
  }
  if (openingMainApp) return;
  openingMainApp = true;

  try {
    logBoot("openMainApp: starting backend");
    const port = await startBackendOnce();

    if (activationWindow && !activationWindow.isDestroyed()) {
      activationWindow.close();
      activationWindow = null;
    }

    mainWindow = new BrowserWindow({
      width: 1280,
      height: 820,
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
      },
    });

    attachWindowDiagnostics(mainWindow, "mainWindow");

    mainWindow.on("closed", () => {
      logBoot("mainWindow closed");
      mainWindow = null;
    });

    const targetUrl = `http://127.0.0.1:${port}`;
    logBoot(`openMainApp: loading ${targetUrl}`);
    await mainWindow.loadURL(targetUrl);
  } catch (err) {
    const message = err && err.message ? err.message : String(err);
    logBoot(`openMainApp error: ${err && err.stack ? err.stack : message}`);
    dialog.showErrorBox(
      "School Management System — Startup Error",
      `Failed to start the application.\n\n${message}\n\nLog file:\n${bootLogPath}`
    );
    throw err;
  } finally {
    openingMainApp = false;
  }
}

function openActivationScreen() {
  if (activationWindow && !activationWindow.isDestroyed()) {
    activationWindow.focus();
    return;
  }

  activationWindow = new BrowserWindow({
    width: 520,
    height: 380,
    resizable: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  attachWindowDiagnostics(activationWindow, "activationWindow");

  activationWindow.on("closed", () => {
    logBoot("activationWindow closed");
    activationWindow = null;
  });

  const htmlPath = path.join(__dirname, "activation.html");
  logBoot(`openActivationScreen: loading ${htmlPath}`);
  activationWindow.loadFile(htmlPath);
}

ipcMain.handle("license:get-machine-info", () => ({
  machineId: getMachineFingerprint(),
}));

ipcMain.handle("license:status", () => {
  return loadSavedLicense(getDataDir()) || { valid: false };
});

ipcMain.handle("license:activate", async (_event, key) => {
  const result = saveLicenseKey(getDataDir(), key);
  if (result && result.valid) {
    setTimeout(() => {
      openMainApp().catch((err) => {
        logBoot(
          `license:activate openMainApp error: ${err && err.stack ? err.stack : err}`
        );
      });
    }, 600);
  }
  return result;
});

logBoot(
  `boot: packaged=${app.isPackaged} pid=${process.pid} execPath=${process.execPath} appPath=${app.getAppPath()}`
);

const gotLock = app.requestSingleInstanceLock();
logBoot(`requestSingleInstanceLock: ${gotLock}`);

if (!gotLock) {
  logBoot("Another instance holds lock; quitting");
  app.quit();
} else {
  app.on("second-instance", () => {
    logBoot("second-instance event fired");
    const target = mainWindow || activationWindow;
    if (target && !target.isDestroyed()) {
      if (target.isMinimized()) target.restore();
      target.focus();
    }
  });

  app.whenReady().then(() => {
    const dataDir = getDataDir();
    logBoot(
      `app.whenReady: userData=${app.getPath("userData")} dataDir=${dataDir}`
    );
    const saved = loadSavedLicense(dataDir);
    logBoot(`license status: valid=${Boolean(saved && saved.valid)}`);
    if (saved && saved.valid) {
      openMainApp().catch((err) => {
        logBoot(
          `whenReady openMainApp failed: ${err && err.stack ? err.stack : err}`
        );
      });
    } else {
      openActivationScreen();
    }
  });
}

app.on("window-all-closed", () => {
  logBoot(`window-all-closed: platform=${process.platform}`);
  if (process.platform !== "darwin") {
    app.quit();
  }
});