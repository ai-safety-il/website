import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const origin = process.env.SITE_URL ? new URL(process.env.SITE_URL).origin : '';
rmSync('dist', { recursive: true, force: true });
// Publish only the site, not the editorial drafts alongside it.
for (const file of ['assets', '_headers', 'index.html', 'style.css', 'site.js', 'illustrations.js', 'scenes.js']) {
  cpSync(`public/${file}`, `dist/${file}`, { recursive: true });
}
if (origin) {
  const html = readFileSync('dist/index.html', 'utf8');
  writeFileSync('dist/index.html', html.replace('/assets/share.jpg', `${origin}/assets/share.jpg`));
}
