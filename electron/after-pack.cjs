const assert = require('assert');
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ARCH_MAP = {
  0: 'ia32',
  1: 'x64',
  2: 'armv7l',
  3: 'arm64',
  4: 'universal',
};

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

function copyDereferencedSync(source, destination) {
  if (!fs.existsSync(source)) {
    return;
  }

  const resolvedSource = path.resolve(source);
  if (process.platform === 'darwin') {
    try {
      fs.rmSync(destination, { recursive: true, force: true });
      fs.mkdirSync(path.dirname(destination), { recursive: true });
      execFileSync('cp', ['-Rc', resolvedSource, destination], {
        stdio: 'ignore',
      });
      return;
    } catch {
      fs.rmSync(destination, { recursive: true, force: true });
    }
  }

  fs.cpSync(resolvedSource, destination, {
    recursive: true,
    dereference: true,
    force: true,
    filter: (srcPath) => {
      try {
        fs.statSync(srcPath);
        return true;
      } catch {
        return false;
      }
    },
  });
}

function pruneBetterSqlitePrebuilds(prebuildsDir, platform, arch) {
  if (!fs.existsSync(prebuildsDir)) return;

  const entries = fs.readdirSync(prebuildsDir);
  for (const entry of entries) {
    if (!entry.endsWith('.node')) continue;
    const keep =
      arch === 'universal'
        ? entry === `${platform}-arm64.node` || entry === `${platform}-x64.node`
        : entry === `${platform}-${arch}.node`;
    if (!keep) {
      fs.rmSync(path.join(prebuildsDir, entry), { force: true });
    }
  }
}

function pruneOnnxRuntimeBins(binDir, platform, arch) {
  if (!fs.existsSync(binDir)) return;

  for (const apiVer of fs.readdirSync(binDir)) {
    const apiPath = path.join(binDir, apiVer);
    if (!fs.statSync(apiPath).isDirectory()) continue;

    for (const osName of fs.readdirSync(apiPath)) {
      const osPath = path.join(apiPath, osName);
      if (osName !== platform) {
        fs.rmSync(osPath, { recursive: true, force: true });
        continue;
      }

      if (fs.statSync(osPath).isDirectory() && arch !== 'universal') {
        for (const archDir of fs.readdirSync(osPath)) {
          if (archDir !== arch) {
            fs.rmSync(path.join(osPath, archDir), {
              recursive: true,
              force: true,
            });
          }
        }
      }
    }
  }
}

const CANVAS_BINDINGS = {
  'darwin-arm64': 'canvas-darwin-arm64',
  'darwin-x64': 'canvas-darwin-x64',
  'win32-x64': 'canvas-win32-x64-msvc',
  'win32-arm64': 'canvas-win32-arm64-msvc',
  'linux-x64': 'canvas-linux-x64-gnu',
  'linux-arm64': 'canvas-linux-arm64-gnu',
};

function canvasNapiRoots(packagedNodeModules) {
  return [
    path.join(packagedNodeModules, '@napi-rs'),
    path.join(packagedNodeModules, 'pdf-parse', 'node_modules', '@napi-rs'),
  ].filter((dir) => fs.existsSync(path.join(dir, 'canvas')));
}

function pruneCanvasBindings(napiRoots, platform, arch) {
  const keep =
    arch === 'universal'
      ? Object.entries(CANVAS_BINDINGS)
          .filter(([targetKey]) => targetKey.startsWith(`${platform}-`))
          .map(([, packageName]) => packageName)
      : [CANVAS_BINDINGS[`${platform}-${arch}`]].filter(Boolean);

  for (const napiRoot of napiRoots) {
    for (const entry of fs.readdirSync(napiRoot)) {
      if (!entry.startsWith('canvas-') || keep.includes(entry)) continue;
      fs.rmSync(path.join(napiRoot, entry), { recursive: true, force: true });
    }
  }
}

