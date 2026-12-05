// Lane graph + routing. Everything walks on axis-aligned lanes.
import { COLS, ROWS } from './world.js';

export const nodes = [];
const idx = {};
const add = (x, z) => { nodes.push({ x, z }); return nodes.length - 1; };
COLS.forEach((x) => ROWS.forEach((z) => { idx[x + ',' + z] = add(x, z); }));
const jet = [add(0, 6), add(0, -12), add(0, -40)]; // the jetty hangs off the main lane

export const lines = [];
ROWS.forEach((z) => lines.push({ axis: 'x', c: z, ids: COLS.map((x) => idx[x + ',' + z]) }));
COLS.forEach((x) => {
  let ids = ROWS.map((z) => idx[x + ',' + z]);
  if (x === 0) ids = ids.concat(jet);
  ids.sort((a, b) => nodes[a].z - nodes[b].z);
  lines.push({ axis: 'z', c: x, ids });
});

const n = nodes.length;
const D = Array.from({ length: n }, () => Array(n).fill(Infinity));
const NX = Array.from({ length: n }, () => Array(n).fill(-1));
for (let i = 0; i < n; i++) { D[i][i] = 0; NX[i][i] = i; }
for (const L of lines) {
  for (let k = 0; k < L.ids.length - 1; k++) {
    const a = L.ids[k], b = L.ids[k + 1];
    const w = Math.hypot(nodes[a].x - nodes[b].x, nodes[a].z - nodes[b].z);
    D[a][b] = D[b][a] = w; NX[a][b] = b; NX[b][a] = a;
  }
}
for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
  if (D[i][k] + D[k][j] < D[i][j]) { D[i][j] = D[i][k] + D[k][j]; NX[i][j] = NX[i][k]; }
}

function segmentOf(p) {
  for (const L of lines) {
    const along = L.axis === 'x' ? p.x : p.z, across = L.axis === 'x' ? p.z : p.x;
    if (Math.abs(across - L.c) > 0.2) continue;
    for (let k = 0; k < L.ids.length - 1; k++) {
      const a = L.axis === 'x' ? nodes[L.ids[k]].x : nodes[L.ids[k]].z;
      const b = L.axis === 'x' ? nodes[L.ids[k + 1]].x : nodes[L.ids[k + 1]].z;
      if (along >= a - 0.01 && along <= b + 0.01) return { a: L.ids[k], b: L.ids[k + 1], key: L.axis + L.c + ':' + k };
    }
  }
  // fallback: nearest node
  let best = 0, bd = Infinity;
  nodes.forEach((q, i) => { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < bd) { bd = d; best = i; } });
  return { a: best, b: best, key: 'n' + best };
}
const dist = (p, q) => Math.hypot(p.x - q.x, p.z - q.z);

/** Route between two points that lie on lanes. Returns [{x,z}, ...] */
export function route(f, t) {
  const A = segmentOf(f), B = segmentOf(t);
  if (A.key === B.key) return [f, t];
  let best = Infinity, bi = 0, bj = 0;
  for (const a of [A.a, A.b]) for (const b of [B.a, B.b]) {
    const c = dist(f, nodes[a]) + D[a][b] + dist(nodes[b], t);
    if (c < best) { best = c; bi = a; bj = b; }
  }
  const pts = [f];
  let cur = bi; pts.push(nodes[cur]);
  while (cur !== bj) { cur = NX[cur][bj]; pts.push(nodes[cur]); }
  pts.push(t);
  return pts.map((p) => ({ x: p.x, z: p.z }));
}

export function randomLanePoint(rng) {
  const L = lines[Math.floor(rng() * lines.length)];
  const ids = L.ids.filter((i) => nodes[i].z > 10);
  const a = nodes[ids[0]], b = nodes[ids[ids.length - 1]];
  const t = rng();
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
}
