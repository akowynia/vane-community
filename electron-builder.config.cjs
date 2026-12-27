const fs = require('fs');
const path = require('path');
const baseConfig = require('./electron-builder.json');

function resolveVariant() {
  const envVariant = (process.env.VANE_DESKTOP_VARIANT || '')
    .trim()
    .toLowerCase();
  if (envVariant === 'full' || envVariant === 'slim') {
    return envVariant;
  }

  const stageVariantPath = path.join(
    process.cwd(),
    '.desktop-stage',
    'variant.json',
  );
  if (fs.existsSync(stageVariantPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(stageVariantPath, 'utf-8'));
      if (parsed?.variant === 'full' || parsed?.variant === 'slim') {
        return parsed.variant;
      }
    } catch {
      // Fall back to full when metadata cannot be read
    }
  }

  return 'full';
}

const variant = resolveVariant();

module.exports = {
  ...baseConfig,
  files: [
    ...(baseConfig.files || []),
    '!electron/searxng-runner.py',
    '!electron-builder.config.cjs',
  ],
  mac: {
    ...baseConfig.mac,
    artifactName: `\${productName}-\${version}-${variant}-\${arch}.\${ext}`,
  },
  win: {
    ...baseConfig.win,
    artifactName: `\${productName}-\${version}-${variant}-\${arch}.\${ext}`,
  },
  nsis: {
    ...baseConfig.nsis,
    artifactName: `\${productName}-\${version}-${variant}-setup-\${arch}.\${ext}`,
  },
  portable: {
    artifactName: `\${productName}-\${version}-${variant}-portable-\${arch}.\${ext}`,
  },
  linux: {
    ...baseConfig.linux,
    artifactName: `\${productName}-\${version}-${variant}-linux-\${arch}.\${ext}`,
  },
};
