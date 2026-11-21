const { app, BrowserWindow, shell, ipcMain, session, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const net = require('net');
const crypto = require('crypto');
const { fork } = require('child_process');

let mainWindow = null;
let serverProcess = null;
let serverPort = null;
let sessionToken = null;

const isDev = !app.isPackaged;

// Enforce single instance lock to prevent database concurrency corruption
const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) {
  app.quit();
  process.exit(0);
}

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

// Allocate an available ephemeral port on loopback interface
function findAvailablePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

// Generate cryptographically strong random ephemeral token
function generateSessionToken() {
  return crypto.randomBytes(32).toString('hex');
}

// Health check to wait until background server responds
function waitForServer(targetUrl, token, maxRetries = 60, intervalMs = 500) {
  return new Promise((resolve, reject) => {
    let retries = 0;
    const check = () => {
      retries++;
      const req = http.request(
        targetUrl,
        {
          method: 'GET',
          headers: {
            'x-api-key': token,
          },
          timeout: 1000,
        },
        (res) => {
          if (res.statusCode && res.statusCode < 500) {
            resolve();
          } else if (retries < maxRetries) {
            setTimeout(check, intervalMs);
          } else {
            reject(new Error(`Server responded with status ${res.statusCode}`));
          }
        },
      );

      req.on('error', () => {
        if (retries < maxRetries) {
          setTimeout(check, intervalMs);
        } else {
          reject(new Error('Server readiness timeout exceeded'));
        }
      });

      req.on('timeout', () => {
        req.destroy();
        if (retries < maxRetries) {
          setTimeout(check, intervalMs);
        } else {
          reject(new Error('Server health check timeout'));
        }
      });

      req.end();
    };

    check();
  });
}

// Resolve directory paths for application data and standalone server
function getStoragePaths() {
  const userDir = app.getPath('userData');
  const dataDirectory = path.join(userDir, 'data');
  const uploadsDirectory = path.join(userDir, 'uploads');

  fs.mkdirSync(dataDirectory, { recursive: true });
  fs.mkdirSync(uploadsDirectory, { recursive: true });

  return { dataDirectory, uploadsDirectory };
}

function resolveServerScript() {
  if (isDev) {
    const devServerScript = path.join(app.getAppPath(), '.next', 'standalone', 'server.js');
    if (fs.existsSync(devServerScript)) {
      return { scriptPath: devServerScript, cwd: path.dirname(devServerScript) };
    }
  }

  const packagedScript = path.join(process.resourcesPath, 'standalone', 'server.js');
  if (fs.existsSync(packagedScript)) {
    return { scriptPath: packagedScript, cwd: path.dirname(packagedScript) };
  }

  const fallbackScript = path.join(app.getAppPath(), 'server.js');
  return { scriptPath: fallbackScript, cwd: path.dirname(fallbackScript) };
}

// Start background Next.js standalone server
async function startServer() {
  serverPort = await findAvailablePort();
  sessionToken = generateSessionToken();

  const { dataDirectory, uploadsDirectory } = getStoragePaths();
  const { scriptPath, cwd } = resolveServerScript();

  if (!fs.existsSync(scriptPath)) {
    console.warn(`Standalone server script not found at target: ${scriptPath}`);
  }

  const serverEnv = {
    ...process.env,
    PORT: String(serverPort),
    HOSTNAME: '127.0.0.1',
    DATA_DIR: dataDirectory,
    UPLOADS_DIR: uploadsDirectory,
    API_KEY: sessionToken,
    AUTH_SECRET: sessionToken,
    NODE_ENV: 'production',
    NEXT_TELEMETRY_DISABLED: '1',
  };

  serverProcess = fork(scriptPath, [], {
    cwd,
    env: serverEnv,
    stdio: ['pipe', 'pipe', 'pipe', 'ipc'],
  });

  serverProcess.stdout?.on('data', (data) => {
    const text = data.toString();
    if (isDev) process.stdout.write(`[Server] ${text}`);
  });

  serverProcess.stderr?.on('data', (data) => {
    const text = data.toString();
    if (isDev) process.stderr.write(`[Server Error] ${text}`);
  });

  serverProcess.on('exit', (code, signal) => {
    if (code !== 0 && code !== null) {
      console.error(`Background server exited unexpectedly (code: ${code}, signal: ${signal})`);
    }
  });

  const healthUrl = `http://127.0.0.1:${serverPort}/api/config`;
  await waitForServer(healthUrl, sessionToken);
}

