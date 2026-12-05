// Kinara fauna + traffic: stray dogs, cows in the lanes, goat herds, hens, cats, crows, and auto-rickshaws / bikes / buses / trucks
// driving the real road network (on the left, with headlights at night).
import { buildGraph } from './graph.js';

import { compactMeshes } from './merge.js';
export function initFauna(ctx) {
  const { THREE, scene, camera, groundH, life, roadSegs, sound, wx, getHour } = ctx;
  const { gr, nodePos, nodeNear, hubs, rng, R, pick, discover, gy } = life;
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t;
  const mats = new Map(), std = (c) => { let m = mats.get(c); if (!m) mats.set(c, (m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.85 }))); return m; };
  const box = new THREE.BoxGeometry(1, 1, 1), legG = new THREE.BoxGeometry(1, 1, 1).translate(0, -0.5, 0), cylG = new THREE.CylinderGeometry(1, 1, 1, 12);
  const mesh = (g, m, x, y, z, sx, sy, sz, parent) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.castShadow = true; parent.add(o); return o; };
  const pickables = life.pickables, camP = camera.position;

  // ───────── four-legged animals (face +Z) ─────────
  const SPEC = {
    dog: { len: 0.85, h: 0.34, w: 0.3, legH: 0.34, legW: 0.08, head: [0.22, 0.24, 0.3], cols: ['#a68b5b', '#3b3029', '#d9cbb0', '#7a5c3e', '#c9a46a'], speed: 1.7, tail: true },
    cat: { len: 0.46, h: 0.2, w: 0.16, legH: 0.16, legW: 0.05, head: [0.14, 0.14, 0.16], cols: ['#2b2b2b', '#c9b79a', '#8a6a4a', '#e8e2d4'], speed: 1.2, tail: true },
    cow: { len: 1.9, h: 0.85, w: 0.7, legH: 0.85, legW: 0.15, head: [0.38, 0.42, 0.62], cols: ['#e8e2d4', '#8a6a4a', '#2b2926', '#c9b79a'], speed: 0.65, horns: true, tail: true },
    goat: { len: 0.8, h: 0.4, w: 0.28, legH: 0.45, legW: 0.07, head: [0.17, 0.2, 0.3], cols: ['#e8e2d4', '#6e5a46', '#2b2926', '#b8a48a'], speed: 1.0, tail: true },
    hen: { len: 0.34, h: 0.24, w: 0.2, legH: 0.16, legW: 0.03, head: [0.1, 0.14, 0.12], cols: ['#b5532f', '#e9e2d0', '#6a4a30', '#2b2926'], speed: 0.5, comb: true },
  };
  function makeAnimal(kind, scale = 1) {
    const s = SPEC[kind], col = pick(s.cols), g = new THREE.Group(), legs = [];
    const body = mesh(box, std(col), 0, s.legH + s.h / 2, 0, s.w, s.h, s.len, g);
    const head = mesh(box, std(s.comb ? '#e9e2d0' : col), 0, s.legH + s.h * 0.85, s.len / 2 + s.head[2] * 0.25, s.head[0], s.head[1], s.head[2], g);
    if (s.horns) for (const sd of [-1, 1]) mesh(box, std('#e9e2d0'), sd * 0.16, s.legH + s.h * 1.15, s.len / 2 + 0.28, 0.05, 0.05, 0.3, g);
    if (s.comb) mesh(box, std('#c0392b'), 0, s.legH + s.h * 1.25, s.len / 2 + 0.05, 0.03, 0.06, 0.1, g);
    const tail = s.tail ? mesh(box, std(col), 0, s.legH + s.h * 0.95, -s.len / 2 - 0.08, 0.05, 0.05, s.len * 0.25, g) : null; if (tail) tail.rotation.x = -0.5;
    for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { const l = mesh(legG, std(col), sx * s.w * 0.33, s.legH, sz * s.len * 0.33, s.legW, s.legH, s.legW, g); legs.push(l); }
    // rigid parts (body, head, horns) become one mesh; legs and tail stay separate so they can move (hens keep their pecking head too)
    compactMeshes(g.children.filter((c) => !legs.includes(c) && c !== tail && !(kind === 'hen' && c === head)), g);
    g.scale.setScalar(scale); scene.add(g);
    return { g, legs, head, tail, body, spec: s, kind, phase: R(0, 6), state: 'idle', timer: R(1, 10), pos: new THREE.Vector3(), yaw: R(0, 6.28), speed: s.speed * scale ** 0.3, route: null, ri: 0, lying: false, node: 0 };
  }
  const animals = [], hubAnchor = () => { const h = pick(hubs); const hm = pick(h.homes.length ? h.homes : [{ node: h.pois.chai?.node ?? 0 }]); return nodePos(hm.node); };
  function place(an, x, z) { an.pos.set(x, gy(x, z), z); an.g.position.copy(an.pos); }
  function addAnimal(kind, scale, anchor, rad) { const an = makeAnimal(kind, scale); an.anchor = anchor; an.rad = rad; const nn = nodeNear(anchor.x + R(-rad, rad), anchor.z + R(-rad, rad), rad + 60); if (nn) { an.node = nn.id; const p = nodePos(nn.id); place(an, p.x + R(-2, 2), p.z + R(-2, 2)); } animals.push(an); return an; }
  const dogs = [];
  for (let i = 0; i < 9; i++) { const d = addAnimal('dog', R(0.9, 1.15), hubAnchor(), 260); dogs.push(d); pickables.push({ get: () => d.pos.clone().setY(d.pos.y + 0.5), r: 1.5, onPick: () => { sound.woof(); discover('dog'); } }); }
  for (let i = 0; i < 6; i++) addAnimal('cat', 1, hubAnchor(), 40);
  for (let i = 0; i < 8; i++) addAnimal('cow', R(0.95, 1.1), hubAnchor(), 150);
  const herds = [];
  for (let h = 0; h < 3; h++) { const anchor = hubAnchor(), lead = addAnimal('goat', 1, anchor, 200); lead.herd = true; const fol = []; for (let k = 0; k < 4; k++) { const f = makeAnimal('goat', R(0.7, 0.95)); f.follow = lead; f.off = [R(-1.8, 1.8), -R(0.8, 3.2)]; f.pos.copy(lead.pos); animals.push(f); fol.push(f); } herds.push({ lead, fol }); }
  for (let i = 0; i < 16; i++) addAnimal('hen', 1, hubAnchor(), 10);

  function newDest(an) {
    const nn = nodeNear(an.anchor.x + R(-an.rad, an.rad), an.anchor.z + R(-an.rad, an.rad), an.rad + 60); if (!nn || nn.id === an.node) { an.timer = R(3, 12); return; }
    const p = gr.path(an.node, nn.id); if (!p) { an.timer = R(3, 12); return; }
    an.route = p.map(nodePos); an.ri = 0; an.state = 'walk'; an.dest = nn.id; an.lying = false;
  }
  function stepAnimal(an, dt, night, rainy, t) {
    const k = an.kind, s = an.spec;
    if (an.follow) { // goat follower trails the leader
      const L = an.follow, c = Math.cos(L.yaw), sn = Math.sin(L.yaw), tx = L.pos.x + an.off[0] * c + an.off[1] * sn, tz = L.pos.z - an.off[0] * sn + an.off[1] * c, dx = tx - an.pos.x, dz = tz - an.pos.z, d = Math.hypot(dx, dz);
      if (d > 0.15) { const v = Math.min(d * 2.2, 1.6) * dt; an.pos.x += (dx / d) * v; an.pos.z += (dz / d) * v; an.yaw = Math.atan2(dx, dz); an.phase += dt * 7; an.moving = true; } else an.moving = false; an.pos.y = gy(an.pos.x, an.pos.z); return;
    }
    if (k === 'hen') { // pecks around a spot, roosts at night / hides from heavy rain
      an.sheltered = night || rainy; if (an.sheltered) return; an.timer -= dt;
      if (an.state === 'idle') { an.moving = false; an.head.rotation.x = Math.sin(t * 9 + an.phase) * 0.5; if (an.timer <= 0) { an.tx = an.pos.x + R(-4, 4); an.tz = an.pos.z + R(-4, 4); an.state = 'walk'; } }
      else { const dx = an.tx - an.pos.x, dz = an.tz - an.pos.z, d = Math.hypot(dx, dz); if (d < 0.2) { an.state = 'idle'; an.timer = R(2, 9); } else { an.pos.x += dx / d * s.speed * dt; an.pos.z += dz / d * s.speed * dt; an.yaw = Math.atan2(dx, dz); an.phase += dt * 14; an.moving = true; an.head.rotation.x = 0; } }
      an.pos.y = gy(an.pos.x, an.pos.z); return;
    }
    if (k === 'cat') { an.sheltered = rainy; if (rainy) return; }
    an.timer -= dt;
    if (an.state === 'idle' || an.state === 'lie') {
      an.moving = false; if (an.state === 'lie') an.lying = true;
      if (an.timer <= 0) { an.lying = false; const sleepy = (k === 'cow' || k === 'goat' || k === 'dog') && night; if (sleepy && rng() < 0.7) { an.timer = R(40, 120); an.state = k === 'cow' || k === 'dog' ? 'lie' : 'idle'; } else if (rng() < (k === 'cat' && night ? 0.9 : 0.8)) newDest(an); else { an.timer = R(4, 18); if ((k === 'cow' || k === 'dog') && rng() < 0.35) an.state = 'lie'; else an.state = 'idle'; } }
    } else if (an.state === 'walk') {
      const t2 = an.route[an.ri], dx = t2.x - an.pos.x, dz = t2.z - an.pos.z, d = Math.hypot(dx, dz), step = an.speed * dt * (k === 'dog' && rng() < 0.002 ? 3 : 1);
      if (d <= step) { an.pos.x = t2.x; an.pos.z = t2.z; an.ri++; if (an.ri >= an.route.length) { an.node = an.dest; an.state = 'idle'; an.timer = k === 'cow' ? R(15, 70) : R(3, 25); if (k === 'cow' && rng() < 0.4) { an.state = 'lie'; } } }
      else { an.pos.x += dx / d * step; an.pos.z += dz / d * step; let dy = Math.atan2(dx, dz) - an.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); an.yaw += dy * Math.min(1, dt * 6); an.phase += dt * an.speed * 5; an.moving = true; }
    }
    an.pos.y = gy(an.pos.x, an.pos.z);
  }
  function drawAnimal(an) {
    const dsq = (an.pos.x - camP.x) ** 2 + (an.pos.z - camP.z) ** 2; an.g.visible = dsq < 700 * 700 && !an.sheltered; if (!an.g.visible) return;
    const g = an.g; g.position.copy(an.pos); g.rotation.y = an.yaw; const sw = an.moving ? Math.sin(an.phase) * 0.7 : 0;
    an.legs.forEach((l, i) => { l.rotation.x = an.lying ? 0 : sw * (i % 2 ? 1 : -1) * (i < 2 ? 1 : -1); l.visible = !an.lying; });
    g.position.y += an.lying ? -an.spec.legH * 0.8 * g.scale.y : 0; if (an.tail) an.tail.rotation.z = Math.sin(an.phase * 0.7) * 0.5;
  }

  // ───────── traffic on the drivable road graph ─────────
  const gv = buildGraph(roadSegs, { skipClasses: [0, 1, 2, 3, 13] });
  const lightMat = new THREE.MeshStandardMaterial({ color: 0xfff1c9, emissive: 0xffe3a0, emissiveIntensity: 0 }), tailMat = new THREE.MeshStandardMaterial({ color: 0xaa2222, emissive: 0xff2200, emissiveIntensity: 0 });
  const wheelM = std('#1b1b1d');
  const wheel = (g, x, y, z, r, w) => { const o = mesh(cylG, wheelM, x, y, z, r, w, r, g); o.rotation.z = Math.PI / 2; return o; };
  function makeVehicle(kind) {
    const g = new THREE.Group(), wheels = []; let spd = 6;
    if (kind === 'auto') { spd = R(4.5, 6.5); mesh(box, std('#f2c230'), 0, 0.75, 0, 1.3, 0.8, 2.1, g); mesh(box, std('#1d1d1f'), 0, 1.55, -0.15, 1.35, 0.12, 1.7, g); for (const [x, z] of [[-0.6, 0.65], [0.6, 0.65], [-0.6, -0.85], [0.6, -0.85]]) mesh(box, std('#1d1d1f'), x, 1.15, z, 0.06, 0.8, 0.06, g); mesh(box, std('#1d1d1f'), 0, 1.0, 1.0, 1.1, 0.5, 0.06, g); wheels.push(wheel(g, 0, 0.28, 0.9, 0.28, 0.16), wheel(g, -0.62, 0.28, -0.8, 0.28, 0.16), wheel(g, 0.62, 0.28, -0.8, 0.28, 0.16)); mesh(THREE_SPH, lightMat, 0, 0.8, 1.1, 0.12, 0.12, 0.12, g); mesh(THREE_SPH, tailMat, 0, 0.8, -1.05, 0.08, 0.08, 0.08, g); }
    if (kind === 'bike') { spd = R(6, 9); mesh(box, std(pick(['#222', '#8a1c1c', '#1f3a5f', '#444'])), 0, 0.6, 0, 0.22, 0.4, 1.15, g); mesh(box, std('#151515'), 0, 0.85, -0.2, 0.25, 0.1, 0.5, g); const rider = mesh(cylG, std(pick(['#2f5d8a', '#a8472f', '#e9e4d8', '#4a4a52'])), 0, 1.3, -0.1, 0.19, 0.6, 0.19, g); mesh(THREE_SPH, std('#8d5a3b'), 0, 1.78, -0.05, 0.17, 0.17, 0.17, g); mesh(THREE_SPH, std(pick(['#111', '#b22', '#eee'])), 0, 1.85, -0.05, 0.2, 0.15, 0.2, g); wheels.push(wheel(g, 0, 0.3, 0.5, 0.3, 0.1), wheel(g, 0, 0.3, -0.5, 0.3, 0.1)); mesh(THREE_SPH, lightMat, 0, 0.8, 0.62, 0.08, 0.08, 0.08, g); mesh(THREE_SPH, tailMat, 0, 0.7, -0.65, 0.06, 0.06, 0.06, g); void rider; }
    if (kind === 'car' || kind === 'taxi') { spd = R(6, 9); const taxi = kind === 'taxi', col = taxi ? '#1b1b1d' : pick(['#e8e8ea', '#9aa3ad', '#1f3a5f', '#8a1c1c', '#d9d4c7', '#2c5e3f', '#3a3a3e']); mesh(box, std(col), 0, 0.68, 0, 1.8, 0.62, 4.1, g); mesh(box, std(taxi ? '#f2c230' : col), 0, 1.18, -0.15, 1.6, 0.52, 2.3, g); mesh(box, std('#1d2a38'), 0, 1.2, -0.15, 1.66, 0.34, 2.0, g); if (taxi) mesh(box, std('#f2c230'), 0, 0.72, 0, 1.82, 0.22, 4.12, g); wheels.push(wheel(g, 0, 0.32, 1.3, 0.32, 1.75), wheel(g, 0, 0.32, -1.3, 0.32, 1.75)); mesh(THREE_SPH, lightMat, -0.6, 0.75, 2.05, 0.13, 0.1, 0.1, g); mesh(THREE_SPH, lightMat, 0.6, 0.75, 2.05, 0.13, 0.1, 0.1, g); mesh(THREE_SPH, tailMat, -0.6, 0.75, -2.05, 0.12, 0.1, 0.08, g); mesh(THREE_SPH, tailMat, 0.6, 0.75, -2.05, 0.12, 0.1, 0.08, g); }
    if (kind === 'bus') { spd = R(5, 7); mesh(box, std('#b5332a'), 0, 1.0, 0, 2.5, 1.3, 10.4, g); mesh(box, std('#efe6d2'), 0, 2.2, 0, 2.5, 1.2, 10.4, g); mesh(box, std('#1d2a38'), 0, 2.2, 0, 2.56, 0.7, 9.4, g); mesh(box, std('#1d1d1f'), 0, 2.9, 4.8, 2.4, 0.3, 0.6, g); for (const z of [-3.4, 3.4]) for (const x of [-1.25, 1.25]) wheels.push(wheel(g, x, 0.5, z, 0.5, 0.3)); mesh(THREE_SPH, lightMat, -0.8, 0.9, 5.2, 0.14, 0.14, 0.14, g); mesh(THREE_SPH, lightMat, 0.8, 0.9, 5.2, 0.14, 0.14, 0.14, g); mesh(THREE_SPH, tailMat, -0.8, 0.9, -5.2, 0.12, 0.12, 0.12, g); mesh(THREE_SPH, tailMat, 0.8, 0.9, -5.2, 0.12, 0.12, 0.12, g); }
    if (kind === 'truck') { spd = R(4.5, 6.5); const cc = pick(['#1d5fa8', '#c0392b', '#2a9d8f', '#e07a1f']); mesh(box, std('#d9d9d6'), 0, 1.35, 1.9, 2.3, 1.9, 2.0, g); mesh(box, std('#1d2a38'), 0, 1.7, 2.95, 2.0, 0.6, 0.05, g); mesh(box, std(cc), 0, 2.15, -1.3, 2.5, 2.9, 6.3, g); mesh(box, std('#2a2a2c'), 0, 0.55, 0, 2.2, 0.3, 8.4, g); for (const z of [-3.4, -2.2, 2.2]) for (const x of [-1.1, 1.1]) wheels.push(wheel(g, x, 0.5, z, 0.5, 0.3)); mesh(THREE_SPH, lightMat, -0.8, 0.9, 3.0, 0.14, 0.14, 0.14, g); mesh(THREE_SPH, lightMat, 0.8, 0.9, 3.0, 0.14, 0.14, 0.14, g); mesh(THREE_SPH, tailMat, 0, 0.9, -4.4, 0.12, 0.12, 0.12, g); }
    // one vehicle = body (all painted parts in one mesh) + headlights + tail-lights. The plain round wheels look the same without spinning.
    compactMeshes([...g.children], g); wheels.length = 0;
    scene.add(g); return { g, wheels, kind, baseSpeed: spd, speed: 0, pos: new THREE.Vector3(), yaw: 0, route: null, ri: 0, node: 0, wheelR: kind === 'bus' || kind === 'truck' ? 0.5 : kind === 'car' || kind === 'taxi' ? 0.32 : 0.3 };
  }
  const THREE_SPH = new THREE.SphereGeometry(1, 8, 6);
  const vehicles = [];
  const randNode = () => { for (let k = 0; k < 400; k++) { const i = Math.floor(rng() * gv.nodes); if (gv.inMain(i)) return i; } return 0; };
  function assignRoute(v, firstTime) {
    for (let tries = 0; tries < 12; tries++) {
      const a = firstTime || !v.route ? randNode() : v.node, b = randNode(), d = Math.hypot(gv.xs[a] - gv.xs[b], gv.zs[a] - gv.zs[b]);
      if (d < 500 || d > 2200) continue; const p = gv.path(a, b); if (!p || p.length < 4) continue;
      v.route = p.map((i) => ({ x: gv.xs[i], z: gv.zs[i] })); v.ri = firstTime ? Math.floor(R(1, Math.min(p.length - 2, 40))) : 1; v.node = b;
      const s = v.route[Math.max(0, v.ri - 1)]; v.pos.set(s.x, 0, s.z); const n = v.route[v.ri]; v.yaw = Math.atan2(n.x - s.x, n.z - s.z); return true;
    } return false;
  }
  const kinds = [...Array(14).fill('auto'), ...Array(24).fill('bike'), ...Array(18).fill('car'), ...Array(5).fill('taxi'), ...Array(5).fill('bus'), ...Array(4).fill('truck')];
  kinds.forEach((k) => { const v = makeVehicle(k); if (assignRoute(v, true)) vehicles.push(v); else scene.remove(v.g); });
  function stepVehicle(v, dt, active, rainy) {
    if (!active) { v.g.visible = false; return; }
    const t = v.route[v.ri]; if (!t) { assignRoute(v, false); return; }
    const dx = t.x - v.pos.x, dz = t.z - v.pos.z, d = Math.hypot(dx, dz);
    let dy = Math.atan2(dx, dz) - v.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    const target = v.baseSpeed * (rainy ? 0.75 : 1) * (1 - Math.min(0.65, Math.abs(dy) * 0.9)); v.speed += (target - v.speed) * Math.min(1, dt * 2);
    const step = v.speed * dt;
    if (d <= step) { v.pos.x = t.x; v.pos.z = t.z; v.ri++; if (v.ri >= v.route.length) { assignRoute(v, false); } }
    else { v.pos.x += dx / d * step; v.pos.z += dz / d * step; v.yaw += dy * Math.min(1, dt * (v.kind === 'bus' || v.kind === 'truck' ? 2.4 : 4)); }
    const lx = Math.cos(v.yaw) * 1.3, lz = -Math.sin(v.yaw) * 1.3; // drive on the left
    const x = v.pos.x + lx * (v.kind === 'bike' ? 0.8 : 1), z = v.pos.z + lz * (v.kind === 'bike' ? 0.8 : 1), dsq = (x - camP.x) ** 2 + (z - camP.z) ** 2;
    v.g.visible = dsq < 900 * 900; if (!v.g.visible) return;
    v.g.position.set(x, gy(x, z), z); v.g.rotation.y = v.yaw; for (const w of v.wheels) w.rotation.x += step / v.wheelR;
    if (v.kind === 'bike') v.g.rotation.z = clamp(-dy * 0.35, -0.3, 0.3);
  }

  // ───────── crows over the rooftops ─────────
  const wingG = new THREE.BufferGeometry(); wingG.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.18, 0, 0, -0.18, 0.7, 0, 0], 3)); wingG.setIndex([0, 1, 2]); wingG.computeVertexNormals();
  const NC = 22, cw = new THREE.InstancedMesh(wingG, new THREE.MeshBasicMaterial({ color: 0x1a1a1c, side: THREE.DoubleSide }), NC * 2), cb = new THREE.InstancedMesh(new THREE.SphereGeometry(0.14, 6, 5).scale(1, 0.8, 2), new THREE.MeshBasicMaterial({ color: 0x1a1a1c }), NC);
  cw.frustumCulled = cb.frustumCulled = false; scene.add(cw, cb);
  const crows = []; for (let i = 0; i < NC; i++) { const c = hubAnchor(); crows.push({ cx: c.x + R(-60, 60), cz: c.z + R(-60, 60), r: R(20, 90), a: R(0, 6.28), sp: R(0.3, 0.6) * (rng() < 0.5 ? -1 : 1), alt: R(14, 38), ph: R(0, 6) }); }
  const _q = new THREE.Quaternion(), _qf = new THREE.Quaternion(), Yv = new THREE.Vector3(0, 1, 0), Zv = new THREE.Vector3(0, 0, 1), _s = new THREE.Vector3(), _p = new THREE.Vector3(), mtx = new THREE.Matrix4();
  function updateCrows(t, dt, visible) {
    crows.forEach((b, i) => {
      b.a += b.sp * dt; const x = b.cx + Math.cos(b.a) * b.r, z = b.cz + Math.sin(b.a) * b.r, sg = Math.sign(b.sp), y = gy(x, z) + b.alt + Math.sin(t * 0.9 + b.ph) * 2, yaw = Math.atan2(-Math.sin(b.a) * sg, Math.cos(b.a) * sg), flap = Math.sin(t * 9 + b.ph) * 0.7, sc = visible ? 1 : 0.0001;
      _q.setFromAxisAngle(Yv, yaw); _p.set(x, y, z); for (const side of [1, -1]) { _qf.setFromAxisAngle(Zv, flap * side); _s.set(side * sc, sc, sc); mtx.compose(_p, _q.clone().multiply(_qf), _s); cw.setMatrixAt(i * 2 + (side > 0 ? 0 : 1), mtx); } mtx.compose(_p, _q, _s.set(sc, sc, sc)); cb.setMatrixAt(i, mtx);
    }); cw.instanceMatrix.needsUpdate = cb.instanceMatrix.needsUpdate = true;
  }

  // ───────── per-frame ─────────
  let tt = 0;
  function update(dt) {
    tt += dt; const h = getHour(), night = h >= 22.5 || h < 5, lateNight = h >= 23.5 || h < 4.5, rainy = wx.rain > 0.5;
    for (const an of animals) { stepAnimal(an, dt, night, rainy, tt); drawAnimal(an); }
    const lights = Math.max(h < 6 || h > 18.3 ? 1 : 0, wx.rain * 0.9, wx.mist * 0.6);
    lightMat.emissiveIntensity = lights * 2.6; tailMat.emissiveIntensity = lights * 1.6;
    vehicles.forEach((v, i) => stepVehicle(v, dt, !v.cull && !(lateNight && i % 3 !== 0) && !(v.kind === 'bus' && lateNight), rainy));
    updateCrows(tt, dt, h > 5.3 && h < 19.3 && wx.rain < 0.7);
  }
  const setDensity = (fr) => vehicles.forEach((v, i) => { v.cull = (i * 0.618034) % 1 >= fr; if (v.cull) v.g.visible = false; });
  return { update, setDensity, counts: { animals: animals.length, vehicles: vehicles.length, crows: NC, dogs: dogs.length } };
}
