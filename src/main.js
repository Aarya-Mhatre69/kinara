import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { heightAt, shoreZ, creekX, smooth, clamp, lerp, mulberry32, fbm, COLS, ROWS, LANE_W, waveH } from './world.js';
import { route, randomLanePoint } from './nav.js';
import { POIS, LINES, SCHED, ROLE_LABEL, NAMES, NAMED_V1 as NAMED, EGGS } from './data.js';
import { Sound } from './audio.js';

const $ = (s) => document.querySelector(s);
const rng = mulberry32(2026);
const R = (a, b) => a + rng() * (b - a);
const pick = (arr) => arr[Math.floor(rng() * arr.length)];
const sound = new Sound();

// ───────────────────────── renderer / camera / post ─────────────────────────
const canvas = $('#c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x9fb8cc, 0.0011);
const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.3, 9000);
camera.position.set(90, 42, 115);
const controls = new OrbitControls(camera, canvas);
controls.target.set(0, 2, 10);
controls.enableDamping = true; controls.dampingFactor = 0.08;
controls.maxPolarAngle = Math.PI * 0.495; controls.minDistance = 2.5; controls.maxDistance = 1200;

const rt = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, rt);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.35, 0.7, 0.92);
composer.addPass(bloom);
composer.addPass(new OutputPass());

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight);
});

// ───────────────────────── sky & lights ─────────────────────────
const sky = new Sky(); sky.scale.setScalar(6000); scene.add(sky);
const su = sky.material.uniforms;
su.turbidity.value = 6; su.mieCoefficient.value = 0.005; su.mieDirectionalG.value = 0.85;

const sun = new THREE.DirectionalLight(0xffffff, 3);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -150, right: 150, top: 150, bottom: -150, near: 1, far: 800 });
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.3;
scene.add(sun, sun.target);
const moon = new THREE.DirectionalLight(0x6f8cff, 0.2); moon.position.set(-200, 400, 300); scene.add(moon);
const hemi = new THREE.HemisphereLight(0x9ec3ff, 0x4a3d2e, 0.8); scene.add(hemi);

const stars = (() => {
  const g = new THREE.BufferGeometry(); const p = [];
  for (let i = 0; i < 1800; i++) {
    const u = rng() * Math.PI * 2, v = Math.acos(rng() * 0.95 + 0.05), r = 4000;
    p.push(Math.cos(u) * Math.sin(v) * r, Math.cos(v) * r, Math.sin(u) * Math.sin(v) * r);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  const m = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 6, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
  scene.add(m); return m;
})();

// shared "night factor" used by lamps, windows, lights
const env = { hour: 17.5, night: 0, sunDir: new THREE.Vector3(), sunCol: new THREE.Color(), horizon: new THREE.Color(), zenith: new THREE.Color() };
const nightFog = new THREE.Color(0x070b16), dayFog = new THREE.Color(0xa8c4da), goldFog = new THREE.Color(0xf0a06a);
const sunWhite = new THREE.Color(1, 0.96, 0.9), sunOrange = new THREE.Color(1, 0.55, 0.25);

// ───────────────────────── terrain ─────────────────────────
const PAL = {
  sand: new THREE.Color('#d9c59a'), wet: new THREE.Color('#bfae86'), grass: new THREE.Color('#5d8a3a'), dry: new THREE.Color('#9b9a58'),
  rock: new THREE.Color('#7a6d58'), mud: new THREE.Color('#5a4d3a'), sea: new THREE.Color('#2f4f52'),
};
function terrainColor(x, z, h, out) {
  const d = z - shoreZ(x);
  if (h < 0.05) out.copy(PAL.sea).lerp(PAL.wet, smooth(-2.5, 0, h));
  else {
    out.copy(PAL.sand).lerp(PAL.grass, smooth(14, 70, d));
    out.lerp(PAL.dry, smooth(0.45, 0.8, fbm(x * 0.03, z * 0.03)) * 0.6 * smooth(20, 60, d));
    if (h > 20) out.lerp(PAL.rock, smooth(20, 70, h));
  }
  const c = Math.abs(x - creekX(z));
  const m = (1 - smooth(24, 46, c)) * (1 - smooth(240, 320, z));
  if (m > 0 && h < 1.5) out.lerp(PAL.mud, m * 0.85);
}
{
  const SIZE = 2400, SEG = 480;
  const g = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG); g.rotateX(-Math.PI / 2);
  const p = g.attributes.position, col = new Float32Array(p.count * 3), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), h = heightAt(x, z);
    p.setY(i, h); terrainColor(x, z, h, c); col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
  m.receiveShadow = true; scene.add(m);
}

// lanes as dusty ribbons
{
  const pos = [], col = [], idx = [], dust = new THREE.Color('#a8957a');
  const line = (x0, z0, x1, z1) => {
    const dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz), n = Math.ceil(L / 2);
    const nx = -dz / L, nz = dx / L, base = pos.length / 3;
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = x0 + dx * t, z = z0 + dz * t;
      for (const s of [-1, 1]) {
        const px = x + nx * LANE_W / 2 * s, pz = z + nz * LANE_W / 2 * s, v = 0.92 + 0.08 * Math.sin(px * 0.7 + pz * 0.9);
        pos.push(px, heightAt(px, pz) + 0.12, pz); col.push(dust.r * v, dust.g * v, dust.b * v);
      }
      if (i < n) { const a = base + i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
  };
  ROWS.forEach((z) => line(COLS[0], z, COLS[COLS.length - 1], z));
  COLS.forEach((x) => line(x, ROWS[0], x, ROWS[ROWS.length - 1]));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  m.receiveShadow = true; scene.add(m);
}

// ───────────────────────── water ─────────────────────────
const GLSL_COMMON = /* glsl */`
float smooth01(float a,float b,float x){float t=clamp((x-a)/(b-a),0.,1.);return t*t*(3.-2.*t);}
float shoreZ(float x){return 14.*sin(x*.009+.5)*smooth01(100.,250.,abs(x));}
float creekX(float z){return 220.+25.*sin(z*.015);}
float wave(vec2 p,vec2 dir,float freq,float amp,float spd,float t,inout vec2 g){
  float ph=dot(p,dir)*freq+t*spd; g+=dir*freq*amp*cos(ph); return amp*sin(ph);}
float waves(vec2 p,float t,out vec2 g){
  g=vec2(0.); float h=0.;
  h+=wave(p,normalize(vec2(1.,-.6)),.045,.35,.9,t,g);
  h+=wave(p,normalize(vec2(.3,-1.)),.08,.2,1.2,t,g);
  h+=wave(p,normalize(vec2(-.7,-.5)),.15,.1,1.7,t,g);
  float damp=mix(.25,1.,smooth01(0.,40.,-(p.y-shoreZ(p.x))));
  g*=damp; return h*damp;}
`;
const water = new THREE.Mesh(
  new THREE.PlaneGeometry(3200, 3420, 400, 428).rotateX(-Math.PI / 2).translate(0, 0, -1290),
  new THREE.ShaderMaterial({
    transparent: true,
    uniforms: {
      uTime: { value: 0 }, uTide: { value: 0 }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color() },
      uHorizon: { value: new THREE.Color() }, uZenith: { value: new THREE.Color() }, uDeep: { value: new THREE.Color('#0d3a4f') },
      uShallow: { value: new THREE.Color('#3aa7a0') }, uFogColor: { value: new THREE.Color() }, uFogDensity: { value: 0.0011 }, uLight: { value: 1 },
    },
    vertexShader: GLSL_COMMON + /* glsl */`
      uniform float uTime,uTide; varying vec3 vW; varying vec3 vN;
      void main(){
        vec4 wp=modelMatrix*vec4(position,1.); vec2 g; float h=waves(wp.xz,uTime,g);
        wp.y+=uTide+h; vW=wp.xyz; vN=normalize(vec3(-g.x,1.,-g.y));
        gl_Position=projectionMatrix*viewMatrix*wp; }`,
    fragmentShader: GLSL_COMMON + /* glsl */`
      uniform float uTime,uFogDensity,uLight; uniform vec3 uSunDir,uSunCol,uHorizon,uZenith,uDeep,uShallow,uFogColor;
      varying vec3 vW; varying vec3 vN;
      void main(){
        vec3 V=normalize(cameraPosition-vW);
        float camD=length(cameraPosition-vW); float rip=.05*(1.-smooth01(30.,220.,camD));
        vec3 N=normalize(vN+rip*vec3(sin(vW.x*.9+uTime*1.3)+sin(vW.z*1.3-uTime),0.,cos(vW.z*.8+uTime*1.1)+cos(vW.x*1.1+uTime*.7)));
        float fres=pow(1.-max(dot(N,V),0.),4.)*.9+.04;
        vec3 R=reflect(-V,N);
        vec3 skyC=mix(uHorizon,uZenith,clamp(R.y*1.6,0.,1.));
        float spec=pow(max(dot(R,uSunDir),0.),350.)*3.+pow(max(dot(R,uSunDir),0.),10.)*.12;
        float d=vW.z-shoreZ(vW.x);
        float shallow=1.-smooth01(0.,70.,-d);
        float c=abs(vW.x-creekX(vW.z)); float creek=(1.-smooth01(12.,40.,c))*(1.-smooth01(240.,320.,vW.z));
        shallow=max(shallow,creek*.8);
        vec3 body=mix(uDeep,uShallow,shallow)*uLight;
        vec3 col=mix(body,skyC,fres)+spec*uSunCol;
        float band=1.-smooth01(0.,3.,abs(d+.5+1.5*sin(uTime*.7+vW.x*.08)));
        float n=sin(vW.x*1.7+uTime)*sin(vW.z*1.9-uTime*.8);
        col+=band*smooth01(-.3,.6,n)*.3*uLight*(1.-smooth01(60.,300.,camD));
        float a=clamp(mix(.93,.55,shallow)+fres*.2,0.,1.);
        float dist=length(cameraPosition-vW); float f=1.-exp(-pow(dist*uFogDensity,2.));
        col=mix(col,uFogColor,f);
        gl_FragColor=vec4(col,a); }`,
  })
);
water.renderOrder = 1; scene.add(water);

