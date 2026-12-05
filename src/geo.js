// Real-data world: land mask / signed distance, DEM, rasters, spatial indexes and road graph.
// Built from data/uran.json (see tools/bake.py). Axes: x east, z south, y up. Units: metres.
import { clamp, lerp, smooth } from './world.js';

export const HALF = 1800, CELL = 7.5;
export const N = Math.round((2 * HALF) / CELL) + 1;
const idx = (i, j) => j * N + i;

function rasterPoly(poly, out, value, cell = CELL, half = HALF, n = N) {
  // even-odd scanline fill into Uint8/Float32 grid
  let zmin = Infinity, zmax = -Infinity;
  for (const p of poly) { zmin = Math.min(zmin, p[1]); zmax = Math.max(zmax, p[1]); }
  const j0 = Math.max(0, Math.ceil((zmin + half) / cell)), j1 = Math.min(n - 1, Math.floor((zmax + half) / cell));
  for (let j = j0; j <= j1; j++) {
    const z = j * cell - half, xs = [];
    for (let k = 0, m = poly.length; k < m; k++) {
      const a = poly[k], b = poly[(k + 1) % m];
      if ((a[1] <= z && b[1] > z) || (b[1] <= z && a[1] > z)) xs.push(a[0] + ((z - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const i0 = Math.max(0, Math.ceil((xs[k] + half) / cell)), i1 = Math.min(n - 1, Math.floor((xs[k + 1] + half) / cell));
      for (let i = i0; i <= i1; i++) out[j * n + i] = value;
    }
  }
}

function distanceTransform(mask, target) {
  // distance (m) from every cell to the nearest cell where mask===target (chamfer 3-4)
  const d = new Float32Array(N * N), INF = 1e9, a = CELL, b = CELL * Math.SQRT2;
  for (let k = 0; k < d.length; k++) d[k] = mask[k] === target ? 0 : INF;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    let v = d[idx(i, j)];
    if (i > 0) v = Math.min(v, d[idx(i - 1, j)] + a);
    if (j > 0) { v = Math.min(v, d[idx(i, j - 1)] + a); if (i > 0) v = Math.min(v, d[idx(i - 1, j - 1)] + b); if (i < N - 1) v = Math.min(v, d[idx(i + 1, j - 1)] + b); }
    d[idx(i, j)] = v;
  }
  for (let j = N - 1; j >= 0; j--) for (let i = N - 1; i >= 0; i--) {
    let v = d[idx(i, j)];
    if (i < N - 1) v = Math.min(v, d[idx(i + 1, j)] + a);
    if (j < N - 1) { v = Math.min(v, d[idx(i, j + 1)] + a); if (i < N - 1) v = Math.min(v, d[idx(i + 1, j + 1)] + b); if (i > 0) v = Math.min(v, d[idx(i - 1, j + 1)] + b); }
    d[idx(i, j)] = v;
  }
  return d;
}

export async function loadGeo(url) {
  const D = await (await fetch(url)).json();
  const G = { D };

  // masks
  const land = new Uint8Array(N * N), wat = new Float32Array(N * N), wet = new Float32Array(N * N), use = new Uint8Array(N * N);
  rasterPoly(D.land, land, 1);
  for (const w of D.water) rasterPoly(w.p, wat, 1);
  for (const w of D.wetland) rasterPoly(w.p, wet, 1);
  const USE = { residential: 1, industrial: 2, grass: 3, farmland: 3, greenfield: 3, military: 4, landfill: 5, construction: 6, garages: 1 };
  for (const u of D.landuse) rasterPoly(u.p, use, USE[u.k] || 0);
  // blur water/wet a little for soft banks
  const blur = (g) => { const o = new Float32Array(g.length); for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) { let s = 0; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) s += g[idx(i + di, j + dj)]; o[idx(i, j)] = s / 9; } return o; };
  G.water = blur(wat); G.wet = blur(wet); G.use = use; G.land = land;
  const dIn = distanceTransform(land, 0), dOut = distanceTransform(land, 1);
  G.sdf = new Float32Array(N * N);
  for (let k = 0; k < G.sdf.length; k++) G.sdf[k] = land[k] ? dIn[k] : -dOut[k];

  const gx = (x) => clamp((x + HALF) / CELL, 0, N - 1.001), gz = (z) => clamp((z + HALF) / CELL, 0, N - 1.001);
  const bil = (g, x, z) => {
    const fx = gx(x), fz = gz(z), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    return lerp(lerp(g[idx(i, j)], g[idx(i + 1, j)], u), lerp(g[idx(i, j + 1)], g[idx(i + 1, j + 1)], u), v);
  };
  G.sdfAt = (x, z) => bil(G.sdf, x, z);
  G.waterAt = (x, z) => bil(G.water, x, z);
  G.wetAt = (x, z) => bil(G.wet, x, z);
  G.useAt = (x, z) => use[idx(Math.round(gx(x)), Math.round(gz(z)))];

  const dem = D.dem, demAt = (x, z) => {
    const fx = clamp((x + dem.half) / dem.step, 0, dem.n - 1.001), fz = clamp((z + dem.half) / dem.step, 0, dem.n - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, e = dem.z, n = dem.n;
    return lerp(lerp(e[j * n + i], e[j * n + i + 1], u), lerp(e[(j + 1) * n + i], e[(j + 1) * n + i + 1], u), v);
  };
  G.heightAt = (x, z) => {
    const d = G.sdfAt(x, z);
    if (d < 0) return -0.4 - 8 * smooth(0, 120, -d) - 14 * smooth(150, 700, -d);
    let h = lerp(0, Math.max(demAt(x, z) * 0.9, 1.0), smooth(0, 40, d));
    h = lerp(h, -1.4, G.waterAt(x, z));
    h = lerp(h, 0.12, G.wetAt(x, z) * 0.85 * (1 - G.waterAt(x, z)));
    return h;
  };

  // building occupancy at 4 m
  const OC = 4, ON = Math.round((2 * HALF) / OC) + 1, occ = new Uint8Array(ON * ON);
  for (const b of D.buildings) rasterPoly(b.p, occ, 1, OC, HALF, ON);
  G.occupied = (x, z) => { const i = Math.round((x + HALF) / OC), j = Math.round((z + HALF) / OC); return i < 0 || j < 0 || i >= ON || j >= ON ? 0 : occ[j * ON + i]; };

  // road distance index (30 m cells)
  const RC = 30, rgrid = new Map(), key = (i, j) => i * 100003 + j;
  D.roads.forEach((r, ri) => {
    for (let k = 0; k + 1 < r.p.length; k++) {
      const a = r.p[k], b = r.p[k + 1], steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / RC) + 1;
      for (let s = 0; s <= steps; s++) {
        const x = lerp(a[0], b[0], s / steps), z = lerp(a[1], b[1], s / steps), kk = key(Math.floor(x / RC), Math.floor(z / RC));
        let arr = rgrid.get(kk); if (!arr) rgrid.set(kk, (arr = [])); arr.push(a[0], a[1], b[0], b[1], r.w);
      }
    }
  });
  G.roadDist = (x, z) => {
    let best = 1e9; const ci = Math.floor(x / RC), cj = Math.floor(z / RC);
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) {
      const arr = rgrid.get(key(i, j)); if (!arr) continue;
      for (let k = 0; k < arr.length; k += 5) {
        const ax = arr[k], az = arr[k + 1], bx = arr[k + 2], bz = arr[k + 3], dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz || 1;
        const t = clamp(((x - ax) * dx + (z - az) * dz) / L, 0, 1), d = Math.hypot(x - (ax + dx * t), z - (az + dz * t)) - arr[k + 4] / 2;
        if (d < best) best = d;
      }
    }
    return best;
  };

  buildGraph(G);
  return G;
}

