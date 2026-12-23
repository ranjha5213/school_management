const path = require("path");
const fs = require("fs");
const http = require("http");
const { app, BrowserWindow } = require("electron");

let mainWindow = null;
let serverStarted = false;

function getDataDir() {
  return path.join(app.getPath("userData"), "school-data");
}

function resolveFrontendDist() {
  const candidates = [
    path.join(__dirname, "../frontend/dist"),
    path.join(process.resourcesPath || __dirname, "frontend/dist"),
  ];
  return candidates.find((p) => fs.existsSync(p)) || candidates[0];
}

function resolveBackendEntry() {
  const candidates = [
    path.join(__dirname, "../backend/server.js"),
    path.join(process.resourcesPath || __dirname, "backend/server.js"),
  ];
  const entry = candidates.find((candidate) => fs.existsSync(candidate));
  if (!entry) throw new Error("Backend server was not included in the application package.");
  return entry;
}

function waitForPort(port, host = "127.0.0.1", timeoutMs = 15000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const req = http.get({ host, port, path: "/api/health" }, (res) => {
        res.resume();
        resolve();
      });
      req.on("error", () => {
        if (Date.now() - start >= timeoutMs) {
          reject(new Error("Timed out waiting for backend server."));
        } else {
          setTimeout(attempt, 200);
        }
      });
    };
    attempt();
  });
}

function startBackendOnce() {
  if (serverStarted) return Promise.resolve(process.env.PORT || "4000");

  const dataDir = getDataDir();
  const backupDir = path.join(dataDir, "backups");
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(backupDir, { recursive: true });

  const port = process.env.PORT || "4000";
  process.env.PORT = port;
  process.env.SCHOOL_DATA_DIR = dataDir;
  process.env.DB_PATH = path.join(dataDir, "school_management.db");
  process.env.BACKUP_DIR = backupDir;
  process.env.FRONTEND_DIST_DIR = resolveFrontendDist();

  require(resolveBackendEntry());
  serverStarted = true;
  return waitForPort(Number(port)).then(() => port);
}

async function openMainApp() {
  const port = await startBackendOnce();
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  await mainWindow.loadURL(`http://127.0.0.1:${port}`);
}

app.whenReady().then(() => {
  openMainApp().catch(console.error);
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

