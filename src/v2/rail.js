// Kinara railway: the real rail lines from the baked map become a double track with sleepers and overhead masts,
// and local trains shuttle along them (with lit windows after dark, a distant rumble and a horn).
import { compactMeshes } from './merge.js';
export function initRail({ THREE, scene, camera, groundH, lines, sound, getHour, wx, town, half = 3500 }) {
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  // ── 1. keep real, long-enough lines and resample to ~3 m ──
  const routes = [];
  // many rail lines run far beyond the baked map — keep only the stretches inside it
  const inside = ([x, z]) => Math.abs(x) < half - 40 && Math.abs(z) < half - 40, pieces = [];
  for (const line of lines) { let cur = []; for (const q of line) { if (inside(q)) cur.push(q); else { if (cur.length > 1) pieces.push(cur); cur = []; } } if (cur.length > 1) pieces.push(cur); }
  for (const pts of pieces) {
    let len = 0; for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); if (len < 140) continue;
    const p = [], c = [0]; for (let i = 0; i < pts.length - 1; i++) { const [x0, z0] = pts[i], [x1, z1] = pts[i + 1], d = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(d / 3)); for (let k = 0; k < n; k++) p.push([x0 + ((x1 - x0) * k) / n, z0 + ((z1 - z0) * k) / n]); } p.push(pts[pts.length - 1]);
    // light smoothing so corners aren't razor sharp
    for (let it = 0; it < 3; it++) for (let i = 1; i < p.length - 1; i++) { p[i] = [(p[i - 1][0] + p[i][0] * 2 + p[i + 1][0]) / 4, (p[i - 1][1] + p[i][1] * 2 + p[i + 1][1]) / 4]; }
    for (let i = 1; i < p.length; i++) c.push(c[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
    let yy = p.map(([x, z]) => groundH(x, z)); for (let it = 0; it < 4; it++) yy = yy.map((v, i) => { let a = 0, n = 0; for (let k = -4; k <= 4; k++) { const j = i + k; if (j >= 0 && j < yy.length) { a += yy[j]; n++; } } return a / n; });
    routes.push({ p, c, len: c[c.length - 1], y: yy });
  }
  routes.sort((a, b) => b.len - a.len);
  const at = (r, s) => { s = clamp(s, 0, r.len); let lo = 0, hi = r.c.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (r.c[m] <= s) lo = m; else hi = m; } const k = (s - r.c[lo]) / Math.max(1e-6, r.c[hi] - r.c[lo]), a = r.p[lo], b = r.p[hi], dx = b[0] - a[0], dz = b[1] - a[1], d = Math.hypot(dx, dz) || 1; return { x: a[0] + dx * k, z: a[1] + dz * k, y: r.y[lo] + (r.y[hi] - r.y[lo]) * k, tx: dx / d, tz: dz / d }; };

  // ── 2. track bed: one merged ribbon with a procedural sleeper/rail texture ──
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 64; { const g = cv.getContext('2d'); g.fillStyle = '#5b5750'; g.fillRect(0, 0, 64, 64); for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(${90 + Math.random() * 60 | 0},${86 + Math.random() * 50 | 0},${78 + Math.random() * 40 | 0},.55)`; g.fillRect(Math.random() * 64, Math.random() * 64, 2, 2); }
    g.fillStyle = '#3a3025'; for (let k = 0; k < 4; k++) g.fillRect(6, k * 16 + 5, 52, 6); g.fillStyle = '#b9bcc0'; g.fillRect(21, 0, 2.4, 64); g.fillRect(40.6, 0, 2.4, 64); }
  const tex = new THREE.CanvasTexture(cv); tex.wrapT = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const pos = [], uv = [], idx = []; let base = 0; const HW = 1.9;
  routes.forEach((r, ri) => { for (let i = 0; i < r.p.length; i++) { const a = r.p[Math.max(0, i - 1)], b = r.p[Math.min(r.p.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], d = Math.hypot(dx, dz) || 1, nx = -dz / d, nz = dx / d, [x, z] = r.p[i], y = r.y[i] + 0.22 + ri * 0.006; pos.push(x + nx * HW, y, z + nz * HW, x - nx * HW, y, z - nz * HW); uv.push(0, r.c[i] / 2.6, 1, r.c[i] / 2.6); if (i) { const k = base + (i - 1) * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); } } base += r.p.length * 2; });
  const bedG = new THREE.BufferGeometry(); bedG.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); bedG.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); bedG.setIndex(idx); bedG.computeVertexNormals();
  const bed = new THREE.Mesh(bedG, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); bed.receiveShadow = true; bed.frustumCulled = false; scene.add(bed);
  // overhead masts + a wire along each route
  { const poleG = new THREE.CylinderGeometry(0.09, 0.12, 7, 5).translate(0, 3.5, 0), armG = new THREE.BoxGeometry(0.12, 0.12, 0.12).translate(0, 6.6, 0); let n = 0; const items = [];
    for (const r of routes) if (r.len > 600) for (let s = 20; s < r.len - 20; s += 48) { const q = at(r, s); items.push([q.x - q.tz * 2.9, q.y, q.z + q.tx * 2.9, Math.atan2(q.tx, q.tz)]); n++; }
    const mat = new THREE.MeshStandardMaterial({ color: 0x6b6f73, roughness: 0.7 }), pm = new THREE.InstancedMesh(poleG, mat, n), am = new THREE.InstancedMesh(armG, mat, n), m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), p3 = new THREE.Vector3();
    items.forEach(([x, y, z, yaw], i) => { q4.setFromAxisAngle(Y, yaw); m4.compose(p3.set(x, y, z), q4, one); pm.setMatrixAt(i, m4); m4.compose(p3.set(x, y, z), q4, one); am.setMatrixAt(i, m4); }); pm.castShadow = true; pm.frustumCulled = am.frustumCulled = false; scene.add(pm, am);
    const wp = []; for (const r of routes) if (r.len > 600) for (let s = 0; s < r.len - 12; s += 12) { const a = at(r, s), b = at(r, s + 12); for (const o of [0]) wp.push(a.x - a.tz * o, a.y + 6.1, a.z + a.tx * o, b.x - b.tz * o, b.y + 6.1, b.z + b.tx * o); }
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3)); const wires = new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0x2b2d30, transparent: true, opacity: 0.7 })); wires.frustumCulled = false; scene.add(wires); }

  // ── 3. trains ──
  const mkTex = (emit) => { const c = document.createElement('canvas'); c.width = 256; c.height = 64; const g = c.getContext('2d');
    if (emit) { g.fillStyle = '#000'; g.fillRect(0, 0, 256, 64); g.fillStyle = '#ffe2a0'; for (let i = 0; i < 8; i++) g.fillRect(8 + i * 31, 14, 22, 20); }
    else { g.fillStyle = '#e8e5db'; g.fillRect(0, 0, 256, 64); g.fillStyle = '#1f4e8c'; g.fillRect(0, 44, 256, 14); g.fillStyle = '#f2b14e'; g.fillRect(0, 40, 256, 3); g.fillStyle = '#1a2430'; for (let i = 0; i < 8; i++) g.fillRect(8 + i * 31, 14, 22, 20); g.fillStyle = '#5c6b78'; g.fillRect(0, 60, 256, 4); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = SRGB; return t; }; const SRGB = THREE.SRGBColorSpace;
  const sideT = mkTex(false), emT = mkTex(true), CAR_L = 20.4, GAP = 0.9, carG = new THREE.BoxGeometry(3.1, 3.7, CAR_L);
  const side = new THREE.MeshStandardMaterial({ map: sideT, emissiveMap: emT, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.55, metalness: 0.2 }), endM = new THREE.MeshStandardMaterial({ color: 0x1f4e8c, roughness: 0.6 }), roofM = new THREE.MeshStandardMaterial({ color: 0xb9bdc0, roughness: 0.8 }), under = new THREE.MeshStandardMaterial({ color: 0x1a1a1c }), headM = new THREE.MeshStandardMaterial({ color: 0xfff3d0, emissive: 0xfff0c0, emissiveIntensity: 0 });
  const trains = [];
  function makeTrain(route, cars, dir, s0, speed) {
    const g = new THREE.Group(), cs = []; for (let i = 0; i < cars; i++) { const m = new THREE.Mesh(carG, [side, side, roofM, under, endM, endM]); m.castShadow = true; m.receiveShadow = true; m.position.y = 2.35; const car = new THREE.Group(); car.add(m); const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), headM); lamp.position.set(0, 1.2, CAR_L / 2); car.add(lamp); cs.push(car); g.add(car); }
    scene.add(g); return { route, cars: cs, g, dir, s: s0, v: 0, vmax: speed, state: 'run', dwell: 0, n: cars, len: cars * (CAR_L + GAP) };
  }
  routes.filter((r) => r.len > 1500).slice(0, 5).forEach((r, i) => trains.push(makeTrain(r, i === 4 ? 4 : 6, i % 2 ? -1 : 1, r.len * (i % 2 ? 0.75 : 0.25), 16 + (i % 3))));
  // stations: a platform with a canopy at both ends of every route that carries trains
  { const platM = new THREE.MeshStandardMaterial({ color: 0xb7b2a6, roughness: 0.9 }), roofM2 = new THREE.MeshStandardMaterial({ color: 0x2f5d8a, roughness: 0.7 }), postG = new THREE.CylinderGeometry(0.08, 0.08, 4.2, 5).translate(0, 2.1, 0), postM = new THREE.MeshStandardMaterial({ color: 0x555a5f }), signM = new THREE.MeshStandardMaterial({ color: 0xf2b14e, emissive: 0x6a4a10 });
    const box = new THREE.BoxGeometry(1, 1, 1), stations = [], parts = [];
    for (const rt of routes) if (rt.len > 1500) for (const [s0, s1] of [[rt.len - 120, rt.len - 22], [22, 120]]) { const sm = (s0 + s1) / 2, q = at(rt, sm), yaw = Math.atan2(q.tx, q.tz), L = s1 - s0, side = 3.4; stations.push({ rt, s0, s1 });
      const px = q.x - q.tz * side, pz = q.z + q.tx * side, g = new THREE.Group(); g.position.set(px, q.y + 0.2, pz); g.rotation.y = yaw;
      const plat = new THREE.Mesh(box, platM); plat.scale.set(3.4, 0.9, L); plat.position.y = 0.45; plat.receiveShadow = plat.castShadow = true; g.add(plat);
      const roof = new THREE.Mesh(box, roofM2); roof.scale.set(3.9, 0.14, L * 0.7); roof.position.set(0.1, 5.15, 0); roof.castShadow = true; g.add(roof);
      for (let i = 0; i < 6; i++) { const post = new THREE.Mesh(postG, postM); post.position.set(1.3, 0.9, -L * 0.33 + (i / 5) * L * 0.66); g.add(post); }
      const sign = new THREE.Mesh(box, signM); sign.scale.set(0.12, 0.7, 3.2); sign.position.set(1.7, 3.9, 0); g.add(sign); scene.add(g); parts.push(...g.children); }
    compactMeshes(parts, scene, 600); }
  const tmpV = new THREE.Vector3(), lastHorn = new WeakMap();
  function placeTrain(T) {
    const lane = 0; // double track: each direction keeps to its own side
    T.cars.forEach((car, i) => {
      const sc = clamp(T.s - T.dir * (i * (CAR_L + GAP) + CAR_L / 2), 0, T.route.len), q = at(T.route, sc);
      car.position.set(q.x - q.tz * lane, q.y + 0.35, q.z + q.tx * lane);
      car.rotation.y = Math.atan2(q.tx, q.tz) + (T.dir > 0 ? 0 : Math.PI);
    });
  }
  trains.forEach(placeTrain);
  let bellT = 0;
  function update(dt) {
    const h = getHour(), dark = h < 6 || h > 18.2 ? 1 : Math.max(wx.rain * 0.8, wx.mist * 0.5); side.emissiveIntensity = dark * 0.8; headM.emissiveIntensity = dark * 3;
    let near = 1e9, nearMoving = 1e9;
    for (const T of trains) {
      const r = T.route, endGap = T.dir > 0 ? r.len - T.s : T.s, brake = Math.max(0, Math.min(1, (endGap - 4) / 160));
      if (T.state === 'run') { const target = T.vmax * (0.15 + 0.85 * Math.sqrt(brake)) * (wx.rain > 0.6 ? 0.8 : 1); T.v += (target - T.v) * Math.min(1, dt * 0.6); T.s += T.dir * T.v * dt; if ((T.dir > 0 && T.s > r.len - 3) || (T.dir < 0 && T.s < 3)) { T.state = 'dwell'; T.dwell = 25 + Math.random() * 25; T.v = 0; } }
      else { T.dwell -= dt; if (T.dwell <= 0) { T.dir *= -1; T.state = 'run'; T.v = 0.5; if (sound?.on) sound.trainHorn(); } }
      T.s = clamp(T.s, 0, r.len); placeTrain(T);
      const q = at(r, T.s), d = Math.hypot(q.x - camera.position.x, q.z - camera.position.z); near = Math.min(near, d); if (T.v > 3) nearMoving = Math.min(nearMoving, d);
      T.g.visible = d < 2600; if (d < 260 && T.state === 'run' && T.v > 5 && !lastHorn.get(T) && sound?.on) { sound.trainHorn(); lastHorn.set(T, 1); setTimeout(() => lastHorn.delete(T), 60000); }
    }
    sound?.trainRumble?.(clamp(1 - near / 420, 0, 1) ** 2);
    if (nearMoving < 240) { bellT -= dt; if (bellT <= 0) { bellT = 1.2; sound?.crossing?.(clamp(1 - nearMoving / 240, 0, 1)); } } else bellT = 0;
  }
  // a good vantage point for the Railway view chip: on the longest line, close to town
  let view = null; if (routes[0]) { let bs = 0, bd = 1e9; for (let s = 0; s < routes[0].len; s += 30) { const q = at(routes[0], s), d = Math.hypot(q.x - town.x, q.z - town.z); if (d < bd) { bd = d; bs = s; } } const q = at(routes[0], bs); view = { p: [q.x - q.tz * 22 - q.tx * 30, 9, q.z + q.tx * 22 - q.tz * 30], t: [q.x, 3, q.z] }; }
  return { update, view, stats: () => ({ routes: routes.map((r) => Math.round(r.len)), trains: trains.length }), trains };
}
