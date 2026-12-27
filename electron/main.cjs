const {
  app,
  BrowserWindow,
  shell,
  ipcMain,
  session,
  Menu,
  utilityProcess,
} = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const crypto = require('crypto');

let mainWindow = null;
let serverProcess = null;
let serverPort = null;
let searxngProcess = null;
let searxngPort = null;
let searxngStopping = false;
let searxngSettingsWatcher = null;
let searxngRestartTimer = null;
let searxngRestarting = false;
let lastSearxngSettingsHash = null;
let sessionToken = null;
let serverState = 'starting'; // 'starting' | 'ready' | 'failed'
let lastStartupError = null;
let serverStopping = false;
let securityFilterInstalled = false;
let bootstrapPromise = null;

const isDev = !app.isPackaged;
const MAX_LOG_SIZE_BYTES = 5 * 1024 * 1024;
const MAX_RECENT_SERVER_LOGS = 60;
const recentServerLogs = [];

// Enforce single instance lock to prevent database concurrency corruption
const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) {
  app.quit();
  process.exit(0);
}

app.on('second-instance', () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }
});

function getLogsDir() {
  const logsDir = path.join(app.getPath('userData'), 'logs');
  fs.mkdirSync(logsDir, { recursive: true });
  return logsDir;
}

function getLogFilePath() {
  return path.join(getLogsDir(), 'desktop.log');
}

function sanitizeLogText(text) {
  if (typeof text !== 'string') return String(text);
  if (sessionToken) {
    return text.split(sessionToken).join('[REDACTED]');
  }
  return text;
}

function rotateLogIfNeeded(logPath) {
  try {
    if (fs.existsSync(logPath)) {
      const stats = fs.statSync(logPath);
      if (stats.size >= MAX_LOG_SIZE_BYTES) {
        const backupPath = `${logPath}.1`;
        if (fs.existsSync(backupPath)) {
          fs.unlinkSync(backupPath);
        }
        fs.renameSync(logPath, backupPath);
      }
    }
  } catch {
    // Ignore log rotation failures
  }
}

function writeLog(level, message) {
  const timestamp = new Date().toISOString();
  const safeMessage = sanitizeLogText(message);
  const line = `[${timestamp}] [${level}] ${safeMessage}\n`;

  try {
    const logPath = getLogFilePath();
    rotateLogIfNeeded(logPath);
    fs.appendFileSync(logPath, line, 'utf8');
  } catch {
    // Ignore logging failures when userData is unavailable
  }

  if (isDev) {
    if (level === 'ERROR') {
      process.stderr.write(line);
    } else {
      process.stdout.write(line);
    }
  }
}

