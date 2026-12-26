import { build } from 'esbuild';
import { cpSync, mkdirSync, rmSync } from 'node:fs';
rmSync('dist', { recursive: true, force: true });
mkdirSync('dist');
cpSync('src/ui/index.html', 'dist/index.html');
await build({
  entryPoints: { app: 'src/ui/main.jsx' }, bundle: true, outdir: 'dist', jsx: 'automatic', minify: true,
  define: { 'process.env.NODE_ENV': '"production"' }, loader: { '.woff2': 'file' }, target: 'chrome130', logLevel: 'warning',
});
