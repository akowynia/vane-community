import path from 'node:path';
import pkg from './package.json' with { type: 'json' };

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone',
  experimental: {
    proxyClientMaxBodySize: '50mb',
  },
  async rewrites() {
    return [
      {
        source: '/mcp',
        destination: '/api/mcp',
      },
    ];
  },
  images: {
    remotePatterns: [
      {
        hostname: 's2.googleusercontent.com',
      },
    ],
  },
  serverExternalPackages: [
    'pdf-parse',
    'playwright',
    'officeparser',
    'file-type',
    'undici',
  ],
  // Desktop builds bundle the standalone output on macOS/Windows hosts, so the
  // native @napi-rs/canvas binaries for every target platform must be traced.
  // Only the package matching the build host exists in node_modules at a time,
  // so non-matching entries are simply ignored by the file tracer.
  outputFileTracingIncludes: {
    '/api/**': [
      './node_modules/@napi-rs/canvas/**',
      './node_modules/@napi-rs/canvas-darwin-arm64/**',
      './node_modules/@napi-rs/canvas-darwin-x64/**',
      './node_modules/@napi-rs/canvas-linux-x64-gnu/**',
      './node_modules/@napi-rs/canvas-linux-x64-musl/**',
      './node_modules/@napi-rs/canvas-win32-x64-msvc/**',
      './node_modules/@napi-rs/canvas-win32-arm64-msvc/**',
    ],
  },
  outputFileTracingExcludes: {
    '*': [
      '**/node_modules/electron/**',
      '**/node_modules/electron-builder/**',
      '**/node_modules/app-builder-lib/**',
      '**/node_modules/7zip-bin/**',
      '**/dist-desktop/**',
      '**/.desktop-stage/**',
      '**/.desktop-cache/**',
    ],
  },
  env: {
    NEXT_PUBLIC_VERSION: pkg.version,
  },
  turbopack: {
    root: process.cwd(),
  },
};

export default nextConfig;