// ───────────────────────── environment update ─────────────────────────
const lampMats = [], windowMat = new THREE.MeshBasicMaterial({ color: 0x3b4a56 });
const lampLights = [];
function updateEnvironment(hour) {
  env.hour = hour;
  const a = ((hour - 6) / 12) * Math.PI;
  env.sunDir.set(0.3, Math.sin(a) * 0.92, Math.cos(a)).normalize();
  const elev = env.sunDir.y;
  const day = smooth(-0.05, 0.25, elev), gold = Math.exp(-(((elev - 0.08) / 0.16) ** 2));
  env.night = 1 - day;
  su.sunPosition.value.copy(env.sunDir);
  su.rayleigh.value = lerp(0.3, 2.0, day) + gold * 1.2;
  const fog = new THREE.Color().copy(nightFog).lerp(dayFog, day).lerp(goldFog, gold * 0.75 * day);
  scene.fog.color.copy(fog);
  env.sunCol.copy(sunWhite).lerp(sunOrange, gold);
  sun.color.copy(env.sunCol); sun.intensity = 3.4 * smooth(-0.02, 0.2, elev);
  sun.position.copy(controls.target).addScaledVector(env.sunDir, 350); sun.target.position.copy(controls.target);
  moon.intensity = 0.28 * env.night;
  hemi.intensity = lerp(0.18, 0.85, day) + gold * 0.35; hemi.color.setRGB(0.55, 0.7, 0.9).lerp(new THREE.Color(1, 0.7, 0.5), gold * 0.5);
  renderer.toneMappingExposure = lerp(0.7, 0.95, day);
  stars.material.opacity = clamp(env.night * 1.3 - 0.3, 0, 1);
  env.horizon.copy(fog); env.zenith.setRGB(0.12, 0.3, 0.6).multiplyScalar(day * 0.8 + 0.03);
  const u = water.material.uniforms;
  u.uSunDir.value.copy(env.sunDir); u.uSunCol.value.copy(env.sunCol).multiplyScalar(smooth(-0.02, 0.15, elev));
  u.uHorizon.value.copy(env.horizon); u.uZenith.value.copy(env.zenith); u.uFogColor.value.copy(fog);
  u.uLight.value = lerp(0.25, 1, day);
  for (const m of lampMats) m.emissiveIntensity = env.night * 3.2;
  windowMat.color.setRGB(0.18, 0.22, 0.26).lerp(new THREE.Color(1, 0.72, 0.38), smooth(0.35, 0.8, env.night));
  for (const l of lampLights) l.intensity = env.night * l.userData.base;
  bloom.strength = 0.25 + env.night * 0.35;
}

// ───────────────────────── helpers ─────────────────────────
const dummy = new THREE.Object3D();
function inst(geo, mat, n, cast = true, recv = true) {
  const m = new THREE.InstancedMesh(geo, mat, n); m.castShadow = cast; m.receiveShadow = recv; m.frustumCulled = false; scene.add(m); return m;
}
function setI(mesh, i, x, y, z, ry, sx, sy, sz, color) {
  dummy.position.set(x, y, z); dummy.rotation.set(0, ry, 0); dummy.scale.set(sx, sy, sz); dummy.updateMatrix();
  mesh.setMatrixAt(i, dummy.matrix); if (color !== undefined) mesh.setColorAt(i, color instanceof THREE.Color ? color : new THREE.Color(color));
}
const std = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, ...o });
function mesh(geo, mat, x, y, z, parent = scene, cast = true) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true; parent.add(m); return m;
}
const onLane = (x, z) => x > -103 && x < 103 && z > 9 && z < 128 && (ROWS.some((r) => Math.abs(z - r) < 3.4) || COLS.some((c) => Math.abs(x - c) < 3.4));

// ───────────────────────── houses ─────────────────────────
const wallPal = ['#e9c46a', '#f4a261', '#2a9d8f', '#8ecae6', '#e76f51', '#f6bd60', '#84a59d', '#f28482', '#cdb4db', '#bde0fe', '#ffd6a5', '#9bc1bc'];
const roofPal = ['#b5532f', '#9c4a2c', '#3f6fa8', '#566b5b', '#a9442a'];
const SPECIAL = new Set(['1,0', '3,1', '0,1']); // market, temple, ground
const houses = [];
function pushHouse(cx, cz, w, d, n, lane, owned = true) {
  for (const p of POIS) if (p.skip && Math.hypot(cx - p.c[0], cz - p.c[1]) < p.skip) return;
  const theta = Math.atan2(n.x, n.z), door = { x: cx + n.x * (d / 2 + 1.3), z: cz + n.z * (d / 2 + 1.3) };
  houses.push({ x: cx, z: cz, w, d, theta, wallH: R(2.8, 5.2), flat: rng() < 0.4, lane, door, owned, wall: pick(wallPal), roof: pick(roofPal) });
}
{
  const setback = LANE_W / 2 + 3;
  for (let i = 0; i < COLS.length - 1; i++) for (let j = 0; j < ROWS.length - 1; j++) {
    if (SPECIAL.has(i + ',' + j)) continue;
    const x0 = COLS[i], x1 = COLS[i + 1], z0 = ROWS[j], z1 = ROWS[j + 1];
    for (const side of [0, 1]) {
      const lz = side ? z1 : z0, n = { x: 0, z: side ? 1 : -1 };
      let x = x0 + LANE_W / 2 + 2.5;
      for (;;) {
        const w = R(5.5, 8), d = R(5.5, 7.5);
        if (x + w > x1 - LANE_W / 2 - 2.5) break;
        const cx = x + w / 2, cz = side ? z1 - setback - d / 2 : z0 + setback + d / 2;
        x += w + R(1.2, 3);
        if (rng() < 0.07) continue;
        pushHouse(cx, cz, w, d, n, { x: cx, z: lz });
      }
      const lx = side ? x1 : x0, nn = { x: side ? 1 : -1, z: 0 };
      let z = z0 + 15.5;
      for (;;) {
        const w = R(5.5, 7), d = R(5.5, 7);
        if (z + w > z1 - 15.5) break;
        const cz = z + w / 2, cx = side ? x1 - setback - d / 2 : x0 + setback + d / 2;
        z += w + R(1.5, 3);
        pushHouse(cx, cz, d, w, nn, { x: lx, z: cz });
        houses[houses.length - 1] && (houses[houses.length - 1].w = w, houses[houses.length - 1].d = d);
      }
    }
  }
  // decorative outer houses (not lived in)
  for (let k = 0, tries = 0; k < 110 && tries < 2000; tries++) {
    const x = (rng() < 0.5 ? -1 : 1) * R(115, 270), z = R(14, 210);
    if (Math.abs(x - creekX(z)) < 55) continue;
    if (houses.some((h) => Math.hypot(h.x - x, h.z - z) < 12)) continue;
    const ang = rng() * Math.PI * 2;
    houses.push({ x, z, w: R(5.5, 8), d: R(5.5, 7.5), theta: ang, wallH: R(2.8, 5), flat: rng() < 0.4, owned: false, wall: pick(wallPal), roof: pick(roofPal) });
    k++;
  }
}
{
  const N = houses.length, hip = houses.filter((h) => !h.flat), flat = houses.filter((h) => h.flat), own = houses.filter((h) => h.owned);
  const body = inst(new THREE.BoxGeometry(1, 1, 1), std(0xffffff), N);
  const roofG = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4);
  const roofs = inst(roofG, std(0xffffff, { roughness: 0.7 }), hip.length);
  const slabs = inst(new THREE.BoxGeometry(1, 1, 1), std('#8c8a84'), flat.length);
  const tanks = inst(new THREE.CylinderGeometry(0.55, 0.55, 1, 10), std('#2f6fb5'), flat.length);
  const doors = inst(new THREE.BoxGeometry(1, 1, 1), std('#4a2f1c'), own.length, false);
  const wins = inst(new THREE.BoxGeometry(1, 1, 1), windowMat, own.length * 2, false, false);
  houses.forEach((h, i) => {
    const y0 = heightAt(h.x, h.z); h.y = y0;
    setI(body, i, h.x, y0 + (h.wallH - 0.5) / 2, h.z, h.theta, h.w, h.wallH + 0.5, h.d, h.wall);
  });
  hip.forEach((h, i) => setI(roofs, i, h.x, h.y + h.wallH + 0.65, h.z, h.theta, h.w * 1.12, 1.3, h.d * 1.12, h.roof));
  flat.forEach((h, i) => {
    setI(slabs, i, h.x, h.y + h.wallH + 0.12, h.z, h.theta, h.w + 0.4, 0.25, h.d + 0.4, '#8c8a84');
    setI(tanks, i, h.x + 1, h.y + h.wallH + 0.8, h.z - 1, 0, 1, 1.1, 1, i % 2 ? '#2f6fb5' : '#1d1d1d');
  });
  own.forEach((h, i) => {
    const c = Math.cos(h.theta), s = Math.sin(h.theta), fz = h.d / 2 + 0.03;
    const loc = (lx, ly, lz, sx, sy, sz, mesh2, k, col) => setI(mesh2, k, h.x + lx * c + lz * s, h.y + ly, h.z - lx * s + lz * c, h.theta, sx, sy, sz, col);
    loc(0, 1, fz, 1, 2, 0.12, doors, i, '#5a3a22');
    const dim = (k) => new THREE.Color().setScalar(rng() < 0.35 ? 0.15 : R(0.7, 1));
    loc(-h.w * 0.3, h.wallH * 0.62, fz, 0.9, 0.9, 0.1, wins, i * 2, dim());
    loc(h.w * 0.3, h.wallH * 0.62, fz, 0.9, 0.9, 0.1, wins, i * 2 + 1, dim());
  });
  for (const m of [body, roofs, slabs, tanks, doors, wins]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
}