// ───────────── road graph ─────────────
function buildGraph(G) {
  const nodes = [], adj = [], map = new Map();
  const nid = (p) => {
    const k = Math.round(p[0] * 2) + ',' + Math.round(p[1] * 2);
    let i = map.get(k); if (i === undefined) { i = nodes.length; map.set(k, i); nodes.push({ x: p[0], z: p[1] }); adj.push([]); } return i;
  };
  for (const r of G.D.roads) {
    if (r.t === 'steps') continue;
    for (let k = 0; k + 1 < r.p.length; k++) {
      const a = nid(r.p[k]), b = nid(r.p[k + 1]); if (a === b) continue;
      const w = Math.hypot(nodes[a].x - nodes[b].x, nodes[a].z - nodes[b].z); adj[a].push([b, w]); adj[b].push([a, w]);
    }
  }
  // largest connected component
  const comp = new Int32Array(nodes.length).fill(-1); let best = -1, bestN = 0, c = 0;
  for (let s = 0; s < nodes.length; s++) {
    if (comp[s] >= 0) continue; let n = 0; const st = [s]; comp[s] = c;
    while (st.length) { const u = st.pop(); n++; for (const [v] of adj[u]) if (comp[v] < 0) { comp[v] = c; st.push(v); } }
    if (n > bestN) { bestN = n; best = c; } c++;
  }
  const inMain = (i) => comp[i] === best;
  // spatial hash for nearest node
  const NC = 40, hash = new Map(), k2 = (i, j) => i * 100003 + j;
  nodes.forEach((p, i) => { if (!inMain(i)) return; const kk = k2(Math.floor(p.x / NC), Math.floor(p.z / NC)); let a = hash.get(kk); if (!a) hash.set(kk, (a = [])); a.push(i); });
  G.graph = {
    nodes, adj, inMain,
    nearest(x, z, maxR = 400) {
      let bi = -1, bd = 1e12; const ci = Math.floor(x / NC), cj = Math.floor(z / NC);
      for (let r = 0; r * NC <= maxR && bi < 0; r++) {
        for (let i = ci - r; i <= ci + r; i++) for (let j = cj - r; j <= cj + r; j++) {
          if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r) continue;
          const a = hash.get(k2(i, j)); if (!a) continue;
          for (const n of a) { const d = (nodes[n].x - x) ** 2 + (nodes[n].z - z) ** 2; if (d < bd) { bd = d; bi = n; } }
        }
      }
      return bi < 0 ? null : { id: bi, d: Math.sqrt(bd) };
    },
    path(a, b) { // A*
      if (a === b) return [a];
      const g = new Map([[a, 0]]), from = new Map(), open = [[0, a]], closed = new Set();
      const h = (i) => Math.hypot(nodes[i].x - nodes[b].x, nodes[i].z - nodes[b].z);
      while (open.length) {
        let bi = 0; for (let i = 1; i < open.length; i++) if (open[i][0] < open[bi][0]) bi = i;
        const [, u] = open.splice(bi, 1)[0];
        if (u === b) { const out = [u]; let c2 = u; while (from.has(c2)) { c2 = from.get(c2); out.push(c2); } return out.reverse(); }
        if (closed.has(u)) continue; closed.add(u);
        for (const [v, w] of adj[u]) {
          const ng = g.get(u) + w; if (ng < (g.has(v) ? g.get(v) : Infinity)) { g.set(v, ng); from.set(v, u); open.push([ng + h(v), v]); }
        }
      }
      return null;
    },
  };
}
