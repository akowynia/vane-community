import assert from 'assert';
import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

const SEARXNG_REF = 'e734a72f5e87de5ab424006fb40b745c93dc9bbe';
const SEARXNG_TARBALL_URL = `https://github.com/searxng/searxng/archive/${SEARXNG_REF}.tar.gz`;
const WAITRESS_PKG = 'waitress==3.0.2';

const TARGET_RUNTIME_SPECS = {
  'darwin-arm64': {
    uvPython: 'cpython-3.12-macos-aarch64-none',
    uvPlatform: 'aarch64-apple-darwin',
    pythonRelExe: path.join('bin', 'python3.12'),
  },
  'darwin-x64': {
    uvPython: 'cpython-3.12-macos-x86_64-none',
    uvPlatform: 'x86_64-apple-darwin',
    pythonRelExe: path.join('bin', 'python3.12'),
  },
  'win32-x64': {
    uvPython: 'cpython-3.12-windows-x86_64-none',
    uvPlatform: 'x86_64-pc-windows-msvc',
    pythonRelExe: 'python.exe',
  },
  'linux-x64': {
    uvPython: 'cpython-3.12-linux-x86_64-gnu',
    uvPlatform: 'x86_64-manylinux_2_28',
    pythonRelExe: path.join('bin', 'python3.12'),
  },
  'linux-arm64': {
    uvPython: 'cpython-3.12-linux-aarch64-gnu',
    uvPlatform: 'aarch64-manylinux_2_28',
    pythonRelExe: path.join('bin', 'python3.12'),
  },
};

const EXCLUDED_TOP_LEVEL_ENTRIES = new Set([
  'data',
  'uploads',
  '.env',
  '.env.local',
  '.env.production',
  '.env.production.local',
  '.env.development',
  '.env.development.local',
  'config.json',
  'vault.key',
  'session.secret',
  'setup.token',
  'db.sqlite',
  'db.sqlite-wal',
  'db.sqlite-shm',
]);

const SENSITIVE_FILENAMES = new Set([
  'db.sqlite',
  'db.sqlite-wal',
  'db.sqlite-shm',
  'config.json',
  'vault.key',
  'session.secret',
  'setup.token',
  '.env',
  '.env.local',
  '.env.production',
]);

function isExcludedTopLevel(entryName) {
  return (
    EXCLUDED_TOP_LEVEL_ENTRIES.has(entryName) ||
    entryName.startsWith('.env.') ||
    entryName.endsWith('.sqlite') ||
    entryName.endsWith('.sqlite-wal') ||
    entryName.endsWith('.sqlite-shm')
  );
}

function copyDereferencedSync(source, destination, options = {}) {
  const { excludeTopLevel = false } = options;

  if (!fs.existsSync(source)) {
    return;
  }

  const normalizedSource = path.resolve(source);
  const visitedDirs = new Set();

  const walkCopy = (srcDir, destDir, isRoot) => {
    let dirStat;
    try {
      dirStat = fs.statSync(srcDir);
    } catch {
      return;
    }
    if (!dirStat.isDirectory()) return;

    const dirKey = `${dirStat.dev}:${dirStat.ino}`;
    if (visitedDirs.has(dirKey)) return;
    visitedDirs.add(dirKey);

    try {
      fs.mkdirSync(destDir, { recursive: true });
      const entries = fs.readdirSync(srcDir);

      for (const entry of entries) {
        if (isRoot && excludeTopLevel && isExcludedTopLevel(entry)) {
          continue;
        }

        const srcPath = path.join(srcDir, entry);
        const destPath = path.join(destDir, entry);

        let entryStat;
        try {
          entryStat = fs.statSync(srcPath);
        } catch {
          // Skip broken symlinks
          continue;
        }

        if (entryStat.isDirectory()) {
          walkCopy(srcPath, destPath, false);
        } else if (entryStat.isFile()) {
          fs.copyFileSync(srcPath, destPath);
          try {
            fs.chmodSync(destPath, entryStat.mode);
          } catch {
            // Ignore chmod errors on platforms/filesystems that reject mode bits
          }
        }
      }
    } finally {
      visitedDirs.delete(dirKey);
    }
  };

  walkCopy(normalizedSource, destination, true);
}

