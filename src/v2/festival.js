// Kinara festivals: Diwali (strings of lights + rows of diyas around the temple and market) and Ganesh Chaturthi (a decorated pandal with the idol,
// garlands of marigold and saffron lights). Pure decoration, switched from Settings or with ?fest=diwali / ?fest=ganesh in the URL.
export function initFestival({ THREE, scene, groundH, hubs, getHour, wx }) {
  const anchors = []; for (const h of hubs) for (const k of ['temple', 'market', 'chai']) if (h.pois[k]) anchors.push({ k, x: h.pois[k].c[0], z: h.pois[k].c[1] });
  const rnd = (() => { let s = 77; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); })();
  const groups = { diwali: new THREE.Group(), ganesh: new THREE.Group() }; scene.add(groups.diwali, groups.ganesh); Object.values(groups).forEach((g) => (g.visible = false));
  const bulbG = new THREE.SphereGeometry(0.16, 6, 5), mkBulbs = (n) => { const m = new THREE.InstancedMesh(bulbG, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), n); m.frustumCulled = false; m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3); return m; };
  const pal = { diwali: [[2.6, 1.7, 0.5], [2.8, 1.2, 0.3], [2.4, 2.0, 0.9]], ganesh: [[2.8, 1.3, 0.2], [2.8, 0.4, 0.3], [2.6, 2.4, 2.2], [0.6, 2.2, 0.5]] };
  const strings = {}; for (const f of ['diwali', 'ganesh']) {
    const pts = []; for (const a of anchors) { const R = a.k === 'temple' ? 11 : 8, strands = a.k === 'temple' ? 3 : 2;
      for (let s = 0; s < strands; s++) { const n = 22, a0 = rnd() * 6.28, span = 1.4 + rnd() * 1.4; for (let i = 0; i < n; i++) { const t = i / (n - 1), ang = a0 + t * span, x = a.x + Math.cos(ang) * (R + s * 1.5), z = a.z + Math.sin(ang) * (R + s * 1.5); pts.push([x, groundH(x, z) + 4.2 + s * 0.6 - Math.sin(t * Math.PI * 3) * 0.35, z]); } } }
    const m = mkBulbs(pts.length), o = new THREE.Object3D(); pts.forEach((p, i) => { o.position.set(...p); o.updateMatrix(); m.setMatrixAt(i, o.matrix); const c = pal[f][i % pal[f].length]; m.instanceColor.setXYZ(i, ...c); }); groups[f].add(m); strings[f] = { m, n: pts.length, base: pts.map((_, i) => pal[f][i % pal[f].length]) };
  }
  // diyas around the temple (Diwali): flickering flames at ground level
  const temple = anchors.find((a) => a.k === 'temple'); let diya = null;
  if (temple) { const pts = []; for (let r = 0; r < 3; r++) for (let i = 0; i < 18 + r * 6; i++) { const ang = (i / (18 + r * 6)) * 6.28 + r * 0.3, rad = 4.5 + r * 1.3, x = temple.x + Math.cos(ang) * rad, z = temple.z + Math.sin(ang) * rad; pts.push([x, groundH(x, z) + 0.12, z]); }
    const m = new THREE.InstancedMesh(new THREE.SphereGeometry(0.11, 6, 5).scale(1, 1.5, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), pts.length), o = new THREE.Object3D(); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(pts.length * 3), 3); m.frustumCulled = false;
    pts.forEach((p, i) => { o.position.set(...p); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }); groups.diwali.add(m); diya = { m, n: pts.length }; }
  // Ganesh pandal beside the market: cloth canopy, poles, marigold garlands and a little idol with a lamp
  const mk = anchors.find((a) => a.k === 'market') || temple;
  if (mk) { const g = new THREE.Group(), x = mk.x + 11, z = mk.z - 9, y = groundH(x, z); g.position.set(x, y, z);
    const std = (c, e) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, emissive: e || 0x000000 }), box = new THREE.BoxGeometry(1, 1, 1), add = (geo, mat, px, py, pz, sx, sy, sz) => { const m = new THREE.Mesh(geo, mat); m.position.set(px, py, pz); m.scale.set(sx, sy, sz); m.castShadow = true; g.add(m); return m; };
    for (const dx of [-3, 3]) for (const dz of [-2.5, 2.5]) add(new THREE.CylinderGeometry(0.07, 0.07, 3.6, 6), std(0x6b4a2b), dx, 1.8, dz, 1, 1, 1);
    add(box, std(0xe8651b), 0, 3.7, 0, 7.2, 0.1, 5.8); add(box, std(0xfff2d6), 0, 3.55, 0, 7.4, 0.12, 6); add(box, std(0xb3261e), 0, 0.5, -2.4, 6, 1, 0.3);
    { // the murti, facing +z: seated body, broad ears, curving trunk, tusks, mukut and a prabhavali arch behind
      const skin = std(0xe9967a, 0x1c0a05), gold = new THREE.MeshStandardMaterial({ color: 0xe8b53a, metalness: 0.55, roughness: 0.35, emissive: 0x2a1c02 }), dhoti = std(0xf2b01e, 0x1f1200), red = std(0xb3261e), ivory = std(0xfff6e0, 0x222018), dark = std(0x1a0f0a);
      const ball = new THREE.SphereGeometry(1, 20, 16), cyl = new THREE.CylinderGeometry(1, 1, 1, 14), tube = (pts, r) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((q) => new THREE.Vector3(...q))), 28, r, 10, false);
      add(box, std(0x8e1f2f), 0, 0.45, -0.3, 2.1, 0.9, 1.5); add(box, gold, 0, 0.93, -0.3, 2.25, 0.08, 1.65); // pedestal
      add(new THREE.TorusGeometry(1.25, 0.09, 8, 40, Math.PI), gold, 0, 1.75, -0.9, 1, 1.15, 1); for (const sx of [-1.25, 1.25]) add(cyl, gold, sx, 1.36, -0.9, 0.09, 0.8, 0.09);
      for (const sx of [-1, 1]) { add(ball, dhoti, sx * 0.48, 1.18, 0.02, 0.48, 0.2, 0.34).rotation.y = sx * 0.35; add(ball, skin, sx * 0.2, 1.1, 0.33, 0.24, 0.1, 0.14); } // crossed legs and feet
      add(ball, skin, 0, 1.62, -0.3, 0.55, 0.56, 0.46); add(new THREE.TorusGeometry(0.42, 0.045, 8, 24), gold, 0, 1.95, -0.2, 1, 0.8, 1).rotation.x = 1.25; add(ball, red, 0, 1.3, -0.24, 0.57, 0.16, 0.48); // belly, necklace, sash
      for (const sx of [-1, 1]) { add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(sx * 0.42, 1.98, -0.3), new THREE.Vector3(sx * 0.74, 1.62, -0.12), new THREE.Vector3(sx * 0.46, 1.52, 0.22)]), 16, 0.115, 8), skin, 0, 0, 0, 1, 1, 1); add(ball, skin, sx * 0.46, 1.52, 0.23, 0.13, 0.13, 0.13); add(new THREE.TorusGeometry(0.12, 0.03, 6, 14), gold, sx * 0.55, 1.55, 0.12, 1, 1, 1).rotation.y = sx * 0.8; }
      add(ball, gold, 0.46, 1.68, 0.24, 0.1, 0.09, 0.1); add(new THREE.ConeGeometry(0.07, 0.09, 10), gold, 0.46, 1.79, 0.24, 1, 1, 1); // modak in hand
      add(ball, skin, 0, 2.42, -0.22, 0.4, 0.4, 0.34); // head
      for (const sx of [-1, 1]) { add(ball, skin, sx * 0.54, 2.43, -0.32, 0.3, 0.38, 0.07).rotation.set(0, sx * -0.28, sx * -0.18); add(ball, std(0xf4b8a0, 0x24100a), sx * 0.54, 2.42, -0.27, 0.2, 0.27, 0.04).rotation.set(0, sx * -0.28, sx * -0.18); add(ball, dark, sx * 0.14, 2.52, 0.09, 0.04, 0.025, 0.02); add(new THREE.ConeGeometry(0.045, 0.28, 8), ivory, sx * 0.2, 2.17, 0.12, 1, 1, 1).rotation.set(2.25, 0, sx * -0.25); }
      const trunk = [[0, 2.45, 0.08], [0, 2.22, 0.24], [0, 1.95, 0.27], [0.07, 1.75, 0.27], [0.24, 1.67, 0.3], [0.37, 1.75, 0.3]]; add(tube(trunk.slice(0, 4), 0.125), skin, 0, 0, 0, 1, 1, 1); add(tube(trunk.slice(2), 0.082), skin, 0, 0, 0, 1, 1, 1); add(ball, skin, 0.37, 1.75, 0.3, 0.083, 0.083, 0.083);
      add(box, red, 0, 2.64, 0.07, 0.05, 0.17, 0.04); // tilak
      add(cyl, gold, 0, 2.78, -0.24, 0.31, 0.1, 0.29); add(new THREE.ConeGeometry(0.27, 0.46, 14), gold, 0, 3.05, -0.24, 1, 1, 1); add(ball, red, 0, 2.86, 0.04, 0.06, 0.06, 0.04); add(ball, gold, 0, 3.32, -0.24, 0.07, 0.07, 0.07); // mukut
      add(cyl, gold, -0.78, 1.0, 0.3, 0.3, 0.04, 0.3); for (let i = 0; i < 7; i++) add(ball, ivory, -0.78 + Math.cos(i) * (i ? 0.15 : 0), 1.07 + (i ? 0 : 0.09), 0.3 + Math.sin(i) * (i ? 0.15 : 0), 0.075, 0.085, 0.075); // plate of modaks
    }
    const lamp = new THREE.PointLight(0xffc27a, 0, 12, 1.6); lamp.position.set(1.6, 3.0, 2.6); g.add(lamp); groups.ganesh.userData.lamp = lamp;
    for (let i = 0; i < 16; i++) add(new THREE.SphereGeometry(0.14, 6, 5), new THREE.MeshBasicMaterial({ color: i % 2 ? 0xff9a1a : 0xffc933 }), -3 + (i / 15) * 6, 3.4 - Math.sin((i / 15) * Math.PI) * 0.3, 2.6, 1, 1, 1);
    groups.ganesh.add(g); }
  let current = 'none', t = 0;
  function set(name) { current = name; groups.diwali.visible = name === 'diwali'; groups.ganesh.visible = name === 'ganesh'; }
  function update(dt) {
    if (current === 'none') return; t += dt; const h = getHour(), night = h < 6.2 || h > 17.6 ? 1 : Math.max(wx.rain * 0.6, wx.mist * 0.4, 0.12); // lights read best after dark, faintly by day
    const S = strings[current]; if (S) { const mat = S.m.material; mat.opacity = 1; const c = S.m.instanceColor; for (let i = 0; i < S.n; i++) { const tw = night * (0.7 + 0.3 * Math.sin(t * 2.2 + i * 1.7)), b = S.base[i]; c.setXYZ(i, b[0] * tw, b[1] * tw, b[2] * tw); } c.needsUpdate = true; }
    if (current === 'diwali' && diya) { const c = diya.m.instanceColor; for (let i = 0; i < diya.n; i++) { const fl = night * (0.75 + 0.25 * Math.sin(t * 9 + i * 3.1) * Math.sin(t * 5.3 + i)); c.setXYZ(i, 2.6 * fl, 1.3 * fl, 0.25 * fl); } c.needsUpdate = true; }
    const lamp = groups.ganesh.userData.lamp; if (lamp) lamp.intensity = current === 'ganesh' ? night * 9 : 0;
  }
  return { set, update, get: () => current };
}
