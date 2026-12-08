const assert = require('assert');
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
  let lstats;
  try {
    lstats = fs.lstatSync(source);
  } catch {
    return;
  }

  let effectiveStats = lstats;
  if (lstats.isSymbolicLink()) {
    try {
      effectiveStats = fs.statSync(source);
    } catch {
      return;
    }
  }

  if (effectiveStats.isDirectory()) {
    fs.mkdirSync(destination, { recursive: true });
    for (const entry of fs.readdirSync(source)) {
      copyDereferencedSync(
        path.join(source, entry),
        path.join(destination, entry),
      );
    }
  } else if (effectiveStats.isFile()) {
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.copyFileSync(source, destination);
    try {
      fs.chmodSync(destination, effectiveStats.mode);
    } catch {
      // Ignore chmod failures on Windows
    }
  }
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

  const stagedNodeModules = path.join(
    process.cwd(),
    '.desktop-stage',
    'standalone',
    'node_modules',
  );
  const packagedStandaloneDir = path.join(resourcesDir, 'standalone');
  const packagedNodeModules = path.join(packagedStandaloneDir, 'node_modules');

  assert(
    fs.existsSync(stagedNodeModules),
    `afterPack failed: staged standalone node_modules not found at ${stagedNodeModules}`,
  );
  assert(
    fs.existsSync(packagedStandaloneDir),
    `afterPack failed: packaged standalone directory not found at ${packagedStandaloneDir}`,
  );

  console.log(
    `[afterPack] Copying standalone node_modules for ${platform}-${arch}...`,
  );
  fs.rmSync(packagedNodeModules, { recursive: true, force: true });
  copyDereferencedSync(stagedNodeModules, packagedNodeModules);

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

  console.log(
    `[afterPack] Packaged standalone verification passed for ${platform}-${arch}.`,
  );
};
