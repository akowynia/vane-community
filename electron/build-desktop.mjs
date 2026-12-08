import assert from 'assert';
import fs from 'fs';
import path from 'path';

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

function copyDereferencedSync(source, destination, options = {}) {
  const { excludeTopLevel = false } = options;

  let lstats;
  try {
    lstats = fs.lstatSync(source);
  } catch (err) {
    console.warn(`Skipping inaccessible path: ${source} (${err.message})`);
    return;
  }

  let effectiveStats = lstats;
  if (lstats.isSymbolicLink()) {
    try {
      effectiveStats = fs.statSync(source);
    } catch {
      console.warn(`Skipping broken symlink: ${source}`);
      return;
    }
  }

  if (effectiveStats.isDirectory()) {
    fs.mkdirSync(destination, { recursive: true });
    const entries = fs.readdirSync(source);
    for (const entry of entries) {
      if (excludeTopLevel) {
        if (
          EXCLUDED_TOP_LEVEL_ENTRIES.has(entry) ||
          entry.startsWith('.env.') ||
          entry.endsWith('.sqlite') ||
          entry.endsWith('.sqlite-wal') ||
          entry.endsWith('.sqlite-shm')
        ) {
          continue;
        }
      }
      copyDereferencedSync(
        path.join(source, entry),
        path.join(destination, entry),
        { excludeTopLevel: false },
      );
    }
  } else if (effectiveStats.isFile()) {
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.copyFileSync(source, destination);
    try {
      fs.chmodSync(destination, effectiveStats.mode);
    } catch {
      // Ignore chmod errors on platforms without POSIX modes
    }
  }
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

async function prepareDesktopBundle() {
  const rootDir = process.cwd();
  const nextDir = path.join(rootDir, '.next');
  const standaloneSrcDir = path.join(nextDir, 'standalone');
  const staticSrcDir = path.join(nextDir, 'static');
  const publicSrcDir = path.join(rootDir, 'public');
  const drizzleSrcDir = path.join(rootDir, 'drizzle');
  const searxngSettingsSrc = path.join(rootDir, 'searxng', 'settings.yml');

  const stageRoot = path.join(rootDir, '.desktop-stage');
  const standaloneStageDir = path.join(stageRoot, 'standalone');

  if (!fs.existsSync(standaloneSrcDir)) {
    console.error(
      'Next.js standalone output was not found. Please run build step first.',
    );
    process.exit(1);
  }

  console.log('Cleaning desktop staging directory...');
  fs.rmSync(stageRoot, { recursive: true, force: true });
  fs.mkdirSync(standaloneStageDir, { recursive: true });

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
  }

  const stagedDataDir = path.join(standaloneStageDir, 'data');
  fs.mkdirSync(stagedDataDir, { recursive: true });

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
  assertExists(
    path.join(standaloneStageDir, 'drizzle'),
    'drizzle migrations directory',
  );
  assertCleanDataDir(stagedDataDir);

  console.log('Desktop standalone bundle staging and verification complete.');
}

prepareDesktopBundle().catch((err) => {
  console.error('Desktop build failed:', err);
  process.exit(1);
});