// Configure request security headers
function setupSecurityFilter(port, token) {
  const targetHost = `127.0.0.1:${port}`;
  const localhost = `localhost:${port}`;

  session.defaultSession.webRequest.onBeforeSendHeaders((details, callback) => {
    const urlObj = new URL(details.url);
    const hostWithPort = urlObj.host;

    if (hostWithPort === targetHost || hostWithPort === localhost) {
      details.requestHeaders['x-api-key'] = token;
      details.requestHeaders['Authorization'] = `Bearer ${token}`;
    } else {
      delete details.requestHeaders['x-api-key'];
    }

    callback({ requestHeaders: details.requestHeaders });
  });
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    title: 'Vane',
    backgroundColor: '#0f172a',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  const appUrl = `http://127.0.0.1:${serverPort}`;
  mainWindow.loadURL(appUrl);

  // External link and navigation security hardening
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const parsed = new URL(url);
      if (['http:', 'https:'].includes(parsed.protocol)) {
        shell.openExternal(url);
      }
    } catch (e) {
      console.warn('Blocked invalid URL opening:', e);
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    try {
      const targetUrl = new URL(url);
      const currentHost = `127.0.0.1:${serverPort}`;
      if (targetUrl.host !== currentHost) {
        event.preventDefault();
        if (['http:', 'https:'].includes(targetUrl.protocol)) {
          shell.openExternal(url);
        }
      }
    } catch {
      event.preventDefault();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function registerIpcHandlers() {
  ipcMain.handle('desktop:get-version', () => app.getVersion());
  ipcMain.handle('desktop:show-item-in-folder', (_event, fullPath) => {
    if (typeof fullPath === 'string') {
      shell.showItemInFolder(fullPath);
    }
  });
  ipcMain.handle('desktop:open-external', (_event, url) => {
    try {
      const parsed = new URL(url);
      if (['http:', 'https:'].includes(parsed.protocol)) {
        shell.openExternal(url);
      }
    } catch (e) {
      console.warn('Failed to open external url:', e);
    }
  });
}

function setupApplicationMenu() {
  const isMac = process.platform === 'darwin';

  const template = [
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [
              { role: 'about' },
              { type: 'separator' },
              { role: 'services' },
              { type: 'separator' },
              { role: 'hide' },
              { role: 'hideOthers' },
              { role: 'unhide' },
              { type: 'separator' },
              { role: 'quit' },
            ],
          },
        ]
      : []),
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Window',
      submenu: [
        { role: 'minimize' },
        { role: 'zoom' },
        ...(isMac
          ? [{ type: 'separator' }, { role: 'front' }, { type: 'separator' }, { role: 'window' }]
          : [{ role: 'close' }]),
      ],
    },
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}

function shutdownServer() {
  if (serverProcess && !serverProcess.killed) {
    try {
      serverProcess.kill('SIGTERM');
      const forceKillTimeout = setTimeout(() => {
        if (serverProcess && !serverProcess.killed) {
          serverProcess.kill('SIGKILL');
        }
      }, 3000);
      forceKillTimeout.unref();
    } catch (e) {
      console.warn('Error terminating server process:', e);
    }
  }
}

app.on('before-quit', () => {
  shutdownServer();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createMainWindow();
  }
});

app.whenReady().then(async () => {
  registerIpcHandlers();
  setupApplicationMenu();

  try {
    await startServer();
    setupSecurityFilter(serverPort, sessionToken);
    createMainWindow();
  } catch (error) {
    console.error('Failed to initialize desktop application:', error);
    app.quit();
  }
});
