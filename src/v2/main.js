// Kinara v2 renderer — baked-data architecture (own implementation).
import * as THREE from 'three';
import { MapControls } from 'three/addons/controls/MapControls.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { decodePNG } from './png.js';
import { Sound } from '../audio.js';
import { initLife } from './life.js';
import { initVR } from './vr.js';
import { initFauna } from './fauna.js';
import { initWeather } from './weather.js';
import { initUI } from './ui.js';
import { initRail } from './rail.js';
import { BRAND, SECRETS, FRIENDS } from '../data.js';
import { initFestival } from './festival.js';
import { compactMeshes } from './merge.js';

const $ = (s) => document.querySelector(s);
const AREA = new URLSearchParams(location.search).get('area') || 'uran';
const BASE = `areas/${AREA}/`;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const progress = (f, t) => { $('#barfill').style.width = Math.round(f * 100) + '%'; if (t) $('#ltext').textContent = t; };

// ───────── load baked assets ─────────
progress(0.02, 'Reading manifest…');
const man = await (await fetch(BASE + 'manifest.json')).json();
const HALF = man.half, RES = man.res, GW = man.grid[0];
progress(0.08, 'Decoding height, masks and AO…');
const [hp, mk, aoP] = await Promise.all(['height.png', 'masks.png', 'ao.png'].map(async (f) => decodePNG(await (await fetch(BASE + f)).arrayBuffer())));
const satTex = await new THREE.TextureLoader().loadAsync(BASE + man.sat);
satTex.colorSpace = THREE.SRGBColorSpace; satTex.flipY = false; satTex.anisotropy = 8; satTex.generateMipmaps = true; satTex.minFilter = THREE.LinearMipmapLinearFilter; satTex.wrapS = satTex.wrapT = THREE.ClampToEdgeWrapping;
const satPix = (() => { const im = satTex.image, cv = new OffscreenCanvas(im.width, im.height), g = cv.getContext('2d'); g.drawImage(im, 0, 0); return { w: im.width, h: im.height, data: g.getImageData(0, 0, im.width, im.height).data }; })(); // roof tones come from the satellite
const maskTex = new THREE.DataTexture(mk.data, mk.w, mk.h, THREE.RGBAFormat); maskTex.magFilter = maskTex.minFilter = THREE.LinearFilter; maskTex.wrapS = maskTex.wrapT = THREE.ClampToEdgeWrapping; maskTex.needsUpdate = true;
const aoTex = new THREE.DataTexture(aoP.data, aoP.w, aoP.h, THREE.RedFormat); aoTex.magFilter = aoTex.minFilter = THREE.LinearFilter; aoTex.wrapS = aoTex.wrapT = THREE.ClampToEdgeWrapping; aoTex.needsUpdate = true;
progress(0.15, 'Building heightfield…');

// heightfield (m): packed DSM smoothed on land, sea depth from the shore SDF
const sdfM = (k) => ((mk.data[k * 4] - 128) / 127) * 200;
const HF = new Float32Array(GW * GW);
{
  const raw = new Float32Array(GW * GW); for (let k = 0; k < raw.length; k++) raw[k] = ((hp.data[k * 3] << 8) | hp.data[k * 3 + 1]) / man.height.scale - man.height.offset;
  let a = raw, b = new Float32Array(raw.length);
  for (let pass = 0; pass < 2; pass++) { for (let j = 0; j < GW; j++) for (let i = 0; i < GW; i++) { let s = 0, n = 0; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= GW || jj >= GW) continue; s += a[jj * GW + ii]; n++; } b[j * GW + i] = s / n; } [a, b] = [b, a]; }
  for (let k = 0; k < HF.length; k++) { const d = sdfM(k); HF[k] = d < 0 ? -0.5 + Math.max(-9, d * 0.05) : lerp(0, Math.max(a[k], 0.3), smooth(0, 25, d)); }
}
function groundH(x, z) {
  let fx = (x + HALF) / RES - 0.5, fz = (z + HALF) / RES - 0.5; fx = clamp(fx, 0, GW - 1.001); fz = clamp(fz, 0, GW - 1.001);
  const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j; return lerp(lerp(HF[j * GW + i], HF[j * GW + i + 1], u), lerp(HF[(j + 1) * GW + i], HF[(j + 1) * GW + i + 1], u), v);
}
function sdfAt(x, z) { const i = clamp(Math.round((x + HALF) / RES - 0.5), 0, GW - 1), j = clamp(Math.round((z + HALF) / RES - 0.5), 0, GW - 1); return sdfM(j * GW + i); }

// ───────── renderer / camera / post ─────────
const canvas = $('#c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setSize(innerWidth, innerHeight); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene(); scene.fog = new THREE.FogExp2(0xa8c4da, 0.0007);
const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.5, 40000);
const controls = new MapControls(camera, canvas);
Object.assign(controls, { enableDamping: true, dampingFactor: 0.07, screenSpacePanning: false, maxPolarAngle: Math.PI * 0.485, minPolarAngle: 0.08, minDistance: 4, maxDistance: 7000, rotateSpeed: 0.65, zoomSpeed: 0.8, zoomToCursor: true, autoRotateSpeed: 0.35 });
// drag = orbit all the way round, right-drag / two fingers = glide sideways, wheel = zoom towards the cursor
controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
// Cinematic wheel zoom: each wheel notch sets a goal distance and the camera glides there (eased, with a little inertia), keeping the
// spot under the cursor in place. On the way in, the view levels off towards the horizon like a drone swooping down; on the way out it
// tilts back over the map. Pinch-zoom on touch screens is left to the controls.
const cine = { goal: null, anchor: new THREE.Vector3(), hasAnchor: false, tilt: 0 };
{
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  canvas.addEventListener('wheel', (e) => {
    if (renderer.xr.isPresenting) return; e.preventDefault(); e.stopImmediatePropagation();
    const d = camera.position.distanceTo(controls.target), dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
    cine.goal = clamp((cine.goal ?? d) * Math.exp(clamp(dy, -240, 240) * 0.003), controls.minDistance, controls.maxDistance);
    ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera); plane.constant = -controls.target.y;
    cine.hasAnchor = !!ray.ray.intersectPlane(plane, cine.anchor) && cine.anchor.distanceTo(camera.position) < 8000; cine.tilt = 1; tween = null;
    controls.dispatchEvent({ type: 'start' }); // counts as the user steering (pauses follow-cam auto-framing)
  }, { capture: true, passive: false });
}
const _co = new THREE.Vector3(), _cs = new THREE.Spherical();
function panGlide(dt) { // after a fling the map keeps sliding and eases to a stop (~1 s)
  const sp = pan.vel.length(); if (sp < 0.5) { pan.vel.set(0, 0, 0); return; }
  const lim = HALF - 50, step = pan.vel.clone().multiplyScalar(dt), t = controls.target;
  if (Math.abs(t.x + step.x) > lim) { step.x = 0; pan.vel.x = 0; } if (Math.abs(t.z + step.z) > lim) { step.z = 0; pan.vel.z = 0; } // stay inside the map
  t.add(step); camera.position.add(step); pan.vel.multiplyScalar(Math.exp(-dt * 3.2));
}
function cineZoom(dt) {
  if (cine.goal === null) return;
  const t = controls.target, d = camera.position.distanceTo(t), nd = d + (cine.goal - d) * (1 - Math.exp(-dt * 11)), r = nd / d;
  _co.copy(camera.position).sub(t);
  if (cine.hasAnchor) { const pull = 1 - r; _cs.setFromVector3(_co); t.x += (cine.anchor.x - t.x) * pull; t.z += (cine.anchor.z - t.z) * pull; } // the point under the cursor stays put
  _cs.setFromVector3(_co); _cs.radius = nd;
  // swoop: close in = flatter (more horizon), far out = steeper (more map). Only while zooming, so it never fights your own tilting.
  const want = clamp(1.38 - 0.16 * Math.log10(Math.max(8, nd) / 8), 0.6, 1.38); let dphi = want - _cs.phi;
  if ((cine.goal < d && dphi < 0) || (cine.goal > d && dphi > 0)) dphi = 0; // zooming in only ever levels the view; zooming out only tips it down
  _cs.phi += dphi * Math.min(1, dt * 3.6) * cine.tilt; _cs.phi = clamp(_cs.phi, controls.minPolarAngle, controls.maxPolarAngle);
  camera.position.copy(t).add(_co.setFromSpherical(_cs));
  cine.tilt = Math.max(0, cine.tilt - dt * 1.2);
  if (Math.abs(nd - cine.goal) < Math.max(0.05, cine.goal * 0.002)) cine.goal = null;
}
const pan = { vel: new THREE.Vector3(), samples: [] }; // momentum after a grab, so a flick glides you across the city
{ // Hold (~0.18 s) then drag = grab the map and slide it under your finger/cursor; let go while moving and it glides on. Shift+drag does it instantly. A plain drag still orbits 360°.
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(), hit = new THREE.Vector3(), anchor = new THREE.Vector3();
  let holdT = null, start = null, grabbing = false, pid = -1;
  const cast = (e, out) => { ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera); return ray.ray.intersectPlane(plane, out) && out.distanceTo(camera.position) < 6000; };
  const begin = (e) => { plane.set(new THREE.Vector3(0, 1, 0), -controls.target.y); if (!cast(e, anchor)) return false; grabbing = true; controls.enabled = false; canvas.style.cursor = 'grabbing'; life?.select(null); return true; };
  const end = () => { clearTimeout(holdT); holdT = null;
    if (grabbing) { grabbing = false; controls.enabled = true; canvas.style.cursor = '';
      const now = performance.now(), recent = pan.samples.filter((q) => now - q.t < 110); // fling: average speed over the last ~0.1 s
      if (recent.length >= 2 && now - recent[recent.length - 1].t < 60) { const a = recent[0], b = recent[recent.length - 1], dt = Math.max(16, b.t - a.t) / 1000; pan.vel.set((b.x - a.x) / dt, 0, (b.z - a.z) / dt); if (pan.vel.length() > 1500) pan.vel.setLength(1500); } }
    pan.samples.length = 0; start = null; };
  canvas.addEventListener('pointerdown', (e) => {
    pan.vel.set(0, 0, 0); if (e.button !== 0 || renderer.xr.isPresenting) return; pid = e.pointerId; start = [e.clientX, e.clientY];
    if (e.shiftKey) { if (begin(e)) { e.stopImmediatePropagation(); canvas.setPointerCapture(pid); } return; }
    holdT = setTimeout(() => { holdT = null; if (start && begin({ clientX: start[0], clientY: start[1] })) { canvas.style.cursor = 'grabbing'; try { canvas.setPointerCapture(pid); } catch {} } }, 180);
  }, true);
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pid) return;
    if (holdT && start && Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 12) { clearTimeout(holdT); holdT = null; } // moved off straight away: it's an orbit
    if (!grabbing) return; if (!cast(e, hit)) return; const d = anchor.clone().sub(hit); d.y = 0; if (d.length() > 600) d.setLength(600); camera.position.add(d); controls.target.add(d); // anchor stays under the pointer (capped near the horizon)
    pan.samples.push({ t: performance.now(), x: controls.target.x, z: controls.target.z }); if (pan.samples.length > 12) pan.samples.shift();
  });
  for (const t of ['pointerup', 'pointercancel']) addEventListener(t, (e) => { if (e.pointerId === pid) end(); });
}
const rt = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, rt); composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.3, 0.7, 0.92); composer.addPass(bloom); composer.addPass(new OutputPass());
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight); });