function pushServerLogLines(chunk, isError) {
  const text = sanitizeLogText(chunk.toString('utf8'));
  const lines = text.split(/\r?\n/).filter((line) => line.trim().length > 0);
  for (const line of lines) {
    recentServerLogs.push(`${isError ? '[STDERR] ' : ''}${line}`);
    if (recentServerLogs.length > MAX_RECENT_SERVER_LOGS) {
      recentServerLogs.shift();
    }
    writeLog(isError ? 'SERVER_ERR' : 'SERVER', line);
  }
}

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getSplashHtml() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Vane-Community (Desktop Beta)</title>
  <style>
    :root {
      color-scheme: light dark;
      --bg: #0f172a;
      --fg: #f8fafc;
      --muted: #94a3b8;
      --accent: #38bdf8;
      --ring: rgba(148, 163, 184, 0.25);
    }
    @media (prefers-color-scheme: light) {
      :root {
        --bg: #f8fafc;
        --fg: #0f172a;
        --muted: #475569;
        --accent: #0284c7;
        --ring: rgba(15, 23, 42, 0.15);
      }
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      height: 100%;
      background: var(--bg);
      color: var(--fg);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .card {
      text-align: center;
      padding: 32px;
      max-width: 420px;
    }
    .spinner {
      width: 40px;
      height: 40px;
      margin: 0 auto 20px;
      border: 3px solid var(--ring);
      border-top-color: var(--accent);
      border-radius: 50%;
      animation: spin 0.9s linear infinite;
    }
    h1 {
      margin: 0 0 8px;
      font-size: 20px;
      font-weight: 600;
    }
    .beta-badge {
      display: inline-block;
      margin-bottom: 12px;
      padding: 2px 8px;
      border-radius: 9999px;
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      background: rgba(245, 158, 11, 0.16);
      color: #f59e0b;
      border: 1px solid rgba(245, 158, 11, 0.35);
    }
    p {
      margin: 0;
      font-size: 14px;
      color: var(--muted);
    }
    @keyframes spin {
      to { transform: rotate(360deg); }
    }
  </style>
</head>
<body>
  <div class="card">
    <div class="spinner" aria-hidden="true"></div>
    <span class="beta-badge">Desktop Beta</span>
    <h1>Starting Vane-Community...</h1>
    <p>Preparing your local workspace and database.</p>
  </div>
</body>
</html>`;
}

function getErrorHtml(title, details) {
  const logSnippet =
    recentServerLogs.length > 0
      ? recentServerLogs.slice(-25).join('\n')
      : 'No server log output captured.';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Vane-Community (Desktop Beta) - Startup Error</title>
  <style>
    :root {
      color-scheme: light dark;
      --bg: #0f172a;
      --card: #1e293b;
      --fg: #f8fafc;
      --muted: #94a3b8;
      --border: rgba(148, 163, 184, 0.25);
      --danger: #f87171;
      --btn-bg: #0284c7;
      --btn-fg: #ffffff;
      --btn-sec-bg: rgba(148, 163, 184, 0.16);
    }
    @media (prefers-color-scheme: light) {
      :root {
        --bg: #f1f5f9;
        --card: #ffffff;
        --fg: #0f172a;
        --muted: #475569;
        --border: rgba(15, 23, 42, 0.15);
        --danger: #dc2626;
        --btn-bg: #0284c7;
        --btn-fg: #ffffff;
        --btn-sec-bg: rgba(15, 23, 42, 0.08);
      }
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 24px;
      min-height: 100%;
      background: var(--bg);
      color: var(--fg);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .panel {
      width: 100%;
      max-width: 720px;
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 28px;
    }
    h1 {
      margin: 0 0 8px;
      font-size: 20px;
      color: var(--danger);
    }
    p {
      margin: 0 0 16px;
      font-size: 14px;
      line-height: 1.5;
      color: var(--muted);
      white-space: pre-wrap;
      word-break: break-word;
    }
    pre {
      margin: 0 0 20px;
      padding: 12px;
      max-height: 240px;
      overflow: auto;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: rgba(0, 0, 0, 0.2);
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 12px;
      line-height: 1.45;
      white-space: pre-wrap;
      word-break: break-word;
    }
    .actions {
      display: flex;
      gap: 12px;
      flex-wrap: wrap;
    }
    button {
      border: 0;
      border-radius: 8px;
      padding: 10px 16px;
      font-size: 14px;
      font-weight: 500;
      cursor: pointer;
    }
    .primary {
      background: var(--btn-bg);
      color: var(--btn-fg);
    }
    .secondary {
      background: var(--btn-sec-bg);
      color: var(--fg);
    }
  </style>
</head>
<body>
  <div class="panel">
    <h1>${escapeHtml(title)}</h1>
    <p>${escapeHtml(details)}</p>
    <pre>${escapeHtml(logSnippet)}</pre>
    <div class="actions">
      <button class="primary" id="retryBtn">Retry</button>
      <button class="secondary" id="logsBtn">Open Logs Folder</button>
    </div>
  </div>
  <script>
    document.getElementById('retryBtn').addEventListener('click', () => {
      if (window.vaneDesktop && window.vaneDesktop.retryStartup) {
        window.vaneDesktop.retryStartup();
      }
    });
    document.getElementById('logsBtn').addEventListener('click', () => {
      if (window.vaneDesktop && window.vaneDesktop.openLogsFolder) {
        window.vaneDesktop.openLogsFolder();
      }
    });
  </script>
</body>
</html>`;
}

