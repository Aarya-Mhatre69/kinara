// Tile worker: turns a baked .bin tile into building + road geometry (typed arrays, transferred zero-copy).
import { ShapeUtils, Vector2 } from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';

let HF = null, W = 0, HALF = 0, RES = 10;
const srgb = (h) => { const c = [(h >> 16) & 255, (h >> 8) & 255, h & 255].map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return c; };
// Konkan town palette: lime-wash whites, creams, dusty yellows, faded greens and blues, bare concrete; dulled by dust and monsoons
const WALLS = [0xece6d8, 0xe6dcc4, 0xe0d2a8, 0xd6c18e, 0xcdd3b8, 0xb2c4ae, 0xc6d0d4, 0xa9c4c0, 0xe0c9bb, 0xd8b39a, 0xbdb8ae, 0xd9d2c3, 0xc9c2b2, 0xe8dcc0, 0xeee8dc, 0xd4cdb9].map(srgb);
const BIG = [0xd9d2c3, 0xc8c3b8, 0xe8e2d4, 0xb9b4a8, 0xcfc7b5].map(srgb);
const TILE = [0x9c5a3c, 0x8a4e36, 0xa8684a].map(srgb), TIN = [0x8e9296, 0x7a5a44, 0x9a9a96, 0x5d7486, 0x6e6a62].map(srgb), FLAT = [0x9a958c, 0xa39d92, 0x8f8a82, 0xb0aa9e].map(srgb);
let SAT = null;
// average satellite colour (linear) around a point, slightly lifted: real roofs read darker in 10 m imagery
const satAt = (x, z) => { if (!SAT) return null; const u = (x + HALF) / (2 * HALF), v = (z + HALF) / (2 * HALF), i0 = Math.floor(u * SAT.w), j0 = Math.floor(v * SAT.h); let r = 0, g = 0, b = 0, n = 0; for (let j = j0 - 1; j <= j0 + 1; j++) for (let i = i0 - 1; i <= i0 + 1; i++) { if (i < 0 || j < 0 || i >= SAT.w || j >= SAT.h) continue; const k = (j * SAT.w + i) * 4; r += SAT.data[k]; g += SAT.data[k + 1]; b += SAT.data[k + 2]; n++; } if (!n) return null; return srgb(((Math.round(r / n) << 16) | (Math.round(g / n) << 8) | Math.round(b / n))).map((c) => Math.min(1, c * 1.15)); };
const mixC = (a, b, k) => (b ? [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k] : a);
const ROAD_COL = { asphalt: srgb(0x4a4a4e), res: srgb(0x6f675c), dirt: srgb(0x8d7e64), foot: srgb(0xa89880) };

function groundH(x, z) {
  let fx = (x + HALF) / RES - 0.5, fz = (z + HALF) / RES - 0.5;
  fx = Math.min(W - 1.001, Math.max(0, fx)); fz = Math.min(W - 1.001, Math.max(0, fz));
  const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, a = HF[j * W + i], b = HF[j * W + i + 1], c = HF[(j + 1) * W + i], d = HF[(j + 1) * W + i + 1];
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}
const hash = (x, z) => { const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return s - Math.floor(s); };

