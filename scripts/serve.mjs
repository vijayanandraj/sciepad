// Serves the editor on this computer, together with the relay that fetches web pages for it: npm run serve, then open the address.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { relay } from '../functions/api/page.js';

const root = resolve(fileURLToPath(new URL('..', import.meta.url))), port = Number(process.env.PORT) || 4173;
const TYPES = { '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8', '.svg':'image/svg+xml', '.png':'image/png', '.woff2':'font/woff2', '.wasm':'application/wasm' };
const SERVED = ['index.html', 'assets', 'vendor']; // nothing else in the project is given out

createServer(async (request, response) => {
  const url = new URL(request.url, `http://localhost:${port}`);
  try {
    if (url.pathname === '/api/page') {
      const parts = []; for await (const part of request) parts.push(part); const answer = await relay(new Request(url, { method:request.method, headers:{ origin:(request.headers.origin || '').replace('127.0.0.1', 'localhost') }, ...(parts.length ? { body:Buffer.concat(parts) } : {}) }));
      response.writeHead(answer.status, Object.fromEntries(answer.headers)); response.end(Buffer.from(await answer.arrayBuffer())); return;
    }
    const path = normalize(decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)).replace(/^[\\/]+/, ''); if (!SERVED.includes(path.split(sep)[0])) throw new Error('Not served');
    const body = await readFile(join(root, path)); response.writeHead(200, { 'content-type':TYPES[extname(path)] || 'application/octet-stream', 'cache-control':'no-store' }); response.end(body);
  } catch (_) { if (!response.headersSent) response.writeHead(404); response.end(); }
}).listen(port, '127.0.0.1', () => console.log(`SciePad is at http://localhost:${port}`));