// ───────── sky + light ─────────
const sky = new Sky(); sky.scale.setScalar(30000); scene.add(sky);
const su = sky.material.uniforms; su.turbidity.value = 6; su.mieCoefficient.value = 0.005; su.mieDirectionalG.value = 0.85;
const sun = new THREE.DirectionalLight(0xffffff, 3); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -260, right: 260, top: 260, bottom: -260, near: 1, far: 1600 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.35;
scene.add(sun, sun.target);
const moon = new THREE.DirectionalLight(0x6f8cff, 0.2); moon.position.set(500, 800, -300); scene.add(moon);
const hemi = new THREE.HemisphereLight(0x9ec3ff, 0x4a3d2e, 0.1); scene.add(hemi);
// Image-based light: the live sky is rendered into an environment map, so shade takes the sky's colour and glass/metal reflect it.
const pmrem = new THREE.PMREMGenerator(renderer), envScene = new THREE.Scene(), envSky = new Sky(); envSky.material = sky.material; envSky.scale.setScalar(1000); envScene.add(envSky);
const envGround = new THREE.Mesh(new THREE.SphereGeometry(400, 24, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x3b3a33, side: THREE.BackSide, toneMapped: false, fog: false })); envScene.add(envGround);
let envRT = null, envKey = '', envT = 0;
function updateEnvMap(dt, force) { if (!force && (envT -= dt) > 0) return; envT = 0.5; const k = [env.sunDir.x, env.sunDir.y, env.sunDir.z, wx.cloud, wx.mist].map((v) => v.toFixed(2)).join(); if (k === envKey) return; envKey = k; const rt = pmrem.fromScene(envScene, 0, 0.1, 2000); envRT?.dispose(); envRT = rt; scene.environment = rt.texture; }
// Real sun path for Uran's latitude; the season picks the day of the year (winter sun stays lower and further south).
const LAT = ((man.origin?.lat ?? 18.885) * Math.PI) / 180, DOY = { winter: 349, summer: 121, monsoon: 196 };
const todayDOY = Math.floor((Date.now() - Date.UTC(new Date().getFullYear(), 0, 0)) / 864e5);
const decl = () => ((23.44 * Math.PI) / 180) * Math.sin((2 * Math.PI * (284 + (wx.seasonMode && wx.seasonMode !== 'auto' ? DOY[wx.season] : todayDOY))) / 365);
function solarDir(h, out) { const d = decl(), H = ((h - 12) * 15 * Math.PI) / 180, se = Math.sin(LAT) * Math.sin(d) + Math.cos(LAT) * Math.cos(d) * Math.cos(H), el = Math.asin(se); let az = Math.acos(clamp((Math.sin(d) - se * Math.sin(LAT)) / (Math.cos(el) * Math.cos(LAT) + 1e-6), -1, 1)); if (H > 0) az = 2 * Math.PI - az; return out.set(Math.cos(el) * Math.sin(az), se, -Math.cos(el) * Math.cos(az)); }
function sunTimes() { const d = decl(), w = (Math.acos(clamp(-Math.tan(LAT) * Math.tan(d), -1, 1)) * 180) / Math.PI / 15; return { rise: 12 - w, set: 12 + w }; }
const _sr = new THREE.Vector3(), _su = new THREE.Vector3(), _ss = new THREE.Vector3(), _Y = new THREE.Vector3(0, 1, 0);
const stars = (() => { const g = new THREE.BufferGeometry(), p = []; for (let i = 0; i < 2000; i++) { const u = Math.random() * 6.283, v = Math.acos(Math.random() * 0.95 + 0.05), r = 20000; p.push(Math.cos(u) * Math.sin(v) * r, Math.cos(v) * r, Math.sin(u) * Math.sin(v) * r); } g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); const m = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xdfe8ff, size: 1.8, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false })); scene.add(m); return m; })();
const nightU = { value: 0 }, env = { hour: 17.5, sunDir: new THREE.Vector3(), sunCol: new THREE.Color() };
const wx = { cloud: 0.1, rain: 0, mist: 0, flash: 0, wet: 0, wind: 0.3, day: 1, mode: 'auto', state: 'clear', label: 'Clear' }; // shared weather state (see weather.js)
const wetU = { value: 0 };
const nightFog = new THREE.Color(0x070b16), dayFog = new THREE.Color(0x9fb8cc), goldFog = new THREE.Color(0xf0a06a), sunWhite = new THREE.Color(1, 0.96, 0.9), sunOrange = new THREE.Color(1, 0.55, 0.25);

// ───────── terrain ─────────
const GLSL_NOISE = /* glsl */`
float h21(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
`;
// Split one huge grid mesh into n×n index ranges that share the same vertex buffers, so off-screen parts are skipped. Looks identical.
function chunkGrid(geo, mat, extent, n, keep, setup) {
  const P = geo.attributes.position.array, I = geo.index.array, cells = Array.from({ length: n * n }, () => []);
  for (let i = 0; i < I.length; i += 3) { const a = I[i], b = I[i + 1], c = I[i + 2]; if (keep && !(keep(a) || keep(b) || keep(c))) continue; const cx = (P[a * 3] + P[b * 3] + P[c * 3]) / 3, cz = (P[a * 3 + 2] + P[b * 3 + 2] + P[c * 3 + 2]) / 3, u = Math.min(n - 1, Math.max(0, Math.floor((cx / extent + 0.5) * n))), v = Math.min(n - 1, Math.max(0, Math.floor((cz / extent + 0.5) * n))); cells[v * n + u].push(a, b, c); }
  for (const idx of cells) {
    if (!idx.length) continue; const g = new THREE.BufferGeometry(); for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]); g.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1));
    const box = new THREE.Box3(), q = new THREE.Vector3(); for (const i of idx) box.expandByPoint(q.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2])); box.min.y -= 3; box.max.y += 3; g.boundingBox = box; g.boundingSphere = box.getBoundingSphere(new THREE.Sphere()); // slack for waves and tide
    const m = new THREE.Mesh(g, mat); setup?.(m); scene.add(m);
  }
}
const terrainMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 });
terrainMat.onBeforeCompile = (sh) => {
  sh.uniforms.uSat = { value: satTex }; sh.uniforms.uMask = { value: maskTex }; sh.uniforms.uAO = { value: aoTex }; sh.uniforms.uWet = wetU;
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP=(modelMatrix*vec4(transformed,1.)).xyz;');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWP; uniform sampler2D uSat,uMask,uAO; uniform float uWet;\n${GLSL_NOISE}`)
    .replace('#include <map_fragment>', `#include <map_fragment>
    {
      vec2 uv=(vWP.xz+${HALF.toFixed(1)})/${(2 * HALF).toFixed(1)};
      vec3 sat=texture2D(uSat,uv).rgb; vec4 mk=texture2D(uMask,uv); float ao=texture2D(uAO,uv).r;
      float sdf=(mk.r*255.-128.)/127.*200.; float d=length(cameraPosition-vWP);
      float n=vn(vWP.xz*.4)*.5+vn(vWP.xz*1.9)*.3+vn(vWP.xz*8.)*.2; float fade=1.-smoothstep(80.,900.,d);
      sat*=mix(1.,.7+.6*n,fade);
      sat=mix(sat,sat*vec3(.85,1.06,.8)*(.75+.5*vn(vWP.xz*2.3)),mk.g*fade*.65);
      vec3 seabed=vec3(.15,.18,.16)*(.7+.3*n);
      { // close to the camera: soil, grass and grit under the 10 m satellite colour, keeping its brightness
        float near=1.-smoothstep(25.,240.,d), sl=dot(sat,vec3(.3,.59,.11))+1e-3;
        float grassy=clamp(smoothstep(-.005,.05,sat.g-max(sat.r,sat.b)*.96)*.8+.25*vn(vWP.xz*.35)-.1,0.,1.);
        vec3 soil=vec3(.40,.31,.22)*(.78+.44*vn(vWP.xz*.9)), grass=vec3(.17,.23,.09)*(.72+.56*vn(vWP.xz*1.3+7.));
        vec3 det=mix(soil,grass,grassy); det*=sl/(dot(det,vec3(.3,.59,.11))+1e-3);
        det*=1.-.28*step(.9,h21(floor(vWP.xz*5.)))*(1.-smoothstep(10.,45.,d));
        sat=mix(sat,det,near*.7);
        sat*=mix(1.,.82,near); }
      sat=mix(sat,seabed,smoothstep(2.,-6.,sdf));
      sat=mix(sat,sat*.82,smoothstep(14.,0.,sdf)*step(0.,sdf)*.5);
      sat*=1.-.32*uWet; sat=mix(sat,sat*vec3(.9,1.0,1.04),uWet*.5); // wet ground: darker, a touch cooler
      diffuseColor.rgb=sat*mix(1.,ao,.9);
    }`);
};
{
  const SEG = GW - 1, g = new THREE.PlaneGeometry(SEG * RES, SEG * RES, SEG, SEG); g.rotateX(-Math.PI / 2);
  const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, HF[i]);
  g.computeVertexNormals(); chunkGrid(g, terrainMat, SEG * RES, 4, null, (m) => (m.receiveShadow = true));
  // apron: coarse ring beyond the data, edge-clamped, sunk 3 m so it never fights the main mesh
  const AS = 80, ag = new THREE.PlaneGeometry(30000, 30000, AS, AS); ag.rotateX(-Math.PI / 2);
  const ap = ag.attributes.position, col = new Float32Array(ap.count * 3), land = new THREE.Color('#6d7a4c'), sea = new THREE.Color('#26403f');
  for (let i = 0; i < ap.count; i++) { const x = clamp(ap.getX(i), -HALF + 5, HALF - 5), z = clamp(ap.getZ(i), -HALF + 5, HALF - 5); ap.setY(i, groundH(x, z) - 3); const c = sdfAt(x, z) < 0 ? sea : land; col.set([c.r, c.g, c.b], i * 3); }
  ag.setAttribute('color', new THREE.BufferAttribute(col, 3)); ag.computeVertexNormals();
  scene.add(new THREE.Mesh(ag, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })));
}

// ───────── water ─────────
const GLSL_W = /* glsl */`
uniform sampler2D uMap;
float s01(float a,float b,float x){float t=clamp((x-a)/(b-a),0.,1.);return t*t*(3.-2.*t);}
vec4 info(vec2 p){ vec2 uv=clamp((p+${HALF.toFixed(1)})/${(2 * HALF).toFixed(1)},0.,1.); vec4 t=texture2D(uMap,uv); return vec4((t.r*255.-128.)/127.*200.,t.g,t.b,t.a); }
float wave(vec2 p,vec2 dir,float f,float a,float s,float t,inout vec2 g){float ph=dot(p,dir)*f+t*s;g+=dir*f*a*cos(ph);return a*sin(ph);}
float waves(vec2 p,float t,float sdf,out vec2 g){
  g=vec2(0.);float h=0.;
  h+=wave(p,normalize(vec2(-1.,.5)),.045,.35,.9,t,g);
  h+=wave(p,normalize(vec2(-1.,-.3)),.08,.2,1.2,t,g);
  h+=wave(p,normalize(vec2(-.5,.8)),.15,.1,1.7,t,g);
  float damp=mix(.2,1.,s01(0.,50.,-sdf)); g*=damp; return h*damp; }
`;
const waterMat = new THREE.ShaderMaterial({
  transparent: true,
  uniforms: { uMap: { value: maskTex }, uTime: { value: 0 }, uTide: { value: 0 }, uSunDir: { value: new THREE.Vector3() }, uSunCol: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uZenith: { value: new THREE.Color() }, uDeep: { value: new THREE.Color('#165a78') }, uShallow: { value: new THREE.Color('#58b4ac') }, uMud: { value: new THREE.Color('#6e6a4e') }, uFogColor: { value: new THREE.Color() }, uFogDensity: { value: 0.0007 }, uLight: { value: 1 } },
  vertexShader: GLSL_W + /* glsl */`
    uniform float uTime,uTide; varying vec3 vW;
    void main(){ vec4 wp=modelMatrix*vec4(position,1.); vec4 inf=info(wp.xz); vec2 g; float h=waves(wp.xz,uTime,inf.x,g); wp.y+=uTide+h; vW=wp.xyz; gl_Position=projectionMatrix*viewMatrix*wp; }`,
  fragmentShader: GLSL_W + /* glsl */`
    uniform float uTime,uFogDensity,uLight; uniform vec3 uSunDir,uSunCol,uHorizon,uZenith,uDeep,uShallow,uMud,uFogColor; varying vec3 vW;
    void main(){
      vec3 V=normalize(cameraPosition-vW); float camD=length(cameraPosition-vW); float rip=.03*(1.-s01(10.,90.,camD));
      vec4 inf=info(vW.xz); vec2 gg; waves(vW.xz,uTime,inf.x,gg);
      vec3 N=normalize(vec3(-gg.x,1.,-gg.y)+rip*vec3(sin(vW.x*.9+uTime*1.3)+sin(vW.z*1.3-uTime),0.,cos(vW.z*.8+uTime*1.1)+cos(vW.x*1.1+uTime*.7)));
      float fres=pow(1.-max(dot(N,V),0.),3.)*.9+.1; vec3 R=reflect(-V,N);
      vec3 skyC=mix(uHorizon,uZenith,clamp(R.y*1.6,0.,1.));
      float spec=pow(max(dot(R,uSunDir),0.),350.)*3.+pow(max(dot(R,uSunDir),0.),10.)*.12;
      float sdf=inf.x; float shallow=1.-s01(0.,120.,-sdf); shallow=max(shallow,inf.w);
      float mudF=s01(-.5,40.,sdf);            // tidal flats just off the shore are muddy
      vec3 body=mix(uDeep,uShallow,shallow); body=mix(body,uMud,mudF*.55*(1.-s01(0.,260.,-sdf))); body*=uLight;
      vec3 col=mix(body,skyC,fres)+spec*uSunCol;
      float band=1.-s01(0.,3.,abs(sdf+.5+1.5*sin(uTime*.7+vW.z*.08))); float n=sin(vW.x*1.7+uTime)*sin(vW.z*1.9-uTime*.8);
      col+=band*s01(-.3,.6,n)*.3*uLight*(1.-s01(60.,300.,camD));
      float a=clamp(mix(.94,.5,shallow)+fres*.2,0.,1.); float f=1.-exp(-pow(camD*uFogDensity,2.)); col=mix(col,uFogColor,f);
      gl_FragColor=vec4(col,a); }`,
});
{
  const WS = 2 * HALF + 400, wg = new THREE.PlaneGeometry(WS, WS, 720, 720).rotateX(-Math.PI / 2), wp = wg.attributes.position;
  // water that sits under dry inland ground can never be seen (tide + waves stay below 1.2 m), so don't draw it
  const wet = new Uint8Array(wp.count); for (let i = 0; i < wp.count; i++) { const x = wp.getX(i), z = wp.getZ(i); wet[i] = Math.abs(x) > HALF - 20 || Math.abs(z) > HALF - 20 || groundH(x, z) < 2.5 || sdfAt(x, z) < 30 ? 1 : 0; }
  chunkGrid(wg, waterMat, WS, 4, (i) => wet[i], (m) => (m.renderOrder = 1));
  const w2 = new THREE.Mesh(new THREE.PlaneGeometry(40000, 40000, 8, 8).rotateX(-Math.PI / 2), waterMat); w2.position.y = -0.05; w2.renderOrder = 0; scene.add(w2);
}

