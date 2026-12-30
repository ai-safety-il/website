import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const origin = process.env.SITE_URL ? new URL(process.env.SITE_URL).origin : '';
rmSync('dist', { recursive: true, force: true });
// Only ship the site, never drafts, source fonts, or project tooling.
for (const file of ['index.html', 'style.css', '_headers', 'assets', 'scripts']) {
  cpSync(join(import.meta.dirname, file), join('dist', file), { recursive: true });
}
if (origin) {
  const html = readFileSync('dist/index.html', 'utf8');
  writeFileSync('dist/index.html', html.replace('/assets/share.jpg', `${origin}/assets/share.jpg`));
}