function build(buf, ox, oz) {
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x4c54464b && String.fromCharCode(...new Uint8Array(buf, 0, 4)) !== 'KTL1') throw new Error('bad tile');
  const nB = dv.getUint16(4, true), nR = dv.getUint16(6, true);
  let off = 8;
  const P = [], N = [], C = [], I = [], bl = [], segs = []; let curH = 3, curRoof = 3; // roof material for the shader: 1 Mangalore tile · 2 tin sheet · 3 concrete terrace
  const tri = (a, b, c, nx, ny, nz, col, base, seed, wall) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    if (cx * nx + cy * ny + cz * nz < 0) { const t = b; b = c; c = t; }
    for (const p of [a, b, c]) { P.push(p[0], p[1], p[2]); N.push(nx, ny, nz); C.push(col[0], col[1], col[2]); I.push(base, seed, wall || -curRoof, curH); }
  };
  const faceTri = (a, b, c, col, base, seed, center) => { // orientation chosen so the normal points away from `center`
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const L = Math.hypot(nx, ny, nz) || 1; nx /= L; ny /= L; nz /= L;
    const mx = (a[0] + b[0] + c[0]) / 3 - center[0], my = (a[1] + b[1] + c[1]) / 3 - center[1], mz = (a[2] + b[2] + c[2]) / 3 - center[2];
    if (nx * mx + ny * my + nz * mz < 0) { nx = -nx; ny = -ny; nz = -nz; }
    tri(a, b, c, nx, ny, nz, col, base, seed, 0);
  };
  for (let k = 0; k < nB; k++) {
    const floors = dv.getUint8(off), roofKind = dv.getUint8(off + 1), nV = dv.getUint8(off + 3); off += 4;
    const arr = new Int16Array(buf, off, nV * 2); off += nV * 4;
    const pts = []; for (let i = 0; i < nV; i++) pts.push([ox + arr[i * 2] / 10, oz + arr[i * 2 + 1] / 10]);
    if (nV < 3) continue;
    let base = Infinity, cx = 0, cz = 0, A2 = 0;
    for (let i = 0; i < nV; i++) { const p = pts[i], q = pts[(i + 1) % nV]; base = Math.min(base, groundH(p[0], p[1])); cx += p[0]; cz += p[1]; A2 += p[0] * q[1] - q[0] * p[1]; }
    cx /= nV; cz /= nV; if (base < -0.2) continue; // standing in the sea: skip
    const seed = hash(pts[0][0], pts[0][1]), area = Math.abs(A2) / 2;
    const wallH = floors * 3.1 + 0.5, top = base + wallH, y0 = base - 1.2; curH = wallH;
    // facade type for the shader: 0 hut/shed · 1 village house · 2 shop-house · 3 apartment block · 4 school/hall/works
    const ty = area < 35 && floors <= 1 ? 0 : floors >= 3 || (area > 250 && floors >= 2) ? 3 : area > 600 ? 4 : hash(seed * 7.7, 1.9) < 0.38 ? 2 : 1;
    const dust = 0.7 + 0.2 * hash(seed * 91, 3.7), wc0 = (floors >= 4 || area > 500 ? BIG : WALLS)[Math.floor(seed * 977) % (floors >= 4 || area > 500 ? BIG.length : WALLS.length)], wc = wc0.map((c) => c * dust), sat = satAt(cx, cz);
    for (let i = 0; i < nV; i++) {
      const p = pts[i], q = pts[(i + 1) % nV], dx = q[0] - p[0], dz = q[1] - p[1], L = Math.hypot(dx, dz); if (L < 0.15) continue;
      const nx = A2 > 0 ? dz / L : -dz / L, nz = A2 > 0 ? -dx / L : dx / L;
      const a = [p[0], y0, p[1]], b = [q[0], y0, q[1]], c = [q[0], top, q[1]], d = [p[0], top, p[1]];
      tri(a, b, c, nx, 0, nz, wc, base, seed, 1 + ty); tri(a, c, d, nx, 0, nz, wc, base, seed, 1 + ty);
    }
    // roof: pitched roofs only on near-rectangular footprints, else flat slab
    let pitched = false; const rec = { pts, cx, cz, base, top, floors, area, seed, A2, pitched: false }; bl.push(rec);
    if (roofKind !== 0 && nV <= 8) {
      let bi = 0, bl = 0; for (let i = 0; i < nV; i++) { const p = pts[i], q = pts[(i + 1) % nV], l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l > bl) { bl = l; bi = i; } }
      const p = pts[bi], q = pts[(bi + 1) % nV]; const ux = (q[0] - p[0]) / bl, uz = (q[1] - p[1]) / bl, vx = -uz, vz = ux;
      let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
      for (const t of pts) { const a = t[0] * ux + t[1] * uz, b = t[0] * vx + t[1] * vz; a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); }
      const rect = (a1 - a0) * (b1 - b0);
      if (area / rect > 0.78 && Math.min(a1 - a0, b1 - b0) > 2.2) {
        pitched = true; rec.pitched = true; const ov = 0.35; a0 -= ov; a1 += ov; b0 -= ov; b1 += ov;
        const sh = Math.min(a1 - a0, b1 - b0), ridgeAlongA = (a1 - a0) >= (b1 - b0);
        const rh = Math.min(2.6, sh * (roofKind === 3 ? 0.12 : 0.3)), isTin = roofKind === 3 || (roofKind !== 2 && seed >= 0.5), col = mixC((isTin ? TIN : TILE)[Math.floor(seed * 313) % 3], sat, 0.45); curRoof = isTin ? 2 : 1;
        const W3 = (a, b, h) => [a * ux + b * vx, h, a * uz + b * vz];
        const cA = (a0 + a1) / 2, cB = (b0 + b1) / 2, ctr = [cx, top - 1, cz];
        // eave corners
        const e = [W3(a0, b0, top), W3(a1, b0, top), W3(a1, b1, top), W3(a0, b1, top)];
        let r0, r1;
        if (ridgeAlongA) { const ins = roofKind === 2 ? Math.min((a1 - a0) / 2, (b1 - b0) / 2) : 0; r0 = W3(a0 + ins, cB, top + rh); r1 = W3(a1 - ins, cB, top + rh); }
        else { const ins = roofKind === 2 ? Math.min((a1 - a0) / 2, (b1 - b0) / 2) : 0; r0 = W3(cA, b0 + ins, top + rh); r1 = W3(cA, b1 - ins, top + rh); }
        if (ridgeAlongA) {
          faceTri(e[0], e[1], r1, col, base, seed, ctr); faceTri(e[0], r1, r0, col, base, seed, ctr);
          faceTri(e[3], e[2], r1, col, base, seed, ctr); faceTri(e[3], r1, r0, col, base, seed, ctr);
          faceTri(e[0], e[3], r0, col, base, seed, ctr); faceTri(e[1], e[2], r1, col, base, seed, ctr);
        } else {
          faceTri(e[0], e[3], r1, col, base, seed, ctr); faceTri(e[0], r1, r0, col, base, seed, ctr);
          faceTri(e[1], e[2], r1, col, base, seed, ctr); faceTri(e[1], r1, r0, col, base, seed, ctr);
          faceTri(e[0], e[1], r0, col, base, seed, ctr); faceTri(e[3], e[2], r1, col, base, seed, ctr);
        }
      }
    }
    if (!pitched) {
      const col = mixC(FLAT[Math.floor(seed * 211) % FLAT.length], sat, 0.55); curRoof = 3;
      const idx = ShapeUtils.triangulateShape(pts.map((p) => new Vector2(p[0], p[1])), []);
      for (const t of idx) tri([pts[t[0]][0], top, pts[t[0]][1]], [pts[t[1]][0], top, pts[t[1]][1]], [pts[t[2]][0], top, pts[t[2]][1]], 0, 1, 0, col, base, seed, 0);
      // parapet ring (thin, 0.45 m) on bigger flat roofs
      if (area > 60) for (let i = 0; i < nV; i++) {
        const p = pts[i], q = pts[(i + 1) % nV], dx = q[0] - p[0], dz = q[1] - p[1], L = Math.hypot(dx, dz); if (L < 0.3) continue;
        const nx = A2 > 0 ? dz / L : -dz / L, nz = A2 > 0 ? -dx / L : dx / L, col2 = [col[0] * 0.9, col[1] * 0.9, col[2] * 0.9];
        const a = [p[0], top, p[1]], b = [q[0], top, q[1]], c = [q[0], top + 0.45, q[1]], d = [p[0], top + 0.45, p[1]];
        tri(a, b, c, nx, 0, nz, col2, base, seed, 0); tri(a, c, d, nx, 0, nz, col2, base, seed, 0);
      }
    }
  }
  // roads
  const RP = [], RU = [], RC = [], RK = [], RI = [], roadLines = [];
  for (let k = 0; k < nR; k++) {
    const cls = dv.getUint8(off), w = dv.getUint8(off + 1) / 2, nP = dv.getUint16(off + 2, true); off += 4;
    const arr = new Int16Array(buf, off, nP * 2); off += nP * 4;
    const dense = [];
    for (let i = 0; i < nP - 1; i++) {
      const ax = ox + arr[i * 2] / 10, az = oz + arr[i * 2 + 1] / 10, bx = ox + arr[i * 2 + 2] / 10, bz = oz + arr[i * 2 + 3] / 10, n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 4));
      for (let s = 0; s < n; s++) dense.push([ax + (bx - ax) * s / n, az + (bz - az) * s / n]);
    }
    dense.push([ox + arr[(nP - 1) * 2] / 10, oz + arr[(nP - 1) * 2 + 1] / 10]);
    if (dense.length < 2) continue;
    for (let i = 0; i + 1 < dense.length; i++) segs.push([dense[i][0], dense[i][1], dense[i + 1][0], dense[i + 1][1], w, cls]);
    roadLines.push({ dense, w, cls });
    const col = cls >= 9 ? ROAD_COL.asphalt : cls >= 6 ? ROAD_COL.res : cls <= 2 ? ROAD_COL.foot : ROAD_COL.dirt;
    const base = RP.length / 3; let along = 0;
    for (let i = 0; i < dense.length; i++) {
      const a = dense[Math.max(0, i - 1)], b = dense[Math.min(dense.length - 1, i + 1)]; let tx = b[0] - a[0], tz = b[1] - a[1]; const L = Math.hypot(tx, tz) || 1; tx /= L; tz /= L;
      if (i > 0) along += Math.hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1]);
      for (const s of [-1, 1]) {
        const x = dense[i][0] - tz * w * 0.5 * s, z = dense[i][1] + tx * w * 0.5 * s;
        RP.push(x, Math.max(groundH(x, z), 0.35) + 0.1, z); RU.push(s, along); RC.push(col[0], col[1], col[2]); RK.push(cls);
      }
      if (i < dense.length - 1) { const q = base + i * 2; RI.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
    }
  }
  const f32 = (a) => new Float32Array(a);
  const cent = new Float32Array(bl.length * 2); bl.forEach((b, i) => { cent[i * 2] = b.cx; cent[i * 2 + 1] = b.cz; });
  return {
    b: { pos: f32(P), nor: f32(N), col: f32(C), inf: f32(I) }, r: { pos: f32(RP), uv: f32(RU), col: f32(RC), cls: f32(RK), idx: new Uint32Array(RI) }, nb: nB, nr: nR,
    props: makeProps(ox, oz, bl, segs, roadLines), cent, segs: new Float32Array(segs.flat()),
  };
}