// ───────────────────────── vegetation ─────────────────────────
{
  const palms = [];
  const tryPalm = (x, z) => {
    if (Math.abs(x - creekX(z)) < 40 || onLane(x, z)) return false;
    if (x > -94 && x < -56 && z > 46 && z < 80) return false; // cricket ground
    if (x > 60 && x < 90 && z > 50 && z < 72) return false;   // temple
    if (z > 0 && z < 30 && x > -42 && x < -8) return false;   // market
    if (POIS.some((p) => Math.hypot(x - p.c[0], z - p.c[1]) < 7 && p.id !== 'nets')) return false;
    if (houses.some((h) => Math.hypot(h.x - x, h.z - z) < Math.max(h.w, h.d) / 2 + 2.5)) return false;
    palms.push({ x, z, h: R(7, 11), lean: R(-0.15, 0.15), rot: rng() * 6.28 }); return true;
  };
  for (let i = 0; i < 900 && palms.length < 150; i++) tryPalm(R(-280, 280), R(8, 240));
  for (let i = 0; i < 200 && palms.length < 190; i++) tryPalm(R(-110, 110), R(8, 15));
  const trunks = inst(new THREE.CylinderGeometry(0.18, 0.3, 1, 6).translate(0, 0.5, 0), std('#6b5238'), palms.length);
  const crowns = inst(new THREE.IcosahedronGeometry(1, 0), std('#3d7a35'), palms.length);
  palms.forEach((p, i) => {
    const y = heightAt(p.x, p.z);
    setI(trunks, i, p.x, y, p.z, p.rot, 1, p.h, 1);
    dummy.position.set(p.x, y + p.h, p.z); dummy.rotation.set(p.lean, p.rot, 0); dummy.scale.set(3.4, 0.9, 3.4); dummy.updateMatrix();
    crowns.setMatrixAt(i, dummy.matrix); crowns.setColorAt(i, new THREE.Color().setHSL(R(0.25, 0.32), 0.45, R(0.22, 0.32)));
  });
  trunks.instanceMatrix.needsUpdate = crowns.instanceMatrix.needsUpdate = true; crowns.instanceColor.needsUpdate = true;

  const man = [];
  for (let i = 0; i < 420; i++) {
    const z = R(20, 270), side = rng() < 0.5 ? -1 : 1, x = creekX(z) + side * R(26, 40);
    const y = heightAt(x, z); if (y < -0.4 || y > 1.5) continue; man.push([x, y, z]);
  }
  const mg = inst(new THREE.IcosahedronGeometry(1, 1), std('#2d5a3a'), man.length, false);
  man.forEach(([x, y, z], i) => setI(mg, i, x, y + 0.8, z, rng() * 6, R(1.6, 3), R(1.2, 2.2), R(1.6, 3), new THREE.Color().setHSL(R(0.28, 0.36), 0.4, R(0.16, 0.26))));
  mg.instanceMatrix.needsUpdate = true; mg.instanceColor.needsUpdate = true;
}

// ───────────────────────── lamps ─────────────────────────
{
  const pts = [];
  ROWS.forEach((z) => { for (let x = -100; x <= 100; x += 25) pts.push([x + 2.8, z + 2.8]); });
  COLS.forEach((x) => { for (let z = 12; z <= 125; z += 28) pts.push([x - 2.8, z + 6]); });
  const poles = inst(new THREE.CylinderGeometry(0.06, 0.08, 4.2, 6).translate(0, 2.1, 0), std('#2a2a2a'), pts.length, true, false);
  const bm = new THREE.MeshStandardMaterial({ color: 0xffe2a8, emissive: 0xffc46b, emissiveIntensity: 0 }); lampMats.push(bm);
  const bulbs = inst(new THREE.SphereGeometry(0.22, 8, 6), bm, pts.length, false, false);
  pts.forEach(([x, z], i) => { const y = heightAt(x, z); setI(poles, i, x, y, z, 0, 1, 1, 1); setI(bulbs, i, x, y + 4.3, z, 0, 1, 1, 1); });
  poles.instanceMatrix.needsUpdate = bulbs.instanceMatrix.needsUpdate = true;
  const mk = (x, y, z, base) => { const l = new THREE.PointLight(0xffb866, 0, 45, 2); l.position.set(x, y, z); l.userData.base = base; scene.add(l); lampLights.push(l); };
  mk(0, 4, -38, 450); mk(9, 3.6, 33, 400); mk(75, 5, 55, 450); mk(-25, 4.5, 22, 400);
}

// ───────────────────────── set pieces ─────────────────────────
const pickables = []; // {get:()=>Vector3, r, onPick}
const found = new Set();
function discover(key) {
  toast(EGGS[key]);
  if (!found.has(key)) { found.add(key); $('#eggs').textContent = `✦ Easter eggs ${found.size} / 6`; }
}

// Jetty
const JETTY_Y = 1.1;
{
  mesh(new THREE.BoxGeometry(4.2, 0.25, 52), std('#8a6a47'), 0, JETTY_Y, -18);
  const posts = inst(new THREE.CylinderGeometry(0.14, 0.14, 8, 6), std('#4b3a28'), 28);
  for (let i = 0; i < 14; i++) { const z = 6 - i * 4; setI(posts, i * 2, -2, JETTY_Y - 3.5, z, 0, 1, 1, 1); setI(posts, i * 2 + 1, 2, JETTY_Y - 3.5, z, 0, 1, 1, 1); }
  posts.instanceMatrix.needsUpdate = true;
  const bm = new THREE.MeshStandardMaterial({ color: 0xffe2a8, emissive: 0xffc46b, emissiveIntensity: 0 }); lampMats.push(bm);
  mesh(new THREE.CylinderGeometry(0.06, 0.06, 3, 6), std('#222'), 1.8, JETTY_Y + 1.6, -42);
  mesh(new THREE.SphereGeometry(0.25, 8, 6), bm, 1.8, JETTY_Y + 3.2, -42, scene, false);
}
const groundY = (x, z) => {
  let y = heightAt(x, z);
  if (Math.abs(x) < 2.3 && z < 10 && z > -43) y = lerp(JETTY_Y, Math.max(y, 0.5), smooth(4, 10, z));
  return y;
};

