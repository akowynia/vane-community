import fs from 'fs';
import path from 'path';

function copyRecursiveSync(source, destination) {
  if (!fs.existsSync(source)) return;

  const stats = fs.statSync(source);
  if (stats.isDirectory()) {
    fs.mkdirSync(destination, { recursive: true });
    const entries = fs.readdirSync(source);
    for (const entry of entries) {
      copyRecursiveSync(path.join(source, entry), path.join(destination, entry));
    }
  } else {
    fs.copyFileSync(source, destination);
  }
}

async function prepareDesktopBundle() {
  const rootDir = process.cwd();
  const nextDir = path.join(rootDir, '.next');
  const standaloneDir = path.join(nextDir, 'standalone');
  const staticSrcDir = path.join(nextDir, 'static');
  const publicSrcDir = path.join(rootDir, 'public');

  if (!fs.existsSync(standaloneDir)) {
    console.error('Next.js standalone output was not found. Please run build step first.');
    process.exit(1);
  }

  // Copy static assets into standalone bundle
  const staticTargetDir = path.join(standaloneDir, '.next', 'static');
  console.log('Copying static assets to standalone bundle...');
  copyRecursiveSync(staticSrcDir, staticTargetDir);

  // Copy public assets into standalone bundle
  const publicTargetDir = path.join(standaloneDir, 'public');
  console.log('Copying public assets to standalone bundle...');
  copyRecursiveSync(publicSrcDir, publicTargetDir);

  // Copy drizzle migrations folder if present
  const drizzleSrcDir = path.join(rootDir, 'drizzle');
  if (fs.existsSync(drizzleSrcDir)) {
    const drizzleTargetDir = path.join(standaloneDir, 'drizzle');
    console.log('Copying database migrations to standalone bundle...');
    copyRecursiveSync(drizzleSrcDir, drizzleTargetDir);
  }

  console.log('Desktop standalone bundle preparation complete.');
}

prepareDesktopBundle().catch((err) => {
  console.error('Desktop build failed:', err);
  process.exit(1);
});
