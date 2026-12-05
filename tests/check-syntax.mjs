// Syntax-check every module in src/ (catches the kind of typo that only shows up in the browser).
import { readdirSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : p.endsWith('.js') ? [p] : []; });
let bad = 0; for (const f of walk('src')) { const r = spawnSync(process.execPath, ['--check', f], { encoding: 'utf8' }); if (r.status) { bad++; console.error('✗', f, '\n', r.stderr); } }
if (bad) process.exit(1); console.log('✓ all modules parse');