function loadDataHtml(html) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const dataUrl = `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
  mainWindow.loadURL(dataUrl).catch((err) => {
    if (err?.code === 'ERR_ABORTED' || err?.errno === -3) {
      return;
    }
    writeLog(
      'ERROR',
      `Failed to load internal HTML page: ${err?.message || err}`,
    );
  });
}

function showSplashPage() {
  loadDataHtml(getSplashHtml());
}

function showErrorPage(title, details) {
  serverState = 'failed';
  lastStartupError = { title, details };
  loadDataHtml(getErrorHtml(title, details));
}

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

// Health check to wait until background server responds with HTTP 200
function waitForServer(
  targetUrl,
  token,
  proc,
  getExitInfo,
  deadlineMs = 45000,
  intervalMs = 300,
) {
  return new Promise((resolve, reject) => {
    const startedAt = Date.now();
    let settled = false;

    const finishError = (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    const finishSuccess = () => {
      if (settled) return;
      settled = true;
      resolve();
    };

    const onEarlyExit = (code) => {
      const snippet = recentServerLogs.slice(-10).join(' | ');
      finishError(
        new Error(
          `Local server exited prematurely (code: ${code}). ${snippet}`,
        ),
      );
    };

    proc.once('exit', onEarlyExit);

    const check = () => {
      if (settled) return;

      const earlyExit = getExitInfo();
      if (earlyExit !== null) {
        proc.removeListener('exit', onEarlyExit);
        onEarlyExit(earlyExit);
        return;
      }

      if (Date.now() - startedAt > deadlineMs) {
        proc.removeListener('exit', onEarlyExit);
        finishError(
          new Error(
            `Local server readiness timeout exceeded after ${deadlineMs}ms`,
          ),
        );
        return;
      }

      const req = http.request(
        targetUrl,
        {
          method: 'GET',
          headers: {
            'x-vane-desktop-token': token,
          },
          timeout: 3000,
        },
        (res) => {
          res.resume();
          if (res.statusCode === 200) {
            proc.removeListener('exit', onEarlyExit);
            finishSuccess();
          } else {
            setTimeout(check, intervalMs);
          }
        },
      );

      req.on('error', () => {
        if (!settled) {
          setTimeout(check, intervalMs);
        }
      });

      req.on('timeout', () => {
        req.destroy();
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
  const candidates = [];

  if (isDev) {
    candidates.push(
      path.join(app.getAppPath(), '.desktop-stage', 'standalone', 'server.js'),
    );
    candidates.push(
      path.join(app.getAppPath(), '.next', 'standalone', 'server.js'),
    );
  } else {
    candidates.push(
      path.join(process.resourcesPath, 'standalone', 'server.js'),
    );
    candidates.push(path.join(app.getAppPath(), 'server.js'));
  }

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return { scriptPath: candidate, cwd: path.dirname(candidate) };
    }
  }

  return {
    scriptPath: candidates[0],
    cwd: path.dirname(candidates[0]),
  };
}

function buildAugmentedPath(existingPath) {
  if (process.platform === 'win32') {
    return existingPath || '';
  }
  const extraDirs =
    process.platform === 'darwin'
      ? ['/opt/homebrew/bin', '/usr/local/bin']
      : [
          '/usr/local/bin',
          '/usr/bin',
          path.join(os.homedir(), '.local', 'bin'),
        ];
  const parts = (existingPath || '').split(':').filter(Boolean);
  for (const dir of extraDirs) {
    if (!parts.includes(dir)) {
      parts.push(dir);
    }
  }
  return parts.join(':');
}

function hashFileContents(filePath) {
  try {
    if (!fs.existsSync(filePath)) return '';
    return crypto
      .createHash('sha256')
      .update(fs.readFileSync(filePath))
      .digest('hex');
  } catch {
    return '';
  }
}

function resolveDesktopVariantAndSearxng(serverCwd) {
  const variantFile = isDev
    ? path.join(app.getAppPath(), '.desktop-stage', 'variant.json')
    : path.join(process.resourcesPath, 'desktop-variant.json');

  let variant = 'slim';
  if (fs.existsSync(variantFile)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(variantFile, 'utf-8'));
      if (parsed?.variant === 'full' || parsed?.variant === 'slim') {
        variant = parsed.variant;
      }
    } catch {
      // Ignore malformed variant metadata
    }
  }

  const runtimeDir = isDev
    ? path.join(
        app.getAppPath(),
        '.desktop-stage',
        'searxng-runtime',
        `${process.platform}-${process.arch}`,
      )
    : path.join(process.resourcesPath, 'searxng');

  const pythonExe =
    process.platform === 'win32'
      ? path.join(runtimeDir, 'python', 'python.exe')
      : path.join(runtimeDir, 'python', 'bin', 'python3.12');
  const runnerPath = path.join(runtimeDir, 'runner.py');
  const sitePackagesDir = path.join(runtimeDir, 'site-packages');
  const searxSrcDir = path.join(runtimeDir, 'searxng-src');
  const templatesDir = path.join(serverCwd, 'searxng');

  const hasBundledRuntime =
    fs.existsSync(pythonExe) &&
    fs.existsSync(runnerPath) &&
    fs.existsSync(sitePackagesDir) &&
    fs.existsSync(searxSrcDir);

  if (hasBundledRuntime) {
    variant = 'full';
  }

  return {
    variant,
    bundled: hasBundledRuntime,
    runtimeDir,
    pythonExe,
    runnerPath,
    sitePackagesDir,
    searxSrcDir,
    templatesDir,
  };
}

function ensureSearxngDataFiles(dataDirectory, templatesDir) {
  const settingsPath = path.join(dataDirectory, 'searxng-settings.yml');
  const limiterPath = path.join(dataDirectory, 'searxng-limiter.toml');
  const secretPath = path.join(dataDirectory, 'searxng.secret');

  const templateSettings = path.join(templatesDir, 'settings.yml');
  if (!fs.existsSync(settingsPath) && fs.existsSync(templateSettings)) {
    fs.copyFileSync(templateSettings, settingsPath);
  }

  const templateLimiter = path.join(templatesDir, 'limiter.toml');
  if (!fs.existsSync(limiterPath) && fs.existsSync(templateLimiter)) {
    fs.copyFileSync(templateLimiter, limiterPath);
  }

  let secretKey = '';
  if (fs.existsSync(secretPath)) {
    try {
      const existing = fs.readFileSync(secretPath, 'utf-8').trim();
      if (existing.length >= 32) {
        secretKey = existing;
      }
    } catch {
      // Regenerate below if unreadable
    }
  }
  if (!secretKey) {
    secretKey = crypto.randomBytes(32).toString('hex');
    try {
      fs.writeFileSync(secretPath, secretKey, { mode: 0o600 });
    } catch (err) {
      writeLog(
        'WARN',
        `Could not persist SearXNG secret file: ${err?.message || err}`,
      );
    }
  }

  return { settingsPath, limiterPath, secretKey };
}

function waitForSearxngReady(targetUrl, proc, getExitInfo, deadlineMs = 45000) {
  return new Promise((resolve) => {
    const startedAt = Date.now();
    let settled = false;

    const finish = (ready) => {
      if (settled) return;
      settled = true;
      proc.removeListener('exit', onEarlyExit);
      resolve(ready);
    };

    const onEarlyExit = () => finish(false);
    proc.once('exit', onEarlyExit);

    const check = () => {
      if (settled) return;
      if (getExitInfo() !== null) {
        finish(false);
        return;
      }
      if (Date.now() - startedAt > deadlineMs) {
        finish(false);
        return;
      }

      const req = http.request(
        targetUrl,
        {
          method: 'GET',
          headers: {
            'X-Forwarded-For': '127.0.0.1',
            'X-Real-IP': '127.0.0.1',
          },
          timeout: 2000,
        },
        (res) => {
          res.resume();
          if (res.statusCode && res.statusCode < 500) {
            finish(true);
          } else {
            setTimeout(check, 250);
          }
        },
      );
      req.on('error', () => {
        if (!settled) {
          setTimeout(check, 250);
        }
      });
      req.on('timeout', () => req.destroy());
      req.end();
    };

    check();
  });
}

function terminateChildProcess(proc) {
  if (!proc) return Promise.resolve();
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve();
    };
    proc.once('exit', finish);
    try {
      proc.stdin?.end();
    } catch {
      // Ignore stdin close errors
    }
    try {
      proc.kill('SIGTERM');
    } catch {
      finish();
      return;
    }
    const forceTimer = setTimeout(() => {
      try {
        if (!proc.killed) {
          proc.kill('SIGKILL');
        }
      } catch {
        // Ignore force-kill errors
      }
      setTimeout(finish, 200);
    }, 2000);
    forceTimer.unref();
  });
}

function shutdownSearxng() {
  searxngStopping = true;
  if (searxngRestartTimer) {
    clearTimeout(searxngRestartTimer);
    searxngRestartTimer = null;
  }
  if (searxngSettingsWatcher) {
    try {
      searxngSettingsWatcher.close();
    } catch {
      // Ignore watcher close errors
    }
    searxngSettingsWatcher = null;
  }
  if (searxngProcess) {
    terminateChildProcess(searxngProcess);
    searxngProcess = null;
  }
  searxngPort = null;
  lastSearxngSettingsHash = null;
}

async function launchSearxngInstance(runtime, dataFiles, port) {
  const certFile = path.join(runtime.sitePackagesDir, 'certifi', 'cacert.pem');
  const searxEnv = {
    ...process.env,
    PYTHONPATH: `${runtime.sitePackagesDir}${path.delimiter}${runtime.searxSrcDir}`,
    PYTHONNOUSERSITE: '1',
    PYTHONDONTWRITEBYTECODE: '1',
    SEARXNG_SITE_PACKAGES: runtime.sitePackagesDir,
    SEARXNG_SRC: runtime.searxSrcDir,
    SEARXNG_BIND: '127.0.0.1',
    SEARXNG_PORT: String(port),
    SEARXNG_SETTINGS_PATH: dataFiles.settingsPath,
    SEARXNG_LIMITER_PATH: dataFiles.limiterPath,
    SEARXNG_SECRET: dataFiles.secretKey,
    VANE_WATCH_STDIN: '1',
    ...(fs.existsSync(certFile)
      ? {
          SSL_CERT_FILE: certFile,
          REQUESTS_CA_BUNDLE: certFile,
        }
      : {}),
  };

  searxngStopping = false;
  let exitCode = null;
  const proc = spawn(runtime.pythonExe, ['-s', '-u', runtime.runnerPath], {
    cwd: path.join(runtime.searxSrcDir, 'searx'),
    env: searxEnv,
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
  });
  searxngProcess = proc;

  const logChunk = (chunk, level) => {
    const lines = sanitizeLogText(chunk.toString('utf8'))
      .split(/\r?\n/)
      .filter((line) => line.trim().length > 0);
    for (const line of lines) {
      writeLog(level, line);
    }
  };

  proc.stdout?.on('data', (data) => logChunk(data, 'SEARXNG'));
  proc.stderr?.on('data', (data) => logChunk(data, 'SEARXNG_ERR'));
  proc.on('exit', (code) => {
    exitCode = code;
    if (searxngProcess === proc) {
      searxngProcess = null;
    }
    if (!searxngStopping) {
      writeLog('WARN', `Embedded SearXNG exited unexpectedly (code: ${code})`);
    } else {
      writeLog('INFO', `Embedded SearXNG stopped (code: ${code})`);
    }
  });

  const ready = await waitForSearxngReady(
    `http://127.0.0.1:${port}/`,
    proc,
    () => exitCode,
    45000,
  );
  if (ready) {
    writeLog('INFO', `Embedded SearXNG healthy on 127.0.0.1:${port}`);
  } else {
    writeLog(
      'WARN',
      `Embedded SearXNG readiness timed out on 127.0.0.1:${port}; continuing startup`,
    );
  }
}