// ───────────── Stage 3 props: instanced detail, returned as ready-made column-major matrices + colours ─────────────
let MK = null;
const mk = (x, z, ch) => { const i = Math.min(W - 1, Math.max(0, Math.floor((x + HALF) / RES))), j = Math.min(W - 1, Math.max(0, Math.floor((z + HALF) / RES))); return MK[(j * W + i) * 4 + ch]; };
const sdfW = (x, z) => ((mk(x, z, 0) - 128) / 127) * 200;
class Out { constructor() { this.m = []; this.c = []; }
  add(x, y, z, ry, sx, sy, sz, col) { const c = Math.cos(ry), s = Math.sin(ry); this.m.push(sx * c, 0, -sx * s, 0, 0, sy, 0, 0, sz * s, 0, sz * c, 0, x, y, z, 1); this.c.push(col[0], col[1], col[2]); }
  pack() { return { m: new Float32Array(this.m), c: new Float32Array(this.c), n: this.c.length / 3 }; } }
const GRID = 24;
function makeProps(ox, oz, bl, segs, roadLines) {
  const key = (i, j) => i * 100003 + j, bg = new Map(), rg = new Map();
  const addCells = (map, x0, z0, x1, z1, item) => { for (let i = Math.floor(x0 / GRID); i <= Math.floor(x1 / GRID); i++) for (let j = Math.floor(z0 / GRID); j <= Math.floor(z1 / GRID); j++) { const k = key(i, j); let a = map.get(k); if (!a) map.set(k, (a = [])); a.push(item); } };
  for (const b of bl) { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of b.pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); } b.box = [x0 - 1.5, z0 - 1.5, x1 + 1.5, z1 + 1.5]; addCells(bg, b.box[0], b.box[1], b.box[2], b.box[3], b); }
  for (const s of segs) addCells(rg, Math.min(s[0], s[2]) - 8, Math.min(s[1], s[3]) - 8, Math.max(s[0], s[2]) + 8, Math.max(s[1], s[3]) + 8, s);
  const pip = (x, z, pts) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const a = pts[i], b = pts[j]; if ((a[1] > z) !== (b[1] > z) && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
  const inBuilding = (x, z) => { for (const b of bg.get(key(Math.floor(x / GRID), Math.floor(z / GRID))) || []) if (x > b.box[0] && x < b.box[2] && z > b.box[1] && z < b.box[3] && pip(x, z, b.pts)) return true; return false; };
  const roadDist = (x, z) => { let best = 1e9; for (const s of rg.get(key(Math.floor(x / GRID), Math.floor(z / GRID))) || []) { const dx = s[2] - s[0], dz = s[3] - s[1], L = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - s[0]) * dx + (z - s[1]) * dz) / L)); best = Math.min(best, Math.hypot(x - (s[0] + dx * t), z - (s[1] + dz * t)) - s[4] / 2); } return best; };
  const o = { trunk: new Out(), palm: new Out(), ball: new Out(), mang: new Out(), lamp: new Out(), bulb: new Out(), tank: new Out(), cabin: new Out(), door: new Out(), balc: new Out() };
  const GREENS = [[0.06, 0.2, 0.05], [0.07, 0.24, 0.06], [0.09, 0.26, 0.05], [0.05, 0.17, 0.05], [0.1, 0.23, 0.06], [0.06, 0.19, 0.08]], BARK = [0.18, 0.12, 0.07];
  // trees from the baked canopy mask (+ mangrove mask)
  const C = 11;
  for (let gx = 0; gx < 1000; gx += C) for (let gz = 0; gz < 1000; gz += C) {
    const h1 = hash(ox + gx, oz + gz), h2 = hash(oz + gz * 1.7, ox + gx * 0.9), x = ox + gx + h1 * C, z = oz + gz + h2 * C;
    if (x < -HALF || x > HALF || z < -HALF || z > HALF) continue;
    const tree = mk(x, z, 1) / 255, mang = mk(x, z, 2) / 255, wat = mk(x, z, 3) / 255, sdf = sdfW(x, z);
    if (sdf < 2 || wat > 0.35) continue;
    const isMang = mang > 0.5 && tree < 0.55;
    const p = isMang ? mang * 0.85 : tree * 0.8; if (h1 * 1.7 % 1 > p) continue;
    if (inBuilding(x, z) || roadDist(x, z) < 1.6) continue;
    const y = groundH(x, z), s = 0.75 + h2 * 0.7, g = GREENS[Math.floor(h1 * 97) % GREENS.length];
    if (isMang) { o.mang.add(x, y + 0.8, z, h1 * 6.28, 2.2 * s, 1.5 * s, 2.2 * s, [g[0] * 0.8, g[1] * 1.1, g[2]]); continue; }
    if (y > 60) continue;
    const palm = y < 25 ? h2 < 0.6 : false, th = (palm ? 8 + h1 * 4 : 3 + h1 * 2.5) * s;
    o.trunk.add(x, y, z, h1 * 6.28, palm ? 1 : 1.3, th, palm ? 1 : 1.3, BARK);
    if (palm) o.palm.add(x, y + th, z, h2 * 6.28, 1.2 * s, 1.2 * s, 1.2 * s, [g[0] * 1.2, g[1] * 1.4, g[2]]); else o.ball.add(x, y + th + 1.4 * s, z, h2 * 6.28, 2.6 * s, 2.1 * s, 2.6 * s, g);
  }
  // street lamps every ~30 m on real roads (residential and up)
  for (const r of roadLines) {
    if (r.cls < 6 || r.w < 4) continue; let acc = 15 + hash(r.dense[0][0], r.dense[0][1]) * 15, side = 1;
    for (let i = 1; i < r.dense.length; i++) {
      const a = r.dense[i - 1], b = r.dense[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.01) continue; acc += L;
      if (acc >= 30) { acc = 0; side = -side; const tx = (b[0] - a[0]) / L, tz = (b[1] - a[1]) / L, off = r.w / 2 + 0.7, x = b[0] - tz * off * side, z = b[1] + tx * off * side;
        if (x < ox || x > ox + 1000 || z < oz || z > oz + 1000 || inBuilding(x, z) || sdfW(x, z) < 1) continue; const y = groundH(x, z); o.lamp.add(x, y, z, 0, 1, 1, 1, [0.16, 0.16, 0.17]); o.bulb.add(x, y + 5.1, z, 0, 1, 1, 1, [1, 0.9, 0.7]); }
    }
  }
  // building details: doors + balconies on the road-facing wall, rooftop tanks / stair cabins on flat roofs
  const TANK = [[0.04, 0.22, 0.6], [0.02, 0.02, 0.02], [0.8, 0.8, 0.78], [0.04, 0.22, 0.6]], DOOR = [[0.12, 0.07, 0.04], [0.05, 0.2, 0.08], [0.15, 0.1, 0.25], [0.35, 0.08, 0.06]];
  for (const b of bl) {
    const n = b.pts.length; let bestE = -1, bd = 1e9;
    for (let i = 0; i < n; i++) { const p = b.pts[i], q = b.pts[(i + 1) % n], L = Math.hypot(q[0] - p[0], q[1] - p[1]); if (L < 2.8) continue; const d = roadDist((p[0] + q[0]) / 2, (p[1] + q[1]) / 2); if (d < bd) { bd = d; bestE = i; } }
    if (bestE >= 0 && bd < 24) {
      const p = b.pts[bestE], q = b.pts[(bestE + 1) % n], dx = q[0] - p[0], dz = q[1] - p[1], L = Math.hypot(dx, dz), nx = b.A2 > 0 ? dz / L : -dz / L, nz = b.A2 > 0 ? -dx / L : dx / L, ry = Math.atan2(nx, nz), mx = (p[0] + q[0]) / 2, mz = (p[1] + q[1]) / 2;
      o.door.add(mx + nx * 0.06, b.base + 1.05, mz + nz * 0.06, ry, 1.0, 2.1, 0.14, DOOR[Math.floor(b.seed * 31) % 4]);
      if (b.floors >= 2 && L > 5 && b.seed < 0.75) for (let f = 1; f <= Math.min(b.floors - 1, 3); f++) o.balc.add(mx + nx * 0.55, b.base + f * 3.1 + 0.4, mz + nz * 0.55, ry, Math.min(L * 0.6, 6), 0.14, 1.1, [0.62, 0.6, 0.56]);
    }
    if (!b.pitched && b.area > 40 && b.floors <= 6 && b.pts.length <= 12) {
      const offs = [[0.25, 0.25], [-0.25, 0.25], [0.25, -0.25], [-0.25, -0.25]];
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of b.pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
      const place = (k) => { for (let t = 0; t < 4; t++) { const [fx, fz] = offs[(k + t) % 4], x = (x0 + x1) / 2 + fx * (x1 - x0), z = (z0 + z1) / 2 + fz * (z1 - z0); if (pip(x, z, b.pts)) return [x, z]; } return null; };
      if (b.seed < 0.62) { const pt = place(Math.floor(b.seed * 40)); if (pt) o.tank.add(pt[0], b.top + (b.area > 60 ? 0.45 : 0) + 0.55, pt[1], 0, 0.9 + b.seed * 0.3, 1, 0.9 + b.seed * 0.3, TANK[Math.floor(b.seed * 57) % 4]); }
      if (b.floors >= 2 && b.area > 90 && b.seed > 0.3) { const pt = place(Math.floor(b.seed * 70) + 2); if (pt) o.cabin.add(pt[0], b.top + 1.3, pt[1], 0, 2.3, 2.5, 2.3, [0.72, 0.7, 0.66]); }
    }
  }
  const r = {}; for (const k in o) r[k] = o[k].pack(); return r;
}

self.onmessage = (ev) => {
  const m = ev.data;
  if (m.type === 'init') { HF = m.hf; W = m.w; HALF = m.half; RES = m.res; MK = m.mk; SAT = m.sat || null; self.postMessage({ type: 'ready' }); return; }
  if (m.type === 'tile') {
    try {
      const out = build(m.buf, m.ox, m.oz);
      const tr = [out.b.pos.buffer, out.b.nor.buffer, out.b.col.buffer, out.b.inf.buffer, out.r.pos.buffer, out.r.uv.buffer, out.r.col.buffer, out.r.cls.buffer, out.r.idx.buffer, out.cent.buffer, out.segs.buffer];
      for (const k in out.props) tr.push(out.props[k].m.buffer, out.props[k].c.buffer);
      self.postMessage({ type: 'tile', id: m.id, ...out }, tr);
    } catch (e) { self.postMessage({ type: 'tile', id: m.id, error: String(e && e.message || e) }); }
  }
};