// Boats
function makeBoat(hull, cabin) {
  const g = new THREE.Group();
  const s = new THREE.Shape(); s.moveTo(-3.4, 1.1); s.lineTo(-3, 0); s.lineTo(2.9, 0); s.lineTo(4.8, 1.7); s.closePath();
  const hg = new THREE.ExtrudeGeometry(s, { depth: 1.9, bevelEnabled: false }); hg.translate(0, 0, -0.95);
  mesh(hg, std(hull, { roughness: 0.6 }), 0, 0, 0, g);
  mesh(new THREE.BoxGeometry(4.6, 0.12, 2.05), std('#f2f2ee'), 0.7, 1.35, 0, g);
  mesh(new THREE.BoxGeometry(1.6, 1.3, 1.5), std(cabin), -1.9, 1.8, 0, g);
  mesh(new THREE.CylinderGeometry(0.05, 0.05, 3.4, 5), std('#555'), 0.2, 2.9, 0, g);
  const f = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.5), new THREE.MeshBasicMaterial({ color: 0xff7a1a, side: THREE.DoubleSide }));
  f.position.set(0.55, 4.3, 0); g.add(f); scene.add(g); return g;
}
const boatCols = [['#1d5fa8', '#f2f2ee'], ['#c43a2f', '#f6d36b'], ['#f6d36b', '#1d5fa8'], ['#2a9d8f', '#fff'], ['#e07a1f', '#1d5fa8'], ['#ffffff', '#c43a2f']];
const boats = [];
[[-40, 4], [-56, 3.2], [-72, 5], [28, 4.2], [48, 3], [66, 5.5]].forEach(([x, z]) => {
  const [h, c] = pick(boatCols); const b = makeBoat(h, c);
  b.position.set(x, groundY(x, z) + 0.2, z); b.rotation.set(0.05, R(1.2, 1.9), 0.1); boats.push({ g: b, kind: 'beached' });
});
for (let i = 0; i < 9; i++) {
  const side = i % 2 ? 1 : -1, x = side * R(8, 16), z = -8 - i * 3.6; const [h, c] = pick(boatCols); const b = makeBoat(h, c);
  b.position.set(x, 0, z); boats.push({ g: b, kind: 'moored', x, z, ry: side > 0 ? Math.PI / 2 + R(-0.3, 0.3) : Math.PI / 2 + R(-0.3, 0.3) + Math.PI, ph: rng() * 6 });
}
for (let i = 0; i < 3; i++) {
  const [h, c] = pick(boatCols); const b = makeBoat(h, c); b.scale.setScalar(1.25);
  boats.push({ g: b, kind: 'cruise', cx: R(-60, 60), cz: R(-140, -90), r: R(45, 80), sp: R(0.03, 0.05) * (i % 2 ? 1 : -1), a: rng() * 6.28 });
}

// Ferry
const ferry = new THREE.Group();
{
  mesh(new THREE.BoxGeometry(30, 3.2, 8), std('#f4f4f0'), 0, 1.6, 0, ferry);
  mesh(new THREE.BoxGeometry(30.2, 0.7, 8.2), std('#1d5fa8'), 0, 0.9, 0, ferry);
  mesh(new THREE.BoxGeometry(18, 2.6, 6.5), std('#f4f4f0'), -1, 4.5, 0, ferry);
  mesh(new THREE.BoxGeometry(7, 2.2, 5.5), std('#f4f4f0'), -4, 6.8, 0, ferry);
  mesh(new THREE.CylinderGeometry(0.8, 0.9, 3, 10), std('#c43a2f'), -8, 8, 0, ferry);
  const wm = new THREE.MeshBasicMaterial({ color: 0xffe2a8 }); mesh(new THREE.BoxGeometry(17.5, 0.7, 6.6), wm, -1, 4.7, 0, ferry, false);
  scene.add(ferry);
  pickables.push({ get: () => ferry.position.clone().setY(5), r: 14, onPick: () => { sound.horn(); discover('ferry'); } });
}

// Atal Setu on the horizon
{
  const g = new THREE.Group(), Z = -820;
  mesh(new THREE.BoxGeometry(2600, 2.2, 14), std('#c9ccd0'), 0, 12, Z, g);
  const piers = inst(new THREE.BoxGeometry(3, 12, 6), std('#b9bcc0'), 44, true, false);
  for (let i = 0; i < 44; i++) setI(piers, i, -1300 + i * 60, 6, Z, 0, 1, 1, 1);
  piers.instanceMatrix.needsUpdate = true;
  const lm = new THREE.MeshStandardMaterial({ color: 0xffe2a8, emissive: 0xffc46b, emissiveIntensity: 0 }); lampMats.push(lm);
  const lamps = inst(new THREE.SphereGeometry(1.4, 6, 4), lm, 130, false, false);
  for (let i = 0; i < 130; i++) setI(lamps, i, -1300 + i * 20, 15, Z, 0, 1, 1, 1);
  lamps.instanceMatrix.needsUpdate = true;
  for (const tx of [-120, 220]) {
    mesh(new THREE.BoxGeometry(5, 110, 5), std('#d8d8d6'), tx, 55, Z, g);
    const pts = []; for (let k = 1; k <= 8; k++) for (const s of [-1, 1]) { pts.push(tx, 100 - k * 6, Z, tx + s * k * 26, 13, Z); }
    const lg = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    g.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0xe8e8e8 })));
  }
  scene.add(g);
}

// Market shed, chai stall, temple, cricket, racks
const woodM = std('#6b4a2b'), tarpBlue = std('#2f6fb5', { side: THREE.DoubleSide }), tarpRed = std('#c0392b', { side: THREE.DoubleSide });
{ // market
  const y = groundY(-25, 22);
  for (const [dx, dz] of [[-5, -2.5], [5, -2.5], [-5, 2.5], [5, 2.5]]) mesh(new THREE.CylinderGeometry(0.1, 0.1, 3.2, 6), woodM, -25 + dx, y + 1.6, 22 + dz);
  const roof = mesh(new THREE.BoxGeometry(11.5, 0.12, 6.2), tarpBlue, -25, y + 3.3, 22); roof.rotation.x = 0.08;
  for (let k = 0; k < 3; k++) {
    mesh(new THREE.BoxGeometry(2.6, 0.9, 1.2), std('#ccd3d6'), -29 + k * 4, y + 0.45, 22.8);
    for (let f = 0; f < 5; f++) mesh(new THREE.BoxGeometry(0.5, 0.12, 0.2), std('#aab4bb', { metalness: 0.4, roughness: 0.35 }), -29.8 + k * 4 + f * 0.42, y + 0.96, 22.8 + (f % 2) * 0.2, scene, false);
  }
}
{ // chai
  const y = groundY(9, 33);
  mesh(new THREE.BoxGeometry(3, 1, 1.3), std('#a8321f'), 9, y + 0.5, 33);
  const kb = new THREE.MeshStandardMaterial({ color: 0xaaaaaa, emissive: 0xff8a30, emissiveIntensity: 0.2, metalness: 0.7 });
  mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.5, 10), kb, 8.2, y + 1.25, 33);
  for (const dx of [-1.6, 1.6]) for (const dz of [-1.2, 1.2]) mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.4, 5), woodM, 9 + dx, y + 1.2, 33 + dz);
  const c = mesh(new THREE.BoxGeometry(3.8, 0.1, 3), tarpRed, 9, y + 2.5, 33); c.rotation.x = -0.12;
  for (let k = 0; k < 4; k++) mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.4, 8), std('#3b6ea5'), 7 + k * 1.3, y + 0.2, 36);
}
{ // temple
  const y = groundY(75, 62), stone = std('#e7dcc6'), sand = std('#f0b36b');
  mesh(new THREE.BoxGeometry(14, 1, 12), std('#b9ad98'), 75, y + 0.5, 62);
  mesh(new THREE.BoxGeometry(7.5, 4.6, 7), stone, 75, y + 3.3, 62);
  for (let k = 0; k < 5; k++) mesh(new THREE.BoxGeometry(6 - k * 1.05, 1.3, 5.5 - k * 0.9), k % 2 ? sand : stone, 75, y + 6.2 + k * 1.25, 62);
  mesh(new THREE.ConeGeometry(0.9, 2, 8), std('#d8a331', { metalness: 0.6, roughness: 0.3 }), 75, y + 13.3, 62);
  mesh(new THREE.CylinderGeometry(0.04, 0.04, 3, 5), std('#444'), 75, y + 15.2, 62);
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.8), new THREE.MeshBasicMaterial({ color: 0xff7a1a, side: THREE.DoubleSide })); fl.position.set(75.7, y + 16.4, 62); scene.add(fl);
  mesh(new THREE.BoxGeometry(2, 2.6, 0.5), std('#3a2a1a'), 75, y + 2.8, 58.4);
  for (const dx of [-1.2, 1.2]) mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.6, 6), std('#333'), 71.5 + dx * 0, y + 2.3 + 0, 56.4 + dx);
  mesh(new THREE.BoxGeometry(0.2, 0.2, 2.6), std('#333'), 71.5, y + 3.6, 56.4 + 0);
  const bell = mesh(new THREE.SphereGeometry(0.5, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.62), std('#d8a331', { metalness: 0.7, roughness: 0.3 }), 71.5, y + 3, 56.4);
  bell.rotation.x = Math.PI; bell.position.y = y + 3.4;
  pickables.push({ get: () => new THREE.Vector3(71.5, y + 3, 56.4), r: 2.2, onPick: () => { sound.bell(); discover('bell'); } });
}
{ // cricket
  const y = groundY(-75, 61);
  mesh(new THREE.BoxGeometry(2.6, 0.06, 20.5), std('#b8a778'), -75, y + 0.06, 61, scene, false).receiveShadow = true;
  for (const z of [51.5, 70.5]) for (const dx of [-0.2, 0, 0.2]) mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.75, 5), std('#e8dcc0'), -75 + dx, y + 0.4, z);
}
{ // net drying + bombil racks
  const y = groundY(-62, 7);
  for (let k = 0; k < 3; k++) {
    const x = -70 + k * 7;
    mesh(new THREE.CylinderGeometry(0.07, 0.07, 3, 5), woodM, x, y + 1.5, 9); mesh(new THREE.CylinderGeometry(0.07, 0.07, 3, 5), woodM, x + 5, y + 1.5, 9);
    mesh(new THREE.PlaneGeometry(5, 2.2), new THREE.MeshStandardMaterial({ color: 0x5fb3a8, transparent: true, opacity: 0.5, side: THREE.DoubleSide, wireframe: k === 99 }), x + 2.5, y + 1.8, 9, scene, false);
  }
  const ry = groundY(25, 4), fish = inst(new THREE.BoxGeometry(0.1, 0.55, 0.06), std('#c9b79a'), 80, false, false);
  for (const dx of [0, 7]) mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.6, 5), woodM, 20 + dx, ry + 1.3, 5);
  mesh(new THREE.BoxGeometry(7, 0.06, 0.06), woodM, 23.5, ry + 2.5, 5);
  mesh(new THREE.BoxGeometry(7, 0.06, 0.06), woodM, 23.5, ry + 1.5, 5);
  for (let i = 0; i < 80; i++) setI(fish, i, 20.4 + (i % 40) * 0.16, ry + (i < 40 ? 2.2 : 1.2), 5, 0, 1, 1, 1);
  fish.instanceMatrix.needsUpdate = true;
  pickables.push({ get: () => new THREE.Vector3(23.5, ry + 1.8, 5), r: 4.5, onPick: () => discover('bombil') });
}