async function startEmbeddedSearxng(runtime, dataDirectory) {
  const dataFiles = ensureSearxngDataFiles(dataDirectory, runtime.templatesDir);
  searxngPort = await findAvailablePort();
  lastSearxngSettingsHash = hashFileContents(dataFiles.settingsPath);

  writeLog(
    'INFO',
    `Starting embedded SearXNG on 127.0.0.1:${searxngPort} (settings=${dataFiles.settingsPath})`,
  );

  await launchSearxngInstance(runtime, dataFiles, searxngPort);

  try {
    searxngSettingsWatcher = fs.watch(dataDirectory, (_eventType, filename) => {
      if (filename && filename !== 'searxng-settings.yml') {
        return;
      }
      if (searxngRestartTimer) {
        clearTimeout(searxngRestartTimer);
      }
      searxngRestartTimer = setTimeout(async () => {
        if (searxngRestarting || searxngStopping || !searxngPort) return;
        const nextHash = hashFileContents(dataFiles.settingsPath);
        if (!nextHash || nextHash === lastSearxngSettingsHash) {
          return;
        }
        // Serialize restarts: fs.watch may fire in bursts and a single restart
        // (termination + up to 45 s of readiness wait) must never overlap with
        // another one on the same port.
        searxngRestarting = true;
        try {
          lastSearxngSettingsHash = nextHash;
          writeLog(
            'INFO',
            'Detected searxng-settings.yml update; reloading embedded SearXNG...',
          );
          const activePort = searxngPort;
          if (searxngProcess) {
            const prevProc = searxngProcess;
            searxngStopping = true;
            searxngProcess = null;
            await terminateChildProcess(prevProc);
          }
          if (searxngPort !== activePort || !searxngSettingsWatcher) {
            // App shutdown started while the previous instance was terminating
            return;
          }
          await launchSearxngInstance(runtime, dataFiles, activePort);
        } finally {
          searxngRestarting = false;
        }
      }, 600);
    });
  } catch (err) {
    writeLog(
      'WARN',
      `Failed to watch SearXNG settings directory: ${err?.message || err}`,
    );
  }

  return {
    searxngUrl: `http://127.0.0.1:${searxngPort}`,
    settingsPath: dataFiles.settingsPath,
  };
}

