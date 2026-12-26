import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const PDF_WORKER_SRC = path.resolve(
  process.cwd(),
  'node_modules/pdfjs-dist/build/pdf.worker.min.mjs'
);
const PDF_WORKER_OUT_REL = 'studio-assets/pdf.worker.min.mjs';

/**
 * Bundle pdf.js worker strictly locally into docs/studio-assets/ (ZERO external CDN)
 * and serve it identically during `vite dev`.
 */
function localPdfWorkerPlugin(): Plugin {
  return {
    name: 'cleanscan-local-pdf-worker',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const cleanUrl = (req.url ?? '').split('?')[0];
        if (cleanUrl === `/${PDF_WORKER_OUT_REL}`) {
          if (fs.existsSync(PDF_WORKER_SRC)) {
            res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
            res.setHeader('Cache-Control', 'no-cache');
            fs.createReadStream(PDF_WORKER_SRC).pipe(res);
            return;
          }
        }
        next();
      });
    },
    closeBundle() {
      if (!fs.existsSync(PDF_WORKER_SRC)) return;
      const dest = path.resolve(process.cwd(), 'docs', PDF_WORKER_OUT_REL);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(PDF_WORKER_SRC, dest);
    }
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), localPdfWorkerPlugin()],
  build: {
    outDir: 'docs',
    emptyOutDir: false,
    sourcemap: false,
    assetsDir: 'studio-assets',
    rollupOptions: {
      output: {
        manualChunks: undefined
      }
    }
  }
});