// ───────────────────────── birds ─────────────────────────
const wingG = new THREE.BufferGeometry();
wingG.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.3, 0, 0, -0.3, 1.4, 0, 0], 3));
wingG.setIndex([0, 1, 2]); wingG.computeVertexNormals();
const wingM = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
const birds = []; // {kind, ...}
const NG = 22, NF = 15;
const wingsMesh = new THREE.InstancedMesh(wingG, wingM, (NG + NF) * 2); wingsMesh.frustumCulled = false; scene.add(wingsMesh);
const bodyMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.22, 6, 5).scale(1, 0.8, 2), new THREE.MeshBasicMaterial({ color: 0xffffff }), NG + NF); bodyMesh.frustumCulled = false; scene.add(bodyMesh);
for (let i = 0; i < NG; i++) birds.push({ kind: 'gull', cx: R(-80, 80), cz: R(-30, 40), r: R(15, 60), a: rng() * 6.28, sp: R(0.15, 0.35) * (rng() < 0.5 ? -1 : 1), alt: R(10, 30), ph: rng() * 6 });
for (let i = 0; i < NF; i++) birds.push({ kind: 'flam', i });
const FOLLOW_COL = new THREE.Color();
birds.forEach((b, i) => { FOLLOW_COL.set(b.kind === 'gull' ? '#f4f4f4' : '#ff8fb0'); wingsMesh.setColorAt(i * 2, FOLLOW_COL); wingsMesh.setColorAt(i * 2 + 1, FOLLOW_COL); bodyMesh.setColorAt(i, FOLLOW_COL); });
wingsMesh.instanceColor.needsUpdate = bodyMesh.instanceColor.needsUpdate = true;
const _q = new THREE.Quaternion(), _qf = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1), _s = new THREE.Vector3(), _p = new THREE.Vector3();
function placeBird(i, x, y, z, yaw, flap, sc) {
  _q.setFromAxisAngle(Y, yaw); _p.set(x, y, z);
  for (const side of [1, -1]) {
    _qf.setFromAxisAngle(Z, flap * side); _s.set(side * sc, sc, sc);
    dummy.matrix.compose(_p, _q.clone().multiply(_qf), _s); wingsMesh.setMatrixAt(i * 2 + (side > 0 ? 0 : 1), dummy.matrix);
  }
  dummy.matrix.compose(_p, _q, _s.set(sc, sc, sc)); bodyMesh.setMatrixAt(i, dummy.matrix);
}
const FPATH = { a: new THREE.Vector3(330, 70, 150), b: new THREE.Vector3(-300, 55, -90) };
function updateBirds(t) {
  const dayish = env.hour > 5 && env.hour < 19.8;
  birds.forEach((b, i) => {
    if (b.kind === 'gull') {
      b.a += b.sp * 0.016; const x = b.cx + Math.cos(b.a) * b.r, z = b.cz + Math.sin(b.a) * b.r;
      const yaw = Math.atan2(-Math.sin(b.a) * Math.sign(b.sp), Math.cos(b.a) * Math.sign(b.sp));
      placeBird(i, x, b.alt + Math.sin(t * 0.7 + b.ph) * 2, z, yaw, Math.sin(t * 7 + b.ph) * 0.6, dayish ? 1 : 0.0001);
    } else {
      const k = b.i, rank = Math.ceil(k / 2) * (k % 2 ? 1 : -1), period = 100, u = ((t / period) % 1);
      const dir = _p.copy(FPATH.b).sub(FPATH.a), L = dir.length(); dir.normalize();
      const lead = FPATH.a.clone().addScaledVector(dir, u * L), side = new THREE.Vector3(-dir.z, 0, dir.x);
      lead.addScaledVector(side, rank * 3.8).addScaledVector(dir, -Math.abs(rank) * 3.2); lead.y += Math.sin(t * 2 + k) * 0.4;
      placeBird(i + NG, lead.x, lead.y, lead.z, Math.atan2(dir.x, dir.z), Math.sin(t * 3.4 + k * 0.4) * 0.5, dayish ? 2 : 0.0001);
      if (k === 0) flamPos.copy(lead);
    }
  });
  wingsMesh.instanceMatrix.needsUpdate = bodyMesh.instanceMatrix.needsUpdate = true;
}
const flamPos = new THREE.Vector3();
pickables.push({ get: () => flamPos, r: 20, onPick: () => discover('flamingo') });

// flamingos standing in the creek
const standFlam = [];
{
  const bodyG = new THREE.SphereGeometry(0.45, 8, 6).scale(1, 0.8, 1.5), legG = new THREE.CylinderGeometry(0.03, 0.03, 1.1, 4).translate(0, 0.55, 0);
  const neckG = new THREE.CylinderGeometry(0.05, 0.07, 0.9, 5).translate(0, 0.45, 0), pink = new THREE.MeshStandardMaterial({ color: 0xf08aa8, roughness: 0.8 });
  for (let i = 0; i < 14; i++) {
    const z = R(40, 130), x = creekX(z) + (rng() < 0.5 ? -1 : 1) * R(18.5, 22), y = heightAt(x, z);
    const g = new THREE.Group(); const ry = rng() * 6.28;
    mesh(bodyG, pink, 0, 1.4, 0, g); mesh(legG, std('#e58aa5'), 0.1, 0.3, 0, g); mesh(legG, std('#e58aa5'), -0.1, 0.3, 0, g);
    const neck = mesh(neckG, pink, 0, 1.6, 0.4, g); neck.rotation.x = 0.4; mesh(new THREE.SphereGeometry(0.12, 6, 5), pink, 0, 2.4, 0.7, g);
    g.position.set(x, Math.max(y, -0.4), z); g.rotation.y = ry; scene.add(g); standFlam.push({ g, ph: rng() * 6, neck });
    pickables.push({ get: () => g.position.clone().setY(g.position.y + 1.5), r: 2.2, onPick: () => discover('flamingo') });
  }
}

// plane
const plane = new THREE.Group();
{
  const wm = std('#f2f2f2');
  mesh(new THREE.CylinderGeometry(1.6, 1.6, 34, 10).rotateX(Math.PI / 2), wm, 0, 0, 0, plane);
  mesh(new THREE.BoxGeometry(34, 0.3, 5), wm, 0, -0.5, 1, plane);
  mesh(new THREE.BoxGeometry(11, 0.25, 3), wm, 0, 0.3, -15, plane);
  mesh(new THREE.BoxGeometry(0.3, 5, 3.5), std('#1d5fa8'), 0, 2.8, -15, plane);
  const blink = new THREE.Mesh(new THREE.SphereGeometry(0.6, 6, 5), new THREE.MeshBasicMaterial({ color: 0xff2222 })); blink.position.set(0, 1.8, 0); plane.add(blink); plane.userData.blink = blink;
  plane.scale.setScalar(2.2); scene.add(plane);
  pickables.push({ get: () => plane.position.clone(), r: 45, onPick: () => discover('plane') });
}

// ───────────────────────── villagers ─────────────────────────
const skinTones = ['#8d5a3b', '#a8714a', '#c28a5e', '#74472e', '#b07a52'];
const shirtM = ['#2f5d8a', '#e9e4d8', '#6b7f4a', '#a8472f', '#4a4a52', '#c2a24a'], shirtF = ['#c2185b', '#e65100', '#00897b', '#6a1b9a', '#f9a825', '#1565c0'];
const tourCols = ['#ff5a5f', '#00a699', '#fc642d', '#7b61ff', '#ffd23f'];
const slots = {}; POIS.forEach((p) => (slots[p.id] = []));
const POI = Object.fromEntries(POIS.map((p) => [p.id, p]));
const lines = LINES;