// Start background Next.js standalone server
async function startServer() {
  serverPort = await findAvailablePort();
  sessionToken = generateSessionToken();
  recentServerLogs.length = 0;

  const { dataDirectory, uploadsDirectory } = getStoragePaths();
  const { scriptPath, cwd } = resolveServerScript();
  const searxngRuntime = resolveDesktopVariantAndSearxng(cwd);

  writeLog(
    'INFO',
    `Starting server (packaged=${app.isPackaged}, variant=${searxngRuntime.variant}, bundledSearxng=${searxngRuntime.bundled}, port=${serverPort}, entry=${scriptPath})`,
  );

  if (!fs.existsSync(scriptPath)) {
    throw new Error(`Standalone server script not found: ${scriptPath}`);
  }

  let embeddedSearxng = null;
  if (searxngRuntime.bundled) {
    try {
      embeddedSearxng = await startEmbeddedSearxng(
        searxngRuntime,
        dataDirectory,
      );
    } catch (err) {
      writeLog(
        'ERROR',
        `Failed to start embedded SearXNG: ${err?.message || err}`,
      );
    }
  }

  const serverEnv = { ...process.env };
  delete serverEnv.ELECTRON_RUN_AS_NODE;

  Object.assign(serverEnv, {
    PORT: String(serverPort),
    HOSTNAME: '127.0.0.1',
    PATH: buildAugmentedPath(serverEnv.PATH),
    DATA_DIR: dataDirectory,
    UPLOADS_DIR: uploadsDirectory,
    VANE_DESKTOP_TOKEN: sessionToken,
    VANE_DESKTOP_MODE: '1',
    VANE_DESKTOP_VARIANT: searxngRuntime.variant,
    VANE_DESKTOP_SEARXNG_BUNDLED: embeddedSearxng ? '1' : '0',
    ...(embeddedSearxng
      ? {
          SEARXNG_API_URL: embeddedSearxng.searxngUrl,
          SEARXNG_SETTINGS_PATH: embeddedSearxng.settingsPath,
        }
      : {}),
    NODE_ENV: 'production',
    NEXT_TELEMETRY_DISABLED: '1',
  });

  serverStopping = false;
  let exitCode = null;

  const proc = utilityProcess.fork(scriptPath, [], {
    cwd,
    env: serverEnv,
    stdio: 'pipe',
    serviceName: 'Vane Local Server',
  });
  serverProcess = proc;

  proc.stdout?.on('data', (data) => {
    pushServerLogLines(data, false);
  });

  proc.stderr?.on('data', (data) => {
    pushServerLogLines(data, true);
  });

  proc.on('exit', (code) => {
    exitCode = code;
    if (serverProcess === proc) {
      serverProcess = null;
    }
    if (!serverStopping) {
      writeLog(
        'ERROR',
        `Background server exited unexpectedly (code: ${code})`,
      );
    } else {
      writeLog('INFO', `Background server stopped (code: ${code})`);
    }
  });

  const healthUrl = `http://127.0.0.1:${serverPort}/api/health`;
  await waitForServer(healthUrl, sessionToken, proc, () => exitCode);
  writeLog('INFO', `Background server healthy on 127.0.0.1:${serverPort}`);
}