function assertExists(targetPath, description) {
  assert(
    fs.existsSync(targetPath),
    `Desktop bundle verification failed: missing ${description} (${targetPath})`,
  );
}

function assertCleanDataDir(dataDir) {
  if (!fs.existsSync(dataDir)) return;
  const entries = fs.readdirSync(dataDir);
  for (const entry of entries) {
    assert(
      !SENSITIVE_FILENAMES.has(entry) &&
        !entry.endsWith('.sqlite') &&
        !entry.startsWith('.env'),
      `Desktop bundle verification failed: forbidden runtime file "${entry}" found in staged data directory`,
    );
  }
}

function resolveCliOptions() {
  const args = process.argv.slice(2);
  let variant = (process.env.VANE_DESKTOP_VARIANT || 'full')
    .trim()
    .toLowerCase();
  let buildMode = (process.env.VANE_DESKTOP_BUILD_MODE || 'dist')
    .trim()
    .toLowerCase();
  let archsRaw = (process.env.VANE_DESKTOP_ARCHS || '').trim();

  for (const arg of args) {
    if (arg === '--slim' || arg === '--variant=slim') {
      variant = 'slim';
    } else if (arg === '--full' || arg === '--variant=full') {
      variant = 'full';
    } else if (arg === '--pack') {
      buildMode = 'pack';
    } else if (arg === '--dist') {
      buildMode = 'dist';
    } else if (arg.startsWith('--arch=')) {
      archsRaw = arg.slice('--arch='.length).trim();
    }
  }

  if (variant !== 'full' && variant !== 'slim') {
    throw new Error(
      `Unsupported desktop variant "${variant}". Expected "full" or "slim".`,
    );
  }

  let targetArchs;
  if (archsRaw) {
    targetArchs = archsRaw
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
  } else if (buildMode === 'pack') {
    targetArchs = [`${process.platform}-${process.arch}`];
  } else if (process.platform === 'darwin') {
    targetArchs = ['darwin-arm64', 'darwin-x64'];
  } else if (process.platform === 'win32') {
    targetArchs = ['win32-x64'];
  } else if (process.platform === 'linux') {
    targetArchs = ['linux-x64', 'linux-arm64'];
  } else {
    targetArchs = [`${process.platform}-${process.arch}`];
  }

  return { variant, buildMode, targetArchs };
}

function findUvBinary() {
  const home = os.homedir();
  const candidates =
    process.platform === 'win32'
      ? [
          'uv.exe',
          path.join(home, '.local', 'bin', 'uv.exe'),
          path.join(home, '.cargo', 'bin', 'uv.exe'),
        ]
      : [
          'uv',
          path.join(home, '.local', 'bin', 'uv'),
          path.join(home, '.cargo', 'bin', 'uv'),
          '/opt/homebrew/bin/uv',
          '/usr/local/bin/uv',
        ];

  for (const candidate of candidates) {
    if (
      candidate === 'uv' ||
      candidate === 'uv.exe' ||
      fs.existsSync(candidate)
    ) {
      try {
        execFileSync(candidate, ['--version'], { stdio: 'ignore' });
        return candidate;
      } catch {
        // Continue checking fallback paths
      }
    }
  }

  throw new Error(
    'The "uv" tool is required to bundle SearXNG for the full desktop variant. Install uv or build the slim variant instead.',
  );
}

function findInstalledPythonDir(installRoot, uvPython) {
  if (!fs.existsSync(installRoot)) return null;
  const entries = fs.readdirSync(installRoot);
  for (const entry of entries) {
    if (entry.startsWith(uvPython)) {
      const candidate = path.join(installRoot, entry);
      if (fs.statSync(candidate).isDirectory()) {
        return candidate;
      }
    }
  }
  const suffix = uvPython.startsWith('cpython-3.12-')
    ? uvPython.slice('cpython-3.12-'.length)
    : null;
  if (suffix) {
    for (const entry of entries) {
      if (/^cpython-3\.12\.\d+-/.test(entry) && entry.endsWith(suffix)) {
        const candidate = path.join(installRoot, entry);
        if (fs.statSync(candidate).isDirectory()) {
          return candidate;
        }
      }
    }
  }
  return null;
}

