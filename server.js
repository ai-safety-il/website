import { createReadStream, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname } from 'node:path';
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

export function createSite(siteUrl = process.env.SITE_URL) {
  // Social crawlers need an absolute preview URL. Do not derive it from a request header.
  const origin = siteUrl ? new URL(siteUrl).origin : '';
  const page = readFileSync(new URL('./public/index.html', import.meta.url), 'utf8')
    .replace('/assets/share.jpg', `${origin}/assets/share.jpg`);

  return createServer((request, response) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader('Content-Security-Policy', "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; form-action 'none'");
    const path = request.url.split('?')[0];
    try {
      if (!['GET', 'HEAD'].includes(request.method)) return response.writeHead(405, { Allow: 'GET, HEAD' }).end();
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
  const port = Number(process.env.PORT || 3000);
  createSite().listen(port, () => console.log(`http://localhost:${port}`));
}