// ───────── environment ─────────
const lampMats = [];
function updateEnvironment(hour) {
  env.hour = hour; solarDir(hour, env.sunDir);
  const elev = env.sunDir.y, day = smooth(-0.05, 0.25, elev), gold = Math.exp(-(((elev - 0.08) / 0.16) ** 2)), night = 1 - day; nightU.value = night;
  wx.day = day; const cl = wx.cloud;
  su.sunPosition.value.copy(env.sunDir); su.rayleigh.value = (lerp(0.3, 2.0, day) + gold * 1.2) * (1 - 0.45 * cl); su.turbidity.value = 3.4 + cl * 10; su.mieCoefficient.value = 0.005 + cl * 0.02;
  const fog = new THREE.Color().copy(nightFog).lerp(dayFog, day).lerp(goldFog, gold * 0.75 * day * (1 - cl * 0.7));
  fog.lerp(new THREE.Color(0.42, 0.46, 0.5).multiplyScalar(0.25 + 0.75 * day), cl * 0.5 + wx.mist * 0.3).addScalar(wx.flash * 0.3); scene.fog.color.copy(fog);
  env.sunCol.copy(sunWhite).lerp(sunOrange, gold); sun.color.copy(env.sunCol); sun.intensity = 4.6 * smooth(-0.02, 0.2, elev) * (1 - 0.72 * cl);
  { // shadow camera snapped to its own texel grid, so shadow edges stay still while the camera moves
    const sc = sun.shadow.camera, tx = (sc.right - sc.left) / sun.shadow.mapSize.x, p = controls.target;
    if (Math.abs(env.sunDir.y) < 0.995) { _sr.crossVectors(env.sunDir, _Y).normalize(); _su.crossVectors(_sr, env.sunDir).normalize(); _ss.set(0, 0, 0).addScaledVector(_sr, Math.round(p.dot(_sr) / tx) * tx).addScaledVector(_su, Math.round(p.dot(_su) / tx) * tx).addScaledVector(env.sunDir, p.dot(env.sunDir)); } else _ss.copy(p);
    sun.target.position.copy(_ss); sun.position.copy(_ss).addScaledVector(env.sunDir, 600); }
  moon.intensity = 0.3 * night * (1 - 0.6 * cl); hemi.intensity = (lerp(0.05, 0.14, day) + gold * 0.06) * (1 - 0.2 * cl) + wx.flash * 2.5; scene.environmentIntensity = lerp(0.16, 0.34, day) * (1 - 0.15 * cl) + night * 0.12; envGround.material.color.setRGB(0.23, 0.22, 0.19).multiplyScalar(0.15 + 0.85 * day); renderer.toneMappingExposure = lerp(0.78, 0.9, day) - 0.13 * smooth(0.35, 0.85, elev); // high sun: less exposure, so midday isn't bleached
  stars.material.opacity = clamp(night * 1.3 - 0.3, 0, 1) * (1 - cl);
  const u = waterMat.uniforms; u.uSunDir.value.copy(env.sunDir); u.uSunCol.value.copy(env.sunCol).multiplyScalar(smooth(-0.02, 0.15, elev) * (1 - 0.85 * cl));
  u.uHorizon.value.copy(fog); u.uZenith.value.setRGB(0.12, 0.3, 0.6).multiplyScalar(day * 0.8 + 0.03); u.uFogColor.value.copy(fog); u.uLight.value = lerp(0.25, 1, day);
  bloom.strength = 0.2 + night * 0.22;
}

