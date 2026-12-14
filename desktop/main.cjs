// Stock Studio — pembungkus desktop (Electron).
// Menjalankan server Next.js dari folder proyek ini, lalu menampilkannya di jendela sendiri.
// Karena kode dibaca langsung dari folder proyek, setiap perubahan kode terpakai
// cukup dengan menutup dan membuka ulang aplikasi — tanpa build ulang .app.

const { app, BrowserWindow, shell, dialog, Menu } = require('electron');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

const PROJECT_DIR = path.resolve(__dirname, '..');
const NODE_BIN = ['/opt/homebrew/bin/node', '/usr/local/bin/node'].find((p) => fs.existsSync(p)) || 'node';
const LOG_FILE = path.join(PROJECT_DIR, 'data', 'desktop.log');

let server = null;
let win = null;
let quitting = false;

app.setName('Stock Studio');

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });
}

function log(line) {
  try {
    fs.mkdirSync(path.dirname(LOG_FILE), { recursive: true });
    fs.appendFileSync(LOG_FILE, line);
  } catch {}
}

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
    s.on('error', reject);
  });
}

function waitForServer(port, timeoutMs = 120000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const tryOnce = () => {
      const req = http.get({ host: '127.0.0.1', port, path: '/api/status', timeout: 5000 }, (res) => {
        res.resume();
        resolve();
      });
      req.on('error', retry);
      req.on('timeout', () => {
        req.destroy();
        retry();
      });
    };
    const retry = () => {
      if (server && server.exitCode !== null) return reject(new Error('Server berhenti saat dinyalakan. Lihat data/desktop.log.'));
      if (Date.now() - start > timeoutMs) return reject(new Error('Server tidak menyala dalam 2 menit. Lihat data/desktop.log.'));
      setTimeout(tryOnce, 500);
    };
    tryOnce();
  });
}

function splashHtml(msg) {
  return (
    'data:text/html;charset=utf-8,' +
    encodeURIComponent(`<!doctype html><html><body style="margin:0;height:100vh;display:flex;align-items:center;justify-content:center;
      font:15px -apple-system,sans-serif;background:#141415;color:#f1f0ec;flex-direction:column;gap:14px">
      <div style="width:22px;height:22px;border:3px solid #333;border-top-color:#ff6a3d;border-radius:50%;animation:s .8s linear infinite"></div>
      <div>${msg}</div><style>@keyframes s{to{transform:rotate(360deg)}}</style></body></html>`)
  );
}

async function startServer() {
  const port = await freePort();
  log(`\n=== ${new Date().toISOString()} start on port ${port} ===\n`);
  const env = {
    ...process.env,
    PATH: `/opt/homebrew/bin:/usr/local/bin:${path.join(os.homedir(), '.local/bin')}:/usr/bin:/bin:/usr/sbin:/sbin`,
    NEXT_DIST_DIR: '.next-desktop',
    NEXT_TELEMETRY_DISABLED: '1',
  };
  delete env.ELECTRON_RUN_AS_NODE;
  server = spawn(NODE_BIN, [path.join(PROJECT_DIR, 'node_modules/next/dist/bin/next'), 'dev', '-p', String(port), '-H', '127.0.0.1'], {
    cwd: PROJECT_DIR,
    env,
    detached: true, // grup proses sendiri supaya bisa dimatikan bersih
  });
  server.stdout.on('data', (d) => log(d.toString()));
  server.stderr.on('data', (d) => log(d.toString()));
  return port;
}

function stopServer() {
  if (!server || server.exitCode !== null) return;
  try {
    process.kill(-server.pid, 'SIGTERM');
  } catch {
    try {
      server.kill('SIGTERM');
    } catch {}
  }
}

async function createWindow() {
  win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    title: 'Stock Studio',
    backgroundColor: '#141415',
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.loadURL(splashHtml('Menyalakan Stock Studio…'));

  // Link eksternal & file (mis. lihat SVG ukuran penuh) dibuka di browser default
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  try {
    const port = await startServer();
    await waitForServer(port);
    await win.loadURL(`http://127.0.0.1:${port}`);
  } catch (e) {
    dialog.showErrorBox('Stock Studio gagal dibuka', `${e.message}\n\nLog: ${LOG_FILE}`);
    app.quit();
  }
}

function buildMenu() {
  const template = [
    { role: 'appMenu' },
    { role: 'editMenu' },
    {
      label: 'Tampilan',
      submenu: [
        { role: 'reload', label: 'Muat ulang' },
        { role: 'toggleDevTools', label: 'Developer Tools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Folder',
      submenu: [
        { label: 'Buka folder hasil ekspor', click: () => shell.openPath(path.join(PROJECT_DIR, 'exports')) },
        { label: 'Buka folder proyek', click: () => shell.openPath(PROJECT_DIR) },
        { label: 'Buka log aplikasi', click: () => shell.openPath(LOG_FILE) },
      ],
    },
    { role: 'windowMenu' },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

app.whenReady().then(() => {
  buildMenu();
  createWindow();
});

app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => {
  quitting = true;
  stopServer();
});
process.on('exit', stopServer);
