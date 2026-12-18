import coreWebVitals from 'eslint-config-next/core-web-vitals';
import reactHooks from 'eslint-plugin-react-hooks';

const eslintConfig = [
  {
    ignores: [
      '.next/**',
      '.out/**',
      '.cache/**',
      '.desktop-stage/**',
      '.desktop-cache/**',
      'dist/**',
      'dist-desktop/**',
      'node_modules/**',
      'out/**',
      'build/**',
      'coverage/**',
      'data/**',
      'docs/**',
      'drizzle/**',
      'site/**',
    ],
  },
  ...coreWebVitals,
  {
    plugins: { 'react-hooks': reactHooks },
    rules: {
      // React Compiler advisory rules (new in eslint-config-next 16): keep
      // them visible as warnings until the legacy patterns they flag are
      // refactored, so `yarn lint` stays a blocking gate for real errors.
      'react-hooks/set-state-in-effect': 'warn',
      'react-hooks/set-state-in-render': 'warn',
      'react-hooks/preserve-manual-memoization': 'warn',
      'react-hooks/immutability': 'warn',
      'react-hooks/refs': 'warn',
      'react-hooks/static-components': 'warn',
    },
  },
];

export default eslintConfig;