// ───────── buildings / roads materials ─────────
const bMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
bMat.onBeforeCompile = (sh) => {
  // Facades (our own procedural shader, in the spirit of Mumbai 3D's): per-type window grids with windows set back into the wall
  // (a parallax offset shows the reveals and the room behind), grills, curtains, balconies with washing, shop shutters and
  // signboards, doors, concrete sunshades, slab lines, repaint patches, monsoon streaks and grime. Detail fades out with distance.
  sh.uniforms.uNight = nightU;
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aInfo; varying vec4 vInfo; varying vec3 vWP; varying vec3 vWN;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvInfo=aInfo; vWP=(modelMatrix*vec4(transformed,1.)).xyz; vWN=normalize(mat3(modelMatrix)*objectNormal);');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
uniform float uNight; varying vec4 vInfo; varying vec3 vWP; varying vec3 vWN;
${GLSL_NOISE}
float rectAA(vec2 p, vec2 lo, vec2 hi, vec2 w){ vec2 a = smoothstep(lo - w, lo + w, p) * (1. - smoothstep(hi - w, hi + w, p)); return a.x * a.y; }`)
    .replace('#include <color_fragment>', `#include <color_fragment>
      float gGlass = 0., gRough = -1., gMetal = 0.; vec3 gEmit = vec3(0.);
      if (vInfo.z > .5) {
        float ty = floor(vInfo.z - .5), seed = vInfo.y, H = vInfo.w;
        vec3 Nw = normalize(vWN), Tw = normalize(vec3(-Nw.z, 0., Nw.x) + 1e-5);
        float u = dot(vWP.xz, Tw.xz), v = vWP.y - vInfo.x;
        vec3 Vd = normalize(vWP - cameraPosition);
        float ndv = max(-dot(Vd, Nw), .08), vt = dot(Vd, Tw), vb = Vd.y;
        vec3 base = diffuseColor.rgb;
        float age = h21(vec2(seed * 17.1, 3.3));
        float fh = 3.1, bay = 3.2, depth = .18, balc = 0., shop = 0., grill = 0.;
        vec2 lo = vec2(.28, .32), hi = vec2(.72, .80);
        if (ty < .5) { bay = 2.6; lo = vec2(.36, .38); hi = vec2(.64, .72); }                         // hut / shed: small windows
        else if (ty < 1.5) { bay = 3.0; grill = 1.; }                                                   // village house: barred windows
        else if (ty < 2.5) { bay = 3.0; grill = 1.; shop = 1.; }                                        // shop-house: shutter + signboard below
        else if (ty < 3.5) { bay = 3.4; balc = .32; lo = vec2(.22, .30); hi = vec2(.78, .82); depth = .22; } // apartment block
        else { bay = 5.5; fh = 3.8; lo = vec2(.08, .42); hi = vec2(.92, .82); depth = .12; }            // school / hall / works: ribbon windows
        vec2 cell = vec2(u / bay, v / fh), id = floor(cell), f = fract(cell), fw = fwidth(cell);
        float fine = 1. - smoothstep(.035, .07, max(fw.x, fw.y));                                             // small patterns only up close (no shimmer)
        float fade = 1. - smoothstep(.25, .7, max(fw.x, fw.y));
        float floors = max(1., floor((H - .4) / fh));
        float valid = step(0., v) * step(id.y, floors - .5) * step(v, H - .6);
        float colH = h21(vec2(id.x, seed * 31.)), colH2 = h21(vec2(id.x * 1.7 + 3., seed * 13.)), wh = h21(id + seed * 41.);
        float isBalc = step(colH, balc) * step(.5, id.y);
        float isShop = shop * step(id.y, .5);
        float isDoor = (1. - shop) * step(id.y, .5) * step(h21(vec2(id.x * 3.1, seed)), .22) * step(ty, 2.5);
        if (isBalc > .5) { lo = vec2(.06, .0); hi = vec2(.94, .96); depth = 1.2; }
        if (isShop > .5) { lo = vec2(.06, .0); hi = vec2(.94, .78); depth = .25; }
        if (isDoor > .5) { lo = vec2(.34, .0); hi = vec2(.66, .78); depth = .15; }
        float blank = step(colH2, ty < 1.5 ? .35 : .12) * (1. - isShop) * (1. - isDoor);
        vec2 off = clamp(vec2(vt, vb) / ndv * depth / vec2(bay, fh), -2., 2.), fg = f + off;
        float open = rectAA(f, lo, hi, fw * .75) * valid * (1. - blank);
        float back = rectAA(fg, lo, hi, fw * .75);

        // the wall itself
        vec3 wall = base;
        wall *= 1. - .12 * (1. - smoothstep(0., .06, f.y)) * step(.5, id.y) * fade;                           // floor-slab line
        wall *= .92 + .16 * h21(floor(vec2(u / 7. + seed * 9., v / 8.)));                                       // repainted patches that never quite match
        wall *= .93 + .10 * vn(vec2(u * .45 + seed * 7., v * .4));                                              // plaster
        float streak = vn(vec2(u * 1.3 + seed * 5., v * .06));
        float runs = smoothstep(.45, .9, streak) * (smoothstep(H, H - 9., v) * .8 + (1. - smoothstep(0., .45, f.y)) * .5 * step(.5, id.y));
        wall = mix(wall, wall * vec3(.62, .68, .60), clamp(runs * (.35 + .65 * age), 0., 1.) * .55);           // green-black monsoon streaks
        wall *= mix(.68, 1., smoothstep(0., 1.4, v));                                                           // splash grime at the foot
        float chajja = (1. - blank) * step(hi.y, f.y) * (1. - smoothstep(hi.y + .02, hi.y + .12, f.y)) * step(lo.x - .08, f.x) * step(f.x, hi.x + .08) * valid * step(isShop + isBalc + isDoor, .5);
        wall *= 1. - .38 * chajja * fade;                                                                       // concrete sunshade over each window
        if (isShop > .5) {
          vec3 sc = mix(vec3(.62, .18, .13), vec3(.13, .30, .52), h21(vec2(seed, 4.))); sc = mix(sc, vec3(.75, .58, .16), step(.66, h21(vec2(seed, 9.))));
          float sb = step(.80, f.y) * step(f.y, .97), letters = step(.5, h21(floor(vec2(u * 1.7, f.y * 24.)))) * step(.85, f.y) * step(f.y, .92) * fine;
          wall = mix(wall, sc * (.8 + .2 * age), sb * .9); wall = mix(wall, vec3(.92, .9, .84), sb * letters * .75 * fade);  // a dusty painted signboard
        }

        // what sits behind the opening
        vec3 inner; float lit = step(.62, wh);
        if (isShop > .5) {
          float up = step(.45, h21(vec2(id.x * 2.3, seed)));
          vec3 shut = mix(vec3(.45, .47, .48), vec3(.30, .42, .50), step(.6, h21(vec2(seed, 2.)))) * (.82 + .18 * mix(.5, step(.5, fract(fg.y * 14.)), fine));
          inner = mix(shut, vec3(.10, .09, .07) + vec3(.45, .38, .26) * lit, up);                               // rolling shutter, or the shop open inside
        } else if (isBalc > .5) {
          inner = mix(base * .55, vec3(.07, .09, .11), rectAA(fg, vec2(.25, 0.), vec2(.75, .82), fw));          // back wall with a glazed door
        } else if (isDoor > .5) {
          inner = mix(vec3(.32, .20, .12), vec3(.22, .28, .30), step(.5, h21(vec2(seed, 7.)))) * (.8 + .2 * step(.5, fract(fg.x * 4.)));
        } else {
          float cur = step(.55, h21(id * 1.3 + seed));
          inner = mix(vec3(.05, .07, .09), mix(vec3(.55, .45, .35), vec3(.35, .45, .55), h21(id + 2.)) * .5, cur * .8);  // dark room, or curtains
          inner = mix(inner, vec3(.16, .2, .24), step(.8, wh) * (1. - cur) * .6);                               // some panes catch the sky
          gGlass = 1.;
        }
        vec3 reveal = wall * (fg.y < lo.y ? .9 : fg.y > hi.y ? .45 : .62);                                       // sill, soffit, jambs
        vec3 rec = mix(reveal, inner, back);
        if (isShop + isBalc + isDoor < .5) {
          float frame = 1. - rectAA(f, lo + .025, hi - .025, fw);
          float bars = grill * step(.86, fract((f.x - lo.x) / (hi.x - lo.x) * 6.)) * fine;
          rec = mix(rec, vec3(.17, .19, .19), clamp(frame + bars, 0., 1.) * .8);                               // frame and window bars
        }
        if (isBalc > .5) {
          float rail = step(f.y, .36), post = step(.86, fract(f.x * 14.)) * fine;
          rec = mix(rec, base * .85, rail * (.6 + .4 * post));                                                   // balcony parapet and railing
          float wash = step(.36, f.y) * step(f.y, .56) * step(.68, h21(floor(vec2(f.x * 7., id.y)) + seed));
          rec = mix(rec, mix(vec3(.80, .22, .25), vec3(.20, .40, .75), h21(id + 5.)), wash * .8);                // clothes drying
        }
        float o = open * fade;
        vec3 col = mix(wall, rec, o);
        float meanOpen = (hi.x - lo.x) * (hi.y - lo.y) * .7;
        col = mix(mix(wall, wall * .58, meanOpen * valid), col, fade);                                           // far away: just the facade's average tone
        diffuseColor.rgb = col;
        float onN = step(.55, h21(id + seed * 7. + 1.));
        gEmit = o * back * onN * uNight * step(.5, gGlass + isShop + isBalc) * mix(vec3(1., .72, .38), vec3(.55, .7, 1.), step(.85, h21(id + 9.))) * .9;
        gGlass *= o * back;
      } else if (vInfo.z < -.5) {                                                                               // roofs
        float rk = -vInfo.z, seed = vInfo.y; vec3 Nw = normalize(vWN), p = vWP, base = diffuseColor.rgb;
        float close = 1. - smoothstep(.12, .5, length(fwidth(p.xz)));                                          // metres of roof per pixel
        if (Nw.y < .5) { base *= .9 + .1 * vn(p.xz * .7 + p.y); }                                              // parapet sides
        else if (rk < 1.5) {                                                                                   // Mangalore tiles: courses, ribs, lichen
          vec2 sd = normalize(Nw.xz + 1e-5); float along = dot(p.xz, sd) / .34, across = dot(p.xz, vec2(-sd.y, sd.x)) / .26;
          float ri = floor(along), lap = smoothstep(0., .28, fract(along)), rib = .86 + .14 * sin((across + .5 * mod(ri, 2.)) * 6.2832);
          base *= mix(1., (.74 + .26 * lap) * rib * (.9 + .18 * h21(vec2(ri, floor(across + .5 * mod(ri, 2.))) + seed)), close);
          base = mix(base, base * vec3(.42, .40, .38), smoothstep(.45, .85, vn(p.xz * .25 + seed * 9.)) * .6);
        } else if (rk < 2.5) {                                                                                 // tin sheets: corrugations, seams, rust, tarps
          vec2 sd = normalize(Nw.xz + 1e-5); float across = dot(p.xz, vec2(-sd.y, sd.x));
          base *= mix(1., .88 + .12 * sin(across * 41.9), close) * (1. - .25 * step(.96, fract(across / .9)) * close);
          base = mix(base, vec3(.42, .24, .13), smoothstep(.5, .85, vn(p.xz * .3 + seed * 5.)) * .65);
          float tarp = step(h21(vec2(seed, 5.)), .16) * step(.45, vn(p.xz * .18 + seed * 3.));
          base = mix(base, vec3(.10, .26, .55) * (.85 + .15 * vn(p.xz * 2.)), tarp);                              // blue tarpaulin against the monsoon
          gRough = mix(.5, .8, tarp); gMetal = .35 * (1. - tarp);
        } else {                                                                                               // concrete terraces
          base *= .84 + .3 * h21(floor(p.xz / 4.2 + seed * 7.));                                                // waterproofing renewed in patches
          base = mix(base, base * vec3(.6, .64, .58), smoothstep(.55, .85, vn(p.xz * .21 + seed * 1.7)) * .5);  // damp, moss, soot
          base *= 1. - .1 * close * (step(.97, fract(p.x / 1.2)) + step(.97, fract(p.z / 1.2)));                 // screed joints
          base = mix(base, vec3(.82, .82, .8), step(h21(vec2(seed, 8.)), .14) * .7);                            // white heat-reflective paint
        }
        diffuseColor.rgb = base;
      }`)
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n      roughnessFactor = mix(roughnessFactor, .36, gGlass * .8); if (gRough >= 0.) roughnessFactor = gRough;')
    .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n      metalnessFactor = max(metalnessFactor, gMetal);')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n      totalEmissiveRadiance += gEmit;');
};
const rMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
rMat.onBeforeCompile = (sh) => {
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aUv2; attribute float aCls; varying vec2 vUv2; varying float vCls; varying vec3 vWP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvUv2=aUv2; vCls=aCls; vWP=(modelMatrix*vec4(transformed,1.)).xyz;');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vUv2; varying float vCls; varying vec3 vWP;\n${GLSL_NOISE}`)
    .replace('#include <map_fragment>', `#include <map_fragment>
      { float ac=abs(vUv2.x); diffuseColor.rgb*=.88+.24*vn(vWP.xz*.8);
        if (vCls>=9.) { float dash=step(.5,fract(vUv2.y/7.)); float center=step(ac,.035)*dash*step(10.5,vCls)*0.+step(ac,.03)*dash;
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.85,.8,.55),center*.8); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.8),step(.9,ac)*step(ac,.945)*.55); }
        diffuseColor.rgb*=1.-smoothstep(.85,1.,ac)*.25; }`);
};

// ───────── Stage 3: shared prop geometry / materials ─────────
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
const propMeshes = [], bldCent = [], roadSegs = []; let tideNow = 0;
const leafMat = new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide }), solidMat = new THREE.MeshStandardMaterial({ roughness: 0.85 });
const lampBulbMat = new THREE.MeshStandardMaterial({ color: 0xffe2a8, emissive: 0xffc46b, emissiveIntensity: 0 }); lampMats.push(lampBulbMat);
const G3 = {
  trunk: new THREE.CylinderGeometry(0.14, 0.27, 1, 5).translate(0, 0.5, 0),
  palmOld: (() => { const pos = [], F = 7; for (let i = 0; i < F; i++) { const a = (i / F) * 6.283, c = Math.cos(a), s = Math.sin(a); const root = [0, 0, 0], L = [c * 1.2 - s * 0.5, 0.35, s * 1.2 + c * 0.5], Rr = [c * 1.2 + s * 0.5, 0.35, s * 1.2 - c * 0.5], tip = [c * 3.1, -0.9, s * 3.1]; pos.push(...root, ...L, ...tip, ...root, ...tip, ...Rr); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g; })(),
  palm: (() => { // nine arching, drooping fronds with a slight V, plus a cluster of coconuts
    const pos = [], col = [], F = 7, S = 2;
    for (let f = 0; f < F; f++) { const a = (f / F) * 6.283 + Math.sin(f * 2.3) * 0.2, c = Math.cos(a), s = Math.sin(a), L = 3.0 + 0.5 * Math.sin(f * 1.7), lift = 0.7 + 0.3 * Math.cos(f * 3.1);
      const at = (t, side) => { const w = 0.62 * Math.sin(Math.PI * Math.min(1, t * 1.15)) * side, r = L * t, y = lift * t * 1.6 - 2.4 * t * t; return [c * r - s * w, y - Math.abs(w) * 0.22, s * r + c * w]; };
      for (let i = 0; i < S; i++) { const t0 = i / S, t1 = (i + 1) / S, k0 = 0.4 + 0.42 * t0, k1 = 0.4 + 0.42 * t1;
        for (const side of [-1, 1]) { const A = at(t0, 0), B = at(t1, 0), Cc = at(t1, side), D = at(t0, side); pos.push(...A, ...B, ...Cc, ...A, ...Cc, ...D); col.push(k0, k0, k0, k1, k1, k1, k1, k1, k1, k0, k0, k0, k1, k1, k1, k0, k0, k0); } } }
    const nut = new THREE.IcosahedronGeometry(0.16, 0).toNonIndexed(), np = nut.attributes.position;
    for (const [x, z] of []) for (let i = 0; i < np.count; i++) { pos.push(np.getX(i) + x, np.getY(i) - 0.25, np.getZ(i) + z); col.push(1.4, 0.75, 0.3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); const gi = mergeVertices(g, 1e-3); gi.computeVertexNormals(); return gi; })(),
  ball: (() => { // an irregular canopy: five lobes, jittered, darker underneath (self-shade baked into vertex colour)
    const lobes = [[0, 0.05, 0, 1], [0.55, -0.15, 0.2, 0.74], [-0.5, -0.1, -0.3, 0.78], [-0.1, -0.2, 0.55, 0.66]].map(([x, y, z, r], i) => new THREE.IcosahedronGeometry(r, 0).translate(x, y, z)); // 80 triangles, same as the old single sphere
    const g = mergeGeometries(lobes.map((l) => l.toNonIndexed())), p = g.attributes.position, col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), j = 1 + 0.13 * Math.sin(x * 7.1 + z * 5.3 + y * 3.7); p.setXYZ(i, x * j, y * j, z * j); const k = 0.42 + 0.42 * Math.min(1, Math.max(0, (y + 0.9) / 1.6)); col.set([k, k, k * 0.95], i * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); const gi = mergeVertices(g.deleteAttribute('normal'), 1e-3); gi.computeVertexNormals(); return gi; })(), // shared corners: ~6x fewer vertices to shade
  mang: new THREE.IcosahedronGeometry(1, 0),
  lamp: new THREE.CylinderGeometry(0.06, 0.09, 5.2, 6).translate(0, 2.6, 0), bulb: new THREE.SphereGeometry(0.28, 6, 4),
  tank: new THREE.CylinderGeometry(0.55, 0.55, 1.1, 10), box: new THREE.BoxGeometry(1, 1, 1),
};
const canopyMat = new THREE.MeshStandardMaterial({ roughness: 0.92, vertexColors: true, side: THREE.DoubleSide });
const PROP_DEF = { trunk: [G3.trunk, solidMat, true], palm: [G3.palm, canopyMat, true], ball: [G3.ball, canopyMat, true], mang: [G3.mang, leafMat, false], lamp: [G3.lamp, solidMat, false], bulb: [G3.bulb, lampBulbMat, false], tank: [G3.tank, solidMat, true], cabin: [G3.box, solidMat, true], door: [G3.box, solidMat, false], balc: [G3.box, solidMat, true] };
// Props are batched per 1 km tile with a tight bounding sphere, so tiles out of view (or outside the shadow box) are skipped.
// Small things also stop being drawn once they are too far away to make out. Trees and lamp bulbs (the night lights) always stay.
const PROP_FAR = { door: 380, balc: 520, tank: 800, lamp: 900, cabin: 1100, trunk: 2600 }, propCells = []; let propsOn = true, cullT = 0;
function addProps(t, props) {
  const N = 1, size = 1000 / N; // one batch per tile: draw calls cost more here than triangles do
  for (const k in props) {
    const d = props[k]; if (!d.n) continue; const [geo, mat, cast] = PROP_DEF[k], bins = Array.from({ length: N * N }, () => []);
    for (let i = 0; i < d.n; i++) { const u = Math.min(N - 1, Math.max(0, Math.floor((d.m[i * 16 + 12] - t.ox) / size))), v = Math.min(N - 1, Math.max(0, Math.floor((d.m[i * 16 + 14] - t.oz) / size))); bins[v * N + u].push(i); }
    for (const ids of bins) {
      if (!ids.length) continue; const mm = new Float32Array(ids.length * 16), cc = new Float32Array(ids.length * 3), box = new THREE.Box3(), q = new THREE.Vector3();
      ids.forEach((i, j) => { mm.set(d.m.subarray(i * 16, i * 16 + 16), j * 16); cc.set(d.c.subarray(i * 3, i * 3 + 3), j * 3); box.expandByPoint(q.set(d.m[i * 16 + 12], d.m[i * 16 + 13], d.m[i * 16 + 14])); });
      const im = new THREE.InstancedMesh(geo, mat, ids.length); im.instanceMatrix = new THREE.InstancedBufferAttribute(mm, 16); im.instanceColor = new THREE.InstancedBufferAttribute(cc, 3);
      im.castShadow = cast; im.receiveShadow = true; box.expandByScalar(9); im.boundingSphere = box.getBoundingSphere(new THREE.Sphere()); im.boundingBox = null; scene.add(im); propMeshes.push(im); propCells.push({ m: im, c: im.boundingSphere.center, r: im.boundingSphere.radius, far: PROP_FAR[k] || Infinity });
    }
  }
}
function cullProps(dt) { if ((cullT -= dt) > 0) return; cullT = 0.25; const p = camera.getWorldPosition(_cull); for (const e of propCells) e.m.visible = propsOn && p.distanceTo(e.c) - e.r < e.far; }
const _cull = new THREE.Vector3();

// ───────── tile streaming through a worker pool ─────────
const bMeshes = [], rMeshes = []; let nBuildings = 0;
const tiles = man.tiles.slice(); let startTarget = new THREE.Vector3(0, 0, 0);
const densest = tiles.reduce((a, b) => (b.nb > a.nb ? b : a), tiles[0]);
const town = new THREE.Vector3(densest.ox + 500, 0, densest.oz + 500);
tiles.sort((a, b) => Math.hypot(a.ox + 500 - town.x, a.oz + 500 - town.z) - Math.hypot(b.ox + 500 - town.x, b.oz + 500 - town.z));
const nWorkers = Math.max(2, Math.min(5, (navigator.hardwareConcurrency || 4) - 1)), workers = []; let next = 0, done = 0, ready = 0;
function pump(w) {
  if (next >= tiles.length) return; const t = tiles[next++];
  fetch(BASE + 'tiles/' + t.f).then((r) => r.arrayBuffer()).then((buf) => { w.cur = t; w.postMessage({ type: 'tile', id: t.f, ox: t.ox, oz: t.oz, buf }, [buf]); });
}
function addTile(t, res) {
  const cx = t.ox + 500, cz = t.oz + 500;
  if (res.b.pos.length) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(res.b.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(res.b.nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(res.b.col, 3)); g.setAttribute('aInfo', new THREE.BufferAttribute(res.b.inf, 4));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, 30, cz), 760); const m = new THREE.Mesh(g, bMat); m.castShadow = true; m.receiveShadow = true; scene.add(m); bMeshes.push(m);
  }
  if (res.r.pos.length) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(res.r.pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(res.r.col, 3)); g.setAttribute('aUv2', new THREE.BufferAttribute(res.r.uv, 2)); g.setAttribute('aCls', new THREE.BufferAttribute(res.r.cls, 1)); g.setIndex(new THREE.BufferAttribute(res.r.idx, 1));
    g.computeVertexNormals(); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, 30, cz), 900); const m = new THREE.Mesh(g, rMat); m.receiveShadow = true; scene.add(m); rMeshes.push(m);
  }
  nBuildings += t.nb; if (res.props) addProps(t, res.props); if (res.cent) for (let i = 0; i < res.cent.length; i += 2) bldCent.push(res.cent[i], res.cent[i + 1]); if (res.segs) roadSegs.push(res.segs);
}
const finished = new Promise((resolve) => {
  for (let i = 0; i < nWorkers; i++) {
    const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }); workers.push(w);
    w.onerror = (e) => console.error('worker error', e.message);
    w.onmessage = (ev) => {
      const m = ev.data;
      if (m.type === 'ready') { if (++ready === nWorkers) workers.forEach(pump); return; }
      if (m.error) console.error('tile', m.id, m.error); else addTile(w.cur, m);
      done++; progress(0.2 + 0.8 * (done / tiles.length), `Building tiles ${done}/${tiles.length}…`); if (done >= tiles.length) resolve(); else pump(w);
    };
    w.postMessage({ type: 'init', hf: HF.slice(), w: GW, half: HALF, res: RES, mk: mk.data.slice(), sat: satPix });
  }
});