function prunePythonRuntime(pythonDir, platform) {
  const removeDirs = [
    path.join(pythonDir, 'include'),
    path.join(pythonDir, 'share'),
    path.join(pythonDir, 'tcl'),
    path.join(pythonDir, 'Doc'),
  ];

  const libDir =
    platform === 'win32'
      ? path.join(pythonDir, 'Lib')
      : path.join(pythonDir, 'lib');

  if (platform !== 'win32' && fs.existsSync(libDir)) {
    for (const entry of fs.readdirSync(libDir)) {
      if (
        entry.startsWith('tcl') ||
        entry.startsWith('tk') ||
        entry.startsWith('itcl') ||
        entry.startsWith('thread') ||
        entry.startsWith('libtcl') ||
        entry.startsWith('libtk') ||
        entry === 'pkgconfig'
      ) {
        removeDirs.push(path.join(libDir, entry));
      }
    }
  }

  const stdlibDir =
    platform === 'win32'
      ? path.join(pythonDir, 'Lib')
      : path.join(libDir, 'python3.12');

  if (fs.existsSync(stdlibDir)) {
    for (const subdir of [
      'test',
      'idlelib',
      'tkinter',
      'turtledemo',
      'ensurepip',
      'lib2to3',
    ]) {
      removeDirs.push(path.join(stdlibDir, subdir));
    }
    for (const entry of fs.readdirSync(stdlibDir)) {
      if (entry.startsWith('config-3.12')) {
        removeDirs.push(path.join(stdlibDir, entry));
      }
    }
  }

  for (const target of removeDirs) {
    fs.rmSync(target, { recursive: true, force: true });
  }
}

function stripPycacheAndTests(rootDir) {
  if (!fs.existsSync(rootDir)) return;
  const stack = [rootDir];
  while (stack.length > 0) {
    const current = stack.pop();
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === '__pycache__' || entry.name === 'tests') {
          fs.rmSync(fullPath, { recursive: true, force: true });
        } else {
          stack.push(fullPath);
        }
      } else if (entry.name.endsWith('.pyc') || entry.name.endsWith('.pyo')) {
        fs.rmSync(fullPath, { force: true });
      }
    }
  }
}

// SearXNG upstream imports the Unix-only `pwd` module unconditionally in
// searx/valkeydb.py. On Windows the import raises ModuleNotFoundError and
// kills the embedded SearXNG process before waitress starts listening, so
// every search/diagnostics fetch fails with "fetch failed". Guard the import
// and its only usage (a log line in the valkey connection failure branch).
function patchSearxngUnixCompat(searxSrcDir) {
  const valkeydbPath = path.join(searxSrcDir, 'searx', 'valkeydb.py');
  let source = fs.readFileSync(valkeydbPath, 'utf8');

  if (source.includes('pwd is not None')) {
    return;
  }

  const replacements = [
    [
      'import pwd\n',
      [
        'try:',
        '    import pwd',
        'except ImportError:  # the Unix-only pwd module does not exist on Windows',
        '    pwd = None',
        '',
      ].join('\n'),
    ],
    [
      '        _pw = pwd.getpwuid(os.getuid())\n',
      '        _pw = pwd.getpwuid(os.getuid()) if pwd is not None else None\n',
    ],
    [
      '        logger.exception("[%s (%s)] can\'t connect valkey DB ...", _pw.pw_name, _pw.pw_uid)\n',
      [
        '        logger.exception(',
        '            "[%s (%s)] can\'t connect valkey DB ...",',
        '            _pw.pw_name if _pw is not None else "unknown",',
        '            _pw.pw_uid if _pw is not None else -1,',
        '        )',
      ].join('\n') + '\n',
    ],
  ];

  for (const [needle, replacement] of replacements) {
    if (!source.includes(needle)) {
      throw new Error(
        `SearXNG source layout changed; cannot patch searx/valkeydb.py for Windows compatibility (missing: ${JSON.stringify(needle.trim())}). Re-review the pinned commit ${SEARXNG_REF}.`,
      );
    }
    source = source.replace(needle, replacement);
  }

  fs.writeFileSync(valkeydbPath, source, 'utf8');
  console.log(
    'Patched searx/valkeydb.py for Windows (guarded Unix pwd import)',
  );
}