const specs = [];
NAMED.forEach((n) => specs.push({ ...n, role: n.role, g: n.g || (n.role === 'kolin' ? 'f' : 'm') }));
const mix = { fisher: 14, kolin: 12, kid: 9, old: 4, tourist: 8 };
for (const [role, c] of Object.entries(mix)) for (let i = 0; i < c; i++) specs.push({ role, g: role === 'kolin' ? 'f' : role === 'fisher' ? 'm' : rng() < 0.5 ? 'm' : 'f' });
// named fixed roles keep their own schedule, else the role schedule
const N = specs.length;
const ownedHouses = houses.filter((h) => h.owned);
const agents = [];
specs.forEach((s, i) => {
  const kind = s.role === 'kid' ? 'k' : s.role === 'tourist' ? 't' : s.g || 'm';
  const home = ownedHouses[Math.floor(rng() * ownedHouses.length)];
  const a = {
    id: i, role: s.role, g: s.g || 'm', name: s.name || pick(NAMES[kind] || NAMES.m), named: !!s.name, bio: s.bio || '', fixed: s.fixed,
    scale: s.role === 'kid' ? 0.62 : s.role === 'old' || s.old ? 0.93 : R(0.95, 1.05),
    skin: pick(skinTones), home, pos: new THREE.Vector3(), yaw: rng() * 6.28, speed: s.role === 'kid' ? 1.6 : s.role === 'old' ? 0.9 : R(1.1, 1.45),
    route: null, ri: 0, state: 'inside', timer: R(0, 30), poi: null, slot: -1, phase: rng() * 6, nextSay: R(2, 10), say: null, vis: true, pose: '', act: '', face: null,
  };
  const f = s.g === 'f' || (!s.g && s.role === 'kolin');
  a.shirt = s.role === 'tourist' ? pick(tourCols) : f || a.role === 'kolin' ? pick(shirtF) : pick(shirtM);
  a.legs = f ? a.shirt : s.role === 'tourist' ? '#2b3a55' : '#2b2b2b';
  a.hair = s.role === 'old' || s.old ? '#e8e8e8' : '#141414';
  a.flare = f ? 1.3 : 1;
  if (s.name === 'Guruji') { a.shirt = '#f2b134'; a.legs = '#f2f2f2'; }
  if (s.name === 'Ganesh') a.shirt = '#8a2f1f';
  agents.push(a);
});
const torsoM = inst(new THREE.CylinderGeometry(0.19, 0.24, 0.72, 8), std(0xffffff), N);
const headM = inst(new THREE.SphereGeometry(0.17, 10, 8), std(0xffffff), N);
const hairM = inst(new THREE.SphereGeometry(0.18, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), std(0xffffff), N);
const legM = inst(new THREE.BoxGeometry(0.15, 0.8, 0.15).translate(0, -0.4, 0), std(0xffffff), N * 2);
const armM = inst(new THREE.BoxGeometry(0.1, 0.62, 0.1).translate(0, -0.31, 0), std(0xffffff), N * 2);
agents.forEach((a, i) => {
  torsoM.setColorAt(i, new THREE.Color(a.shirt)); headM.setColorAt(i, new THREE.Color(a.skin)); hairM.setColorAt(i, new THREE.Color(a.hair));
  for (const k of [0, 1]) { legM.setColorAt(i * 2 + k, new THREE.Color(a.legs)); armM.setColorAt(i * 2 + k, new THREE.Color(a.skin)); }
});
for (const m of [torsoM, headM, hairM, legM, armM]) m.instanceColor.needsUpdate = true;

let simTime = 0, hour = 17.5;
const slotPos = (p, i) => {
  if (p.id === 'jetty') return [i % 2 ? 1.2 : -1.2, -10 - 3.2 * Math.floor(i / 2)];
  if (p.id === 'cricket') {
    if (i === 0) return [-75, 67]; if (i === 1) return [-75, 55.5];
    const a = (i - 2) * 2.4 + 0.5, r = 8 + (i % 3) * 2; return [-75 + Math.cos(a) * r, 61 + Math.sin(a) * r * 0.8];
  }
  if (p.id === 'chai' && i === 0) return [9, 31.6];
  if (p.id === 'market' && i === 0) return [-25, 21];
  if (p.id === 'temple' && i === 0) return [75, 57.5];
  const a = i * 2.39996, r = p.r0 + p.dr * Math.sqrt(i); return [p.c[0] + Math.cos(a) * r, p.c[1] + Math.sin(a) * r];
};
const facePos = (p, i, pos) => {
  if (p.id === 'chai' && i === 0) return [9, 40]; if (p.id === 'market' && i === 0) return [-25, 12]; if (p.id === 'temple' && i === 0) return [75, 45];
  if (p.id === 'cricket') return i === 0 ? [-75, 55.5] : i === 1 ? [-75, 67] : [-75, 61];
  if (p.id === 'beach') return [pos[0], -100];
  if (p.id === 'jetty') return [pos[0] > 0 ? -5 : 5, pos[1]];
  return p.c;
};
function freeSlot(p, a) {
  const arr = slots[p.id];
  if (a.fixed && !arr[0]) return 0;
  for (let i = a.fixed ? 0 : 1; i < p.cap; i++) if (!arr[i]) return i;
  return -1;
}
function releaseSlot(a) { if (a.poi) { slots[a.poi.id][a.slot] = null; a.poi = null; a.slot = -1; } }

function pickGoal(a) {
  const h = hour; let w;
  if (h >= 22.5 || h < 5) w = { home: 1 };
  else { const p = h < 9 ? 0 : h < 16 ? 1 : h < 20 ? 2 : 3; w = SCHED[a.role][p]; }
  if (a.fixed && h >= a.fixed.from && h < a.fixed.to) w = { [a.fixed.poi]: 1 };
  const opts = Object.entries(w).filter(([k]) => k === 'home' || freeSlot(POI[k], a) >= 0);
  if (!opts.length) return 'home';
  let tot = opts.reduce((s, [, v]) => s + v, 0), r = rng() * tot;
  for (const [k, v] of opts) { r -= v; if (r <= 0) return k; }
  return opts[0][0];
}
const homeLane = (a) => a.home ? { lane: a.home.lane, door: a.home.door } : { lane: { x: 100, z: 12 }, door: { x: 100, z: 12 } };

function startGoal(a, goal, teleport) {
  const here = a.pos.x === 0 && a.pos.z === 0 ? null : { x: a.pos.x, z: a.pos.z };
  if (goal === 'home') {
    if (a.poi && !teleport) { /* leave slot */ }
    const hl = homeLane(a); releaseSlot(a);
    if (teleport) { a.state = 'inside'; a.timer = R(10, 90); a.vis = false; a.pos.set(hl.door.x, 0, hl.door.z); return; }
    const from = a.curLane || randomLanePoint(rng);
    a.route = [...route(a.curLane || from, hl.lane), hl.door]; a.ri = 0; a.state = 'walk'; a.goalHome = true; a.act = 'Heading home'; return;
  }
  const p = POI[goal];
  if (a.poi === p && a.state === 'stay') { a.timer = R(25, 60); return; }
  const i = freeSlot(p, a); if (i < 0) return;
  releaseSlot(a); slots[p.id][i] = a; a.poi = p; a.slot = i; a.goalHome = false;
  const sp = slotPos(p, i); a.target = sp; a.face = facePos(p, i, sp); a.pose = p.pose || ''; a.act = p.act;
  if (teleport) { a.pos.set(sp[0], groundY(sp[0], sp[1]), sp[1]); a.state = 'stay'; a.timer = R(10, 60); a.vis = true; a.yaw = Math.atan2(a.face[0] - sp[0], a.face[1] - sp[1]); a.curLane = { x: p.lane[0], z: p.lane[1] }; return; }
  a.route = [...route(a.curLane || { x: p.lane[0], z: p.lane[1] }, { x: p.lane[0], z: p.lane[1] }), { x: sp[0], z: sp[1] }]; a.ri = 0; a.state = 'walk'; a.act = 'Walking to ' + p.label;
  a.destLane = { x: p.lane[0], z: p.lane[1] };
}
agents.forEach((a, i) => {
  a.curLane = a.home ? a.home.lane : { x: 100, z: 12 };
  const g = pickGoal(a);
  if (rng() < 0.85 || a.fixed) startGoal(a, g, true); else { startGoal(a, 'home', true); }
  if (a.state === 'inside') a.pos.set(homeLane(a).door.x, 0, homeLane(a).door.z);
});

