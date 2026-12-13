import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';

// Gebaute Dateien landen in dist/ (Cloudflare Pages baut selbst mit npm run build).
export default defineConfig({
  plugins: [preact()],
  base: './',
  build: { outDir: 'dist', emptyOutDir: true, target: 'es2020' },
  test: { environment: 'node' },
} as any);