// SearXNG's searx/network/client.py builds every curl_cffi session; the
// desktop runner probes c-ares DNS and exports VANE_SEARXNG_DNS_SERVERS on
// hosts where c-ares auto-discovery fails (e.g. VMware NAT DNS on Windows).
// Without this hook every engine fails with DNSError and searches return
// zero results while the OS resolver keeps working for other apps.
function patchSearxngDnsFallback(searxSrcDir) {
  const clientPath = path.join(searxSrcDir, 'searx', 'network', 'client.py');
  let source = fs.readFileSync(clientPath, 'utf8');

  if (source.includes('VANE_SEARXNG_DNS_SERVERS')) {
    return;
  }

  // Insert AFTER the kwargs dict initialization; the dict literal closing is
  // the anchor so the assignment can never land before kwargs is bound.
  const anchor = '        **_proxy_kwargs(proxies, enable_http),\n    }\n';
  const replacement = [
    anchor,
    '    # Vane-Community desktop: c-ares DNS auto-discovery can fail on some',
    '    # Windows hosts (e.g. VMware NAT DNS); the desktop runner probes DNS',
    '    # resolution and exports fallback servers via VANE_SEARXNG_DNS_SERVERS.',
    '    dns_servers = os.environ.get("VANE_SEARXNG_DNS_SERVERS", "").strip()',
    '    if dns_servers:',
    '        kwargs["dns"] = [',
    '            item.strip() for item in dns_servers.split(",") if item.strip()',
    '        ]',
    '',
  ].join('\n');

  if (!source.includes(anchor)) {
    throw new Error(
      `SearXNG source layout changed; cannot patch searx/network/client.py for the desktop DNS fallback (missing: ${JSON.stringify(anchor.trim())}). Re-review the pinned commit ${SEARXNG_REF}.`,
    );
  }

  source = source.replace(anchor, replacement);
  fs.writeFileSync(clientPath, source, 'utf8');
  console.log(
    'Patched searx/network/client.py for the desktop DNS fallback (VANE_SEARXNG_DNS_SERVERS)',
  );
}

// The Next.js file tracer copies onnxruntime-node bindings for every
// platform but drops the Windows shared libraries (onnxruntime.dll,
// DirectML.dll), so cross-built Windows packages crash ONNX Runtime
// initialization ("Failed to initialize ONNX Runtime API"). The npm
// package ships all platform binaries; stage the full per-target set.
const ONNX_TARGET_DIRS = {
  'darwin-arm64': path.join('darwin', 'arm64'),
  'darwin-x64': path.join('darwin', 'x64'),
  'win32-x64': path.join('win32', 'x64'),
  'linux-x64': path.join('linux', 'x64'),
  'linux-arm64': path.join('linux', 'arm64'),
};

function ensureOnnxRuntimeBins(rootDir, standaloneDir, targetArchs) {
  const sourceNapiBin = path.join(
    rootDir,
    'node_modules',
    'onnxruntime-node',
    'bin',
    'napi-v3',
  );
  if (!fs.existsSync(sourceNapiBin)) {
    console.log('Skipping onnxruntime staging: package not installed.');
    return;
  }
  const targetNapiBin = path.join(
    standaloneDir,
    'node_modules',
    'onnxruntime-node',
    'bin',
    'napi-v3',
  );

  for (const targetKey of targetArchs) {
    const relDir = ONNX_TARGET_DIRS[targetKey];
    if (!relDir) continue;
    const sourceDir = path.join(sourceNapiBin, relDir);
    if (!fs.existsSync(sourceDir)) continue;
    copyDereferencedSync(sourceDir, path.join(targetNapiBin, relDir));
    console.log(
      `Staged onnxruntime-node binaries for the ${targetKey} desktop target`,
    );
  }
}