// ───────── UI ─────────
const tagEls = []; for (let i = 0; i < 28; i++) { const d = document.createElement('div'); d.style.display = 'none'; $('#tags').appendChild(d); tagEls.push(d); }
const namedPois = man.pois.filter((p) => p.n && !/^(ATM|.*ATM)$/i.test(p.n)).map((p) => ({ n: p.n, x: p.p[0], z: p.p[1], k: p.k }));
let labelsOn = false; const _v = new THREE.Vector3(); // place names start hidden; Settings → Show → Place names turns them on
function updateLabels() {
  const alt = camera.position.y - groundH(camera.position.x, camera.position.z);
  if (!labelsOn || alt > 320) { tagEls.forEach((e) => (e.style.display = 'none')); return; }
  const t = controls.target, cand = namedPois.map((p) => ({ p, d: Math.hypot(p.x - camera.position.x, p.z - camera.position.z) })).filter((c) => c.d < 500).sort((a, b) => a.d - b.d);
  const placed = []; let n = 0;
  for (const c of cand) {
    if (n >= tagEls.length) break;
    _v.set(c.p.x, groundH(c.p.x, c.p.z) + 12, c.p.z).project(camera); if (_v.z > 1 || Math.abs(_v.x) > 1.1 || Math.abs(_v.y) > 1.1) continue;
    const sx = (_v.x * 0.5 + 0.5) * innerWidth, sy = (-_v.y * 0.5 + 0.5) * innerHeight;
    if (placed.some((q) => Math.abs(q[0] - sx) < 130 && Math.abs(q[1] - sy) < 22)) continue;
    placed.push([sx, sy]); const el = tagEls[n++]; el.style.display = 'block'; el.textContent = c.p.n.length > 34 ? c.p.n.slice(0, 32) + '…' : c.p.n; el.style.transform = `translate(${sx}px,${sy}px) translate(-50%,-100%)`;
  }
  for (let i = n; i < tagEls.length; i++) tagEls[i].style.display = 'none';
}
// viewpoints derived from the data
const shorePt = (() => { for (let x = town.x; x > -HALF + 20; x -= 10) if (sdfAt(x, town.z) < 0) return new THREE.Vector3(x, 0, town.z); return new THREE.Vector3(-HALF + 100, 0, town.z); })();
const wet = (() => { let sx = 0, sz = 0, n = 0; for (let j = 0; j < GW; j += 3) for (let i = 0; i < GW; i += 3) { if (mk.data[(j * GW + i) * 4 + 2] > 150) { sx += i; sz += j; n++; } } return n ? new THREE.Vector3((sx / n) * RES - HALF, 0, (sz / n) * RES - HALF) : new THREE.Vector3(0, 0, -2000); })();
// views are [x, height ABOVE GROUND, z] — Uran town really sits ~19 m above sea level
const views = [
  ['Overview', [0, 3300, 3100], [0, 0, 0]],
  ['Town', [town.x + 230, 150, town.z + 280], [town.x, 2, town.z]],
  ['Streets', [town.x + 40, 7, town.z + 45], [town.x, 3, town.z]],
  ['West shore', [shorePt.x - 220, 45, shorePt.z + 130], [shorePt.x + 100, 2, shorePt.z]],
  ['Wetlands', [wet.x + 600, 260, wet.z + 700], [wet.x, 0, wet.z]],
];
const gy = (x, z) => Math.max(groundH(x, z), 0);
let tween = null;
function fly(p, t) { tween = { t: 0, p0: camera.position.clone(), t0: controls.target.clone(), p1: new THREE.Vector3(p[0], gy(p[0], p[2]) + p[1], p[2]), t1: new THREE.Vector3(t[0], gy(t[0], t[2]) + t[1], t[2]) }; }
views.forEach(([n, p, t]) => { const b = document.createElement('button'); b.textContent = n; b.onclick = () => fly(p, t); $('#views').appendChild(b); });
camera.position.set(town.x + 700, 420, town.z + 800); controls.target.set(town.x, 0, town.z);
let hour = Math.round((sunTimes().set - 0.6) * 20) / 20, // open on golden hour, whatever the date
  _hour0 = 0, paused = false;
$('#time').oninput = (e) => { hour = +e.target.value; };
const presetHours = () => { const t = sunTimes(); return { Sunrise: t.rise + 0.2, Midday: 12.4, 'Golden hour': t.set - 0.6, Night: t.set + 2.6 }; };
document.querySelectorAll('[data-h]').forEach((b) => (b.onclick = () => { const p = presetHours()[b.textContent.trim()]; hour = p ?? +b.dataset.h; $('#time').value = hour; }));
$('#pause').onclick = () => { paused = !paused; $('#pause').textContent = paused ? '▶' : '⏸'; };
$('#tbld').onclick = (e) => { e.target.classList.toggle('on'); bMeshes.forEach((m) => (m.visible = e.target.classList.contains('on'))); };
$('#troad').onclick = (e) => { e.target.classList.toggle('on'); rMeshes.forEach((m) => (m.visible = e.target.classList.contains('on'))); };
$('#tprop').onclick = (e) => { e.target.classList.toggle('on'); propsOn = e.target.classList.contains('on'); cullT = 0; propMeshes.forEach((m) => (m.visible = propsOn)); };
$('#tlab').onclick = (e) => { e.target.classList.toggle('on'); labelsOn = e.target.classList.contains('on'); };
function setQuality(q) {
  const dpr = devicePixelRatio || 1; const P = { lite: [1, false, 1024, false], med: [Math.min(dpr, 1.25), true, 2048, true], high: [Math.min(dpr, 1.75), true, 4096, true] }[q];
  renderer.setPixelRatio(P[0]); composer.setPixelRatio(P[0]); composer.setSize(innerWidth, innerHeight); renderer.shadowMap.enabled = P[1]; sun.castShadow = P[1];
  sun.shadow.mapSize.set(P[2], P[2]); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } bloom.enabled = P[3];
  [bMat, rMat, terrainMat].forEach((m) => (m.needsUpdate = true));
}
const mobile = matchMedia('(pointer:coarse)').matches || (Math.min(screen.width, screen.height) > 100 && Math.min(screen.width, screen.height) < 600) || (navigator.deviceMemory && navigator.deviceMemory <= 4), q0 = new URLSearchParams(location.search).get('q') || (mobile ? 'lite' : 'med');
$('#quality').value = q0; $('#quality').onchange = (e) => setQuality(e.target.value); setQuality(q0);
let reduce = matchMedia('(prefers-reduced-motion: reduce)').matches; const setReduce = (v) => { reduce = v; document.body.classList.toggle('reduce', v); $('#breduce')?.classList.toggle('on', v); if (v) setDrift(false); }; $('#breduce').onclick = () => setReduce(!reduce);
const needle = $('#needle');
$('#compass').onclick = () => { const t = controls.target, d = Math.hypot(camera.position.x - t.x, camera.position.z - t.z), h = camera.position.y - groundH(t.x, t.z + d); life?.select(null); fly([t.x, Math.max(4, h), t.z + d], [t.x, t.y - groundH(t.x, t.z), t.z]); };
{ const hint = $('#hint'), gone = () => hint.classList.add('gone'); setTimeout(gone, 9000); for (const ev of ['pointerdown', 'wheel', 'keydown']) addEventListener(ev, () => setTimeout(gone, 1200), { once: true }); }
let drift = false; const setDrift = (v) => { drift = v; $('#bdrift')?.classList.toggle('on', v); }; $('#bdrift').onclick = () => setDrift(!drift); setReduce(reduce);
const keys = {}; addEventListener('keydown', (e) => { if (e.code.startsWith('Arrow')) e.preventDefault(); if (e.code === 'Space') { e.preventDefault(); $('#pause').click(); } keys[e.code] = true; }); addEventListener('keyup', (e) => (keys[e.code] = false));
const lat0 = man.origin.lat, lon0 = man.origin.lon;

