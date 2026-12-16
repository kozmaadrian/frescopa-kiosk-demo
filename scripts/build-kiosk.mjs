/* eslint-env node */
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
await build({
  absWorkingDir: root,
  entryPoints: ['tools/kiosk/index.tsx'],
  outfile: 'scripts/kiosk.bundle.js',
  tsconfig: 'tools/kiosk/tsconfig.json',
  bundle: true,
  minify: true,
  sourcemap: false,
  legalComments: 'linked',
  format: 'esm',
  target: ['es2022'],
  define: { 'process.env.NODE_ENV': '"production"' },
  logLevel: 'info',
});
