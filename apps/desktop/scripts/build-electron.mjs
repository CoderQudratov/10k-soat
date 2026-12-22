import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const outDir = path.join(rootDir, 'dist', 'main');
const require = createRequire(import.meta.url);

fs.mkdirSync(outDir, { recursive: true });

await Promise.all([
  esbuild.build({
    entryPoints: [path.join(rootDir, 'src', 'main', 'main.ts')],
    outfile: path.join(outDir, 'main.cjs'),
    bundle: true,
    platform: 'node',
    target: 'node20',
    format: 'cjs',
    external: ['electron'],
    sourcemap: false,
    logLevel: 'info',
  }),
  esbuild.build({
    entryPoints: [path.join(rootDir, 'src', 'main', 'preload.ts')],
    outfile: path.join(outDir, 'preload.cjs'),
    bundle: true,
    platform: 'node',
    target: 'node20',
    format: 'cjs',
    external: ['electron'],
    sourcemap: false,
    logLevel: 'info',
  }),
]);

const wasmSrc = require.resolve('sql.js/dist/sql-wasm.wasm');
fs.copyFileSync(wasmSrc, path.join(outDir, 'sql-wasm.wasm'));
console.log(`Copied sql-wasm.wasm -> ${path.join(outDir, 'sql-wasm.wasm')}`);
