import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createSite } from './server.js';

async function start(t) {
  const site = createSite('https://center.example').listen(0, '127.0.0.1');
  await once(site, 'listening');
  t.after(() => site.close());
  return `http://127.0.0.1:${site.address().port}`;
}

test('the Hebrew landing page links to a reachable share image at the configured origin', async t => {
  const url = await start(t);
  const html = await (await fetch(url)).text();
  assert.match(html, /<html lang="he" dir="rtl">/);
  assert.match(html, /<meta property="og:title" content="המרכז הישראלי לבטיחות בינה מלאכותית/);
  const image = new URL(html.match(/property="og:image" content="([^"]+)"/)[1]);
  assert.equal(image.origin, 'https://center.example');
  const preview = await fetch(url + image.pathname, { method: 'HEAD' });
  assert.equal(preview.headers.get('content-type'), 'image/jpeg');
});

test('the site is read-only and does not expose signatures or editorial drafts', async t => {
  const url = await start(t);
  const html = await (await fetch(url)).text();
  assert.doesNotMatch(html, /<form\b|#join|\/api\/signatures/);
  for (const path of ['/api/signatures', '/data/signatures.sqlite', '/דף מסרים בסיסי.pdf', '/נייר עמדה מורחב.pdf', '/עבודה על בריף.md']) {
    assert.equal((await fetch(url + path)).status, 404, path);
  }
  const submission = await fetch(`${url}/api/signatures`, { method: 'POST', body: '{}' });
  assert.equal(submission.status, 405);
  assert.equal(submission.headers.get('allow'), 'GET, HEAD');
});

test('Cloudflare publishes the same page and its referenced assets without the working papers', async t => {
  const cwd = mkdtempSync(join(tmpdir(), 'ai-safety-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  cpSync(new URL('./public', import.meta.url), join(cwd, 'public'), { recursive: true });
  // CI need not have the actual drafts checked out.
  writeFileSync(join(cwd, 'public', 'draft.md'), 'internal notes');
  writeFileSync(join(cwd, 'public', 'draft.pdf'), 'internal brief');
  execFileSync(process.execPath, [join(import.meta.dirname, 'build.js')], {
    cwd, env: { ...process.env, SITE_URL: 'https://center.example' },
  });

  const dist = join(cwd, 'dist');
  const url = await start(t);
  assert.equal(readFileSync(join(dist, 'index.html'), 'utf8'), await (await fetch(url)).text());
  const files = readdirSync(dist, { recursive: true });
  for (const file of files.filter(name => /\.(html|css|js)$/.test(name))) {
    const source = readFileSync(join(dist, file), 'utf8');
    for (const [, script] of source.matchAll(/(?:src="|from '\.\/)([\w.-]+\.js)["']/g)) {
      assert.ok(files.includes(script), `${file} references missing script: ${script}`);
    }
    for (const [, asset] of source.matchAll(/\bassets\/([\w.-]+)/g)) {
      assert.ok(files.includes(join('assets', asset)), `${file} references missing asset: ${asset}`);
    }
  }
  assert.deepEqual(files.filter(file => /\.(pdf|md|sqlite)$/i.test(file)), []);
});

test('Safari can stream the background score in byte ranges', async t => {
  const url = await start(t);
  const response = await fetch(`${url}/assets/score.m4a`, { headers: { Range: 'bytes=4-7' } });
  assert.equal(response.status, 206);
  assert.equal(response.headers.get('content-type'), 'audio/mp4');
  assert.match(response.headers.get('content-range'), /^bytes 4-7\/\d+$/);
  assert.equal(await response.text(), 'ftyp');
});
