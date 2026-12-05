// Content + data sanity checks. Run: node tests/validate.mjs   (no browser needed; also runs in CI)
import fs from 'node:fs';
import { NAMED, SECRETS, FRIENDS, BRAND, LINES, ROLE_LABEL } from '../src/data.js';
const fail = []; const ok = (c, m) => { if (!c) fail.push(m); };
const PLACES = new Set(['home', 'market', 'chai', 'temple', 'school', 'cricket', 'beach', 'nets', 'jetty']);
const names = new Set(NAMED.map((n) => n.name));
ok(NAMED.length >= 10, 'at least 10 named people');
for (const n of NAMED) {
  ok(typeof n.name === 'string' && n.name, 'person without a name');
  ok(ROLE_LABEL[n.role], `${n.name}: unknown role ${n.role}`);
  ok(Array.isArray(n.plan) && n.plan.length >= 3, `${n.name}: plan needs at least 3 entries`);
  let last = -1; for (const [h, place, label] of n.plan || []) { ok(h >= 0 && h < 24 && h > last, `${n.name}: plan hours must increase within 0–24 (got ${h})`); last = h; ok(PLACES.has(place), `${n.name}: unknown place "${place}"`); ok(typeof label === 'string' && label.length > 2, `${n.name}: plan entry needs a label`); }
}
for (const k of Object.keys(SECRETS)) { ok(names.has(k), `SECRETS: no named person "${k}"`); ok(SECRETS[k].t > 5 && SECRETS[k].line, `SECRETS ${k}: needs t and line`); }
for (const [k, v] of Object.entries(FRIENDS)) { ok(names.has(k), `FRIENDS: no person "${k}"`); for (const f of v) ok(names.has(f), `FRIENDS ${k}: unknown friend "${f}"`); }
ok(BRAND && typeof BRAND.name === 'string' && Array.isArray(BRAND.links), 'BRAND shape');
for (const [k, v] of Object.entries(LINES)) ok(Array.isArray(v) && v.every((p) => p.length === 2 && p[0] && p[1]), `LINES.${k}: each line needs [marathi, english]`);
for (const a of fs.readdirSync(new URL('../areas', import.meta.url))) {
  const mf = new URL(`../areas/${a}/manifest.json`, import.meta.url); if (!fs.existsSync(mf)) continue; const m = JSON.parse(fs.readFileSync(mf, 'utf8'));
  for (const k of ['half', 'res', 'grid', 'tiles', 'pois', 'origin']) ok(m[k] !== undefined, `areas/${a}/manifest.json missing "${k}"`);
}
if (fail.length) { console.error('✗ ' + fail.length + ' problem(s):\n - ' + fail.join('\n - ')); process.exit(1); }
console.log(`✓ content ok — ${NAMED.length} people, ${Object.keys(SECRETS).length} secrets, ${Object.keys(FRIENDS).length} friendship lists`);
