// WebXR for Kinara v2: "Enter VR" button, teleport pointer, thumbstick walking + snap turn, spawn points at real places.
// Written against the WebXR standard-gamepad mapping (Quest / Index / most PC headsets). Needs a real headset to validate.
import { VRButton } from 'three/addons/webxr/VRButton.js';

export function initVR({ THREE, renderer, scene, camera, controls, groundH, floorY, jetty, sun, views, toast }) {
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType('local-floor');
  renderer.xr.setFramebufferScaleFactor(0.85); // headset fill-rate budget
  const rig = new THREE.Group(); rig.name = 'xr-rig'; scene.add(rig);

  const btn = VRButton.createButton(renderer); btn.id = 'vrbtn';
  Object.assign(btn.style, { position: 'static', bottom: 'auto', left: 'auto', right: 'auto', transform: 'none', width: 'auto', padding: '5px 12px', borderRadius: '10px', font: "12px 'Mukta',sans-serif", opacity: 1, margin: 0 });
  (document.querySelector('#vrslot') || document.body).appendChild(btn);

  const dummyQ = new THREE.Quaternion(), o = new THREE.Vector3(), d = new THREE.Vector3(), head = new THREE.Vector3(), fwd = new THREE.Vector3();
  // standing height: terrain, or the jetty deck when on it (never below sea level)
  const floor = (x, z) => (floorY ? floorY(x, z) : Math.max(groundH(x, z), 0));

  // spawn points: the same real places as the desktop viewpoints (the jetty one stands ON the deck, facing the sea)
  const names = ['Chai stop', 'Market', 'Temple', 'Streets', 'Cricket', 'Town'];
  const spawns = names.map((n) => views.find((v) => v[0] === n)).filter(Boolean);
  if (jetty) { const x = jetty.x + jetty.sx * 10, z = jetty.z + jetty.sz * 10; spawns.unshift(['Jetty', [x, 0, z], [x + jetty.sx * 30, 0, z + jetty.sz * 30]]); }
  let spawnI = 0;
  function spawn(i) {
    const s = spawns[i % spawns.length]; if (!s) return;
    const [, p, t] = s, x = p[0], z = p[2], dx = t[0] - x, dz = t[2] - z;
    rig.rotation.set(0, Math.atan2(-dx, -dz), 0); // face the point of interest (forward = -Z)
    rig.position.set(x, floor(x, z), z);
    toast?.(`VR · ${s[0]}`);
  }

  // controllers: a pointer ray each; trigger teleports to where it hits the ground
  const rays = [];
  const rayGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1)]);
  function teleport(c) {
    c.getWorldPosition(o); d.set(0, 0, -1).applyQuaternion(c.getWorldQuaternion(dummyQ));
    for (let t = 0.3; t < 160; t += 0.4) {
      const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t, g = floor(x, z);
      if (y <= g) {
        if (g < 0.3) return toast?.('Can’t teleport into the sea');
        head.copy(camera.position).applyQuaternion(rig.quaternion); // head offset inside the play space
        rig.position.set(x - head.x, g, z - head.z); return;
      }
    }
  }
  for (let i = 0; i < 2; i++) {
    const c = renderer.xr.getController(i), line = new THREE.Line(rayGeo, new THREE.LineBasicMaterial({ color: 0xffd58a })); line.scale.z = 25; c.add(line);
    c.addEventListener('selectstart', () => teleport(c)); rig.add(c); rays.push(c);
  }

  let snapReady = true, lastBtn = false;
  const hadSun = { v: true };
  renderer.xr.addEventListener('sessionstart', () => {
    rig.add(camera); camera.position.set(0, 0, 0); camera.near = 0.1; camera.updateProjectionMatrix();
    hadSun.v = sun.castShadow; sun.castShadow = false; spawn(0); // shadows off in the headset
  });
  renderer.xr.addEventListener('sessionend', () => {
    rig.remove(camera); scene.add(camera); sun.castShadow = hadSun.v; camera.near = 0.5; camera.updateProjectionMatrix();
    camera.position.set(rig.position.x + 40, rig.position.y + 25, rig.position.z + 40); controls.target.copy(rig.position); controls.update();
  });

  function update(dt) {
    const session = renderer.xr.getSession(); if (!session) return;
    for (const src of session.inputSources) {
      const gp = src.gamepad; if (!gp) continue; const ax = gp.axes, dz = (v) => (Math.abs(v) < 0.15 ? 0 : v);
      if (src.handedness === 'left') { // smooth walking relative to where you look
        const sx = dz(ax[2] ?? 0), sy = dz(ax[3] ?? 0);
        if (sx || sy) { camera.getWorldDirection(fwd); fwd.y = 0; fwd.normalize(); const rx = -fwd.z, rz = fwd.x, v = 2.6 * dt; rig.position.x += (fwd.x * -sy + rx * sx) * v; rig.position.z += (fwd.z * -sy + rz * sx) * v; }
      } else if (src.handedness === 'right') { // snap turn 30° around the head
        const tx = dz(ax[2] ?? 0);
        if (Math.abs(tx) > 0.7 && snapReady) {
          snapReady = false; const ang = (tx > 0 ? -1 : 1) * Math.PI / 6; camera.getWorldPosition(head);
          rig.position.sub(head).applyAxisAngle(new THREE.Vector3(0, 1, 0), ang).add(head); rig.rotation.y += ang;
        } else if (Math.abs(tx) < 0.3) snapReady = true;
        const a = !!gp.buttons[4]?.pressed; if (a && !lastBtn) spawn(++spawnI); lastBtn = a; // A button: next place
      }
    }
    camera.getWorldPosition(head); rig.position.y = floor(head.x, head.z); // always stand on the terrain
  }
  return { update, rig, spawn, button: btn };
}