async function ensureSearxngSource(cacheDir, targetDir) {
  const tarballPath = path.join(cacheDir, `searxng-${SEARXNG_REF}.tar.gz`);
  fs.mkdirSync(cacheDir, { recursive: true });

  if (!fs.existsSync(tarballPath) || fs.statSync(tarballPath).size < 100000) {
    console.log(
      `Downloading SearXNG source archive (${SEARXNG_REF.slice(0, 8)})...`,
    );
    let downloadedViaCurl = false;
    try {
      execFileSync('curl', ['-fsSL', '-o', tarballPath, SEARXNG_TARBALL_URL], {
        stdio: 'inherit',
      });
      downloadedViaCurl =
        fs.existsSync(tarballPath) && fs.statSync(tarballPath).size >= 100000;
    } catch {
      downloadedViaCurl = false;
    }

    if (!downloadedViaCurl) {
      const response = await fetch(SEARXNG_TARBALL_URL);
      if (!response.ok) {
        throw new Error(
          `Failed to download SearXNG archive: HTTP ${response.status}`,
        );
      }
      const arrayBuffer = await response.arrayBuffer();
      fs.writeFileSync(tarballPath, Buffer.from(arrayBuffer));
    }
  } else {
    console.log('Using cached SearXNG source archive...');
  }

  fs.rmSync(targetDir, { recursive: true, force: true });
  fs.mkdirSync(targetDir, { recursive: true });

  execFileSync(
    'tar',
    ['-xzf', tarballPath, '--strip-components=1', '-C', targetDir],
    { stdio: 'inherit' },
  );

  for (const unused of [
    '.git',
    'tests',
    'docs',
    'dockerfiles',
    'searxng_extra',
  ]) {
    fs.rmSync(path.join(targetDir, unused), { recursive: true, force: true });
  }

  const versionFrozenPath = path.join(targetDir, 'searx', 'version_frozen.py');
  fs.writeFileSync(
    versionFrozenPath,
    [
      'VERSION_STRING = "desktop-embedded"',
      'VERSION_TAG = "desktop"',
      'DOCKER_TAG = ""',
      'GIT_URL = "https://github.com/searxng/searxng.git"',
      `GIT_BRANCH = "${SEARXNG_REF}"`,
      '',
    ].join('\n'),
    'utf-8',
  );
}

