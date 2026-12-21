import assert from 'node:assert/strict';
import { once } from 'node:events';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createSite } from './server.js';

async function start(t) {
  const db = new DatabaseSync(':memory:');
  const site = createSite(db, 'https://campaign.example').listen(0, '127.0.0.1');
  await once(site, 'listening');
  t.after(() => {
    site.close();
    db.close();
  });
  const url = `http://127.0.0.1:${site.address().port}`;
  const sign = body => fetch(`${url}/api/signatures`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  return { db, sign, url };
}

test('the Hebrew landing page links to a reachable share image at the configured origin', async t => {
  const { url } = await start(t);
  const page = await fetch(url);
  const html = await page.text();
  assert.match(html, /<html lang="he" dir="rtl">/);
  assert.match(html, /<meta property="og:title" content="המרכז הישראלי לבטיחות בינה מלאכותית/);
  const image = new URL(html.match(/property="og:image" content="([^"]+)"/)[1]);
  assert.equal(image.origin, 'https://campaign.example');
  const preview = await fetch(url + image.pathname, { method: 'HEAD' });
  assert.equal(preview.headers.get('content-type'), 'image/jpeg');
});

test('duplicate email variants leave the original Hebrew signature intact and private', async t => {
  const { db, sign, url } = await start(t);
  assert.equal((await sign({ name: '  דנה לוי  ', email: 'Dana@Example.org' })).status, 204);
  assert.equal((await sign({ name: 'אדם אחר', email: ' dana@example.org ' })).status, 204);
  const rows = db.prepare('SELECT * FROM signatures').all();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].name, 'דנה לוי');
  assert.doesNotMatch(JSON.stringify(rows), /dana|example/i);
  assert.equal((await fetch(`${url}/api/signatures`)).status, 405);
  assert.equal((await fetch(`${url}/data/signatures.sqlite`)).status, 404);
});

test('invalid and oversized submissions never write a row', async t => {
  const { db, sign } = await start(t);
  for (const input of [null, {}, { name: '   ', email: 'a@example.org' }, { name: 'דנה', email: 'not@valid' }]) {
    assert.equal((await sign(input)).status, 422);
  }
  assert.equal((await sign({ name: 'a'.repeat(2049) })).status, 413);
  assert.equal(db.prepare('SELECT COUNT(*) AS total FROM signatures').get().total, 0);
});

test('Safari can stream the background score in byte ranges', async t => {
  const { url } = await start(t);
  const response = await fetch(`${url}/assets/score.m4a`, { headers: { Range: 'bytes=4-7' } });
  assert.equal(response.status, 206);
  assert.equal(response.headers.get('content-type'), 'audio/mp4');
  assert.match(response.headers.get('content-range'), /^bytes 4-7\/\d+$/);
  assert.equal(await response.text(), 'ftyp');
});