function assertCanvasBindings(napiRoots, platform, arch) {
  const expected = CANVAS_BINDINGS[`${platform}-${arch}`];
  if (!expected) return;
  for (const napiRoot of napiRoots) {
    const bindingDir = path.join(napiRoot, expected);
    assert(
      fs.existsSync(bindingDir) &&
        fs.readdirSync(bindingDir).some((entry) => entry.endsWith('.node')),
      `afterPack verification failed: missing @napi-rs/${expected} native binding in ${bindingDir} (pdf-parse and all search routes crash without it)`,
    );
  }
}

function assertOnnxRuntimeBins(packagedNodeModules, platform, arch) {
  const relDir =
    platform === 'win32' ? path.join('win32', arch) : path.join(platform, arch);
  const binDir = path.join(
    packagedNodeModules,
    'onnxruntime-node',
    'bin',
    'napi-v3',
    relDir,
  );
  assert(
    fs.existsSync(path.join(binDir, 'onnxruntime_binding.node')),
    `afterPack verification failed: missing onnxruntime binding in ${binDir}`,
  );
  const sharedLibName =
    platform === 'win32' ? 'onnxruntime.dll' : 'libonnxruntime';
  assert(
    fs
      .readdirSync(binDir)
      .some(
        (entry) =>
          entry.startsWith(sharedLibName) &&
          (entry.endsWith('.dll') ||
            entry.endsWith('.dylib') ||
            entry.endsWith('.so') ||
            /\.so\.\d+/.test(entry)),
      ),
    `afterPack verification failed: missing onnxruntime shared library in ${binDir} (embedding ranking crashes without it)`,
  );
}