async function prepareSearxngRuntimes(rootDir, stageRoot, targetArchs) {
  const uvBin = findUvBinary();
  const cacheRoot = path.join(rootDir, '.desktop-cache', 'searxng');
  const pythonCacheDir = path.join(cacheRoot, 'python');
  const searxngSrcStage = path.join(stageRoot, 'searxng-src');
  const runtimesStageRoot = path.join(stageRoot, 'searxng-runtime');
  const runnerSrc = path.join(rootDir, 'electron', 'searxng-runner.py');

  assertExists(runnerSrc, 'desktop SearXNG runner script');
  await ensureSearxngSource(cacheRoot, searxngSrcStage);

  const requirementsTxt = path.join(searxngSrcStage, 'requirements.txt');
  assertExists(requirementsTxt, 'SearXNG requirements.txt');

  // Ensure host Python 3.12 exists so uv pip resolves cp312 ABI tags even when cross-targeting
  const hostKey = `${process.platform}-${process.arch}`;
  const hostSpec = TARGET_RUNTIME_SPECS[hostKey];
  if (hostSpec) {
    if (!findInstalledPythonDir(pythonCacheDir, hostSpec.uvPython)) {
      console.log(
        `Installing cached portable host Python (${hostSpec.uvPython})...`,
      );
      execFileSync(
        uvBin,
        [
          'python',
          'install',
          '--no-bin',
          '--install-dir',
          pythonCacheDir,
          hostSpec.uvPython,
        ],
        { stdio: 'inherit' },
      );
    }
  }

  const hostPythonInstall = hostSpec
    ? findInstalledPythonDir(pythonCacheDir, hostSpec.uvPython)
    : null;
  const hostPythonExe =
    hostPythonInstall && hostSpec
      ? path.join(hostPythonInstall, hostSpec.pythonRelExe)
      : null;

  for (const targetKey of targetArchs) {
    const spec = TARGET_RUNTIME_SPECS[targetKey];
    if (!spec) {
      throw new Error(`Unsupported SearXNG runtime target "${targetKey}".`);
    }

    const [targetPlatform] = targetKey.split('-');
    console.log(`Staging embedded SearXNG runtime for ${targetKey}...`);

    let cachedPythonDir = findInstalledPythonDir(pythonCacheDir, spec.uvPython);
    if (!cachedPythonDir) {
      execFileSync(
        uvBin,
        [
          'python',
          'install',
          '--no-bin',
          '--install-dir',
          pythonCacheDir,
          spec.uvPython,
        ],
        { stdio: 'inherit' },
      );
      cachedPythonDir = findInstalledPythonDir(pythonCacheDir, spec.uvPython);
    }

    if (!cachedPythonDir) {
      throw new Error(`Failed to locate installed Python for ${spec.uvPython}`);
    }

    const targetRuntimeDir = path.join(runtimesStageRoot, targetKey);
    const targetPythonDir = path.join(targetRuntimeDir, 'python');
    const targetSitePackages = path.join(targetRuntimeDir, 'site-packages');
    const targetSearxSrc = path.join(targetRuntimeDir, 'searxng-src');

    fs.rmSync(targetRuntimeDir, { recursive: true, force: true });
    fs.mkdirSync(targetRuntimeDir, { recursive: true });

    copyDereferencedSync(cachedPythonDir, targetPythonDir);
    prunePythonRuntime(targetPythonDir, targetPlatform);

    const pythonFlagArgs =
      hostPythonExe && fs.existsSync(hostPythonExe)
        ? ['--python', hostPythonExe]
        : ['--python-version', '3.12'];

    execFileSync(
      uvBin,
      [
        'pip',
        'install',
        ...pythonFlagArgs,
        '--python-platform',
        spec.uvPlatform,
        '--only-binary',
        ':all:',
        '--target',
        targetSitePackages,
        '--link-mode',
        'copy',
        '-r',
        requirementsTxt,
        WAITRESS_PKG,
      ],
      { stdio: 'inherit' },
    );

    copyDereferencedSync(searxngSrcStage, targetSearxSrc);
    patchSearxngUnixCompat(targetSearxSrc);
    patchSearxngDnsFallback(targetSearxSrc);
    fs.copyFileSync(runnerSrc, path.join(targetRuntimeDir, 'runner.py'));
    stripPycacheAndTests(targetRuntimeDir);

    const targetPythonExe = path.join(targetPythonDir, spec.pythonRelExe);
    assertExists(targetPythonExe, `SearXNG Python binary (${targetKey})`);
    assertExists(
      path.join(targetSitePackages, 'waitress'),
      `waitress WSGI server (${targetKey})`,
    );
    assertExists(
      path.join(targetSitePackages, 'certifi', 'cacert.pem'),
      `certifi CA bundle (${targetKey})`,
    );

    if (targetKey === hostKey) {
      execFileSync(
        targetPythonExe,
        [
          '-s',
          '-c',
          'import ssl, sqlite3, lxml, curl_cffi, waitress, searx.webapp; print("SearXNG host runtime check OK")',
        ],
        {
          env: {
            ...process.env,
            PYTHONPATH: `${targetSitePackages}${path.delimiter}${targetSearxSrc}`,
            PYTHONNOUSERSITE: '1',
            PYTHONDONTWRITEBYTECODE: '1',
            SEARXNG_SETTINGS_PATH: path.join(
              rootDir,
              'searxng',
              'settings.yml',
            ),
          },
          stdio: 'inherit',
        },
      );
    }
  }
}

const CANVAS_NATIVE_PACKAGES = {
  'darwin-arm64': 'canvas-darwin-arm64',
  'darwin-x64': 'canvas-darwin-x64',
  'win32-x64': 'canvas-win32-x64-msvc',
  'linux-x64': 'canvas-linux-x64-gnu',
  'linux-arm64': 'canvas-linux-arm64-gnu',
};