// ───────── Stage 3: coast life-props (boats, jetty, drying racks, ferry) + infrastructure ─────────
const boatAnim = [], fleet = [], hullCols = ['#1d5fa8', '#c43a2f', '#f6d36b', '#2a9d8f', '#e07a1f', '#f4f4f0', '#3b6ea5'];
const hullGeo = (() => { const s = new THREE.Shape(); s.moveTo(-3.4, 1.1); s.lineTo(-3, 0); s.lineTo(2.9, 0); s.lineTo(4.8, 1.7); s.closePath(); return new THREE.ExtrudeGeometry(s, { depth: 1.9, bevelEnabled: false }).translate(0, 0, -0.95); })();
const fitGeo = (() => { const cab = new THREE.BoxGeometry(1.6, 1.3, 1.5).translate(-1.9, 1.8, 0), mast = new THREE.CylinderGeometry(0.05, 0.05, 3.4, 5).translate(0.2, 2.9, 0), deck = new THREE.BoxGeometry(4.6, 0.12, 2.05).translate(0.7, 1.35, 0); return mergeGeometries([cab, mast, deck]); })();
const hullMat = new THREE.MeshStandardMaterial({ roughness: 0.6 }), fitMat = new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.8 });
const wakeGeo = (() => { // a V of foam plus a faint churned strip behind the stern, fading to nothing (RGBA vertex colours)
  const pos = [], col = [], uv = [], idx = [], N = 14;
  const ribbon = (z0, z1, w0, w1, a0) => { const base = pos.length / 3; for (let i = 0; i <= N; i++) { const u = i / N, x = -3.3 - u * 18, z = z0 + (z1 - z0) * u, w = w0 + (w1 - w0) * u, al = a0 * Math.pow(1 - u, 1.4) * (0.82 + 0.18 * Math.sin(i * 2.3)); pos.push(x, 0, z - w, x, 0, z + w); uv.push(u * 2.2 + base * 0.013, 0, u * 2.2 + base * 0.013, 1); col.push(1, 1, 1, al, 1, 1, 1, al); if (i) { const k = base + (i - 1) * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } } };
  ribbon(0.7, 5.2, 0.22, 0.65, 1); ribbon(-0.7, -5.2, 0.22, 0.65, 1); ribbon(0, 0, 0.75, 1.9, 0.6);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g; })(), foamTex = (() => { const c = document.createElement('canvas'); c.width = 256; c.height = 64; const x = c.getContext('2d'); for (let i = 0; i < 420; i++) { const px = Math.random() * 256, py = 32 + (Math.random() - 0.5) * (Math.random() + 0.35) * 40, r = 1.5 + Math.random() * 6, gr = x.createRadialGradient(px, py, 0, px, py, r); gr.addColorStop(0, `rgba(255,255,255,${0.35 + Math.random() * 0.55})`); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(px - r, py - r, r * 2, r * 2); } const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t; })(), wakeMat = new THREE.MeshBasicMaterial({ color: 0xdfeaf0, map: foamTex, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 });
function makeBoat(i, scale = 1) { const g = new THREE.Group(); const h = new THREE.Mesh(hullGeo, hullMat.clone()); h.material.color.set(hullCols[i % hullCols.length]); const f = new THREE.Mesh(fitGeo, fitMat); h.castShadow = f.castShadow = true; h.receiveShadow = true; g.add(h, f); g.scale.setScalar(scale); scene.add(g); return g; }
const grad = (x, z) => { const e = 30, gx = sdfAt(x + e, z) - sdfAt(x - e, z), gz = sdfAt(x, z + e) - sdfAt(x, z - e), L = Math.hypot(gx, gz) || 1; return [-gx / L, -gz / L]; }; // points seaward
let ferry = null, ferryRoute = null, ferryS = 0, jettyPoint = null;
function buildCoast() {
  // 1) fishing landings: coast cells with the most houses nearby
  const CELLN = 100, cn = Math.ceil((2 * HALF) / CELLN), counts = new Uint16Array(cn * cn);
  for (let i = 0; i < bldCent.length; i += 2) { const a = Math.floor((bldCent[i] + HALF) / CELLN), b = Math.floor((bldCent[i + 1] + HALF) / CELLN); if (a >= 0 && b >= 0 && a < cn && b < cn) counts[b * cn + a]++; }
  const near = (x, z, r) => { let s = 0; const a = Math.floor((x + HALF) / CELLN), b = Math.floor((z + HALF) / CELLN), k = Math.ceil(r / CELLN); for (let j = b - k; j <= b + k; j++) for (let i = a - k; i <= a + k; i++) if (i >= 0 && j >= 0 && i < cn && j < cn) s += counts[j * cn + i]; return s; };
  const cands = []; for (let j = 2; j < GW - 2; j += 2) for (let i = 2; i < GW - 2; i += 2) { const d = sdfM(j * GW + i); if (d > 1 && d < 7) { const x = (i + 0.5) * RES - HALF, z = (j + 0.5) * RES - HALF; if (Math.abs(x) < HALF - 120 && Math.abs(z) < HALF - 120) { const sc = near(x, z, 450); if (sc > 12) cands.push({ x, z, sc }); } } }
  cands.sort((a, b) => b.sc - a.sc); const spots = [];
  for (const c of cands) { if (spots.length >= 4) break; if (spots.every((s) => Math.hypot(s.x - c.x, s.z - c.z) > 800)) spots.push(c); }
  let bi = 0, ri = 0; const rackParts = [], racksFish = [], fishM = new THREE.Object3D();
  spots.forEach((sp, si) => {
    const [sx, sz] = grad(sp.x, sp.z), tx = -sz, tz = sx;
    const seaward = (k) => Math.atan2(-(sz + (Math.sin(k * 12.9) * 0.25)), sx + Math.cos(k * 7.7) * 0.25);
    for (let k = 0; k < 7; k++) { // beached boats lined along the tide line
      let x = sp.x + tx * (k - 3) * 9 + sx * (Math.sin(k * 3.3) * 2), z = sp.z + tz * (k - 3) * 9 + sz * (Math.sin(k * 3.3) * 2);
      for (let t = 0; t < 20 && sdfAt(x, z) > 3.5; t++) { x += sx * 2; z += sz * 2; } for (let t = 0; t < 20 && sdfAt(x, z) < 1.2; t++) { x -= sx * 2; z -= sz * 2; }
      const b = makeBoat(bi++, 0.95 + (k % 3) * 0.12); b.position.set(x, Math.max(groundH(x, z), 0.1) + 0.2, z); b.rotation.set(0, seaward(k + si * 10), 0); b.rotation.z = 0.06;
    }
    for (let k = 0; k < 5; k++) { // moored in the shallows
      const d = 18 + k * 9 + (k % 2) * 6, x = sp.x + sx * d + tx * (k - 2) * 14, z = sp.z + sz * d + tz * (k - 2) * 14; if (sdfAt(x, z) > -6) continue;
      const b = makeBoat(bi++, 1.05); b.position.set(x, 0, z); boatAnim.push({ g: b, x, z, ry: seaward(k + 3 + si * 10) + Math.PI * 0.5 * (k % 2 ? 1 : -1) * 0.4, ph: k * 1.7 });
    }
    // drying racks behind the boats (racks of fish)
    for (const side of [-1, 1]) { const x = sp.x - sx * 7 + tx * side * 15, z = sp.z - sz * 7 + tz * side * 15, y = groundH(x, z), ry = Math.atan2(tx, tz);
      for (const dd of [-3, 3]) { const p = new THREE.Mesh(G3.trunk, solidMat); p.position.set(x + tx * dd, y, z + tz * dd); p.scale.set(0.35, 2.6, 0.35); p.castShadow = true; scene.add(p); rackParts.push(p); }
      const bar = new THREE.Mesh(G3.box, solidMat); bar.position.set(x, y + 2.4, z); bar.scale.set(6.2, 0.07, 0.07); bar.rotation.y = Math.atan2(-tz, tx); scene.add(bar); rackParts.push(bar);
      for (let f = 0; f < 22; f++) { const o = -2.9 + f * 0.27; fishM.position.set(x + tx * o, y + 2.0, z + tz * o); fishM.rotation.set(0, ry, 0); fishM.scale.set(0.09, 0.5, 0.05); fishM.updateMatrix(); racksFish.push(fishM.matrix.clone()); } ri++; }
    { // the fishing fleet: heads out to open water at dawn, returns in the late afternoon (only where open water really lies seaward)
      let maxD = 0; for (let d = 30; d <= 1000; d += 30) { if (sdfAt(sp.x + sx * d, sp.z + sz * d) > -4) break; maxD = d; }
      if (maxD >= 240) for (let k = 0; k < 3; k++) { const b = makeBoat(bi++, 1.1), wk = new THREE.Mesh(wakeGeo, wakeMat.clone()), lat = (k - 1) * 24, d0 = 26 + k * 8, d1 = Math.min(maxD, 320 + k * 150); wk.position.y = 0.62; wk.renderOrder = 3; b.add(wk); fleet.push({ wake: wk, g: b, ax: sp.x + sx * d0 + tx * lat, az: sp.z + sz * d0 + tz * lat, bx: sp.x + sx * d1 + tx * lat * 4, bz: sp.z + sz * d1 + tz * lat * 4, ph: k * 1.3 + si, out: 5.6 + k * 0.5 + si * 0.15, back: 16.2 + k * 0.6, seaR: Math.atan2(-sz, sx) }); } }
    if (si === 0) jettyPoint = { x: sp.x, z: sp.z, sx, sz };
  });
  compactMeshes(rackParts, scene, 500);
  if (racksFish.length) { const fim = new THREE.InstancedMesh(G3.box, new THREE.MeshStandardMaterial({ color: 0xc9b79a, roughness: 0.8 }), racksFish.length); racksFish.forEach((m, i) => fim.setMatrixAt(i, m)); fim.castShadow = false; scene.add(fim); }
  // 2) a wooden jetty at the busiest landing
  if (jettyPoint) {
    const { x, z, sx, sz } = jettyPoint, len = 46, g = new THREE.Group(); g.position.set(x + sx * (len / 2 - 4), 1.25, z + sz * (len / 2 - 4)); g.rotation.y = Math.atan2(sx, sz);
    const deck = new THREE.Mesh(G3.box, new THREE.MeshStandardMaterial({ color: 0x8a6a47, roughness: 0.9 })); deck.scale.set(3.6, 0.25, len); deck.castShadow = deck.receiveShadow = true; g.add(deck);
    for (let i = 0; i < 12; i++) for (const sd of [-1.7, 1.7]) { const p = new THREE.Mesh(G3.trunk, solidMat); p.scale.set(0.5, 9, 0.5); p.position.set(sd, -9.3, -len / 2 + 2 + i * 3.6); g.add(p); }
    const lamp = new THREE.Mesh(G3.bulb, lampBulbMat); lamp.position.set(1.6, 3.2, len / 2 - 0.5); g.add(lamp); const pole = new THREE.Mesh(G3.lamp, solidMat); pole.scale.set(1, 0.6, 1); pole.position.set(1.6, 0, len / 2 - 0.5); g.add(pole); scene.add(g);
  }
  // 3) the ferry — follows the real route from the data
  const routes = (man.ferry || []).filter((f) => f.p && f.p.length > 1).sort((a, b) => b.p.length - a.p.length); if (routes.length) { ferryRoute = routes[0].p; const f = new THREE.Group(), hull = new THREE.Mesh(new THREE.BoxGeometry(34, 3.4, 9), new THREE.MeshStandardMaterial({ color: 0xf4f4f0 })), band = new THREE.Mesh(new THREE.BoxGeometry(34.2, 0.8, 9.2), new THREE.MeshStandardMaterial({ color: 0x1d5fa8 })), cab = new THREE.Mesh(new THREE.BoxGeometry(19, 2.8, 7), new THREE.MeshStandardMaterial({ color: 0xf4f4f0 })); hull.position.y = 1.7; band.position.y = 0.9; cab.position.set(-1, 4.8, 0); [hull, band, cab].forEach((m) => { m.castShadow = true; f.add(m); }); const wk = new THREE.Mesh(wakeGeo, wakeMat.clone()); wk.material.opacity = 0.6; wk.renderOrder = 3; wk.scale.set(3.2, 1, 2.2); wk.position.set(-7, 0.75, 0); f.add(wk); scene.add(f); ferry = f; }
  // 4) real infrastructure from the data: pylons + conductors, storage tanks
  const towers = man.pois.filter((p) => p.k === 'power_tower').map((p) => p.p), tanks = man.pois.filter((p) => p.k === 'storage_tank');
  if (towers.length) {
    const wireG = new THREE.CylinderGeometry(0.5, 2.4, 34, 4, 3, true).translate(0, 17, 0), armG = mergeGeometries([new THREE.BoxGeometry(13, 0.35, 0.35).translate(0, 28, 0), new THREE.BoxGeometry(9, 0.35, 0.35).translate(0, 23, 0)]);
    const tw = new THREE.InstancedMesh(wireG, new THREE.MeshBasicMaterial({ color: 0x777b80, wireframe: true }), towers.length), ta = new THREE.InstancedMesh(armG, new THREE.MeshStandardMaterial({ color: 0x6d7176 }), towers.length), o = new THREE.Object3D();
    towers.forEach((p, i) => { o.position.set(p[0], groundH(p[0], p[1]), p[1]); o.rotation.y = Math.PI / 4; o.updateMatrix(); tw.setMatrixAt(i, o.matrix); ta.setMatrixAt(i, o.matrix); }); tw.castShadow = ta.castShadow = true; scene.add(tw, ta);
    const seen = new Set(), seg = [];
    towers.forEach((a, i) => { const nn = towers.map((b, j) => ({ j, d: Math.hypot(a[0] - b[0], a[1] - b[1]) })).filter((c) => c.j !== i && c.d < 650).sort((p, q) => p.d - q.d).slice(0, 2);
      for (const { j } of nn) { const key = i < j ? i + '-' + j : j + '-' + i; if (seen.has(key)) continue; seen.add(key); const b = towers[j], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz), px = -dz / L, pz = dx / L;
        for (const off of [-6, 0, 6]) { const h = off === 0 ? 23 : 28; let prev = null; for (let s = 0; s <= 10; s++) { const u = s / 10, x = a[0] + dx * u + px * off, z = a[1] + dz * u + pz * off, y = lerp(groundH(a[0], a[1]), groundH(b[0], b[1]), u) + h - 4 * Math.sin(Math.PI * u) * (L / 400); if (prev) seg.push(...prev, x, y, z); prev = [x, y, z]; } } } });
    scene.add(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(seg, 3)), new THREE.LineBasicMaterial({ color: 0x2a2c2f })));
  }
  if (tanks.length) { // port oil tanks: taller as they get wider, with a shallow cone roof, a walkway rim and a dark concrete base
    const n = tanks.length, part = (geo, rough, metal) => { const m = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: rough, metalness: metal }), n); m.castShadow = m.receiveShadow = true; scene.add(m); return m; };
    const body = part(new THREE.CylinderGeometry(1, 1, 1, 28, 1, true).translate(0, 0.5, 0), 0.62, 0.15), roof = part(new THREE.ConeGeometry(1, 1, 28, 1, true).translate(0, 0.5, 0), 0.7, 0.2), rim = part(new THREE.CylinderGeometry(1, 1, 1, 28), 0.55, 0.3), base = part(new THREE.CylinderGeometry(1, 1, 1, 28), 0.95, 0), o = new THREE.Object3D(), col = new THREE.Color();
    const place = (m, i, x, y, z, rx, h) => { o.position.set(x, y, z); o.scale.set(rx, h, rx); o.updateMatrix(); m.setMatrixAt(i, o.matrix); };
    tanks.forEach((t, i) => {
      const [x, z] = t.p, jit = ((x * 7.1 + z * 3.3) % 1 + 1) % 1, r = t.r || 5 + jit * 4, h = Math.min(22, 7 + r * 0.45) + jit * 2.5;
      let lo = groundH(x, z), hi = lo; for (let a = 0; a < 8; a++) { const g = groundH(x + Math.cos(a * 0.785) * r, z + Math.sin(a * 0.785) * r); lo = Math.min(lo, g); hi = Math.max(hi, g); } // sit level on sloping ground
      const y = hi + 0.4, rust = jit > 0.8;
      place(base, i, x, (lo - 0.5 + y) / 2, z, r * 1.05, y - lo + 0.5); place(body, i, x, y, z, r, h); place(roof, i, x, y + h, z, r, Math.max(0.8, r * 0.14)); place(rim, i, x, y + h, z, r * 1.025, 0.45);
      col.setHSL(rust ? 0.06 : 0.1, rust ? 0.28 : 0.06, rust ? 0.4 : 0.5 + (i % 3) * 0.06); body.setColorAt(i, col); roof.setColorAt(i, col.clone().multiplyScalar(0.86)); rim.setColorAt(i, col.clone().multiplyScalar(0.55)); base.setColorAt(i, col.setRGB(0.12, 0.115, 0.1));
    });
  }
  return { spots: spots.length, boats: bi, towers: towers.length, tanks: tanks.length };
}
function animateCoast(dt) {
  foamTex.offset.x = (foamTex.offset.x + dt * 0.35) % 1; // foam streams away astern
  { const sm = (v) => { v = Math.min(1, Math.max(0, v)); return v * v * (3 - 2 * v); };
    for (const f of fleet) { const p = sm((hour - f.out) / 1.5) - sm((hour - f.back) / 1.8), x = lerp(f.ax, f.bx, p) + (p > 0.98 ? Math.sin(tAccG * 0.05 + f.ph) * 6 : 0), z = lerp(f.az, f.bz, p), moving = p > 0.001 && p < 0.999, ry = moving ? Math.atan2(-(f.bz - f.az) * (hour < 12 ? 1 : -1), (f.bx - f.ax) * (hour < 12 ? 1 : -1)) : f.seaR + (p > 0.5 ? 0.6 : -0.4);
      f.wake.material.opacity += ((moving ? 0.8 : 0) - f.wake.material.opacity) * Math.min(1, dt * 2); f.ry = f.ry === undefined ? ry : f.ry + Math.atan2(Math.sin(ry - f.ry), Math.cos(ry - f.ry)) * Math.min(1, dt * 1.5); f.g.position.set(x, tideNow + waveHjs(x, z, tAccG) - 0.25, z); f.g.rotation.set(Math.sin(tAccG * 0.9 + f.ph) * (moving ? 0.06 : 0.04), f.ry, Math.sin(tAccG * 0.7 + f.ph) * (moving ? 0.05 : 0.03)); } }
  for (const b of boatAnim) { b.g.position.set(b.x, tideNow + waveHjs(b.x, b.z, tAccG) - 0.25, b.z); b.g.rotation.set(Math.sin(tAccG * 0.9 + b.ph) * 0.04, b.ry, Math.sin(tAccG * 0.7 + b.ph) * 0.03); }
  if (ferry && ferryRoute) { ferryS += dt * 7; const segs = ferryRoute, lens = []; let tot = 0; for (let i = 0; i + 1 < segs.length; i++) { const l = Math.hypot(segs[i + 1][0] - segs[i][0], segs[i + 1][1] - segs[i][1]); lens.push(l); tot += l; } let s = ferryS % (tot * 2), dir = 1; if (s > tot) { s = tot * 2 - s; dir = -1; } let i = 0; while (i < lens.length - 1 && s > lens[i]) { s -= lens[i]; i++; } const a = segs[i], b = segs[i + 1], u = s / (lens[i] || 1), x = lerp(a[0], b[0], u), z = lerp(a[1], b[1], u); ferry.position.set(x, tideNow + waveHjs(x, z, tAccG) - 0.2, z); ferry.rotation.y = Math.atan2(-(b[1] - a[1]) * dir, (b[0] - a[0]) * dir); ferry.rotation.z = Math.sin(tAccG * 0.5) * 0.015; }
}
let tAccG = 0; const waveHjs = (x, z, t) => { const d = sdfAt(x, z), damp = lerp(0.2, 1, smooth(0, 50, -d)); let h = 0; for (const [dx, dz, f, a, s] of [[-1, 0.5, 0.045, 0.35, 0.9], [-1, -0.3, 0.08, 0.2, 1.2], [-0.5, 0.8, 0.15, 0.1, 1.7]]) { const l = Math.hypot(dx, dz); h += a * Math.sin((x * dx / l + z * dz / l) * f + t * s); } return h * damp; };

