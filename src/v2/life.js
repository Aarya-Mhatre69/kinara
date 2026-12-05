// Kinara life layer: ~260 villagers walking the real road graph between real places, named people living out a whole day,
// third-person follow camera, auto-wander mode, umbrellas in the rain, birds and a plane. (Animals + traffic live in fauna.js.)
import { buildGraph } from './graph.js';
import { compactMeshes } from './merge.js';
import { LINES, SCHED, ROLE_LABEL, NAMES, NAMED, EGGS, SECRETS, FRIENDS } from '../data.js';

export function initLife(ctx) {
  const { THREE, scene, camera, controls, groundH, sdfAt, man, bldCent, roadSegs, jetty, wetPt, townPt, sound, getHour, addView, toast, $, mk, GW, HALF, RES, wx, setImmersive, setCaption } = ctx;
  const lerp = (a, b, t) => a + (b - a) * t, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  let seed = 4242; const rng = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const R = (a, b) => a + rng() * (b - a), pick = (a) => a[Math.floor(rng() * a.length)];
  const dummy = new THREE.Object3D(), SPEED = 2.0; // villagers move ~2x real pace so a whole day's routine fits in a few minutes of viewing

  // ───────── road graph ─────────
  const t0 = performance.now(), gr = buildGraph(roadSegs);
  console.log('life graph', gr.nodes, 'nodes,', gr.mainNodes, 'main,', Math.round(performance.now() - t0), 'ms');
  const nodePos = (i) => ({ x: gr.xs[i], z: gr.zs[i] });
  const nodeNear = (x, z, r = 300) => gr.nearest(x, z, r);

  // ───────── neighbourhoods ─────────
  const grid = new Map(), K = (i, j) => i * 100003 + j, GC = 100;
  for (let i = 0; i < bldCent.length; i += 2) { const k = K(Math.floor(bldCent[i] / GC), Math.floor(bldCent[i + 1] / GC)); let a = grid.get(k); if (!a) grid.set(k, (a = [])); a.push(i); }
  const bNear = (x, z, r) => { const out = []; for (let i = Math.floor((x - r) / GC); i <= Math.floor((x + r) / GC); i++) for (let j = Math.floor((z - r) / GC); j <= Math.floor((z + r) / GC); j++) for (const q of grid.get(K(i, j)) || []) if ((bldCent[q] - x) ** 2 + (bldCent[q + 1] - z) ** 2 < r * r) out.push(q); return out; };
  const hubs = [];
  const densestAround = (avoid) => { let best = null, bs = -1; for (let i = 0; i < bldCent.length; i += 14) { const x = bldCent[i], z = bldCent[i + 1]; if (avoid.some((h) => Math.hypot(h.c.x - x, h.c.z - z) < 700)) continue; if (!nodeNear(x, z, 60)) continue; const s = bNear(x, z, 120).length; if (s > bs) { bs = s; best = { x, z, n: s }; } } return best; };
  if (jetty) {
    const cx = jetty.x - jetty.sx * 150, cz = jetty.z - jetty.sz * 150; let best = { x: cx, z: cz }, bs = -1;
    for (let i = 0; i < bldCent.length; i += 2) { const x = bldCent[i], z = bldCent[i + 1]; if (Math.hypot(x - cx, z - cz) > 450 || !nodeNear(x, z, 50)) continue; const s = bNear(x, z, 90).length; if (s > bs) { bs = s; best = { x, z }; } }
    hubs.push({ id: 0, name: 'Fishing hamlet', c: best, pois: {}, homes: [] });
  }
  hubs.push({ id: hubs.length, name: 'Uran town', c: { x: townPt.x, z: townPt.z }, pois: {}, homes: [] });
  const h3 = densestAround(hubs); if (h3) hubs.push({ id: hubs.length, name: 'Outer neighbourhood', c: { x: h3.x, z: h3.z }, pois: {}, homes: [] });
  const hubShift = jetty ? 0 : 1;

  // ───────── places: real names + positions from the data ─────────
  const KINDS = {
    temple: ['hindu_place_of_worship', 'buddhist_place_of_worship', 'christian_place_of_worship', 'place_of_worship'],
    chai: ['casual_eatery', 'restaurant', 'coffee_shop', 'bakery', 'fast_food_restaurant', 'food_stand'],
    market: ['shopping', 'food_and_beverage_store', 'grocery_store', 'fashion_and_apparel_store', 'convenience_store', 'supermarket'],
    school: ['education', 'preschool', 'school', 'elementary_school', 'college_university', 'high_school'],
  };
  const LABEL = { temple: 'Praying at', chai: 'Having chai near', market: 'Shopping near', school: 'At school:' };
  const CAP = { temple: 24, chai: 20, market: 28, school: 30, cricket: 24 };
  const places = man.pois.filter((p) => p.k).map((p) => ({ k: p.k, n: p.n, x: p.p[0], z: p.p[1] }));
  function mkPoi(hub, id, label, act, x, z, o = {}) {
    const nn = nodeNear(x, z, 250); if (!nn) return null; const np = nodePos(nn.id);
    return (hub.pois[id] = { id, hub: hub.id, label, act, c: [np.x, np.z], node: nn.id, cap: CAP[id] || 12, r0: 2.4, dr: 0.75, slots: [], ...o });
  }
  for (const hub of hubs) {
    for (const [id, kinds] of Object.entries(KINDS)) {
      const c = places.filter((p) => kinds.includes(p.k)).map((p) => ({ p, d: Math.hypot(p.x - hub.c.x, p.z - hub.c.z) })).filter((q) => q.d < 520).sort((a, b) => a.d - b.d)[0];
      if (c) mkPoi(hub, id, c.p.n || id, `${LABEL[id]} ${c.p.n || 'a local ' + id}`, c.p.x, c.p.z, id === 'market' ? { r0: 3.5 } : {});
      else if (id !== 'school') { const ns = nodeNear(hub.c.x + R(-120, 120), hub.c.z + R(-120, 120), 200); if (ns) { const np = nodePos(ns.id); mkPoi(hub, id, id, { temple: 'Praying at the local temple', chai: 'Having cutting chai', market: 'Shopping at the market' }[id], np.x, np.z); } }
    }
    let field = null; for (let k = 0; k < 3000 && !field; k++) { const rr = 110 + (k / 3000) * 340, x = hub.c.x + R(-rr, rr), z = hub.c.z + R(-rr, rr); /* search outward so the nearest open ground wins */ const i = clamp(Math.floor((x + HALF) / RES), 0, GW - 1), j = clamp(Math.floor((z + HALF) / RES), 0, GW - 1), m = mk.data.subarray((j * GW + i) * 4, (j * GW + i) * 4 + 4); if (sdfAt(x, z) > 20 && m[3] < 20 && m[1] < 80 && m[2] < 60 && bNear(x, z, 45).length === 0 && groundH(x, z) < 40) field = [x, z]; }
    if (field) mkPoi(hub, 'cricket', 'Gully cricket ground', 'Playing gully cricket', field[0], field[1], { cap: CAP.cricket });
    for (const q of bNear(hub.c.x, hub.c.z, 380)) { const nn = nodeNear(bldCent[q], bldCent[q + 1], 40); if (nn && nn.d < 40) hub.homes.push({ x: bldCent[q], z: bldCent[q + 1], node: nn.id }); }
  }
  if (hubs[0] && jetty) {
    const h0 = hubs[0], ns = nodeNear(jetty.x - jetty.sx * 30, jetty.z - jetty.sz * 30, 400);
    if (ns) {
      const base = { node: ns.id }, J = jetty;
      h0.pois.beach = { id: 'beach', hub: 0, label: 'the beach', act: 'Watching the sea', c: [J.x - J.sx * 6 + J.sz * 22, J.z - J.sz * 6 - J.sx * 22], r0: 2, dr: 1, slots: [], cap: 18, ...base };
      h0.pois.nets = { id: 'nets', hub: 0, label: 'the net-mending shore', act: 'Mending nets on the shore', c: [J.x - J.sx * 5 - J.sz * 22, J.z - J.sz * 5 + J.sx * 22], r0: 2, dr: 0.8, slots: [], pose: 'crouch', cap: 10, ...base };
      h0.pois.jetty = { id: 'jetty', hub: 0, label: 'the fishing jetty', act: 'Waiting at the jetty', c: [J.x, J.z], r0: 0, dr: 0, slots: [], jetty: true, cap: 18, ...base };
    }
  }

  // ───────── physical props at places ─────────
  const woodM = new THREE.MeshStandardMaterial({ color: 0x6b4a2b, roughness: 0.9 }), tarpB = new THREE.MeshStandardMaterial({ color: 0x2f6fb5, side: THREE.DoubleSide }), tarpR = new THREE.MeshStandardMaterial({ color: 0xc0392b, side: THREE.DoubleSide });
  const box = new THREE.BoxGeometry(1, 1, 1), cyl = new THREE.CylinderGeometry(1, 1, 1, 8);
  const mesh = (g, m, x, y, z, sx, sy, sz, p = scene) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.castShadow = true; o.receiveShadow = true; p.add(o); return o; };
  const pickables = [], found = new Set();
  const discover = (k) => { found.add(k); toast(EGGS[k]); };
  const propStart = scene.children.length; // everything added by the next loop is static street furniture
  for (const hub of hubs) {
    const ch = hub.pois.chai, mt = hub.pois.market, tp = hub.pois.temple;
    if (ch) { const [x, z] = ch.c, y = groundH(x, z); mesh(box, new THREE.MeshStandardMaterial({ color: 0xa8321f }), x + 1.2, y + 0.5, z + 1.2, 2.6, 1, 1.2); mesh(box, tarpR, x + 1.2, y + 2.4, z + 1.2, 3.4, 0.08, 2.6); for (const dx of [-1.5, 1.5]) for (const dz of [-1, 1]) mesh(cyl, woodM, x + 1.2 + dx, y + 1.2, z + 1.2 + dz, 0.05, 2.4, 0.05); }
    if (mt) { const [x, z] = mt.c, y = groundH(x, z); for (const dx of [-3.5, 3.5]) for (const dz of [-2, 2]) mesh(cyl, woodM, x + dx, y + 1.6, z + dz + 3, 0.09, 3.2, 0.09); mesh(box, tarpB, x, y + 3.3, z + 3, 8.5, 0.1, 5.2); for (let k = 0; k < 3; k++) mesh(box, new THREE.MeshStandardMaterial({ color: 0xccd3d6 }), x - 3 + k * 3, y + 0.45, z + 3.6, 2.2, 0.9, 1.1); }
    if (tp) { const [x, z] = tp.c, y = groundH(x, z); const bell = mesh(new THREE.SphereGeometry(0.45, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.62), new THREE.MeshStandardMaterial({ color: 0xd8a331, metalness: 0.7, roughness: 0.3 }), x - 2.6, y + 2.9, z + 2.6, 1, 1, 1); bell.rotation.x = Math.PI; for (const dx of [-0.8, 0.8]) mesh(cyl, woodM, x - 2.6 + dx, y + 1.5, z + 2.6, 0.06, 3, 0.06); mesh(box, woodM, x - 2.6, y + 3, z + 2.6, 1.8, 0.1, 0.1);
      mesh(box, new THREE.MeshBasicMaterial({ color: 0xff7a1a }), x + 3, y + 7, z + 3, 1.2, 0.7, 0.05); mesh(cyl, woodM, x + 3, y + 3.5, z + 3, 0.05, 7, 0.05);
      pickables.push({ get: () => new THREE.Vector3(x - 2.6, y + 2.8, z + 2.6), r: 2.4, onPick: () => { sound.bell(); discover('bell'); } }); }
  }
  compactMeshes(scene.children.slice(propStart), scene, 400);
  if (jetty) pickables.push({ get: () => new THREE.Vector3(jetty.x - jetty.sx * 7, groundH(jetty.x, jetty.z) + 2, jetty.z - jetty.sz * 7), r: 7, onPick: () => discover('bombil') });
  if (ctx.ferryObj) pickables.push({ get: () => ctx.ferryObj().position.clone().setY(5), r: 16, onPick: () => { sound.horn(); discover('ferry'); } });

  // ───────── people ─────────
  const skinTones = ['#8d5a3b', '#a8714a', '#c28a5e', '#74472e', '#b07a52'], shirtM = ['#2f5d8a', '#e9e4d8', '#6b7f4a', '#a8472f', '#4a4a52', '#c2a24a', '#3b6e8f'], shirtF = ['#c2185b', '#e65100', '#00897b', '#6a1b9a', '#f9a825', '#1565c0', '#ad1457'], tourCols = ['#ff5a5f', '#00a699', '#fc642d', '#7b61ff', '#ffd23f'], umbCols = ['#d94a4a', '#3f6fb5', '#2e9e6b', '#e0a030', '#7a4fb0', '#222222'];
  const FALLBACK = { jetty: ['beach', 'chai'], nets: ['beach', 'chai'], beach: ['chai', 'market'], school: ['market', 'chai'], cricket: ['chai', 'market'], market: ['chai'], chai: ['market'], temple: ['chai', 'market'] };
  const resolvePoi = (hub, key) => { if (key === 'home') return 'home'; if (hub.pois[key]) return key; for (const f of FALLBACK[key] || []) if (hub.pois[f]) return f; return 'home'; };
  const specs = [];
  NAMED.forEach((n) => specs.push({ ...n, hubI: clamp(n.hub - hubShift, 0, hubs.length - 1) }));
  const MIX = [
    { fisher: 22, kolin: 18, kid: 12, old: 6, tourist: 7, walker: 30 },
    { fisher: 9, kolin: 17, kid: 22, old: 10, tourist: 5, walker: 62 },
    { fisher: 7, kolin: 12, kid: 14, old: 8, tourist: 3, walker: 44 },
  ];
  hubs.forEach((h, hi) => { for (const [role, c] of Object.entries(MIX[Math.min(hi + hubShift, 2)])) for (let i = 0; i < c; i++) specs.push({ role, hubI: hi, g: role === 'kolin' ? 'f' : role === 'fisher' ? 'm' : rng() < 0.5 ? 'm' : 'f' }); });
  const agents = [];
  specs.forEach((s, i) => {
    const hub = hubs[s.hubI], kind = s.role === 'kid' ? 'k' : s.role === 'tourist' ? 't' : s.g || 'm';
    let plan = null, mainPoi = null;
    if (s.plan) { plan = s.plan.map(([h, p, label]) => [h, resolvePoi(hub, p), label]); mainPoi = (plan.find((e) => e[1] !== 'home') || [])[1]; }
    let home = null;
    if (hub.homes.length) { if (mainPoi && hub.pois[mainPoi]) { const c = hub.pois[mainPoi].c, near = hub.homes.slice().sort((a, b) => Math.hypot(a.x - c[0], a.z - c[1]) - Math.hypot(b.x - c[0], b.z - c[1])).slice(0, 8); home = pick(near); } else home = pick(hub.homes); }
    const fixed = s.fixed && hub.pois[s.fixed] ? s.fixed : null, f = s.g === 'f';
    const a = { id: i, hub, role: s.role, name: s.name || pick(NAMES[kind] || NAMES.m), named: !!s.name, bio: s.bio || '', plan, planIdx: -1, planT: 0, jit: R(-0.25, 0.25), fixed,
      scale: s.role === 'kid' ? 0.62 : s.role === 'old' || s.old ? 0.93 : R(0.95, 1.05), skin: pick(skinTones), home, pos: new THREE.Vector3(), yaw: R(0, 6.28), speed: (s.role === 'kid' ? 1.6 : s.role === 'old' ? 0.9 : R(1.1, 1.45)) * SPEED,
      route: null, ri: 0, state: 'inside', timer: R(0, 30), poi: null, slot: -1, phase: R(0, 6), nextSay: R(2, 12), say: null, vis: true, pose: '', act: '', face: null, node: home ? home.node : (Object.values(hub.pois)[0]?.node ?? 0), umb: pick(umbCols) };
    a.shirt = s.role === 'tourist' ? pick(tourCols) : f ? pick(shirtF) : pick(shirtM); a.legs = f ? a.shirt : s.role === 'tourist' ? '#2b3a55' : '#2b2b2b'; a.hair = s.role === 'old' || s.old ? '#e8e8e8' : '#141414'; a.flare = f ? 1.3 : 1;
    if (s.name === 'Guruji') { a.shirt = '#f2b134'; a.legs = '#f2f2f2'; } if (s.name === 'Ganesh') a.shirt = '#8a2f1f'; if (s.name === 'Dr. Patil') { a.shirt = '#e9e4d8'; a.legs = '#3a3a44'; } if (s.name === 'Sunita Madam') a.shirt = '#2e7d4f';
    agents.push(a);
  });
  const NA = agents.length, std = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85 });
  const mkI = (g, n) => { const m = new THREE.InstancedMesh(g, std(0xffffff), n); m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; scene.add(m); return m; };
  const torsoM = mkI(new THREE.CylinderGeometry(0.19, 0.24, 0.72, 8), NA), headM = mkI(new THREE.SphereGeometry(0.17, 10, 8), NA), hairM = mkI(new THREE.SphereGeometry(0.18, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), NA);
  const legM = mkI(new THREE.BoxGeometry(0.15, 0.8, 0.15).translate(0, -0.4, 0), NA * 2), armM = mkI(new THREE.BoxGeometry(0.1, 0.62, 0.1).translate(0, -0.31, 0), NA * 2);
  const umbM = mkI(new THREE.ConeGeometry(0.62, 0.3, 10).translate(0, 0.15, 0), NA); umbM.castShadow = false; umbM.material.side = THREE.DoubleSide;
  agents.forEach((a, i) => { torsoM.setColorAt(i, new THREE.Color(a.shirt)); headM.setColorAt(i, new THREE.Color(a.skin)); hairM.setColorAt(i, new THREE.Color(a.hair)); umbM.setColorAt(i, new THREE.Color(a.umb)); for (const k of [0, 1]) { legM.setColorAt(i * 2 + k, new THREE.Color(a.legs)); armM.setColorAt(i * 2 + k, new THREE.Color(a.skin)); } });
  for (const m of [torsoM, headM, hairM, legM, armM, umbM]) m.instanceColor.needsUpdate = true;

  const jetLen = 46, JETTY_TOP = 1.4;
  const onJetty = (x, z) => { if (!jetty) return false; const rx = x - jetty.x, rz = z - jetty.z, t = rx * jetty.sx + rz * jetty.sz, s = rx * -jetty.sz + rz * jetty.sx; return t > -4 && t < jetLen - 4 && Math.abs(s) < 2; };
  const gy = (x, z) => (onJetty(x, z) ? JETTY_TOP : Math.max(groundH(x, z), 0.05));
  let simT = 0;
  function slotPos(p, i) {
    if (p.jetty) { const t = 6 + 3.2 * Math.floor(i / 2), s = i % 2 ? 1.2 : -1.2; return [jetty.x + jetty.sx * t - jetty.sz * s, jetty.z + jetty.sz * t + jetty.sx * s]; }
    if (p.id === 'cricket') { if (i === 0) return [p.c[0], p.c[1] + 6]; if (i === 1) return [p.c[0], p.c[1] - 6]; const a = (i - 2) * 2.4 + 0.5, r = 9 + (i % 3) * 2; return [p.c[0] + Math.cos(a) * r, p.c[1] + Math.sin(a) * r * 0.8]; }
    const a = i * 2.39996, r = p.r0 + p.dr * Math.sqrt(i) + (i === 0 ? 0 : 0.6); return [p.c[0] + Math.cos(a) * r, p.c[1] + Math.sin(a) * r];
  }
  function facePos(p, i, pos) {
    if (p.jetty) return [pos[0] + (i % 2 ? jetty.sz : -jetty.sz) * 3, pos[1] + (i % 2 ? -jetty.sx : jetty.sx) * 3];
    if (p.id === 'cricket') return i === 0 ? [p.c[0], p.c[1] - 6] : i === 1 ? [p.c[0], p.c[1] + 6] : p.c;
    if (p.id === 'beach') return [pos[0] + jetty.sx * 100, pos[1] + jetty.sz * 100]; return p.c;
  }
  const freeSlot = (p, a) => { if (a.fixed === p.id && !p.slots[0]) return 0; for (let i = 1; i < p.cap; i++) if (!p.slots[i]) return i; return !p.slots[0] && a.fixed !== p.id ? -1 : -1; };
  const releaseSlot = (a) => { if (a.poi) { a.poi.slots[a.slot] = null; a.poi = null; a.slot = -1; } };
  function pickGoal(a) {
    const h = getHour();
    if (a.role === 'walker') return h >= 23 || h < 5 ? (a.home ? 'home' : null) : 'wander';
    if (wx.rain > 0.5 && a.home && rng() < 0.6) return 'home';
    let w;
    if (h >= 22.5 || h < 5) w = { home: 1 }; else { const p = h < 9 ? 0 : h < 16 ? 1 : h < 20 ? 2 : 3; w = SCHED[a.role]?.[p] || { home: 1 }; }
    const opts = Object.entries(w).filter(([k]) => (k === 'home' ? !!a.home : a.hub.pois[k] && freeSlot(a.hub.pois[k], a) >= 0));
    if (!opts.length) return a.home ? 'home' : null;
    let r = rng() * opts.reduce((s, [, v]) => s + v, 0); for (const [k, v] of opts) { r -= v; if (r <= 0) return k; } return opts[0][0];
  }
  const pathPts = (from, to, last) => { const p = gr.path(from, to); if (!p) return null; const pts = p.map((i) => ({ x: gr.xs[i], z: gr.zs[i] })); if (last) pts.push(last); return pts; };
  const homePt = (a) => { const n = nodePos(a.home.node); return { x: lerp(n.x, a.home.x, 0.6), z: lerp(n.z, a.home.z, 0.6) }; };
  function startGoal(a, goal, teleport, label) {
    if (!goal) { a.state = 'inside'; a.vis = false; a.timer = 20; return; }
    if (a.state === 'walk' && !teleport) { const nn = nodeNear(a.pos.x, a.pos.z, 80); if (nn) a.node = nn.id; }
    if (goal === 'wander') {
      const nn = nodeNear(a.pos.x + R(-240, 240), a.pos.z + R(-240, 240), 150); if (!nn) return; releaseSlot(a);
      const r = pathPts(a.node, nn.id); if (!r) return; a.route = r; a.ri = 0; a.state = 'walk'; a.goalHome = false; a.destNode = nn.id; a.act = pick(['Out for a walk', 'Running errands', 'Heading to the shops', 'Strolling through the lanes', 'On the way to a friend’s place']); a.face = [nn ? nodePos(nn.id).x + R(-6, 6) : 0, nodePos(nn.id).z + R(-6, 6)]; a.poi = null; return;
    }
    if (goal === 'home' && a.home) {
      releaseSlot(a); const hp = homePt(a);
      if (teleport) { a.state = 'inside'; a.timer = R(10, 90); a.vis = false; a.pos.set(hp.x, 0, hp.z); a.act = label || 'At home'; return; }
      const r = pathPts(a.node, a.home.node, hp); if (!r) { a.state = 'inside'; a.vis = false; a.timer = 30; return; }
      a.route = r; a.ri = 0; a.state = 'walk'; a.goalHome = true; a.act = label ? 'On the way home · ' + label : 'Heading home'; a.destNode = a.home.node; return;
    }
    const p = a.hub.pois[goal]; if (!p) return;
    if (a.poi === p && a.state === 'stay') { a.timer = R(25, 60); if (label) a.act = label; return; }
    const i = freeSlot(p, a); if (i < 0) return; releaseSlot(a); p.slots[i] = a; a.poi = p; a.slot = i; a.goalHome = false;
    const sp = slotPos(p, i); a.face = facePos(p, i, sp); a.pose = p.pose || ''; a.act = label || p.act;
    if (teleport) { a.pos.set(sp[0], gy(sp[0], sp[1]), sp[1]); a.state = 'stay'; a.timer = R(10, 60); a.vis = true; a.yaw = Math.atan2(a.face[0] - sp[0], a.face[1] - sp[1]); a.node = p.node; return; }
    const r = pathPts(a.node, p.node, { x: sp[0], z: sp[1] }); if (!r) { releaseSlot(a); return; }
    a.route = r; a.ri = 0; a.state = 'walk'; a.act = (label ? label + ' · ' : '') + 'heading to ' + p.label; a.destNode = p.node;
  }
  // named people live by a plan; everyone else follows weighted routines
  const planAt = (a, h) => { let k = 0; for (let i = 0; i < a.plan.length; i++) if (a.plan[i][0] <= h) k = i; return k; };
  const hourFor = (a) => (getHour() + a.jit + 24) % 24;
  agents.forEach((a) => {
    if (a.plan) { const k = planAt(a, hourFor(a)); a.planIdx = k; startGoal(a, a.plan[k][1], true, a.plan[k][2]); if (a.state === 'inside' && a.home) { const hp = homePt(a); a.pos.set(hp.x, 0, hp.z); } return; }
    if (a.role === 'walker') { // passers-by start out already on the lanes of their neighbourhood
      const n = nodeNear(a.hub.c.x + R(-250, 250), a.hub.c.z + R(-250, 250), 250); if (n) { const p = nodePos(n.id); a.node = n.id; a.pos.set(p.x, gy(p.x, p.z), p.z); }
      a.state = 'stay'; a.vis = true; a.timer = R(0.5, 6); a.face = [a.pos.x + R(-5, 5), a.pos.z + R(-5, 5)]; a.act = 'Out for a walk'; return;
    }
    const g = pickGoal(a); if (rng() < 0.9) startGoal(a, g, true); else startGoal(a, 'home', true);
    if (a.state === 'inside' && a.home) { const hp = homePt(a); a.pos.set(hp.x, 0, hp.z); }
  });
  const setSay = (a, key) => { const L = LINES[key]; if (!L) return; const [mr, en] = pick(L); a.say = { mr, en, until: simT + 5 }; a.lastSay = a.say; };
  function stepAgent(a, dt) {
    if (a.plan) {
      a.planT -= dt;
      if (a.planT <= 0) {
        a.planT = 0.5; const k = planAt(a, hourFor(a));
        if (k !== a.planIdx) {
          const e = a.plan[k]; let target = e[1];
          // if the place is full (or unreachable) keep retrying; after a few tries settle for a nearby alternative so nobody is stuck indoors all afternoon
          if (a.planFail >= 3 && target !== 'home') for (const f of FALLBACK[target] || []) if (a.hub.pois[f] && freeSlot(a.hub.pois[f], a) >= 0) { target = f; break; }
          if (target !== 'home' || a.home) {
            const wasInside = a.state === 'inside';
            if (wasInside) { const hp = homePt(a); a.pos.set(hp.x, gy(hp.x, hp.z), hp.z); a.vis = true; a.node = a.home ? a.home.node : a.node; }
            startGoal(a, target, false, e[2]);
            const poi = target === 'home' ? null : a.hub.pois[target], destNode = target === 'home' ? a.home?.node : poi?.node;
            const ok = a.state === 'walk' ? a.destNode === destNode && (target === 'home' ? a.goalHome : a.poi === poi) : (target === 'home' ? a.state === 'inside' : a.state === 'stay' && a.poi === poi);
            if (ok) { a.planIdx = k; a.planFail = 0; } else { a.planFail = (a.planFail || 0) + 1; a.planT = 2.5; }
            if (a.state === 'inside') a.vis = false; else if (!ok && wasInside) a.vis = false;
          } else a.planIdx = k;
        }
      }
    }
    if (a.state === 'inside') {
      if (a.plan) return;
      a.timer -= dt; if (a.timer <= 0) { const g = pickGoal(a); a.node = a.home ? a.home.node : a.node; if (!g || g === 'home') { a.timer = R(20, 60); return; } a.vis = true; const hp = homePt(a); a.pos.set(hp.x, gy(hp.x, hp.z), hp.z); startGoal(a, g, false); if (a.state === 'inside') a.vis = false; } return;
    }
    if (a.state === 'walk') {
      const t = a.route[a.ri], dx = t.x - a.pos.x, dz = t.z - a.pos.z, d = Math.hypot(dx, dz), step = a.speed * dt * (wx.rain > 0.4 ? 1.2 : 1);
      if (d <= step) { a.pos.x = t.x; a.pos.z = t.z; a.ri++; if (a.ri >= a.route.length) { a.node = a.destNode; if (a.goalHome) { a.state = 'inside'; a.vis = false; a.timer = R(20, 70); } else { a.state = 'stay'; a.timer = a.role === 'walker' ? R(1.5, 7) : R(15, 55); if (a.plan && a.plan[a.planIdx]) a.act = a.plan[a.planIdx][2]; else if (a.poi) a.act = a.poi.act; a.yaw = Math.atan2(a.face[0] - a.pos.x, a.face[1] - a.pos.z); } } }
      else { a.pos.x += (dx / d) * step; a.pos.z += (dz / d) * step; const ty = Math.atan2(dx, dz); let dy = ty - a.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); a.yaw += dy * Math.min(1, dt * 8); a.phase += dt * a.speed * 3.2; }
      a.pos.y = gy(a.pos.x, a.pos.z); if (simT > a.nextSay) { a.nextSay = simT + R(30, 70); if (rng() < (wx.rain > 0.4 ? 0.55 : 0.3)) setSay(a, wx.rain > 0.3 ? 'rain' : 'walk'); }
    } else if (a.state === 'stay') {
      a.timer -= dt; const dyaw = Math.atan2(a.face[0] - a.pos.x, a.face[1] - a.pos.z) - a.yaw; a.yaw += Math.atan2(Math.sin(dyaw), Math.cos(dyaw)) * Math.min(1, dt * 5);
      const p = a.poi, cnt = p ? p.slots.filter(Boolean).length : 0;
      if (p && simT > a.nextSay) { a.nextSay = simT + R(6, 16); if (cnt >= 2 && simT > (p.nextSay || 0)) { p.nextSay = simT + R(2.5, 5); const fr = (FRIENDS[a.name] || []).length; setSay(a, p.id); // a small conversation: the nearest neighbour turns to face the speaker and answers a moment later
          let mate = null, bd = 36; for (const o of p.slots) if (o && o !== a && o.state === 'stay') { const d = (o.pos.x - a.pos.x) ** 2 + (o.pos.z - a.pos.z) ** 2; if (d < bd) { bd = d; mate = o; } }
          if (mate && (FRIENDS[a.name] || []).includes(mate.name)) setSay(a, 'greet'); if (mate) { for (const [x, y] of [[a, mate], [mate, a]]) { x.face0 = x.face0 || x.face; x.face = [y.pos.x, y.pos.z]; x.chatUntil = simT + 10; } mate.replyAt = simT + R(1.8, 3.2); } } }
      if (a.replyAt && simT > a.replyAt) { a.replyAt = 0; if (p) { setSay(a, a.face0 && FRIENDS[a.name] && p.slots.some((o) => o && o !== a && FRIENDS[a.name].includes(o.name) && o.say && LINES.greet.some((g) => g[0] === o.say.mr)) ? 'greet' : p.id); a.nextSay = Math.max(a.nextSay, simT + 6); } }
      if (a.face0 && simT > a.chatUntil) { a.face = a.face0; a.face0 = null; }
      if (!a.plan && a.timer <= 0) { const g = pickGoal(a); startGoal(a, g, false); if (a.state === 'stay') a.timer = R(25, 60); }
    }
    if (a.say && simT > a.say.until) a.say = null;
  }
  function put(m, i, x, y, z, yaw, lx, ly, lz, rx, sx, sy, sz) { const c = Math.cos(yaw), s = Math.sin(yaw); dummy.position.set(x + lx * c + lz * s, y + ly, z - lx * s + lz * c); dummy.rotation.set(rx, yaw, 0, 'YXZ'); dummy.scale.set(sx, sy, sz); dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix); }
  function drawAgents() {
    const cp = camera.position, rainy = wx.rain > 0.3;
    agents.forEach((a, i) => {
      const far = a.vis && (a.pos.x - cp.x) ** 2 + (a.pos.z - cp.z) ** 2 > 900 * 900;
      if (!a.vis || far) { dummy.scale.setScalar(0); dummy.updateMatrix(); for (const m of [torsoM, headM, hairM, umbM]) m.setMatrixAt(i, dummy.matrix); for (const k of [0, 1]) { legM.setMatrixAt(i * 2 + k, dummy.matrix); armM.setMatrixAt(i * 2 + k, dummy.matrix); } return; }
      const s = a.scale, walking = a.state === 'walk', crouch = a.state === 'stay' && a.pose === 'crouch', drop = crouch ? 0.55 : 0, sw = walking ? Math.sin(a.phase) * 0.7 : 0, bob = walking ? Math.abs(Math.sin(a.phase)) * 0.03 * s : a.state === 'stay' ? Math.sin(simT * 1.5 + a.id) * 0.006 : 0, talk = a.say ? Math.sin(simT * 7 + a.id) * 0.5 : 0;
      const x = a.pos.x, y = a.pos.y + bob - drop * s, z = a.pos.z, yw = a.yaw, hip = 0.8 * s;
      for (const k of [0, 1]) { const sg = k ? 1 : -1; put(legM, i * 2 + k, x, y, z, yw, sg * 0.1 * s, hip, 0, crouch ? -1.4 : sw * sg, s, s, s); put(armM, i * 2 + k, x, y, z, yw, sg * 0.27 * s * a.flare, 1.45 * s, 0, walking ? -sw * sg * 0.8 : k ? talk : 0.05, s, s, s); }
      put(torsoM, i, x, y, z, yw, 0, 1.16 * s, 0, 0, s * a.flare, s, s * a.flare); put(headM, i, x, y, z, yw, 0, 1.62 * s, 0, 0, s, s, s); put(hairM, i, x, y, z, yw, 0, 1.635 * s, -0.01 * s, 0, s, s, s);
      if (rainy) put(umbM, i, x, y, z, yw, 0.2 * s, 1.92 * s, 0, 0, s * Math.min(1, wx.rain * 2), s, s * Math.min(1, wx.rain * 2)); else { dummy.scale.setScalar(0); dummy.updateMatrix(); umbM.setMatrixAt(i, dummy.matrix); }
    });
    for (const m of [torsoM, headM, hairM, legM, armM, umbM]) m.instanceMatrix.needsUpdate = true;
  }
  const ball = mesh(new THREE.SphereGeometry(0.11, 8, 6), std(0xc0392b), 0, -50, 0, 1, 1, 1);
  function stepBall() {
    ball.visible = false; for (const h of hubs) { const p = h.pois.cricket; if (!p) continue; const bw = p.slots[1], bt = p.slots[0]; if (!bw || !bt || bw.state !== 'stay' || bt.state !== 'stay') continue; ball.visible = true; const u = (simT % 3) / 3, w = Math.min(1, u * 1.6), y = groundH(p.c[0], p.c[1]); ball.position.set(p.c[0], y + 1 + Math.sin(w * Math.PI) * 0.6, p.c[1] - 6 + w * 12); if (u > 0.62) { const k = (u - 0.62) / 0.38; ball.position.set(p.c[0] + k * 18, y + 0.3 + Math.sin(k * Math.PI) * 6, p.c[1] + 6 + k * 14); } break; }
  }

  // ───────── birds (gulls, a flamingo V, standing flamingos) + a plane ─────────
  const wingG = new THREE.BufferGeometry(); wingG.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.3, 0, 0, -0.3, 1.4, 0, 0], 3)); wingG.setIndex([0, 1, 2]); wingG.computeVertexNormals();
  const NG = 24, NF = 15, wings = new THREE.InstancedMesh(wingG, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), (NG + NF) * 2), bodies = new THREE.InstancedMesh(new THREE.SphereGeometry(0.22, 6, 5).scale(1, 0.8, 2), new THREE.MeshBasicMaterial(), NG + NF);
  wings.frustumCulled = bodies.frustumCulled = false; scene.add(wings, bodies);
  const birds = []; const gc = jetty ? { x: jetty.x + jetty.sx * 20, z: jetty.z + jetty.sz * 20 } : { x: townPt.x, z: townPt.z };
  for (let i = 0; i < NG; i++) birds.push({ kind: 'gull', cx: gc.x + R(-80, 80), cz: gc.z + R(-80, 80), r: R(15, 60), a: R(0, 6.28), sp: R(0.15, 0.35) * (rng() < 0.5 ? -1 : 1), alt: R(10, 30), ph: R(0, 6) });
  for (let i = 0; i < NF; i++) birds.push({ kind: 'flam', i });
  const tc = new THREE.Color(); birds.forEach((b, i) => { tc.set(b.kind === 'gull' ? '#f4f4f4' : '#ff8fb0'); wings.setColorAt(i * 2, tc); wings.setColorAt(i * 2 + 1, tc); bodies.setColorAt(i, tc); });
  const _q = new THREE.Quaternion(), _qf = new THREE.Quaternion(), Yv = new THREE.Vector3(0, 1, 0), Zv = new THREE.Vector3(0, 0, 1), _s = new THREE.Vector3(), _p = new THREE.Vector3(), flamPos = new THREE.Vector3(), mtx = new THREE.Matrix4();
  const placeBird = (i, x, y, z, yaw, flap, sc) => { _q.setFromAxisAngle(Yv, yaw); _p.set(x, y, z); for (const side of [1, -1]) { _qf.setFromAxisAngle(Zv, flap * side); _s.set(side * sc, sc, sc); mtx.compose(_p, _q.clone().multiply(_qf), _s); wings.setMatrixAt(i * 2 + (side > 0 ? 0 : 1), mtx); } mtx.compose(_p, _q, _s.set(sc, sc, sc)); bodies.setMatrixAt(i, mtx); };
  const FA = new THREE.Vector3(wetPt.x, 80, wetPt.z), FB = new THREE.Vector3(wetPt.x - 5200, 55, wetPt.z + 1200);
  function updateBirds(t) {
    const h = getHour(), dayish = h > 5 && h < 19.8 && wx.rain < 0.6;
    birds.forEach((b, i) => {
      if (b.kind === 'gull') { b.a += b.sp * 0.016; const x = b.cx + Math.cos(b.a) * b.r, z = b.cz + Math.sin(b.a) * b.r, sg = Math.sign(b.sp); placeBird(i, x, groundH(x, z) + b.alt + Math.sin(t * 0.7 + b.ph) * 2, z, Math.atan2(-Math.sin(b.a) * sg, Math.cos(b.a) * sg), Math.sin(t * 7 + b.ph) * 0.6, dayish ? 1 : 0.0001); }
      else { const k = b.i, rank = Math.ceil(k / 2) * (k % 2 ? 1 : -1), u = (t / 160) % 1, dir = FB.clone().sub(FA), L = dir.length(); dir.normalize(); const lead = FA.clone().addScaledVector(dir, u * L), side = new THREE.Vector3(-dir.z, 0, dir.x); lead.addScaledVector(side, rank * 3.8).addScaledVector(dir, -Math.abs(rank) * 3.2); placeBird(i + NG, lead.x, lead.y + Math.sin(t * 2 + k) * 0.4, lead.z, Math.atan2(dir.x, dir.z), Math.sin(t * 3.4 + k * 0.4) * 0.5, dayish ? 2 : 0.0001); if (k === 0) flamPos.copy(lead); }
    });
    wings.instanceMatrix.needsUpdate = bodies.instanceMatrix.needsUpdate = true; wings.instanceColor.needsUpdate = bodies.instanceColor.needsUpdate = true;
  }
  pickables.push({ get: () => flamPos, r: 24, onPick: () => discover('flamingo') });
  const standFlam = [];
  { const bodyG = new THREE.SphereGeometry(0.45, 8, 6).scale(1, 0.8, 1.5), legG = new THREE.CylinderGeometry(0.03, 0.03, 1.1, 4).translate(0, 0.55, 0), neckG = new THREE.CylinderGeometry(0.05, 0.07, 0.9, 5).translate(0, 0.45, 0), pink = std(0xf08aa8);
    let n = 0; for (let k = 0; k < 6000 && n < 14; k++) { const x = wetPt.x + R(-500, 500), z = wetPt.z + R(-500, 500), i = clamp(Math.floor((x + HALF) / RES), 0, GW - 1), j = clamp(Math.floor((z + HALF) / RES), 0, GW - 1), m = mk.data.subarray((j * GW + i) * 4, (j * GW + i) * 4 + 4); if (m[2] < 120 || sdfAt(x, z) < 5) continue; n++;
      const g = new THREE.Group(); mesh(bodyG, pink, 0, 1.4, 0, 1, 1, 1, g); mesh(legG, pink, 0.1, 0.3, 0, 1, 1, 1, g); mesh(legG, pink, -0.1, 0.3, 0, 1, 1, 1, g); const neck = mesh(neckG, pink, 0, 1.6, 0.4, 1, 1, 1, g); neck.rotation.x = 0.4; mesh(new THREE.SphereGeometry(0.12, 6, 5), pink, 0, 2.4, 0.7, 1, 1, 1, g); g.position.set(x, groundH(x, z), z); g.rotation.y = R(0, 6.28); scene.add(g); standFlam.push({ neck, ph: R(0, 6) }); pickables.push({ get: () => g.position.clone().setY(g.position.y + 1.5), r: 2.4, onPick: () => discover('flamingo') }); } }
  const plane = new THREE.Group(); { const wm = std(0xf2f2f2); mesh(new THREE.CylinderGeometry(1.6, 1.6, 34, 10).rotateX(Math.PI / 2), wm, 0, 0, 0, 1, 1, 1, plane); mesh(box, wm, 0, -0.5, 1, 34, 0.3, 5, plane); mesh(box, wm, 0, 0.3, -15, 11, 0.25, 3, plane); mesh(box, std(0x1d5fa8), 0, 2.8, -15, 0.3, 5, 3.5, plane); plane.userData.blink = mesh(new THREE.SphereGeometry(0.6, 6, 5), new THREE.MeshBasicMaterial({ color: 0xff2222 }), 0, 1.8, 0, 1, 1, 1, plane); plane.scale.setScalar(2.4); scene.add(plane); pickables.push({ get: () => plane.position.clone(), r: 50, onPick: () => discover('plane') }); }

  // ───────── UI: speech bubbles, name tags, person card, picking ─────────
  const bubbleEls = [], tagEls = []; for (let i = 0; i < 8; i++) { const d = document.createElement('div'); d.className = 'bub'; d.style.display = 'none'; $('#bubbles').appendChild(d); bubbleEls.push(d); } for (let i = 0; i < 10; i++) { const d = document.createElement('div'); d.className = 'ntag'; d.style.display = 'none'; $('#ntags').appendChild(d); tagEls.push(d); }
  let bubblesOn = true, selected = null, chase = true, lastUser = 0, hiddenFor = 0, wanderOn = false, wanderT = 0; const _v = new THREE.Vector3();
  const project = (x, y, z, el) => { _v.set(x, y, z).project(camera); if (_v.z > 1 || _v.z < -1) return false; el.style.transform = `translate(${(_v.x * 0.5 + 0.5) * innerWidth}px,${(-_v.y * 0.5 + 0.5) * innerHeight}px) translate(-50%,-100%)`; return true; };
  function updateLabels() {
    const cp = camera.position, nearA = []; for (const a of agents) { if (!a.vis) continue; a._d = Math.hypot(a.pos.x - cp.x, a.pos.y - cp.y, a.pos.z - cp.z); if (a._d < 90) nearA.push(a); } nearA.sort((p, q) => p._d - q._d);
    const sp = bubblesOn ? nearA.filter((a) => a.say).slice(0, bubbleEls.length) : [];
    bubbleEls.forEach((el, i) => { const a = sp[i]; if (a && project(a.pos.x, a.pos.y + 2.1 * a.scale, a.pos.z, el)) { el.style.display = 'block'; if (el._t !== a.say) { el.innerHTML = `${a.say.mr}<small>${a.say.en}</small>`; el._t = a.say; } } else el.style.display = 'none'; });
    const nm = nearA.filter((a) => a.named && a._d < 110 && !sp.includes(a)).slice(0, tagEls.length);
    tagEls.forEach((el, i) => { const a = nm[i]; if (a && project(a.pos.x, a.pos.y + 1.95 * a.scale, a.pos.z, el)) { el.style.display = 'block'; el.textContent = a.name; } else el.style.display = 'none'; });
  }
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.62, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd58a, depthTest: false, transparent: true, opacity: 0.9 })); ring.renderOrder = 10; ring.visible = false; scene.add(ring);
  const fmt = (h) => { const hh = Math.floor(h % 24), mm = Math.round((h % 1) * 60 / 5) * 5; return `${String(mm === 60 ? (hh + 1) % 24 : hh).padStart(2, '0')}:${String(mm % 60).padStart(2, '0')}`; };
  function select(a) {
    if (a) shot = null; selected = a; hiddenFor = 0; $('#card').hidden = !a; ring.visible = !!a; if (!a) { if (!wanderOn) setImmersive?.(false); return; }
    a.cy = a.yaw;
    if (camera.position.distanceTo(controls.target) > 40 || camera.position.distanceTo(new THREE.Vector3(a.pos.x, a.pos.y, a.pos.z)) > 60) { controls.target.set(a.pos.x, a.pos.y + 1.2, a.pos.z); camera.position.set(a.pos.x + 9, a.pos.y + 6, a.pos.z + 9); if (!veilBusy) veilFlash(); }
    $('#cname').textContent = a.name; $('#crole').textContent = ROLE_LABEL[a.role] + ' · ' + a.hub.name; $('#cbio').textContent = (a.bio || (a.role === 'walker' ? 'Out and about on the lanes of Uran.' : 'Lives nearby. Follow along to see how their day goes.')) + (FRIENDS[a.name] ? '  Friends: ' + FRIENDS[a.name].join(', ') + '.' : '');
  }
  function renderCard() {
    const a = selected; if (!a) return;
    const h = getHour(); let now = a.vis ? a.act : (a.act || 'At home') + ' (indoors)', nxt = '';
    if (a.plan) { const k = planAt(a, hourFor(a)), e = a.plan[(k + 1) % a.plan.length]; nxt = `Next · <b>${e[2]}</b> at ${fmt(e[0])}`; }
    $('#cnow').innerHTML = `Now · <b>${now}</b>` + (nxt ? `<br><span style="opacity:.75">${nxt}</span>` : '');
    if (a.plan) { const dots = a.plan.map((e) => `<i style="left:${(e[0] / 24) * 100}%" title="${fmt(e[0])} ${e[2]}"></i>`).join(''); $('#cplan').innerHTML = `<div class="tl">${dots}<span class="cur" style="left:${(h / 24) * 100}%"></span></div><div class="tlh"><span>00</span><span>06</span><span>12</span><span>18</span><span>24</span></div>`; } else $('#cplan').innerHTML = '';
    const s = a.lastSay; $('#csay').innerHTML = s ? `“${s.mr}”<br><span style="font-size:12px;opacity:.7">${s.en}</span>` : '';
  }
  $('#cardx').onclick = () => { select(null); if (wanderOn) toggleWander(false); };
  const setChase = (v) => { chase = v; $('#bchase').classList.toggle('on', v); $('#bfree').classList.toggle('on', !v); }; $('#bchase').onclick = () => setChase(true); $('#bfree').onclick = () => setChase(false);
  controls.addEventListener('start', () => { lastUser = performance.now(); });
  const ray = new THREE.Raycaster(), mouse = new THREE.Vector2(); let down = null; const cv = $('#c');
  cv.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
  cv.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return; down = null; mouse.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(mouse, camera);
    let best = null, bd = Infinity; const test = (pt, r, cb) => { const d2 = ray.ray.distanceSqToPoint(pt), dist = ray.ray.origin.distanceTo(pt), rr = r * Math.min(2.5, Math.max(1, dist / 45)); if (d2 < rr * rr && dist < bd) { bd = dist; best = cb; } };
    for (const a of agents) if (a.vis) test(new THREE.Vector3(a.pos.x, a.pos.y + 0.9 * a.scale, a.pos.z), 0.7 * a.scale + 0.3, () => select(a)); for (const p of pickables) test(p.get(), p.r, p.onPick); if (best) best();
  });
  addEventListener('keydown', (e) => { if (e.key === 'Escape') { select(null); if (wanderOn) toggleWander(false); } });
  $('#tbub').onclick = (e) => { bubblesOn = !bubblesOn; e.target.classList.toggle('on', bubblesOn); };
  $('#sound').onclick = (e) => { const on = sound.toggle(); e.target.textContent = on ? 'On' : 'Off'; e.target.classList.toggle('on', on); };

  // auto-wander: the camera drifts from one named person to the next, watching their day
  // Cuts between people go through a soft fade (no teleporting camera, no tiles popping in on screen), and the new shot starts exactly behind the person.
  const veil = $('#veil'); let veilBusy = false;
  function veilFlash() { if (!veil) return; veil.style.transition = 'none'; veil.style.opacity = 1; void veil.offsetWidth; veil.style.transition = 'opacity 1s ease'; veil.style.opacity = 0; }
  function snapBehind(a) { controls.target.set(a.pos.x, a.pos.y + 1.25, a.pos.z); camera.position.set(a.pos.x - Math.sin(a.yaw) * 7.5, a.pos.y + 3.4, a.pos.z - Math.cos(a.yaw) * 7.5); }
  function setDensity(f) { agents.forEach((a, i) => { a.cull = !a.named && (i * 0.618034) % 1 >= f; if (a.cull) { a.vis = false; releaseSlot(a); a.state = 'inside'; a.timer = 99999; } else if (a.timer > 9e4) a.timer = R(2, 10); }); }
  function cineShot() { const list = ctx.shots?.() || []; if (!list.length) return false; const s = list[Math.floor(rng() * list.length)]; veilBusy = true; if (veil) { veil.style.transition = 'opacity .8s ease'; veil.style.opacity = 1; }
    setTimeout(() => { if (!wanderOn) { if (veil) veil.style.opacity = 0; veilBusy = false; return; } select(null); shot = { s, t: R(24, 38), ang: R(0, 6.28) }; const p = s.pos; controls.target.copy(p); camera.position.set(p.x + Math.cos(shot.ang) * 26, p.y + 9, p.z + Math.sin(shot.ang) * 26); setCaption?.(s.label); setTimeout(() => { if (veil) { veil.style.transition = 'opacity 1.2s ease'; veil.style.opacity = 0; } veilBusy = false; }, 300); }, 850); return true; }
  function nextWander() {
    if (veilBusy) return; if (rng() < 0.22 && cineShot()) return; const cands = agents.filter((a) => a.named && a.vis && a !== selected); if (!cands.length) return;
    const sc = cands.map((a) => ({ a, s: (a.state === 'walk' ? 2 : 1) + (a.say ? 2 : 0) + (a.poi ? a.poi.slots.filter(Boolean).length * 0.25 : 0) + rng() * 1.5 })); sc.sort((p, q) => q.s - p.s); const pick1 = sc[0].a;
    veilBusy = true; wanderT = R(55, 85); if (veil) { veil.style.transition = 'opacity .8s ease'; veil.style.opacity = 1; }
    setTimeout(() => { if (!wanderOn) { if (veil) veil.style.opacity = 0; veilBusy = false; return; } select(pick1); setChase(true); snapBehind(pick1); setCaption?.(`${pick1.name} · ${pick1.act}`); setTimeout(() => { if (veil) { veil.style.transition = 'opacity 1.2s ease'; veil.style.opacity = 0; } veilBusy = false; }, 300); }, 850);
  }
  function toggleWander(on) { wanderOn = on; $('#bwander').classList.toggle('on', on); setImmersive?.(on); if (on) nextWander(); else { setCaption?.(''); } }
  $('#bwander').onclick = () => toggleWander(!wanderOn);

  // ── quiet secrets: only people you stay with for a while will share them (never announced anywhere) ──
  const Yup = new THREE.Vector3(0, 1, 0), NS = 36, sparkPos = new Float32Array(NS * 3), sparkG = new THREE.BufferGeometry(); sparkG.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
  const sparks = new THREE.Points(sparkG, new THREE.PointsMaterial({ color: 0xffe0a0, size: 0.22, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })); sparks.frustumCulled = false; scene.add(sparks);
  let metaN = 0, shot = null, nextPrayer = 0, lastBell = -1, sparkT = 0, sparkA = null; const sparkSeed = Array.from({ length: NS }, () => [R(0, 6.28), R(0.4, 1.3), R(0, 1)]);
  function revealSecret(a, sec) { toast(sec.line); sound.motif?.(sec.motif || 0); sparkT = 7; sparkA = a; }
  function updateSparks(dt) {
    if (sparkT <= 0) { sparks.material.opacity = 0; return; } sparkT -= dt; sparks.material.opacity = Math.min(1, sparkT / 2, (7 - sparkT) * 2) * 0.9;
    const a = sparkA, t = 7 - sparkT; for (let i = 0; i < NS; i++) { const [ph, r, o] = sparkSeed[i], y = ((t * 0.35 + o) % 1) * 3.2; sparkPos[i * 3] = a.pos.x + Math.cos(ph + t * 0.6) * r; sparkPos[i * 3 + 1] = a.pos.y + 0.3 + y; sparkPos[i * 3 + 2] = a.pos.z + Math.sin(ph + t * 0.6) * r; } sparkG.attributes.position.needsUpdate = true;
  }
  // ── chatter: murmurs get louder around the person you follow and near crowds, quieter the higher you float ──
  function updateChatter() {
    if (selected && selected.vis && simT > nextPrayer && /puja|prayer|darshan|aarti/i.test(selected.act || '')) { nextPrayer = simT + 28; sound.bell(0.22); }
    if (!sound.chatter) return; const cp = camera.position, alt = cp.y - gy(cp.x, cp.z); let n = 0;
    for (const a of agents) if (a.vis && Math.abs(a.pos.x - cp.x) < 16 && Math.abs(a.pos.z - cp.z) < 16) n++;
    const lvl = (selected ? 0.4 + Math.min(0.5, n * 0.06) : Math.min(0.45, n * 0.035)) / (1 + Math.max(0, alt - 6) / 22); sound.chatter(lvl, selected && selected.vis && selected.state !== 'walk');
  }

  // quick views to where the life is
  const poiView = (name, p, d = 14) => p && addView(name, [p.c[0] + d, 5, p.c[1] + d], [p.c[0], 1.5, p.c[1]]);
  if (jetty) addView('Jetty life', [jetty.x + jetty.sx * 12 - jetty.sz * 12, 5, jetty.z + jetty.sz * 12 + jetty.sx * 12], [jetty.x + jetty.sx * 22, 1.5, jetty.z + jetty.sz * 22]);
  const hh = hubs[1] || hubs[0]; poiView('Market', hh.pois.market); poiView('Temple', hh.pois.temple, 18); poiView('Chai stop', hh.pois.chai, 10); if (hh.pois.cricket) poiView('Cricket', hh.pois.cricket, 22);

  // ───────── per-frame ─────────
  let cardT = 0, following = false, capT = 0, chT = 0;
  function update(dt) {
    simT += dt; agents.forEach((a) => { if (!a.cull) stepAgent(a, dt); }); stepBall(); drawAgents(); updateBirds(simT);
    standFlam.forEach((f) => { f.neck.rotation.x = 0.4 + Math.sin(simT * 0.4 + f.ph) * 0.35; });
    { const pu = (simT / 150) % 1; plane.position.set(lerp(3600, -3800, pu), lerp(420, 190, pu), lerp(-3800, 1800, pu)); plane.rotation.y = Math.atan2(-7400, 5600) + Math.PI * 0.5 + Math.PI; plane.userData.blink.visible = Math.sin(simT * 6) > 0; }
    following = !!selected;
    if (shot && !selected) { const p = shot.s.pos, userIdle = performance.now() - lastUser > 2500; shot.ang += dt * 0.09; shot.t -= dt; if (userIdle) { const des = new THREE.Vector3(p.x + Math.cos(shot.ang) * 26, p.y + 9, p.z + Math.sin(shot.ang) * 26), k = 1 - Math.exp(-dt * 1.2); camera.position.lerp(des, k); controls.target.lerp(new THREE.Vector3(p.x, p.y + 2, p.z), k); } if (shot.t <= 0 || !wanderOn) { shot = null; if (wanderOn) nextWander(); } }
    { const h = getHour(), key = Math.floor(h); if ([6, 12, 18].includes(key)) { if (lastBell !== key) { lastBell = key; let bd = 1e9; for (const hb of hubs) { const t = hb.pois.temple; if (t) bd = Math.min(bd, Math.hypot(t.c[0] - camera.position.x, t.c[1] - camera.position.z)); } const v = Math.max(0, 1 - bd / 500) * 0.45; if (v > 0.03) sound.bell(v); } } else lastBell = -1; }
    if (selected) {
      const a = selected;
      if (!a.vis) { hiddenFor += dt; if (wanderOn && hiddenFor > 4) nextWander(); }
      else {
        hiddenFor = 0; const tgt = new THREE.Vector3(a.pos.x, a.pos.y + 1.25, a.pos.z), userIdle = performance.now() - lastUser > 2500;
        if (chase && a.state === 'walk' && userIdle) { // third person: glide to a spot behind their shoulder. The heading is low-pass filtered (corners no longer whip the camera round) and camera + focus share one rate (no parallax wobble).
          a.cy = a.cy ?? a.yaw; const dyw = Math.atan2(Math.sin(a.yaw - a.cy), Math.cos(a.yaw - a.cy)); a.cy += dyw * (1 - Math.exp(-dt * 0.8));
          const des = new THREE.Vector3(a.pos.x - Math.sin(a.cy) * 6.5, a.pos.y + 3.0, a.pos.z - Math.cos(a.cy) * 6.5), k = 1 - Math.exp(-dt * 1.7); camera.position.lerp(des, k); controls.target.lerp(tgt, k);
        } else {
          const d = tgt.clone().sub(controls.target).multiplyScalar(1 - Math.exp(-dt * 4)); controls.target.add(d); camera.position.add(d); a.cy = a.yaw;
          if (wanderOn && userIdle) { const off = camera.position.clone().sub(controls.target); off.applyAxisAngle(Yup, dt * 0.07); camera.position.copy(controls.target).add(off); } // slow cinematic orbit while they stand and chat
        }
        ring.position.set(a.pos.x, a.pos.y + 0.05, a.pos.z); if (camera.position.distanceTo(controls.target) > 60) camera.position.copy(controls.target).add(camera.position.clone().sub(controls.target).setLength(14));
        a.followT = (a.followT || 0) + dt; const sec = SECRETS[a.name]; if (sec && !a.secretDone && a.followT > sec.t) { a.secretDone = true; revealSecret(a, sec); }
        if (a.followT > 25 && !a.counted) { a.counted = true; if (++metaN === 3) setTimeout(() => { toast('Three lives, three kinds of day. The village has noticed you watching with care.'); sound.motif?.(1); }, 2500); }
      }
      if (wanderOn) { wanderT -= dt; if (wanderT <= 0) nextWander(); capT -= dt; if (capT <= 0) { capT = 4; setCaption?.(`${a.name} · ${a.act}`); } }
    }
    updateSparks(dt); chT -= dt; if (chT <= 0) { chT = 0.25; updateChatter(); }
    updateLabels(); cardT -= dt; if (selected && cardT <= 0) { cardT = 0.4; renderCard(); }
  }
  const people = () => agents.filter((a) => a.named).map((a) => ({ a, name: a.name, role: ROLE_LABEL[a.role], act: a.vis ? a.act : (a.act || 'At home'), color: a.shirt, indoors: !a.vis }));
  const stats = () => ({ agents: NA, named: agents.filter((a) => a.named).length, walkers: agents.filter((a) => a.role === 'walker').length, hubs: hubs.map((h) => ({ name: h.name, homes: h.homes.length, pois: Object.keys(h.pois) })), graph: { nodes: gr.nodes, main: gr.mainNodes } });
  return { update, setDensity, select, agents, hubs, stats, pickables, gy, people, setChase, toggleWander, wanderOn: () => wanderOn, isFollowing: () => following, flamPos, gr, nodePos, nodeNear, rng, R, pick, discover, selected: () => selected };
}