// Cross-target desktop builds (e.g. a Windows package assembled on a macOS
// host) cannot rely on the Next.js file tracer for @napi-rs/canvas: only the
// binding matching the build host exists in node_modules, so the tracer has
// nothing to copy for the other targets. pdf-parse loads @napi-rs/canvas
// eagerly, and a missing platform binding makes every search route crash at
// require time (500 Internal Server Error). Fetch missing per-target bindings
// from the npm registry and stage them next to the canvas JS package.
function fetchCanvasNativePackage(packageName, version, cacheRoot) {
  const scopedName = `@napi-rs/${packageName}`;
  const cacheDir = path.join(cacheRoot, 'canvas', `${packageName}-${version}`);
  const packageDir = path.join(cacheDir, 'package');
  if (fs.existsSync(path.join(packageDir, 'package.json'))) {
    return packageDir;
  }

  const tarballName = `${packageName}-${version}.tgz`;
  const tarballUrl = `https://registry.npmjs.org/${scopedName}/-/${tarballName}`;
  fs.rmSync(cacheDir, { recursive: true, force: true });
  fs.mkdirSync(cacheDir, { recursive: true });

  console.log(`Downloading ${scopedName}@${version} native binding...`);
  const tarballPath = path.join(cacheDir, tarballName);
  execFileSync(
    'curl',
    ['-fsSL', '--retry', '3', '-o', tarballPath, tarballUrl],
    { stdio: 'inherit' },
  );
  execFileSync('tar', ['-xzf', tarballPath, '-C', cacheDir]);

  assertExists(packageDir, `${scopedName}@${version} extracted package`);
  fs.rmSync(tarballPath, { force: true });
  return packageDir;
}

function canvasNapiRoots(standaloneDir) {
  return [
    path.join(standaloneDir, 'node_modules', '@napi-rs'),
    path.join(
      standaloneDir,
      'node_modules',
      'pdf-parse',
      'node_modules',
      '@napi-rs',
    ),
  ].filter((dir) => fs.existsSync(path.join(dir, 'canvas', 'package.json')));
}

function ensureCanvasNativeBindings(rootDir, standaloneDir, targetArchs) {
  const cacheRoot = path.join(rootDir, '.desktop-cache');
  const napiRoots = canvasNapiRoots(standaloneDir);

  for (const targetKey of targetArchs) {
    const nativePackage = CANVAS_NATIVE_PACKAGES[targetKey];
    if (!nativePackage) continue;
    for (const napiRoot of napiRoots) {
      const targetDir = path.join(napiRoot, nativePackage);
      if (fs.existsSync(path.join(targetDir, 'package.json'))) continue;
      const canvasVersion = JSON.parse(
        fs.readFileSync(path.join(napiRoot, 'canvas', 'package.json'), 'utf8'),
      ).version;
      const fetchedDir = fetchCanvasNativePackage(
        nativePackage,
        canvasVersion,
        cacheRoot,
      );
      copyDereferencedSync(fetchedDir, targetDir);
      console.log(
        `Staged @napi-rs/${nativePackage}@${canvasVersion} for the ${targetKey} desktop target`,
      );
    }
  }
}

function assertCanvasNativeBindings(standaloneDir, targetArchs) {
  const napiRoots = canvasNapiRoots(standaloneDir);
  assert(
    napiRoots.length > 0,
    'Desktop bundle verification failed: no @napi-rs/canvas package found in the staged standalone output',
  );
  for (const targetKey of targetArchs) {
    const nativePackage = CANVAS_NATIVE_PACKAGES[targetKey];
    if (!nativePackage) continue;
    for (const napiRoot of napiRoots) {
      const targetDir = path.join(napiRoot, nativePackage);
      assertExists(
        path.join(targetDir, 'package.json'),
        `@napi-rs/${nativePackage} native binding for ${targetKey} (missing platform bindings crash pdf-parse and every search route at load time)`,
      );
      const hasNativeBinary = fs
        .readdirSync(targetDir)
        .some((entry) => entry.endsWith('.node'));
      assert(
        hasNativeBinary,
        `Desktop bundle verification failed: @napi-rs/${nativePackage} for ${targetKey} contains no .node binary`,
      );
    }
  }
}