// Configure request security headers once per session
function setupSecurityFilter() {
  if (securityFilterInstalled) return;
  securityFilterInstalled = true;

  session.defaultSession.webRequest.onBeforeSendHeaders((details, callback) => {
    const requestHeaders = { ...details.requestHeaders };

    // Strip any untrusted caller-supplied desktop header
    for (const key of Object.keys(requestHeaders)) {
      if (key.toLowerCase() === 'x-vane-desktop-token') {
        delete requestHeaders[key];
      }
    }

    if (serverPort && sessionToken) {
      try {
        const urlObj = new URL(details.url);
        const targetHost = `127.0.0.1:${serverPort}`;
        const localhost = `localhost:${serverPort}`;

        if (
          urlObj.protocol === 'http:' &&
          (urlObj.host === targetHost || urlObj.host === localhost)
        ) {
          requestHeaders['x-vane-desktop-token'] = sessionToken;
        }
      } catch {
        // Ignore unparseable URLs
      }
    }

    callback({ requestHeaders });
  });
}

function createMainWindow() {
  const windowIconPath = path.join(__dirname, 'icon.png');
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    title: 'Vane-Community (Desktop Beta)',
    backgroundColor: '#0f172a',
    ...(process.platform === 'linux' && fs.existsSync(windowIconPath)
      ? { icon: windowIconPath }
      : {}),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
    },
  });

  const ensureShownTimer = setTimeout(() => {
    if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isVisible()) {
      mainWindow.show();
    }
  }, 2000);
  ensureShownTimer.unref();

  mainWindow.once('ready-to-show', () => {
    clearTimeout(ensureShownTimer);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
    }
  });

  if (serverState === 'ready' && serverPort) {
    mainWindow.loadURL(`http://127.0.0.1:${serverPort}`).catch((err) => {
      writeLog('ERROR', `Failed to load app URL: ${err?.message || err}`);
    });
  } else if (serverState === 'failed' && lastStartupError) {
    showErrorPage(lastStartupError.title, lastStartupError.details);
  } else {
    showSplashPage();
  }

  mainWindow.webContents.on('did-finish-load', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const loadedUrl = mainWindow.webContents.getURL();
    if (!loadedUrl.startsWith('data:')) {
      writeLog('INFO', `Renderer finished loading: ${loadedUrl}`);
    }
  });

  mainWindow.webContents.on(
    'did-fail-load',
    (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
      if (!isMainFrame || errorCode === -3) {
        return;
      }
      writeLog(
        'ERROR',
        `Renderer did-fail-load (${errorCode}): ${errorDescription} [${validatedURL}]`,
      );
      showErrorPage(
        'Failed to load Vane-Community interface',
        `${errorDescription} (code ${errorCode})`,
      );
    },
  );

  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    writeLog(
      'ERROR',
      `Renderer process gone (reason=${details.reason}, exitCode=${details.exitCode})`,
    );
    showErrorPage(
      'Application renderer crashed',
      `Renderer exited unexpectedly (reason: ${details.reason}, code: ${details.exitCode}).`,
    );
  });

  // External link and navigation security hardening
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const parsed = new URL(url);
      if (['http:', 'https:'].includes(parsed.protocol)) {
        shell.openExternal(url);
      }
    } catch (e) {
      writeLog('WARN', `Blocked invalid URL opening: ${e?.message || e}`);
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    try {
      const targetUrl = new URL(url);
      const currentHost = serverPort ? `127.0.0.1:${serverPort}` : '';
      if (
        targetUrl.protocol !== 'http:' ||
        !currentHost ||
        targetUrl.host !== currentHost
      ) {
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
    clearTimeout(ensureShownTimer);
    mainWindow = null;
  });
}