function setSay(a, key) {
  const L = lines[key]; if (!L) return; const [mr, en] = pick(L); a.say = { mr, en, until: simTime + 5 }; a.lastSay = a.say;
}
function stepAgent(a, dt) {
  if (a.state === 'inside') {
    a.timer -= dt; if (a.timer <= 0) { a.vis = true; a.pos.set(a.home ? a.home.door.x : 100, groundY(a.pos.x, a.pos.z), a.home ? a.home.door.z : 12); a.curLane = homeLane(a).lane; const g = pickGoal(a); if (g === 'home') { a.state = 'inside'; a.vis = false; a.timer = R(20, 60); } else startGoal(a, g, false); }
    return;
  }
  if (a.state === 'walk') {
    const t = a.route[a.ri];
    const dx = t.x - a.pos.x, dz = t.z - a.pos.z, d = Math.hypot(dx, dz), step = a.speed * dt;
    if (d <= step) {
      a.pos.x = t.x; a.pos.z = t.z; a.ri++;
      if (a.ri >= a.route.length) {
        if (a.goalHome) { a.state = 'inside'; a.vis = false; a.timer = R(20, 70); }
        else { a.state = 'stay'; a.timer = R(15, 55); a.curLane = a.destLane; a.yaw = Math.atan2(a.face[0] - a.pos.x, a.face[1] - a.pos.z); }
      } else if (a.ri === a.route.length - 1 && !a.goalHome) a.curLane = a.destLane;
    } else {
      a.pos.x += (dx / d) * step; a.pos.z += (dz / d) * step;
      const ty = Math.atan2(dx, dz); let dy = ty - a.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); a.yaw += dy * Math.min(1, dt * 8);
      a.phase += dt * a.speed * 5.2;
    }
    a.pos.y = groundY(a.pos.x, a.pos.z);
    if (a.state === 'walk' && simTime > a.nextSay) { a.nextSay = simTime + R(30, 70); if (rng() < 0.3) setSay(a, 'walk'); }
  } else if (a.state === 'stay') {
    a.timer -= dt;
    const dyaw = Math.atan2(a.face[0] - a.pos.x, a.face[1] - a.pos.z) - a.yaw; a.yaw += Math.atan2(Math.sin(dyaw), Math.cos(dyaw)) * Math.min(1, dt * 5);
    const p = a.poi, cnt = slots[p.id].filter(Boolean).length;
    if (simTime > a.nextSay) {
      a.nextSay = simTime + R(6, 16);
      if (cnt >= 2 && simTime > (p.nextSay || 0)) { p.nextSay = simTime + R(2.5, 5); setSay(a, p.id); }
    }
    if (a.timer <= 0) { const g = pickGoal(a); startGoal(a, g, false); if (a.state === 'stay') a.timer = R(25, 60); }
  }
  if (a.say && simTime > a.say.until) a.say = null;
}

const _m = new THREE.Matrix4();
function put(mesh, i, x, y, z, yaw, lx, ly, lz, rx, sx, sy, sz) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  dummy.position.set(x + lx * c + lz * s, y + ly, z - lx * s + lz * c); dummy.rotation.set(rx, yaw, 0, 'YXZ'); dummy.scale.set(sx, sy, sz); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix);
}
function drawAgents(dt) {
  agents.forEach((a, i) => {
    if (!a.vis) { dummy.scale.setScalar(0); dummy.updateMatrix(); for (const m of [torsoM, headM, hairM]) m.setMatrixAt(i, dummy.matrix); for (const k of [0, 1]) { legM.setMatrixAt(i * 2 + k, dummy.matrix); armM.setMatrixAt(i * 2 + k, dummy.matrix); } return; }
    const s = a.scale, walking = a.state === 'walk', crouch = a.state === 'stay' && a.pose === 'crouch';
    const drop = crouch ? 0.55 : 0, sw = walking ? Math.sin(a.phase) * 0.7 : 0, bob = walking ? Math.abs(Math.sin(a.phase)) * 0.03 * s : (a.state === 'stay' ? Math.sin(simTime * 1.5 + a.id) * 0.006 : 0);
    const talk = a.say ? Math.sin(simTime * 7 + a.id) * 0.5 : 0, x = a.pos.x, y = a.pos.y + bob - drop * s, z = a.pos.z, yw = a.yaw;
    const hip = 0.8 * s;
    for (const k of [0, 1]) {
      const sg = k ? 1 : -1;
      put(legM, i * 2 + k, x, y, z, yw, sg * 0.1 * s, hip, 0, crouch ? -1.4 : sw * sg, s, s, s);
      put(armM, i * 2 + k, x, y, z, yw, sg * 0.27 * s * a.flare, 1.45 * s, 0, walking ? -sw * sg * 0.8 : (k ? talk : 0.05), s, s, s);
    }
    put(torsoM, i, x, y, z, yw, 0, 1.16 * s, 0, 0, s * a.flare, s, s * a.flare);
    put(headM, i, x, y, z, yw, 0, 1.62 * s, 0, 0, s, s, s);
    put(hairM, i, x, y, z, yw, 0, 1.635 * s, -0.01 * s, 0, s, s, s);
  });
  for (const m of [torsoM, headM, hairM, legM, armM]) m.instanceMatrix.needsUpdate = true;
}

// Bhura the dog
const dog = { g: new THREE.Group(), pos: new THREE.Vector3(10, 0, 40), route: null, ri: 0, wait: 3, tail: null, phase: 0, lane: { x: 0, z: 40 } };
{
  const bm = std('#a68b5b');
  mesh(new THREE.BoxGeometry(0.8, 0.35, 0.3), bm, 0, 0.5, 0, dog.g); mesh(new THREE.BoxGeometry(0.28, 0.26, 0.26), bm, 0.5, 0.68, 0, dog.g);
  dog.tail = mesh(new THREE.BoxGeometry(0.3, 0.07, 0.07), bm, -0.52, 0.65, 0, dog.g);
  for (const [x, z] of [[0.3, 0.1], [0.3, -0.1], [-0.3, 0.1], [-0.3, -0.1]]) mesh(new THREE.BoxGeometry(0.09, 0.35, 0.09), bm, x, 0.18, z, dog.g);
  dog.g.scale.setScalar(1.15); scene.add(dog.g);
  pickables.push({ get: () => dog.pos.clone().setY(dog.pos.y + 0.5), r: 1.6, onPick: () => { sound.woof(); discover('dog'); } });
}
function stepDog(dt) {
  if (!dog.route) { dog.wait -= dt; if (dog.wait <= 0) { const t = randomLanePoint(rng); dog.route = route(dog.lane, t); dog.ri = 0; dog.dest = t; } }
  else {
    const t = dog.route[dog.ri], dx = t.x - dog.pos.x, dz = t.z - dog.pos.z, d = Math.hypot(dx, dz), step = 1.8 * dt;
    if (d <= step) { dog.pos.x = t.x; dog.pos.z = t.z; dog.ri++; if (dog.ri >= dog.route.length) { dog.route = null; dog.lane = dog.dest; dog.wait = R(6, 25); } }
    else { dog.pos.x += dx / d * step; dog.pos.z += dz / d * step; dog.g.rotation.y = Math.atan2(-dz, dx); dog.phase += dt * 12; }
  }
  dog.pos.y = groundY(dog.pos.x, dog.pos.z);
  dog.g.position.set(dog.pos.x, dog.pos.y + (dog.route ? Math.abs(Math.sin(dog.phase)) * 0.05 : 0), dog.pos.z);
  dog.tail.rotation.y = Math.sin(simTime * (dog.route ? 14 : 5)) * 0.6;
}

// cricket ball
const ball = mesh(new THREE.SphereGeometry(0.11, 8, 6), std('#c0392b'), 0, -10, 0);
function stepBall() {
  const bowler = slots.cricket[1], bat = slots.cricket[0];
  if (!bowler || !bat || bowler.state !== 'stay' || bat.state !== 'stay') { ball.visible = false; return; }
  ball.visible = true; const u = (simTime % 3) / 3, z = lerp(55.5, 67, Math.min(1, u * 1.6)), y = groundY(-75, 61);
  ball.position.set(-75, y + 1 + Math.sin(Math.min(1, u * 1.6) * Math.PI) * 0.6 * (1 - 0.5 * Math.min(1, u * 1.6)), z);
  if (u > 0.62) { const w = (u - 0.62) / 0.38; ball.position.set(-75 + w * 22 * Math.sin(simTime * 0.3), y + 0.3 + Math.sin(w * Math.PI) * 6, 67 + w * 20); }
}

// selection ring
const ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.62, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd58a, depthTest: false, transparent: true, opacity: 0.9 }));
ring.renderOrder = 10; ring.visible = false; scene.add(ring);
let selected = null;
pickables.push(...[]);

// ───────────────────────── UI ─────────────────────────
const bubbleEls = [], tagEls = [];
for (let i = 0; i < 7; i++) { const d = document.createElement('div'); d.className = 'bub'; d.style.display = 'none'; $('#bubbles').appendChild(d); bubbleEls.push(d); }
for (let i = 0; i < 8; i++) { const d = document.createElement('div'); d.className = 'tag'; d.style.display = 'none'; $('#tags').appendChild(d); tagEls.push(d); }
let bubblesOn = true;
const _v = new THREE.Vector3();
function project(x, y, z, el) {
  _v.set(x, y, z).project(camera);
  if (_v.z > 1 || _v.z < -1) return false;
  el.style.transform = `translate(${(_v.x * 0.5 + 0.5) * innerWidth}px,${(-_v.y * 0.5 + 0.5) * innerHeight}px) translate(-50%,-100%)`; return true;
}
function updateLabels() {
  const cp = camera.position, near = [];
  for (const a of agents) { if (!a.vis) continue; const d = Math.hypot(a.pos.x - cp.x, a.pos.y - cp.y, a.pos.z - cp.z); a._d = d; if (d < 90) near.push(a); }
  near.sort((p, q) => p._d - q._d);
  const speakers = bubblesOn ? near.filter((a) => a.say).slice(0, bubbleEls.length) : [];
  bubbleEls.forEach((el, i) => {
    const a = speakers[i];
    if (a && project(a.pos.x, a.pos.y + 2.1 * a.scale, a.pos.z, el)) { el.style.display = 'block'; if (el._t !== a.say) { el.innerHTML = `${a.say.mr}<small>${a.say.en}</small>`; el._t = a.say; } } else el.style.display = 'none';
  });
  const named = near.filter((a) => a.named && a._d < 70 && !speakers.includes(a)).slice(0, tagEls.length);
  tagEls.forEach((el, i) => {
    const a = named[i];
    if (a && project(a.pos.x, a.pos.y + 1.95 * a.scale, a.pos.z, el)) { el.style.display = 'block'; el.textContent = a.name; } else el.style.display = 'none';
  });
}
let toastT = 0;
function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 4200); }