async function prepareDesktopBundle() {
  const { variant, buildMode, targetArchs } = resolveCliOptions();
  const rootDir = process.cwd();
  const nextDir = path.join(rootDir, '.next');
  const standaloneSrcDir = path.join(nextDir, 'standalone');
  const staticSrcDir = path.join(nextDir, 'static');
  const publicSrcDir = path.join(rootDir, 'public');
  const drizzleSrcDir = path.join(rootDir, 'drizzle');
  const searxngSettingsSrc = path.join(rootDir, 'searxng', 'settings.yml');
  const searxngLimiterSrc = path.join(rootDir, 'searxng', 'limiter.toml');

  const stageRoot = path.join(rootDir, '.desktop-stage');
  const standaloneStageDir = path.join(stageRoot, 'standalone');

  if (!fs.existsSync(standaloneSrcDir)) {
    console.error(
      'Next.js standalone output was not found. Please run build step first.',
    );
    process.exit(1);
  }

  console.log(
    `Preparing desktop bundle (variant=${variant}, mode=${buildMode}, archs=${targetArchs.join(',')})...`,
  );
  fs.rmSync(stageRoot, { recursive: true, force: true });
  fs.mkdirSync(standaloneStageDir, { recursive: true });

  fs.writeFileSync(
    path.join(stageRoot, 'variant.json'),
    JSON.stringify({ variant, targetArchs }, null, 2),
    'utf-8',
  );

  console.log('Staging Next.js standalone server (dereferencing symlinks)...');
  copyDereferencedSync(standaloneSrcDir, standaloneStageDir, {
    excludeTopLevel: true,
  });

  console.log('Copying static assets to staged standalone bundle...');
  copyDereferencedSync(
    staticSrcDir,
    path.join(standaloneStageDir, '.next', 'static'),
  );

  console.log('Copying public assets to staged standalone bundle...');
  copyDereferencedSync(publicSrcDir, path.join(standaloneStageDir, 'public'));

  if (fs.existsSync(drizzleSrcDir)) {
    console.log('Copying database migrations to staged standalone bundle...');
    copyDereferencedSync(
      drizzleSrcDir,
      path.join(standaloneStageDir, 'drizzle'),
    );
  }

  if (fs.existsSync(searxngSettingsSrc)) {
    console.log('Copying default SearXNG settings template...');
    const searxngStageDir = path.join(standaloneStageDir, 'searxng');
    fs.mkdirSync(searxngStageDir, { recursive: true });
    fs.copyFileSync(
      searxngSettingsSrc,
      path.join(searxngStageDir, 'settings.yml'),
    );
    if (fs.existsSync(searxngLimiterSrc)) {
      fs.copyFileSync(
        searxngLimiterSrc,
        path.join(searxngStageDir, 'limiter.toml'),
      );
    }
  }

  const stagedDataDir = path.join(standaloneStageDir, 'data');
  fs.mkdirSync(stagedDataDir, { recursive: true });

  if (variant === 'full') {
    await prepareSearxngRuntimes(rootDir, stageRoot, targetArchs);
  }

  ensureCanvasNativeBindings(rootDir, standaloneStageDir, targetArchs);
  ensureOnnxRuntimeBins(rootDir, standaloneStageDir, targetArchs);

  // Strict pre-package integrity assertions
  assertExists(
    path.join(standaloneStageDir, 'server.js'),
    'standalone server entrypoint',
  );
  assertExists(
    path.join(standaloneStageDir, '.next', 'BUILD_ID'),
    'Next.js BUILD_ID',
  );
  assertExists(
    path.join(standaloneStageDir, '.next', 'static'),
    'Next.js static chunks',
  );
  assertExists(
    path.join(standaloneStageDir, 'node_modules', 'next', 'package.json'),
    'standalone next module',
  );
  assertExists(
    path.join(
      standaloneStageDir,
      'node_modules',
      'next',
      'dist',
      'lib',
      'metadata',
      'get-metadata-route.js',
    ),
    'Next.js metadata route helper',
  );
  assertExists(
    path.join(
      standaloneStageDir,
      'node_modules',
      'better-sqlite3',
      'prebuilds',
    ),
    'better-sqlite3 prebuilds',
  );
  assertCanvasNativeBindings(standaloneStageDir, targetArchs);
  assertExists(
    path.join(standaloneStageDir, 'drizzle'),
    'drizzle migrations directory',
  );
  assertCleanDataDir(stagedDataDir);

  console.log(
    `Desktop standalone bundle (${variant}) staging and verification complete.`,
  );
}

prepareDesktopBundle().catch((err) => {
  console.error('Desktop build failed:', err);
  process.exit(1);
});
