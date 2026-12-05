// Walking graph built from the road segments streamed out of the tile workers.
// segs: array of Float32Array, stride 6 = [ax, az, bx, bz, width, class]
export function buildGraph(segLists, { skipClasses = [12, 13, 2] } = {}) {
  const xs = [], zs = [], adj = [], map = new Map();
  const nid = (x, z) => { const k = Math.round(x * 2) + '_' + Math.round(z * 2); let i = map.get(k); if (i === undefined) { i = xs.length; map.set(k, i); xs.push(x); zs.push(z); adj.push([]); } return i; };
  for (const L of segLists) for (let i = 0; i < L.length; i += 6) {
    if (skipClasses.includes(L[i + 5])) continue;
    const a = nid(L[i], L[i + 1]), b = nid(L[i + 2], L[i + 3]); if (a === b) continue;
    const w = Math.hypot(xs[a] - xs[b], zs[a] - zs[b]); adj[a].push([b, w]); adj[b].push([a, w]);
  }
  // largest connected component only
  const n = xs.length, comp = new Int32Array(n).fill(-1); let best = -1, bestN = 0, c = 0;
  for (let s = 0; s < n; s++) {
    if (comp[s] >= 0) continue; let cnt = 0; const st = [s]; comp[s] = c;
    while (st.length) { const u = st.pop(); cnt++; for (const [v] of adj[u]) if (comp[v] < 0) { comp[v] = c; st.push(v); } }
    if (cnt > bestN) { bestN = cnt; best = c; } c++;
  }
  const inMain = (i) => comp[i] === best;
  const NC = 40, grid = new Map(), key = (i, j) => i * 100003 + j;
  for (let i = 0; i < n; i++) if (inMain(i)) { const k = key(Math.floor(xs[i] / NC), Math.floor(zs[i] / NC)); let a = grid.get(k); if (!a) grid.set(k, (a = [])); a.push(i); }
  function nearest(x, z, maxR = 300) {
    let bi = -1, bd = 1e12; const ci = Math.floor(x / NC), cj = Math.floor(z / NC);
    for (let r = 0; r * NC <= maxR + NC && (bi < 0 || r < 2); r++) for (let i = ci - r; i <= ci + r; i++) for (let j = cj - r; j <= cj + r; j++) {
      if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r) continue; const a = grid.get(key(i, j)); if (!a) continue;
      for (const q of a) { const d = (xs[q] - x) ** 2 + (zs[q] - z) ** 2; if (d < bd) { bd = d; bi = q; } }
    }
    return bi < 0 ? null : { id: bi, d: Math.sqrt(bd) };
  }
  function path(a, b) { // A* with a binary heap
    if (a === b) return [a];
    const g = new Map([[a, 0]]), from = new Map(), closed = new Set(), heap = [[0, a]];
    const h = (i) => Math.hypot(xs[i] - xs[b], zs[i] - zs[b]);
    const push = (it) => { heap.push(it); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    let guard = 0;
    while (heap.length && guard++ < 60000) {
      const [, u] = pop(); if (u === b) { const out = [u]; let c2 = u; while (from.has(c2)) { c2 = from.get(c2); out.push(c2); } return out.reverse(); }
      if (closed.has(u)) continue; closed.add(u);
      for (const [v, w] of adj[u]) { const ng = g.get(u) + w; if (ng < (g.has(v) ? g.get(v) : Infinity)) { g.set(v, ng); from.set(v, u); push([ng + h(v), v]); } }
    }
    return null;
  }
  return { xs, zs, adj, inMain, nearest, path, nodes: n, mainNodes: bestN };
}