module.exports = async function afterPack(context) {
  const platform = context.electronPlatformName;
  const arch = ARCH_MAP[context.arch] || String(context.arch);

  const resourcesDir =
    platform === 'darwin'
      ? path.join(
          context.appOutDir,
          `${context.packager.appInfo.productFilename}.app`,
          'Contents',
          'Resources',
        )
      : path.join(context.appOutDir, 'resources');

  const stagedStandaloneDir = path.join(
    process.cwd(),
    '.desktop-stage',
    'standalone',
  );
  const stagedNodeModules = path.join(stagedStandaloneDir, 'node_modules');
  const packagedStandaloneDir = path.join(resourcesDir, 'standalone');
  const packagedNodeModules = path.join(packagedStandaloneDir, 'node_modules');

  assert(
    fs.existsSync(stagedStandaloneDir),
    `afterPack failed: staged standalone directory not found at ${stagedStandaloneDir}`,
  );
  assert(
    fs.existsSync(stagedNodeModules),
    `afterPack failed: staged standalone node_modules not found at ${stagedNodeModules}`,
  );

  console.log(
    `[afterPack] Copying staged standalone server for ${platform}-${arch}...`,
  );
  fs.rmSync(packagedStandaloneDir, { recursive: true, force: true });
  copyDereferencedSync(stagedStandaloneDir, packagedStandaloneDir);

  pruneBetterSqlitePrebuilds(
    path.join(packagedNodeModules, 'better-sqlite3', 'prebuilds'),
    platform,
    arch,
  );
  pruneOnnxRuntimeBins(
    path.join(packagedNodeModules, 'onnxruntime-node', 'bin'),
    platform,
    arch,
  );
  const napiRoots = canvasNapiRoots(packagedNodeModules);
  pruneCanvasBindings(napiRoots, platform, arch);
  assertCanvasBindings(napiRoots, platform, arch);
  if (arch !== 'universal') {
    assertOnnxRuntimeBins(packagedNodeModules, platform, arch);
  }

  // Fail-fast packaged integrity assertions
  assert(
    fs.existsSync(path.join(packagedStandaloneDir, 'server.js')),
    'afterPack verification failed: missing standalone server.js',
  );
  assert(
    fs.existsSync(path.join(packagedStandaloneDir, '.next', 'static')),
    'afterPack verification failed: missing standalone .next/static',
  );
  assert(
    fs.existsSync(path.join(packagedStandaloneDir, 'drizzle')),
    'afterPack verification failed: missing standalone drizzle migrations',
  );
  assert(
    fs.existsSync(path.join(packagedNodeModules, 'next', 'package.json')),
    'afterPack verification failed: missing standalone node_modules/next/package.json',
  );
  assert(
    fs.existsSync(
      path.join(
        packagedNodeModules,
        'next',
        'dist',
        'lib',
        'metadata',
        'get-metadata-route.js',
      ),
    ),
    'afterPack verification failed: missing Next.js metadata route helper',
  );

  if (arch !== 'universal') {
    const expectedPrebuild = path.join(
      packagedNodeModules,
      'better-sqlite3',
      'prebuilds',
      `${platform}-${arch}.node`,
    );
    assert(
      fs.existsSync(expectedPrebuild),
      `afterPack verification failed: missing native prebuild ${expectedPrebuild}`,
    );
  }

  const packagedDataDir = path.join(packagedStandaloneDir, 'data');
  if (fs.existsSync(packagedDataDir)) {
    for (const entry of fs.readdirSync(packagedDataDir)) {
      assert(
        !SENSITIVE_FILENAMES.has(entry) &&
          !entry.endsWith('.sqlite') &&
          !entry.startsWith('.env'),
        `afterPack verification failed: forbidden file "${entry}" found in packaged data directory`,
      );
    }
  }

  const stagedVariantPath = path.join(
    process.cwd(),
    '.desktop-stage',
    'variant.json',
  );
  let variant = (process.env.VANE_DESKTOP_VARIANT || 'slim')
    .trim()
    .toLowerCase();
  if (fs.existsSync(stagedVariantPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(stagedVariantPath, 'utf-8'));
      if (parsed?.variant === 'full' || parsed?.variant === 'slim') {
        variant = parsed.variant;
      }
    } catch {
      // Keep env fallback
    }
  }

  fs.writeFileSync(
    path.join(resourcesDir, 'desktop-variant.json'),
    JSON.stringify({ variant }, null, 2),
    'utf-8',
  );

  const packagedSearxngDir = path.join(resourcesDir, 'searxng');
  if (variant === 'full') {
    const runtimeKey = `${platform}-${arch}`;
    const stagedSearxngRuntime = path.join(
      process.cwd(),
      '.desktop-stage',
      'searxng-runtime',
      runtimeKey,
    );

    assert(
      fs.existsSync(stagedSearxngRuntime),
      `afterPack failed: staged SearXNG runtime not found for ${runtimeKey} at ${stagedSearxngRuntime}`,
    );

    console.log(
      `[afterPack] Copying embedded SearXNG runtime for ${runtimeKey}...`,
    );
    fs.rmSync(packagedSearxngDir, { recursive: true, force: true });
    copyDereferencedSync(stagedSearxngRuntime, packagedSearxngDir);

    const expectedPythonExe =
      platform === 'win32'
        ? path.join(packagedSearxngDir, 'python', 'python.exe')
        : path.join(packagedSearxngDir, 'python', 'bin', 'python3.12');

    assert(
      fs.existsSync(expectedPythonExe),
      `afterPack verification failed: missing embedded Python binary ${expectedPythonExe}`,
    );
    if (platform !== 'win32') {
      fs.chmodSync(expectedPythonExe, 0o755);
    }
    assert(
      fs.existsSync(path.join(packagedSearxngDir, 'runner.py')),
      'afterPack verification failed: missing SearXNG runner.py',
    );
    assert(
      fs.existsSync(
        path.join(packagedSearxngDir, 'searxng-src', 'searx', 'webapp.py'),
      ),
      'afterPack verification failed: missing SearXNG webapp.py',
    );
    assert(
      fs.existsSync(path.join(packagedSearxngDir, 'site-packages', 'waitress')),
      'afterPack verification failed: missing SearXNG waitress server',
    );
  } else {
    fs.rmSync(packagedSearxngDir, { recursive: true, force: true });
    assert(
      !fs.existsSync(packagedSearxngDir),
      'afterPack verification failed: slim variant must not bundle SearXNG runtime',
    );
  }

  console.log(
    `[afterPack] Packaged standalone verification passed for ${platform}-${arch} (variant=${variant}).`,
  );
};
