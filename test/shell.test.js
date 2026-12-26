// The service worker keeps a fixed list of files for a dead spot. A module
// missing from it works everywhere except where the app is needed most.

import { it, expect } from 'vitest';
import { readFileSync, readdirSync, existsSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const listed = [...readFileSync(new URL('sw.js', root), 'utf8').matchAll(/'\.\/([^']+)'/g)].map((m) => m[1]);

it('every module of the app is kept for offline use', () => {
  const modules = readdirSync(new URL('src', root), { recursive: true })
    .map((f) => `src/${String(f).replaceAll('\\', '/')}`).filter((f) => /\.(js|css|woff2)$/.test(f));
  expect(modules.filter((f) => !listed.includes(f))).toEqual([]);
});

it('every file kept for offline use exists — one that does not stops the app updating', () => {
  expect(listed.filter((f) => !existsSync(new URL(f, root)))).toEqual([]);
});
