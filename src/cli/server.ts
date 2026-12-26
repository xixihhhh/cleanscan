import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8'
};

export function resolveStudioDocsDir(): string {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(currentDir, '../../docs'),
    path.resolve(process.cwd(), 'docs')
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'index.html'))) {
      return dir;
    }
  }
  throw new Error(
    'Offline Web Studio bundle not found in docs/index.html. Run "npm run build:web" first.'
  );
}

export interface LocalServerHandle {
  url: string;
  port: number;
  host: string;
  rootDir: string;
  close: () => Promise<void>;
}

/** Start a zero-dependency local-only HTTP server for the offline CleanScan Web Studio. */
export async function startLocalStudioServer(options: {
  port?: number;
  host?: string;
  rootDir?: string;
} = {}): Promise<LocalServerHandle> {
  const rootDir = options.rootDir ?? resolveStudioDocsDir();
  const host = options.host ?? '127.0.0.1';
  const requestedPort = options.port ?? 4173;

  const server = http.createServer((req, res) => {
    const rawUrl = (req.url ?? '/').split('?')[0];
    let decoded = '/';
    try {
      decoded = decodeURIComponent(rawUrl);
    } catch {
      res.writeHead(400);
      res.end('Bad Request');
      return;
    }

    const rel = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '');
    const safePath = path.resolve(rootDir, rel);

    // Strict directory traversal containment
    if (!safePath.startsWith(path.resolve(rootDir))) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    const target =
      fs.existsSync(safePath) && fs.statSync(safePath).isFile()
        ? safePath
        : path.join(rootDir, 'index.html');

    if (!fs.existsSync(target)) {
      res.writeHead(404);
      res.end('Not Found');
      return;
    }

    const ext = path.extname(target).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] ?? 'application/octet-stream',
      'Cache-Control': 'no-cache',
      'X-CleanScan-Offline': 'true'
    });
    fs.createReadStream(target).pipe(res);
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(requestedPort, host, () => {
      server.removeListener('error', reject);
      resolve();
    });
  });

  const addr = server.address();
  const boundPort =
    typeof addr === 'object' && addr !== null ? addr.port : requestedPort;

  return {
    url: `http://${host}:${boundPort}`,
    port: boundPort,
    host,
    rootDir,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.closeAllConnections?.();
        server.close((err) => (err ? reject(err) : resolve()));
      })
  };
}