// ───────── loop ─────────
let life = null;
let last = performance.now(), fps = 60, tAcc = 0, infoT = 0;
let vr = null, fauna = null, weather = null, rail = null, festival = null, soundRef = null, moodT = 0; const _cw = new THREE.Vector3();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now; tAcc += dt; fps = lerp(fps, 1 / Math.max(dt, 0.001), 0.05);
  const xr = renderer.xr.isPresenting;
  if (!paused) { hour = (hour + dt * +$('#speed').value) % 24; $('#time').value = hour; }
  $('#clock').textContent = `${String(Math.floor(hour)).padStart(2, '0')}:${String(Math.floor((hour % 1) * 60)).padStart(2, '0')}`;
  if (!xr && (keys.KeyW || keys.KeyS || keys.KeyA || keys.KeyD)) { const f = new THREE.Vector3(); camera.getWorldDirection(f); f.y = 0; f.normalize(); const r = new THREE.Vector3(-f.z, 0, f.x), mv = new THREE.Vector3(); if (keys.KeyW) mv.add(f); if (keys.KeyS) mv.sub(f); if (keys.KeyD) mv.add(r); if (keys.KeyA) mv.sub(r); mv.multiplyScalar(Math.max(10, camera.position.y * 0.8) * dt); camera.position.add(mv); controls.target.add(mv); life?.select(null); }
  { // Q/E or ←/→ turn the view, R/F tilt it; Drift slowly orbits when nothing else is steering
    const turn = (keys.KeyE || keys.ArrowRight ? 1 : 0) - (keys.KeyQ || keys.ArrowLeft ? 1 : 0), tilt = (keys.KeyF ? 1 : 0) - (keys.KeyR ? 1 : 0);
    if (!xr && (turn || tilt)) { const off = camera.position.clone().sub(controls.target), sp = new THREE.Spherical().setFromVector3(off); sp.theta -= turn * dt * 0.9; sp.phi = Math.min(controls.maxPolarAngle, Math.max(0.1, sp.phi + tilt * dt * 0.6)); camera.position.copy(controls.target).add(off.setFromSpherical(sp)); }
    controls.autoRotate = drift && !life?.isFollowing() && !tween;
  }
  if (!xr) { cineZoom(dt); panGlide(dt); }
  if (!xr && tween) { tween.t = Math.min(1, tween.t + dt / 2.2); const k = tween.t * tween.t * (3 - 2 * tween.t); camera.position.lerpVectors(tween.p0, tween.p1, k); controls.target.lerpVectors(tween.t0, tween.t1, k); if (tween.t >= 1) tween = null; }
  if (xr) { vr?.update(dt); camera.getWorldPosition(_cw); controls.target.set(_cw.x, groundH(_cw.x, _cw.z), _cw.z); }
  else {
    controls.update();
    { const gy = groundH(controls.target.x, controls.target.z), dy = life?.isFollowing() ? 0 : (gy - controls.target.y) * 0.1; if (Math.abs(dy) > 0.002) { controls.target.y += dy; camera.position.y += dy; } const cg = groundH(camera.position.x, camera.position.z) + 2; if (camera.position.y < cg) camera.position.y = cg; }
  }
  { camera.getWorldPosition(_cw); if (reduce) wx.flash = Math.min(wx.flash, 0.12); const fd = ((0.00052 * (1 + wx.mist * 3.5 + wx.rain * 1.1 + wx.cloud * 0.25)) / (1 + Math.max(0, _cw.y - 60) / 200)) * (wx.haze || 1); wetU.value = wx.wet; scene.fog.density = fd; waterMat.uniforms.uFogDensity.value = fd; }
  updateEnvironment(hour); updateEnvMap(dt); waterMat.uniforms.uTime.value = tAcc; tideNow = 0.5 * Math.sin(tAcc * 0.05); waterMat.uniforms.uTide.value = tideNow; tAccG = tAcc;
  { const nt = 1 - smooth(-0.05, 0.25, env.sunDir.y); for (const m of lampMats) m.emissiveIntensity = nt * 3.2; }
  cullProps(dt); animateCoast(dt); weather?.update(dt); life?.update(dt); fauna?.update(dt); rail?.update(dt); festival?.update(dt);
  if ((moodT -= dt) <= 0) { moodT = 1; soundRef?.setMood(hour, wx.rain); }
  if (!xr) updateLabels();
  if (!xr) { const az = Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z); needle.style.transform = `rotate(${az}rad)`; }
  renderer.info.autoReset = false; renderer.info.reset(); // count the whole frame, not just the last post-processing pass
  if (xr) renderer.render(scene, camera); else composer.render(); // post-processing (bloom/tone-map pass) is skipped in the headset
  if ((infoT -= dt) <= 0) { infoT = 0.4; const t = controls.target, lat = lat0 - t.z / 110574, lon = lon0 + t.x / (111320 * Math.cos((lat0 * Math.PI) / 180)), eye = Math.round(camera.position.y - groundH(camera.position.x, camera.position.z));
    let pn = null, pd = 1e9; for (const p of namedPois) { const d = Math.hypot(p.x - t.x, p.z - t.z); if (d < pd) { pd = d; pn = p; } }
    $('#where').textContent = pn && pd < 450 && eye < 260 ? pn.n : 'Uran coast · Raigad'; $('#coords').textContent = `${lat.toFixed(4)}° N ${lon.toFixed(4)}° E · eye ${eye} m`; if (nBuildings) $('#nb').textContent = nBuildings.toLocaleString('en-IN'); }
}
renderer.setAnimationLoop(frame); // works for both the normal display and an XR session
await finished;
progress(0.98, 'Placing boats, jetty and pylons…');
const coastInfo = buildCoast(); console.log('coast', coastInfo, 'props', propMeshes.length);
progress(0.99, 'Waking up the village…');
await new Promise((r) => setTimeout(r, 20));
try {
  const sound = (soundRef = new Sound());
  const addView = (n, p, t) => { views.push([n, p, t]); const b = document.createElement('button'); b.textContent = n; b.onclick = () => fly(p, t); $('#views').appendChild(b); };
  const toast = (t) => { const el = $('#toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), 4200); };
  weather = initWeather({ THREE, scene, camera, wx, sound, getHour: () => hour, groundH });
  const ui = initUI({ $, wx, getWeather: () => weather, setSpeed: (v) => { if (v === 0) paused = true; else { paused = false; $('#speed').value = v; } $('#pause').textContent = paused ? '▶' : '⏸'; } });
  try { const c = await (await fetch(BASE + 'content.json')).json(); if (c.brand) Object.assign(BRAND, c.brand); if (c.secrets) Object.assign(SECRETS, c.secrets); if (c.friends) Object.assign(FRIENDS, c.friends); } catch { /* optional per-area content */ }
  life = initLife({ shots: () => { const o = []; rail?.trains.forEach((T) => o.push({ label: 'A local train glides through Uran', pos: T.g.children[0].position })); if (hour > 6.8 && hour < 16) fleet.forEach((f) => o.push({ label: 'The fishing boats are out on the water', pos: f.g.position })); if (ferry) o.push({ label: 'The ferry crosses the bay', pos: ferry.position }); return o; }, THREE, scene, camera, controls, groundH, sdfAt, man, bldCent, roadSegs, jetty: jettyPoint, wetPt: wet, townPt: town, sound, getHour: () => hour, addView, toast, $, mk, GW, HALF, RES, wx, setImmersive: ui.setImmersive, setCaption: ui.setCaption, ferryObj: () => ferry });
  console.log('life', JSON.stringify(life.stats()));
  ui.attachLife(life);
  fauna = initFauna({ THREE, scene, camera, groundH, life, roadSegs, sound, wx, getHour: () => hour });
  console.log('fauna', JSON.stringify(fauna.counts));
  rail = initRail({ THREE, scene, camera, groundH, lines: man.rail || [], sound, getHour: () => hour, wx, town, half: man.half });
  if (rail.view) addView('Railway', rail.view.p, rail.view.t);
  console.log('rail', JSON.stringify(rail.stats()));
  festival = initFestival({ THREE, scene, groundH, hubs: life.hubs, getHour: () => hour, wx });
  const seg = (sel, fn) => { $(sel).onclick = (e) => { const b = e.target.closest('button'); if (!b) return; [...$(sel).children].forEach((x) => x.classList.toggle('on', x === b)); fn(b); }; };
  seg('#festseg', (b) => festival.set(b.dataset.f)); seg('#seasonseg', (b) => weather.setSeason(b.dataset.s));
  { const q = new URLSearchParams(location.search), f = q.get('fest'); if (f && ['diwali', 'ganesh'].includes(f)) { festival.set(f); [...$('#festseg').children].forEach((x) => x.classList.toggle('on', x.dataset.f === f)); } const s = q.get('season'); if (s && ['summer', 'monsoon', 'winter'].includes(s)) { weather.setSeason(s); [...$('#seasonseg').children].forEach((x) => x.classList.toggle('on', x.dataset.s === s)); } }
  const applyDensity = () => { const f = $('#quality').value === 'lite' ? 0.5 : 1; life.setDensity(f); fauna.setDensity(f); }; applyDensity(); $('#quality').addEventListener('change', applyDensity);
  let lofi = false; const setLofi = (on) => { lofi = on; $('#blofi').classList.toggle('on', on); if (on) { if (!life.wanderOn()) life.toggleWander(true); if (!sound.on) sound.toggle(); if (!sound.musicOn) sound.music(true); $('#bsound').classList.add('on'); $('#sound').textContent = 'On'; $('#music').textContent = 'On'; toast('Lo-fi mode — Esc to leave'); } else if (life.wanderOn()) life.toggleWander(false); };
  $('#blofi').onclick = () => setLofi(!lofi); addEventListener('keydown', (e) => { if (e.code === 'KeyL' && !e.ctrlKey && !e.metaKey) setLofi(!lofi); if (e.key === 'Escape' && lofi) { lofi = false; $('#blofi').classList.remove('on'); } });
  if (new URLSearchParams(location.search).get('lofi')) { life.toggleWander(true); toast('Press ♪ Sound for the full mood'); }
  const bs = $('#bsound'), setSnd = (on) => bs.classList.toggle('on', on);
  bs.onclick = () => { const wantOn = !(sound.on || sound.musicOn); if (wantOn) { if (!sound.on) sound.toggle(); if (!sound.musicOn) sound.music(true); } else { if (sound.on) sound.toggle(); if (sound.musicOn) sound.music(false); } setSnd(wantOn); $('#sound').textContent = sound.on ? 'On' : 'Off'; $('#music').textContent = sound.musicOn ? 'On' : 'Off'; $('#sound').classList.toggle('on', sound.on); $('#music').classList.toggle('on', sound.musicOn); };
  $('#music').onclick = (e) => { const on = sound.music(); e.target.textContent = on ? 'On' : 'Off'; e.target.classList.toggle('on', on); setSnd(sound.on || on); };
  $('#sound').addEventListener('click', () => setSnd(sound.on || sound.musicOn));

  // ── moments: hold the light, photo mode, shareable links ──
  const clickSeg = (sel) => document.querySelector(sel)?.click();
  let holdTimer = null;
  const holdLight = (h) => { hour = h; $('#time').value = h; const prev = document.querySelector('#speedseg .on')?.dataset.s ?? '0.008'; clickSeg('#speedseg [data-s="0"]'); clearTimeout(holdTimer); toast('The light will hold for a few minutes…'); holdTimer = setTimeout(() => clickSeg(`#speedseg [data-s="${prev === '0' ? '0.008' : prev}"]`), 240000); };
  $('#bsunrise').onclick = () => holdLight(sunTimes().rise + 0.12); $('#bsunset').onclick = () => holdLight(sunTimes().set - 0.25);
  const placeName = () => { const t = controls.target; let b = null, bd = 1e9; for (const p of namedPois) { const d = Math.hypot(p.x - t.x, p.z - t.z); if (d < bd) { bd = d; b = p; } } return b && bd < 250 ? b.n : 'Uran coast'; };
  async function photo() {
    for (const id of ['people', 'settings']) { $('#' + id).hidden = true; } document.body.classList.add('photo'); await new Promise((r) => setTimeout(r, 180));
    composer.render(); const out = document.createElement('canvas'); out.width = canvas.width; out.height = canvas.height; const g = out.getContext('2d'); g.drawImage(canvas, 0, 0);
    const s = out.height / 900, hh = String(Math.floor(hour)).padStart(2, '0') + ':' + String(Math.floor((hour % 1) * 60)).padStart(2, '0'); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, out.height - 54 * s, out.width, 54 * s); g.fillStyle = '#fff'; g.font = `600 ${17 * s}px sans-serif`; g.fillText(`KINARA · ${placeName()} · ${hh} · ${wx.label}`, 24 * s, out.height - 20 * s);
    document.body.classList.remove('photo'); const fl = $('#flash'); fl.style.transition = 'none'; fl.style.opacity = 0.8; void fl.offsetWidth; fl.style.transition = 'opacity .7s'; fl.style.opacity = 0;
    out.toBlob((b) => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `kinara-${hh.replace(':', '')}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); toast('Photo saved'); });
  }
  $('#bphoto').onclick = photo; addEventListener('keydown', (e) => { if (e.code === 'KeyP' && !e.ctrlKey && !e.metaKey) photo(); });
  const shareState = () => { const f = life.selected(), p = camera.position, t = controls.target, w = document.querySelector('#wxseg .on')?.dataset.w || 'auto', r = (v) => Math.round(v * 10) / 10; const q = new URLSearchParams({ t: hour.toFixed(2), w }); if (f) q.set('f', f.name); else q.set('c', [p.x, p.y, p.z, t.x, t.y, t.z].map(r).join(',')); return q.toString(); };
  $('#bshare').onclick = async () => { const u = location.origin + location.pathname + '#' + shareState(); try { await navigator.clipboard.writeText(u); toast('Link copied — it opens this exact moment'); } catch { prompt('Copy this link', u); } };
  { const q = new URLSearchParams(location.hash.slice(1)); if (q.has('t')) { hour = +q.get('t') % 24; $('#time').value = hour; } if (q.has('w')) clickSeg(`#wxseg [data-w="${q.get('w')}"]`);
    if (q.has('f')) { const a = life.agents.find((x) => x.name === q.get('f')); if (a) { life.select(a); life.setChase(true); } }
    else if (q.has('c')) { const v = q.get('c').split(',').map(Number); if (v.length === 6 && v.every(Number.isFinite)) { camera.position.set(v[0], v[1], v[2]); controls.target.set(v[3], v[4], v[5]); } } }
  { const b = BRAND, gh = b.links.find(([n]) => /github/i.test(n)), li = b.links.find(([n]) => /linkedin/i.test(n)); if (b.name !== 'Your Name') { $('#madeby').firstChild.textContent = `Made by ${b.name} `; $('#credname').textContent = b.name; } if (gh) { $('#madeby').href = gh[1]; $('#credname').href = gh[1]; } if (li) $('#madeby2').href = li[1]; else $('#madeby2').hidden = true; $('#byline').innerHTML = `${b.name === 'Your Name' ? '' : `<b>${b.name}</b> · `}${b.tagline}${b.links.map(([n, u]) => ` · <a href="${u}" target="_blank" rel="noopener">${n}</a>`).join('')}`; }
  vr = initVR({ THREE, renderer, scene, camera, controls, groundH, floorY: (x, z) => life.gy(x, z), jetty: jettyPoint, sun, views, toast });
} catch (e) { console.error('life failed', e); }
progress(1, 'Ready'); setTimeout(() => $('#loading').classList.add('done'), 300);
window.v2 = { get life() { return life; }, get vr() { return vr; }, get fauna() { return fauna; }, get weather() { return weather; }, get rail() { return rail; }, get festival() { return festival; }, fleet, wx, camera, controls, scene, renderer, composer, step: () => frame(performance.now()), capture: { pause: () => renderer.setAnimationLoop(null), step: (ms) => frame(last + ms), env: () => updateEnvMap(0, true) } /* deterministic frame stepping for video capture */, THREE, man, groundH, sdfAt, fly, views, town, shorePt, wet, setHour: (h) => { hour = h; $('#time').value = h; } };