function isPathInsideBase(targetPath, basePath) {
  const resolvedTarget = path.resolve(targetPath);
  const resolvedBase = path.resolve(basePath);
  const relative = path.relative(resolvedBase, resolvedTarget);
  return (
    relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative)
  );
}

async function bootstrapServerAndLoad() {
  if (bootstrapPromise) {
    return bootstrapPromise;
  }

  bootstrapPromise = (async () => {
    const previousState = serverState;
    serverState = 'starting';
    lastStartupError = null;
    if (
      mainWindow &&
      !mainWindow.isDestroyed() &&
      previousState !== 'starting'
    ) {
      showSplashPage();
    }

    try {
      shutdownServer();
      shutdownSearxng();
      await startServer();
      serverState = 'ready';

      if (mainWindow && !mainWindow.isDestroyed()) {
        await mainWindow.loadURL(`http://127.0.0.1:${serverPort}`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      writeLog('ERROR', `Failed to initialize desktop server: ${message}`);
      shutdownServer();
      shutdownSearxng();
      showErrorPage('Failed to start Vane-Community local server', message);
    } finally {
      bootstrapPromise = null;
    }
  })();

  return bootstrapPromise;
}

function registerIpcHandlers() {
  ipcMain.handle('desktop:get-version', () => app.getVersion());

  ipcMain.handle('desktop:show-item-in-folder', (_event, fullPath) => {
    if (typeof fullPath !== 'string' || !fullPath.trim()) {
      return;
    }
    const resolved = path.resolve(fullPath);
    const allowedRoots = [app.getPath('userData')];
    try {
      allowedRoots.push(app.getPath('downloads'));
    } catch {
      // Minimal Linux desktop environments may not define an XDG downloads directory
    }
    if (allowedRoots.some((root) => isPathInsideBase(resolved, root))) {
      shell.showItemInFolder(resolved);
    } else {
      writeLog('WARN', 'Blocked show-item-in-folder outside allowed roots');
    }
  });

  ipcMain.handle('desktop:open-external', (_event, url) => {
    try {
      const parsed = new URL(url);
      if (['http:', 'https:'].includes(parsed.protocol)) {
        shell.openExternal(url);
      }
    } catch (e) {
      writeLog('WARN', `Failed to open external url: ${e?.message || e}`);
    }
  });

  ipcMain.handle('desktop:open-logs-folder', async () => {
    await shell.openPath(getLogsDir());
  });

  ipcMain.handle('desktop:retry-startup', async () => {
    await bootstrapServerAndLoad();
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
        ...(isMac
          ? [
              { role: 'zoom' },
              { type: 'separator' },
              { role: 'front' },
              { type: 'separator' },
              { role: 'window' },
            ]
          : [{ role: 'close' }]),
      ],
    },
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}

function shutdownServer() {
  serverStopping = true;
  if (serverProcess) {
    try {
      serverProcess.kill();
    } catch (e) {
      writeLog('WARN', `Error terminating server process: ${e?.message || e}`);
    }
    serverProcess = null;
  }
  serverPort = null;
  sessionToken = null;
}

process.on('uncaughtException', (err) => {
  writeLog('ERROR', `Main process uncaughtException: ${err?.stack || err}`);
});

process.on('unhandledRejection', (reason) => {
  writeLog('ERROR', `Main process unhandledRejection: ${reason}`);
});

app.on('before-quit', () => {
  shutdownServer();
  shutdownSearxng();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
    return;
  }
  if (BrowserWindow.getAllWindows().length === 0) {
    createMainWindow();
  }
});

app.whenReady().then(async () => {
  writeLog(
    'INFO',
    `Vane Desktop starting (version=${app.getVersion()}, platform=${process.platform}, arch=${process.arch})`,
  );
  registerIpcHandlers();
  setupApplicationMenu();
  setupSecurityFilter();
  createMainWindow();
  await bootstrapServerAndLoad();
});
