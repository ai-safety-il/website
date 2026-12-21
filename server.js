import { createHash } from 'node:crypto';
import { createReadStream, mkdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript',
  '.webp': 'image/webp', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
  '.m4a': 'audio/mp4', '.txt': 'text/plain; charset=utf-8',
};

function serveFile(request, response, path) {
  const type = types[extname(path)];
  if (!type || !/^\/(assets\/)?[\w.-]+$/.test(path)) return response.writeHead(404).end();

  const file = new URL(`./public${path}`, import.meta.url);
  const stat = statSync(file, { throwIfNoEntry: false });
  if (!stat?.isFile()) return response.writeHead(404).end();

  // Safari requests audio in byte ranges, even on first play.
  const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range);
  const start = range ? Number(range[1]) : 0;
  const end = range?.[2] ? Math.min(Number(range[2]), stat.size - 1) : stat.size - 1;
  if (start > end) return response.writeHead(416, { 'Content-Range': `bytes */${stat.size}` }).end();
  if (range) response.setHeader('Content-Range', `bytes ${start}-${end}/${stat.size}`);
  response.writeHead(range ? 206 : 200, {
    'Content-Type': type, 'Content-Length': end - start + 1, 'Accept-Ranges': 'bytes',
    'Cache-Control': path.startsWith('/assets/') ? 'public, max-age=86400' : 'no-cache',
  });
  if (request.method === 'HEAD') return response.end();
  const stream = createReadStream(file, { start, end });
  response.on('close', () => stream.destroy());
  stream.on('error', () => response.destroy()).pipe(response);
}

async function sign(request, response, insert) {
  response.setHeader('Cache-Control', 'no-store');
  if (request.method !== 'POST') return response.writeHead(405, { Allow: 'POST' }).end();
  if (request.headers['content-type']?.split(';')[0] !== 'application/json') {
    return response.writeHead(415).end();
  }
  let body = '';
  request.setEncoding('utf8');
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 2048) return response.writeHead(413).end();
  }

  let data;
  try {
    data = JSON.parse(body);
  } catch {
    return response.writeHead(400).end();
  }
  const name = typeof data?.name === 'string' ? data.name.trim() : '';
  const email = typeof data?.email === 'string' ? data.email.trim().toLowerCase() : '';
  if (name.length < 2 || name.length > 100 || !/\p{L}/u.test(name) || /\p{Cc}/u.test(name) ||
      email.length > 254 || !/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email)) {
    return response.writeHead(422).end();
  }
  // Never disclose whether an address has already signed, or replace its original name.
  insert.run(name, createHash('sha256').update(email).digest('hex'));
  response.writeHead(204).end();
}

export function createSite(db, siteUrl = process.env.SITE_URL) {
  // Social crawlers need an absolute preview URL. Do not derive it from a request header.
  const origin = siteUrl ? new URL(siteUrl).origin : '';
  const page = readFileSync(new URL('./public/index.html', import.meta.url), 'utf8')
    .replace('/assets/share.jpg', `${origin}/assets/share.jpg`);
  db.exec(`CREATE TABLE IF NOT EXISTS signatures (
    name TEXT NOT NULL, email_hash TEXT PRIMARY KEY, signed_at TEXT DEFAULT CURRENT_TIMESTAMP
  ) STRICT`);
  const insert = db.prepare('INSERT INTO signatures (name, email_hash) VALUES (?, ?) ON CONFLICT DO NOTHING');

  return createServer(async (request, response) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader('Content-Security-Policy', "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; form-action 'self'");
    const path = request.url.split('?')[0];
    try {
      if (path === '/api/signatures') return await sign(request, response, insert);
      if (!['GET', 'HEAD'].includes(request.method)) return response.writeHead(405).end();
      if (path === '/' || path === '/index.html') {
        return response.writeHead(200, { 'Content-Type': types['.html'], 'Cache-Control': 'no-cache' }).end(page);
      }
      serveFile(request, response, path);
    } catch (error) {
      console.error('Request failed:', error.code);
      response.writeHead(500).end();
    }
  });
}

if (fileURLToPath(import.meta.url) === process.argv[1]) {
  const folder = new URL('./data/', import.meta.url);
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(fileURLToPath(new URL('signatures.sqlite', folder)));
  const port = Number(process.env.PORT || 3000);
  createSite(db).listen(port, () => console.log(`http://localhost:${port}`));
}
