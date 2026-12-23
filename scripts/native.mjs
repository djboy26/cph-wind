// scripts/native.mjs
// Builds the page the phone apps carry: dist-app/. The same app as on the web, without the flat map
// and the film's stage, with the whole city inside so that only the forecast needs a signal.
//   node scripts/native.mjs && npx cap sync

import { execFileSync } from 'node:child_process';
import { cpSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

const OUT = 'dist-app';
rmSync(OUT, { recursive: true, force: true });
execFileSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--outDir', OUT, '--emptyOutDir'], { stdio: 'inherit', env: { ...process.env, VITE_NATIVE: '1' } });
cpSync('public/medvind.svg', join(OUT, 'medvind.svg'));
cpSync('public/data/app', join(OUT, 'data/app'), { recursive: true });

// Carried unpacked: Android's packer unpacks .gz files anyway and drops the ending, both stores compress
// the app as a whole, and it starts faster (src/data/base.ts, src/ride/pack.ts).
let bytes = 0, files = 0;
const walk = (d) => {
  for (const e of readdirSync(d, { withFileTypes: true })) {
    let p = join(d, e.name); if (e.isDirectory()) { walk(p); continue; }
    if (p.endsWith('.gz')) { writeFileSync(p.replace(/\.gz$/, '.pack'), gunzipSync(readFileSync(p))); rmSync(p); p = p.replace(/\.gz$/, '.pack'); }
    bytes += statSync(p).size; files++;
  }
};
walk(OUT);
console.log(`${OUT}: ${files} files, ${(bytes / 1e6).toFixed(1)} MB`);