function select(a) {
  selected = a; $('#card').hidden = !a; ring.visible = !!a; if (!a) return;
  $('#cname').textContent = a.name; $('#crole').textContent = ROLE_LABEL[a.role] + (a.named ? ' · featured' : '');
  $('#cbio').textContent = a.bio || 'Lives in the village. Click others to meet them.';
}
$('#cardx').onclick = () => select(null);

const views = [
  ['Sunset sea', [90, 42, 115], [0, 2, 10]], ['Jetty', [9, 3.2, -2], [0, 2, -24]], ['Fish market', [-12, 4, 36], [-25, 1.5, 22]],
  ['Temple', [60, 5, 30], [75, 4, 62]], ['Cricket', [-92, 6, 40], [-75, 1, 61]], ['Chai stall', [18, 3.5, 24], [9, 1.5, 33]],
  ['Flamingo creek', [150, 7, 70], [205, 1, 90]], ['Atal Setu', [0, 14, -70], [0, 12, -820]], ['Aerial', [0, 260, 150], [0, 0, 40]],
];
const vEl = $('#views');
views.forEach(([n, p, t]) => { const b = document.createElement('button'); b.textContent = n; b.onclick = () => fly(p, t); vEl.appendChild(b); });
let tween = null;
function fly(p, t) { select(null); tween = { t: 0, p0: camera.position.clone(), t0: controls.target.clone(), p1: new THREE.Vector3(...p), t1: new THREE.Vector3(...t) }; }

$('#time').oninput = (e) => { hour = +e.target.value; };
let paused = false;
$('#pause').onclick = () => { paused = !paused; $('#pause').textContent = paused ? '▶' : '⏸'; };
$('#sound').onclick = () => { $('#sound').textContent = sound.toggle() ? '🔊 Sound' : '🔇 Sound'; };
$('#labels').onclick = () => { bubblesOn = !bubblesOn; $('#labels').textContent = bubblesOn ? 'Bubbles ✓' : 'Bubbles ✗'; };

// picking
const ray = new THREE.Raycaster(), mouse = new THREE.Vector2(); let down = null;
canvas.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
canvas.addEventListener('pointerup', (e) => {
  if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return; down = null;
  mouse.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(mouse, camera);
  let best = null, bd = Infinity;
  const test = (pt, r, cb) => { const d2 = ray.ray.distanceSqToPoint(pt), dist = ray.ray.origin.distanceTo(pt), rr = r * Math.max(1, dist / 45); if (d2 < rr * rr && dist < bd) { bd = dist; best = cb; } };
  for (const a of agents) if (a.vis) test(_p.set(a.pos.x, a.pos.y + 0.9 * a.scale, a.pos.z).clone(), 0.7 * a.scale + 0.3, () => select(a));
  for (const p of pickables) test(p.get(), p.r, p.onPick);
  if (best) best();
});
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') select(null);
  if (e.code === 'Space') { e.preventDefault(); $('#pause').click(); }
  keys[e.code] = true;
});
addEventListener('keyup', (e) => { keys[e.code] = false; });
const keys = {};

// ───────────────────────── main loop ─────────────────────────
const clock = new THREE.Clock(); let tAccum = 0, cardT = 0;
const HOURS_PER_SEC = 0.02;
function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.05); tAccum += dt;
  simTime += dt;
  if (!paused) { hour = (hour + dt * HOURS_PER_SEC) % 24; $('#time').value = hour; }
  const hh = Math.floor(hour), mm = Math.floor((hour % 1) * 60);
  $('#clock').textContent = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')} IST`;

  // keyboard pan
  if (keys.KeyW || keys.KeyS || keys.KeyA || keys.KeyD) {
    const f = new THREE.Vector3(); camera.getWorldDirection(f); f.y = 0; f.normalize(); const r = new THREE.Vector3(-f.z, 0, f.x);
    const sp = Math.max(8, camera.position.distanceTo(controls.target) * 0.8) * dt, mv = new THREE.Vector3();
    if (keys.KeyW) mv.add(f); if (keys.KeyS) mv.sub(f); if (keys.KeyD) mv.add(r); if (keys.KeyA) mv.sub(r);
    mv.multiplyScalar(sp); camera.position.add(mv); controls.target.add(mv); select(null);
  }
  if (tween) {
    tween.t = Math.min(1, tween.t + dt / 1.8); const k = tween.t * tween.t * (3 - 2 * tween.t);
    camera.position.lerpVectors(tween.p0, tween.p1, k); controls.target.lerpVectors(tween.t0, tween.t1, k); if (tween.t >= 1) tween = null;
  }
  if (selected) {
    if (!selected.vis) select(null);
    else { const t = new THREE.Vector3(selected.pos.x, selected.pos.y + 1.2, selected.pos.z), d = t.clone().sub(controls.target).multiplyScalar(0.12); controls.target.add(d); camera.position.add(d); ring.position.set(selected.pos.x, selected.pos.y + 0.05, selected.pos.z); if (camera.position.distanceTo(controls.target) > 40) { const dir = camera.position.clone().sub(controls.target).setLength(14); camera.position.copy(controls.target).add(dir); } }
  }
  controls.update();
  if (controls.target.y < 0.3) controls.target.y = 0.3;
  if (camera.position.y < 0.8) camera.position.y = 0.8;

  updateEnvironment(hour);
  water.material.uniforms.uTime.value = simTime;
  const tide = 0.45 * Math.sin(simTime * 0.05); water.material.uniforms.uTide.value = tide;

  agents.forEach((a) => stepAgent(a, dt)); stepDog(dt); stepBall(); drawAgents(dt);

  // boats
  boats.forEach((b) => {
    if (b.kind === 'moored') {
      const y = tide + waveH(b.x, b.z, simTime) - 0.2; b.g.position.set(b.x, y, b.z);
      b.g.rotation.set(Math.sin(simTime * 0.9 + b.ph) * 0.04, b.ry, Math.sin(simTime * 0.7 + b.ph) * 0.03);
    } else if (b.kind === 'cruise') {
      b.a += b.sp * dt; const x = b.cx + Math.cos(b.a) * b.r, z = b.cz + Math.sin(b.a) * b.r, s = Math.sign(b.sp);
      b.g.position.set(x, tide + waveH(x, z, simTime) - 0.2, z); b.g.rotation.set(Math.sin(simTime + b.a) * 0.03, Math.atan2(Math.cos(b.a) * s, Math.sin(b.a) * s) + 0, Math.sin(simTime * 0.8) * 0.03);
      b.g.rotation.y = Math.atan2(-(Math.cos(b.a) * s), -(-Math.sin(b.a) * s)) ;
    } else { b.g.position.y = groundY(b.g.position.x, b.g.position.z) + 0.2; }
  });
  const fx = ((simTime * 5 + 700) % 2000) - 1000; ferry.position.set(fx, tide + waveH(fx, -260, simTime) - 0.1, -260); ferry.rotation.y = 0; ferry.rotation.z = Math.sin(simTime * 0.5) * 0.015;
  const pu = (simTime / 140) % 1; plane.position.set(lerp(350, -330, pu), lerp(260, 190, pu), lerp(900, -1300, pu)); plane.rotation.y = Math.atan2(-680, -2200) + Math.PI; plane.userData.blink.visible = Math.sin(simTime * 6) > 0;
  standFlam.forEach((f) => { f.neck.rotation.x = 0.4 + Math.sin(simTime * 0.4 + f.ph) * 0.35; });
  updateBirds(simTime);
  updateLabels();
  cardT -= dt;
  if (selected && cardT <= 0) { cardT = 0.3; $('#cact').textContent = selected.act || ''; const s = selected.lastSay; $('#csay').innerHTML = s ? `“${s.mr}”<br><span style="font-size:12px;opacity:.7">${s.en}</span>` : ''; }
  composer.render();
}
updateEnvironment(hour);
frame();
requestAnimationFrame(() => setTimeout(() => $('#loading').classList.add('done'), 400));

// debug hooks (handy for tests / screenshots)
window.kinara = { camera, controls, agents, fly, setHour: (h) => { hour = h; }, select, scene, THREE };
