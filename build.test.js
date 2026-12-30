import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';

const cwd = mkdtempSync(join(tmpdir(), 'ai-safety-'));
after(() => rmSync(cwd, { recursive: true, force: true }));
execFileSync(process.execPath, [join(import.meta.dirname, 'build.js')], {
  cwd, env: { ...process.env, SITE_URL: 'https://center.example' },
});
const dist = join(cwd, 'dist');
const files = readdirSync(dist, { recursive: true });
const read = file => readFileSync(join(dist, file), 'utf8');

test('the Hebrew landing page has a published share image at the configured origin', () => {
  const html = read('index.html');
  assert.match(html, /<html lang="he" dir="rtl">/);
  const image = new URL(html.match(/property="og:image" content="([^"]+)"/)[1]);
  assert.equal(image.origin, 'https://center.example');
  assert.ok(files.includes(image.pathname.slice(1)));
});

test('the static build includes local assets and resolves module imports relative to their scripts', () => {
  for (const file of files.filter(name => /\.(html|css|js)$/.test(name))) {
    const source = read(file);
    for (const [, path] of source.matchAll(/\b((?:scripts|assets)\/[\w.-]+)/g)) {
      assert.ok(files.includes(path), `${file} references missing file: ${path}`);
    }
    for (const [, path] of source.matchAll(/from ['"](\.\.?\/[^'"]+)['"]/g)) {
      assert.ok(files.includes(join(dirname(file), path)), `${file} imports missing module: ${path}`);
    }
  }
});

test('only site files ship, including the Heebo license but no working papers or audio', () => {
  assert.deepEqual(readdirSync(dist).sort(), ['_headers', 'assets', 'index.html', 'scripts', 'style.css']);
  assert.match(read('assets/OFL.txt'), /Copyright 2014 The Heebo Project Authors/);
  assert.deepEqual(files.filter(file => /\.(pdf|md|sqlite|m4a)$/i.test(file)), []);
});
