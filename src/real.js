// Kinara × OpenStreetMap — the Uran coast built from real data (buildings, roads, coastline, wetlands, DEM).
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShapeUtils } from 'three';
import { smooth, clamp, lerp, mulberry32, fbm } from './world.js';
import { loadGeo, HALF, N } from './geo.js';
import { LINES, SCHED, ROLE_LABEL, NAMES, NAMED_V1 as NAMED, EGGS } from './data.js';
import { Sound } from './audio.js';

const $ = (s) => document.querySelector(s);
const rng = mulberry32(77);
const R = (a, b) => a + rng() * (b - a);
const pick = (a) => a[Math.floor(rng() * a.length)];
const sound = new Sound();
const setLoad = (t) => { const p = $('#loading p'); if (p) p.textContent = t; };

setLoad('Downloading OpenStreetMap geometry…');
const G = await loadGeo('../data/uran.json');
const D = G.D;
setLoad('Building the coast…');
await new Promise((r) => setTimeout(r, 30));

// ───────── renderer ─────────
const canvas = $('#c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75)); renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene(); scene.fog = new THREE.FogExp2(0xa8c4da, 0.0009);
const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.3, 12000);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true; controls.dampingFactor = 0.08; controls.maxPolarAngle = Math.PI * 0.495; controls.minDistance = 2.5; controls.maxDistance = 3500;
const rt = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, rt);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.35, 0.7, 0.92); composer.addPass(bloom); composer.addPass(new OutputPass());
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight); });

// ───────── sky / light ─────────
const sky = new Sky(); sky.scale.setScalar(9000); scene.add(sky);
const su = sky.material.uniforms; su.turbidity.value = 6; su.mieCoefficient.value = 0.005; su.mieDirectionalG.value = 0.85;
const sun = new THREE.DirectionalLight(0xffffff, 3); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -170, right: 170, top: 170, bottom: -170, near: 1, far: 900 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.3;
scene.add(sun, sun.target);
const moon = new THREE.DirectionalLight(0x6f8cff, 0.2); moon.position.set(300, 400, -200); scene.add(moon);
const hemi = new THREE.HemisphereLight(0x9ec3ff, 0x4a3d2e, 0.8); scene.add(hemi);
const stars = (() => { const g = new THREE.BufferGeometry(), p = []; for (let i = 0; i < 1800; i++) { const u = rng() * 6.283, v = Math.acos(rng() * 0.95 + 0.05), r = 6000; p.push(Math.cos(u) * Math.sin(v) * r, Math.cos(v) * r, Math.sin(u) * Math.sin(v) * r); } g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); const m = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 6, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false })); scene.add(m); return m; })();
const env = { hour: 17.5, night: 0, sunDir: new THREE.Vector3(), sunCol: new THREE.Color() };
const nightFog = new THREE.Color(0x070b16), dayFog = new THREE.Color(0xa8c4da), goldFog = new THREE.Color(0xf0a06a), sunWhite = new THREE.Color(1, 0.96, 0.9), sunOrange = new THREE.Color(1, 0.55, 0.25);
const nightUniform = { value: 0 }; // shared by building window shader

// ───────── terrain ─────────
const heightAt = G.heightAt;
const PAL = { sand: '#d9c59a', wet: '#bfae86', grass: '#5d8a3a', dry: '#9b9a58', rock: '#7a6d58', mud: '#4f4635', sea: '#2f4f52', res: '#a79a7a', ind: '#8a8782', farm: '#8aa04a', mang: '#35553a' };
const P = Object.fromEntries(Object.entries(PAL).map(([k, v]) => [k, new THREE.Color(v)]));
{
  const SEG = N - 1, g = new THREE.PlaneGeometry(2 * HALF, 2 * HALF, SEG, SEG); g.rotateX(-Math.PI / 2);
  const pos = g.attributes.position, col = new Float32Array(pos.count * 3), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), h = heightAt(x, z), d = G.sdfAt(x, z), u = G.useAt(x, z), wl = G.wetAt(x, z), wa = G.waterAt(x, z);
    pos.setY(i, h);
    if (d < 0 || wa > 0.4) c.copy(P.sea).lerp(P.wet, smooth(-3, 0, h));
    else {
      c.copy(P.sand).lerp(P.grass, smooth(10, 90, d));
      c.lerp(P.dry, smooth(0.45, 0.8, fbm(x * 0.01, z * 0.01)) * 0.55 * smooth(20, 80, d));
      if (h > 25) c.lerp(P.rock, smooth(25, 80, h));
      if (u === 1) c.lerp(P.res, 0.5); else if (u === 2) c.lerp(P.ind, 0.7); else if (u === 3) c.lerp(P.farm, 0.5);
      c.lerp(P.mud, wl * 0.8);
    }
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })); m.receiveShadow = true; scene.add(m);
}

// ───────── water (samples a baked distance-to-coast texture) ─────────
const wtex = (() => {
  const data = new Uint8Array(N * N * 4);
  for (let k = 0; k < N * N; k++) { data[k * 4] = clamp((G.sdf[k] / 300) * 0.5 + 0.5, 0, 1) * 255; data[k * 4 + 1] = clamp(G.water[k], 0, 1) * 255; data[k * 4 + 2] = clamp(G.wet[k], 0, 1) * 255; data[k * 4 + 3] = 255; }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat); t.magFilter = t.minFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true; return t;
})();
const GLSL = /* glsl */`
uniform sampler2D uMap;
float s01(float a,float b,float x){float t=clamp((x-a)/(b-a),0.,1.);return t*t*(3.-2.*t);}
vec3 info(vec2 p){ vec2 uv=(p+${HALF}.)/${2 * HALF}.; vec3 t=texture2D(uMap,uv).rgb; return vec3((t.r*2.-1.)*300.,t.g,t.b); }
float wave(vec2 p,vec2 dir,float f,float a,float s,float t,inout vec2 g){float ph=dot(p,dir)*f+t*s;g+=dir*f*a*cos(ph);return a*sin(ph);}
float waves(vec2 p,float t,float sdf,out vec2 g){
  g=vec2(0.);float h=0.;
  h+=wave(p,normalize(vec2(-1.,.5)),.045,.35,.9,t,g);
  h+=wave(p,normalize(vec2(-1.,-.3)),.08,.2,1.2,t,g);
  h+=wave(p,normalize(vec2(-.5,.8)),.15,.1,1.7,t,g);
  float damp=mix(.2,1.,s01(0.,50.,-sdf)); g*=damp; return h*damp; }
`;
const water = new THREE.Mesh(
  new THREE.PlaneGeometry(7000, 7000, 700, 700).rotateX(-Math.PI / 2),
  new THREE.ShaderMaterial({
    transparent: true,
    uniforms: { uMap: { value: wtex }, uTime: { value: 0 }, uTide: { value: 0 }, uSunDir: { value: new THREE.Vector3() }, uSunCol: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uZenith: { value: new THREE.Color() }, uDeep: { value: new THREE.Color('#0d3a4f') }, uShallow: { value: new THREE.Color('#3aa7a0') }, uFogColor: { value: new THREE.Color() }, uFogDensity: { value: 0.0009 }, uLight: { value: 1 } },
    vertexShader: GLSL + /* glsl */`
      uniform float uTime,uTide; varying vec3 vW; varying vec3 vN;
      void main(){ vec4 wp=modelMatrix*vec4(position,1.); vec3 inf=info(wp.xz); vec2 g; float h=waves(wp.xz,uTime,inf.x,g);
        wp.y+=uTide+h; vW=wp.xyz; vN=normalize(vec3(-g.x,1.,-g.y)); gl_Position=projectionMatrix*viewMatrix*wp; }`,
    fragmentShader: GLSL + /* glsl */`
      uniform float uTime,uFogDensity,uLight; uniform vec3 uSunDir,uSunCol,uHorizon,uZenith,uDeep,uShallow,uFogColor; varying vec3 vW; varying vec3 vN;
      void main(){
        vec3 V=normalize(cameraPosition-vW); float camD=length(cameraPosition-vW); float rip=.03*(1.-s01(10.,90.,camD));
        vec2 gg; float sd0=info(vW.xz).x; waves(vW.xz,uTime,sd0,gg); vec3 vN2=normalize(vec3(-gg.x,1.,-gg.y));
        vec3 N=normalize(vN2+rip*vec3(sin(vW.x*.9+uTime*1.3)+sin(vW.z*1.3-uTime),0.,cos(vW.z*.8+uTime*1.1)+cos(vW.x*1.1+uTime*.7)));
        float fres=pow(1.-max(dot(N,V),0.),4.)*.9+.04; vec3 Rr=reflect(-V,N);
        vec3 skyC=mix(uHorizon,uZenith,clamp(Rr.y*1.6,0.,1.));
        float spec=pow(max(dot(Rr,uSunDir),0.),350.)*3.+pow(max(dot(Rr,uSunDir),0.),10.)*.12;
        vec3 inf=info(vW.xz); float d=inf.x; float shallow=1.-s01(0.,90.,-d); shallow=max(shallow,inf.y*.85); shallow=max(shallow,inf.z*.7);
        vec3 body=mix(uDeep,uShallow,shallow); body=mix(body,vec3(.28,.26,.18),inf.z*.6); body*=uLight;
        vec3 col=mix(body,skyC,fres)+spec*uSunCol;
        float band=1.-s01(0.,3.,abs(d+.5+1.5*sin(uTime*.7+vW.z*.08))); float n=sin(vW.x*1.7+uTime)*sin(vW.z*1.9-uTime*.8);
        col+=band*s01(-.3,.6,n)*.3*uLight*(1.-s01(60.,300.,camD));
        float a=clamp(mix(.93,.5,shallow)+fres*.2,0.,1.); float f=1.-exp(-pow(camD*uFogDensity,2.)); col=mix(col,uFogColor,f);
        gl_FragColor=vec4(col,a); }`,
  })
);
water.renderOrder = 1; scene.add(water);
const WV = [[-1, 0.5, 0.045, 0.35, 0.9], [-1, -0.3, 0.08, 0.2, 1.2], [-0.5, 0.8, 0.15, 0.1, 1.7]].map(([x, z, f, a, s]) => { const l = Math.hypot(x, z); return [x / l, z / l, f, a, s]; });
const waveH = (x, z, t) => { const damp = lerp(0.2, 1, smooth(0, 50, -G.sdfAt(x, z))); let h = 0; for (const [dx, dz, f, a, s] of WV) h += a * Math.sin((x * dx + z * dz) * f + t * s); return h * damp; };

// ───────── environment ─────────
const lampMats = [], lampLights = [];
function updateEnvironment(hour) {
  env.hour = hour; const a = ((hour - 6) / 12) * Math.PI;
  env.sunDir.set(Math.cos(a), Math.sin(a) * 0.92, -0.3).normalize(); // sunrise east (+x), sunset over the sea (-x)
  const elev = env.sunDir.y, day = smooth(-0.05, 0.25, elev), gold = Math.exp(-(((elev - 0.08) / 0.16) ** 2)); env.night = 1 - day; nightUniform.value = env.night;
  su.sunPosition.value.copy(env.sunDir); su.rayleigh.value = lerp(0.3, 2.0, day) + gold * 1.2;
  const fog = new THREE.Color().copy(nightFog).lerp(dayFog, day).lerp(goldFog, gold * 0.75 * day); scene.fog.color.copy(fog);
  env.sunCol.copy(sunWhite).lerp(sunOrange, gold); sun.color.copy(env.sunCol); sun.intensity = 3.4 * smooth(-0.02, 0.2, elev);
  sun.position.copy(controls.target).addScaledVector(env.sunDir, 400); sun.target.position.copy(controls.target);
  moon.intensity = 0.28 * env.night; hemi.intensity = lerp(0.18, 0.85, day) + gold * 0.35; renderer.toneMappingExposure = lerp(0.7, 0.95, day);
  stars.material.opacity = clamp(env.night * 1.3 - 0.3, 0, 1);
  const u = water.material.uniforms; u.uSunDir.value.copy(env.sunDir); u.uSunCol.value.copy(env.sunCol).multiplyScalar(smooth(-0.02, 0.15, elev));
  u.uHorizon.value.copy(fog); u.uZenith.value.setRGB(0.12, 0.3, 0.6).multiplyScalar(day * 0.8 + 0.03); u.uFogColor.value.copy(fog); u.uLight.value = lerp(0.25, 1, day);
  for (const m of lampMats) m.emissiveIntensity = env.night * 3.2;
  for (const l of lampLights) l.intensity = env.night * l.userData.base;
  bloom.strength = 0.25 + env.night * 0.35;
}

// ───────── helpers ─────────
const dummy = new THREE.Object3D();
const std = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, ...o });
function inst(geo, mat, n, cast = true, recv = true) { const m = new THREE.InstancedMesh(geo, mat, Math.max(1, n)); m.castShadow = cast; m.receiveShadow = recv; m.frustumCulled = false; scene.add(m); return m; }
function setI(mesh, i, x, y, z, ry, sx, sy, sz, color) { dummy.position.set(x, y, z); dummy.rotation.set(0, ry, 0); dummy.scale.set(sx, sy, sz); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix); if (color !== undefined) mesh.setColorAt(i, color instanceof THREE.Color ? color : new THREE.Color(color)); }
function mesh(geo, mat, x, y, z, parent = scene, cast = true) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true; parent.add(m); return m; }
const groundY = (x, z) => heightAt(x, z);

// ───────── buildings (merged, real footprints) ─────────
const wallPal = ['#e9c46a', '#f4a261', '#8ecae6', '#e76f51', '#f6bd60', '#84a59d', '#f28482', '#cdb4db', '#bde0fe', '#ffd6a5', '#d9d2c3', '#c8c3b8', '#b8c4a8'].map((c) => new THREE.Color(c));
const roofPal = ['#9a9690', '#8e8a84', '#a9442a', '#b5532f', '#3f6fa8', '#7d7a74'].map((c) => new THREE.Color(c));
const bhash = (b) => { const s = Math.sin(b.p[0][0] * 12.9898 + b.p[0][1] * 78.233) * 43758.5453; return s - Math.floor(s); };
const bInfo = [];
{
  const P3 = [], N3 = [], C3 = [];
  const tri = (a, b, c, nx, ny, nz, col) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    if (cx * nx + cy * ny + cz * nz < 0) [b, c] = [c, b];
    for (const p of [a, b, c]) { P3.push(p[0], p[1], p[2]); N3.push(nx, ny, nz); C3.push(col.r, col.g, col.b); }
  };
  for (const b of D.buildings) {
    const pts = b.p; let cx = 0, cz = 0; for (const p of pts) { cx += p[0]; cz += p[1]; } cx /= pts.length; cz /= pts.length;
    let area = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; area += p[0] * q[1] - q[0] * p[1]; } area = Math.abs(area) / 2;
    if (area < 6) continue;
    let base = Infinity; for (const p of pts) base = Math.min(base, groundY(p[0], p[1])); if (base < -0.3) continue;
    const h = bhash(b), lv = b.l || (area < 45 ? 1 : area < 120 ? (h < 0.6 ? 1 : 2) : area < 400 ? 1 + Math.floor(h * 3) : 2 + Math.floor(h * 4));
    const H = lv * 3.1 + 0.6, y0 = base - 0.8, y1 = base + H;
    const wc = wallPal[Math.floor(h * wallPal.length * 7.13) % wallPal.length].clone().multiplyScalar(0.9 + 0.15 * ((h * 91) % 1)), rc = roofPal[Math.floor(h * 977) % roofPal.length];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[(i + 1) % pts.length], dx = q[0] - p[0], dz = q[1] - p[1], L = Math.hypot(dx, dz); if (L < 0.2) continue;
      let nx = dz / L, nz = -dx / L; if (nx * ((p[0] + q[0]) / 2 - cx) + nz * ((p[1] + q[1]) / 2 - cz) < 0) { nx = -nx; nz = -nz; }
      const A = [p[0], y0, p[1]], B = [q[0], y0, q[1]], C = [q[0], y1, q[1]], Dd = [p[0], y1, p[1]];
      tri(A, B, C, nx, 0, nz, wc); tri(A, C, Dd, nx, 0, nz, wc);
    }
    const idx = ShapeUtils.triangulateShape(pts.map((p) => new THREE.Vector2(p[0], p[1])), []);
    for (const t of idx) tri([pts[t[0]][0], y1, pts[t[0]][1]], [pts[t[1]][0], y1, pts[t[1]][1]], [pts[t[2]][0], y1, pts[t[2]][1]], 0, 1, 0, rc);
    bInfo.push({ cx, cz, area, base, H, name: b.n });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P3, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N3, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C3, 3));
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = nightUniform;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP=(modelMatrix*vec4(transformed,1.)).xyz; vWN=normalize(mat3(modelMatrix)*objectNormal);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight; varying vec3 vWP; varying vec3 vWN;\nfloat hh(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (abs(vWN.y)<0.5) {
          float u=dot(vWP.xz, vec2(-vWN.z, vWN.x))/3.0; float v=vWP.y/3.1;
          vec2 f=vec2(fract(u),fract(v)); vec2 id=vec2(floor(u),floor(v));
          float win=step(.25,f.x)*step(f.x,.7)*step(.3,f.y)*step(f.y,.75);
          float lit=step(.55,hh(id));
          diffuseColor.rgb=mix(diffuseColor.rgb, vec3(.12,.16,.2), win*(1.-uNight*lit)*.85);
          totalEmissiveRadiance += win*lit*uNight*vec3(1.,.72,.38)*1.6;
        }`);
  };
  const m = new THREE.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; scene.add(m);
}

// ───────── roads (draped ribbons) ─────────
{
  const pos = [], col = [], idx = [], cA = new THREE.Color('#4b4b4e'), cR = new THREE.Color('#7b7062'), cS = new THREE.Color('#8d7e64'), cF = new THREE.Color('#a8987f');
  const colorOf = (t) => (['primary', 'secondary', 'tertiary', 'secondary_link', 'tertiary_link'].includes(t) ? cA : t === 'residential' || t === 'unclassified' || t === 'living_street' ? cR : t === 'footway' || t === 'path' ? cF : cS);
  for (const r of D.roads) {
    const dense = []; for (let k = 0; k + 1 < r.p.length; k++) { const a = r.p[k], b = r.p[k + 1], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4)); for (let s = 0; s < n; s++) dense.push([lerp(a[0], b[0], s / n), lerp(a[1], b[1], s / n)]); } dense.push(r.p[r.p.length - 1]);
    const c = colorOf(r.t), base = pos.length / 3;
    for (let i = 0; i < dense.length; i++) {
      const a = dense[Math.max(0, i - 1)], b = dense[Math.min(dense.length - 1, i + 1)]; let tx = b[0] - a[0], tz = b[1] - a[1]; const L = Math.hypot(tx, tz) || 1; tx /= L; tz /= L;
      for (const s of [-1, 1]) { const x = dense[i][0] - tz * r.w * 0.5 * s, z = dense[i][1] + tx * r.w * 0.5 * s, v = 0.93 + 0.07 * Math.sin(x * 0.5 + z * 0.7); pos.push(x, Math.max(groundY(x, z), 0.2) + 0.12, z); col.push(c.r * v, c.g * v, c.b * v); }
      if (i < dense.length - 1) { const k = base + i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); m.receiveShadow = true; scene.add(m);
}

// ───────── vegetation ─────────
{
  const palms = [], broad = [], mang = [];
  for (let i = 0; i < 26000 && palms.length + broad.length < 3200; i++) {
    const x = R(-1500, 1500), z = R(-1500, 1500), d = G.sdfAt(x, z); if (d < 8 || G.waterAt(x, z) > 0.2 || G.occupied(x, z)) continue;
    const u = G.useAt(x, z), p = u === 1 ? 0.5 : u === 2 || u === 5 ? 0.04 : u === 3 ? 0.18 : 0.14; if (rng() > p) continue;
    if (G.wetAt(x, z) > 0.4 || G.roadDist(x, z) < 3.5) continue;
    const e = { x, z, h: R(6, 11), rot: rng() * 6.28, lean: R(-0.15, 0.15) }; (d < 900 && rng() < 0.7 ? palms : broad).push(e);
  }
  for (let i = 0; i < 9000 && mang.length < 1600; i++) { const x = R(-1600, 1600), z = R(-1600, 1600); if (G.wetAt(x, z) < 0.5 || G.waterAt(x, z) > 0.5 || G.occupied(x, z)) continue; mang.push({ x, z, s: R(1.6, 3.2) }); }
  const tr = inst(new THREE.CylinderGeometry(0.18, 0.3, 1, 6).translate(0, 0.5, 0), std('#6b5238'), palms.length + broad.length);
  const crowns = inst(new THREE.IcosahedronGeometry(1, 0), std('#3d7a35'), palms.length), balls = inst(new THREE.IcosahedronGeometry(1, 1), std('#4a8a3a'), broad.length);
  palms.forEach((p, i) => { const y = groundY(p.x, p.z); setI(tr, i, p.x, y, p.z, p.rot, 1, p.h, 1); dummy.position.set(p.x, y + p.h, p.z); dummy.rotation.set(p.lean, p.rot, 0); dummy.scale.set(3.4, 0.9, 3.4); dummy.updateMatrix(); crowns.setMatrixAt(i, dummy.matrix); crowns.setColorAt(i, new THREE.Color().setHSL(R(0.25, 0.32), 0.45, R(0.22, 0.32))); });
  broad.forEach((p, i) => { const y = groundY(p.x, p.z), h = p.h * 0.6; setI(tr, palms.length + i, p.x, y, p.z, 0, 1.3, h, 1.3); setI(balls, i, p.x, y + h + 1.6, p.z, p.rot, 3.2, 2.6, 3.2, new THREE.Color().setHSL(R(0.22, 0.33), 0.45, R(0.2, 0.3))); });
  const mg = inst(new THREE.IcosahedronGeometry(1, 1), std('#2d5a3a'), mang.length, false);
  mang.forEach((m, i) => setI(mg, i, m.x, groundY(m.x, m.z) + 0.7, m.z, rng() * 6, m.s, m.s * 0.7, m.s, new THREE.Color().setHSL(R(0.28, 0.36), 0.4, R(0.16, 0.26))));
  for (const m of [tr, crowns, balls, mg]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
}

// ───────── hubs, POIs, shore ─────────
const gr = G.graph;
const cells = new Map(); bInfo.forEach((b, i) => { const k = Math.floor(b.cx / 100) * 10007 + Math.floor(b.cz / 100); (cells.get(k) || cells.set(k, []).get(k)).push(i); });
const near = (x, z, r) => { const out = []; for (let i = Math.floor((x - r) / 100); i <= Math.floor((x + r) / 100); i++) for (let j = Math.floor((z - r) / 100); j <= Math.floor((z + r) / 100); j++) for (const b of cells.get(i * 10007 + j) || []) if ((bInfo[b].cx - x) ** 2 + (bInfo[b].cz - z) ** 2 < r * r) out.push(b); return out; };
const density = (b) => near(bInfo[b].cx, bInfo[b].cz, 130).length;
const dense = bInfo.map((_, i) => i).filter((i) => Math.abs(bInfo[i].cx) < 1300 && Math.abs(bInfo[i].cz) < 1300).sort((a, b) => 0);
const centers = [];
function bestCenter(filter, avoid, score = (b, n) => n) {
  let best = null, bs = -1;
  for (let i = 0; i < bInfo.length; i += 2) { const b = bInfo[i]; if (!filter(b) || avoid.some((c) => Math.hypot(c.x - b.cx, c.z - b.cz) < 650)) continue; const n = near(b.cx, b.cz, 130).length, s = score(b, n); if (s > bs) { bs = s; best = { x: b.cx, z: b.cz, n }; } }
  return best;
}
const hubC = [];
// coastal hub: a decent cluster that is genuinely close to the sea (so the fishing life has a shore to walk to)
hubC.push(bestCenter((b) => G.sdfAt(b.cx, b.cz) > 15 && G.sdfAt(b.cx, b.cz) < 800 && gr.nearest(b.cx, b.cz, 60), hubC, (b, n) => n * (1 - G.sdfAt(b.cx, b.cz) / 900) ) || bestCenter(() => true, hubC));
hubC.push(bestCenter(() => true, hubC)); hubC.push(bestCenter(() => true, hubC));
const hubs = hubC.filter(Boolean).map((c, i) => ({ id: i, c, pois: {}, homes: [] }));

const mainNodesNear = (x, z, r) => { const out = []; gr.nodes.forEach((n, i) => { if (gr.inMain(i) && (n.x - x) ** 2 + (n.z - z) ** 2 < r * r) out.push(i); }); return out; };
const deg = (i) => gr.adj[i].length;
const nid = (x, z) => gr.nearest(x, z, 600)?.id;
function propSpot(x, z) { // nearby spot beside the road not covered by a building
  for (let r = 5; r < 16; r += 3) for (let a = 0; a < 6.28; a += 0.8) { const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; if (!G.occupied(px, pz) && G.roadDist(px, pz) > 2.5 && G.sdfAt(px, pz) > 3 && G.waterAt(px, pz) < 0.1) return [px, pz]; }
  return [x, z];
}
function mkPoi(hub, id, label, act, x, z, o = {}) {
  const node = nid(x, z); const n = gr.nodes[node];
  hub.pois[id] = { id, hub: hub.id, label, act, c: [x, z], node, cap: 12, r0: 3, dr: 0.8, slots: [], ...o, lane: [n.x, n.z] };
}
// shore (hub 0 = coastal)
const shore = (() => {
  const h0 = hubs[0]; let best = null, bd = 1e9;
  for (const i of mainNodesNear(h0.c.x, h0.c.z, 900)) { const n = gr.nodes[i], d = G.sdfAt(n.x, n.z); if (d > 3 && d < bd && Math.abs(n.x) < 1650 && Math.abs(n.z) < 1650) { bd = d; best = n; } }
  best = best || gr.nodes[nid(h0.c.x, h0.c.z)];
  // march seaward (down the sdf gradient)
  let x = best.x, z = best.z; const e = 4, gx = G.sdfAt(x + e, z) - G.sdfAt(x - e, z), gz = G.sdfAt(x, z + e) - G.sdfAt(x, z - e), L = Math.hypot(gx, gz) || 1;
  const dir = new THREE.Vector3(-gx / L, 0, -gz / L); for (let k = 0; k < 200 && G.sdfAt(x, z) > 0; k++) { x += dir.x * 2; z += dir.z * 2; }
  return { road: best, p0: new THREE.Vector3(x - dir.x * 4, 0, z - dir.z * 4), dir, perp: new THREE.Vector3(-dir.z, 0, dir.x) };
})();
for (const hub of hubs) {
  const cand = mainNodesNear(hub.c.x, hub.c.z, 220), junc = cand.filter((i) => deg(i) >= 3);
  const pool = junc.length ? junc : cand;
  const mk = pool.slice().sort((a, b) => deg(b) - deg(a));
  const mp = mk[0] !== undefined ? gr.nodes[mk[0]] : hub.c; const [mx, mz] = propSpot(mp.x, mp.z);
  mkPoi(hub, 'market', 'Fish & vegetable market', 'Haggling at the market', mx, mz, { r0: 6, dr: 0.9, cap: 16 });
  const cp = gr.nodes[pick(pool)], [cx, cz] = propSpot(cp.x, cp.z); mkPoi(hub, 'chai', 'Chai & vada pav stall', 'Having cutting chai', cx, cz, { r0: 2.6, cap: 10 });
  const wp = D.pois.filter((p) => p.k === 'place_of_worship').sort((a, b) => Math.hypot(a.p[0] - hub.c.x, a.p[1] - hub.c.z) - Math.hypot(b.p[0] - hub.c.x, b.p[1] - hub.c.z))[0];
  const tp = wp && Math.hypot(wp.p[0] - hub.c.x, wp.p[1] - hub.c.z) < 400 ? wp.p : [gr.nodes[pick(pool)].x, gr.nodes[pick(pool)].z]; const [tx, tz] = propSpot(tp[0], tp[1]);
  mkPoi(hub, 'temple', 'Local temple', 'Praying at the temple', tx, tz, { r0: 3.4, cap: 12 });
  // open ground for gully cricket
  let field = null; for (let k = 0; k < 4000 && !field; k++) { const x = hub.c.x + R(-380, 380), z = hub.c.z + R(-380, 380); if (G.sdfAt(x, z) > 10 && G.waterAt(x, z) < 0.05 && G.wetAt(x, z) < 0.1) { let ok = true; for (let a = 0; a < 6.28 && ok; a += 0.7) for (const r of [6, 14]) if (G.occupied(x + Math.cos(a) * r, z + Math.sin(a) * r) || G.roadDist(x + Math.cos(a) * r, z + Math.sin(a) * r) < 1) ok = false; if (ok) field = [x, z]; } }
  if (field) mkPoi(hub, 'cricket', 'Gully cricket ground', 'Playing gully cricket', field[0], field[1], { cap: 12 });
  // homes
  for (const b of near(hub.c.x, hub.c.z, 260)) { const nn = gr.nearest(bInfo[b].cx, bInfo[b].cz, 40); if (nn && nn.d < 40 && bInfo[b].area < 300) hub.homes.push({ b, node: nn.id }); }
}
{ // shore POIs on hub 0
  const h0 = hubs[0], s = shore, rp = s.road;
  const mk = (id, label, act, off, o) => mkPoi(h0, id, label, act, rp.x + s.dir.x * off, rp.z + s.dir.z * off, o);
  mk('beach', 'Sunset beach', 'Watching the sea', 8, { r0: 2, dr: 1.0, cap: 12 });
  mk('nets', 'Net-mending shore', 'Mending nets on the shore', 4, { r0: 2, cap: 8, pose: 'crouch' });
  mkPoi(h0, 'jetty', 'Fishing jetty', 'Waiting at the jetty', s.p0.x + s.dir.x * 14, s.p0.z + s.dir.z * 14, { cap: 14, r0: 0, dr: 0, jetty: true });
  h0.pois.jetty.lane = [rp.x, rp.z];
  h0.pois.beach.c = [s.p0.x - s.dir.x * 2 + s.perp.x * 25, s.p0.z - s.dir.z * 2 + s.perp.z * 25];
}

// ───────── set pieces ─────────
const pickables = [], found = new Set();
function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), 4200); }
function discover(k) { toast(EGGS[k]); if (!found.has(k)) { found.add(k); $('#eggs').textContent = `✦ Easter eggs ${found.size} / 6`; } }
const woodM = std('#6b4a2b'), tarpBlue = std('#2f6fb5', { side: THREE.DoubleSide }), tarpRed = std('#c0392b', { side: THREE.DoubleSide });
const lampMat = new THREE.MeshStandardMaterial({ color: 0xffe2a8, emissive: 0xffc46b, emissiveIntensity: 0 }); lampMats.push(lampMat);
const mkLight = (x, y, z, base) => { const l = new THREE.PointLight(0xffb866, 0, 45, 2); l.position.set(x, y, z); l.userData.base = base; scene.add(l); lampLights.push(l); };

// jetty
const JETTY_Y = 1.1, pierLen = 42;
{
  const s = shore, g = new THREE.Group(); g.position.set(s.p0.x + s.dir.x * (pierLen / 2), JETTY_Y, s.p0.z + s.dir.z * (pierLen / 2)); g.rotation.y = Math.atan2(s.dir.x, s.dir.z);
  mesh(new THREE.BoxGeometry(4.2, 0.25, pierLen), std('#8a6a47'), 0, 0, 0, g); scene.add(g);
  const posts = inst(new THREE.CylinderGeometry(0.14, 0.14, 8, 6), std('#4b3a28'), 24);
  for (let i = 0; i < 12; i++) for (const sd of [-1, 1]) { const o = -pierLen / 2 + 2 + i * 3.6; setI(posts, i * 2 + (sd > 0 ? 1 : 0), s.p0.x + s.dir.x * (pierLen / 2 + o) + s.perp.x * 2 * sd, JETTY_Y - 3.6, s.p0.z + s.dir.z * (pierLen / 2 + o) + s.perp.z * 2 * sd, 0, 1, 1, 1); }
  posts.instanceMatrix.needsUpdate = true;
  const ex = s.p0.x + s.dir.x * pierLen, ez = s.p0.z + s.dir.z * pierLen;
  mesh(new THREE.CylinderGeometry(0.06, 0.06, 3, 6), std('#222'), ex, JETTY_Y + 1.6, ez); mesh(new THREE.SphereGeometry(0.25, 8, 6), lampMat, ex, JETTY_Y + 3.2, ez, scene, false); mkLight(ex, 4, ez, 450);
}
const pierPoint = (t, side = 0) => new THREE.Vector3(shore.p0.x + shore.dir.x * t + shore.perp.x * side, 0, shore.p0.z + shore.dir.z * t + shore.perp.z * side);

// boats
function makeBoat(hull, cabin) {
  const g = new THREE.Group(), s = new THREE.Shape(); s.moveTo(-3.4, 1.1); s.lineTo(-3, 0); s.lineTo(2.9, 0); s.lineTo(4.8, 1.7); s.closePath();
  const hg = new THREE.ExtrudeGeometry(s, { depth: 1.9, bevelEnabled: false }); hg.translate(0, 0, -0.95);
  mesh(hg, std(hull, { roughness: 0.6 }), 0, 0, 0, g); mesh(new THREE.BoxGeometry(4.6, 0.12, 2.05), std('#f2f2ee'), 0.7, 1.35, 0, g); mesh(new THREE.BoxGeometry(1.6, 1.3, 1.5), std(cabin), -1.9, 1.8, 0, g); mesh(new THREE.CylinderGeometry(0.05, 0.05, 3.4, 5), std('#555'), 0.2, 2.9, 0, g);
  const f = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.5), new THREE.MeshBasicMaterial({ color: 0xff7a1a, side: THREE.DoubleSide })); f.position.set(0.55, 4.3, 0); g.add(f); scene.add(g); return g;
}
const boatCols = [['#1d5fa8', '#f2f2ee'], ['#c43a2f', '#f6d36b'], ['#f6d36b', '#1d5fa8'], ['#2a9d8f', '#fff'], ['#e07a1f', '#1d5fa8'], ['#ffffff', '#c43a2f']];
const boats = [];
for (let i = 0; i < 8; i++) { const side = i % 2 ? 1 : -1, t = 8 + i * 4, p = pierLen > t ? pierPoint(t, side * R(7, 13)) : pierPoint(t, side * 9); const [h, c] = pick(boatCols); const b = makeBoat(h, c); boats.push({ g: b, kind: 'moored', x: p.x, z: p.z, ry: Math.atan2(-shore.dir.z, shore.dir.x) + (side > 0 ? 0 : 0) + R(-0.2, 0.2), ph: rng() * 6 }); }
for (let i = 0; i < 6; i++) { const p = new THREE.Vector3(shore.p0.x - shore.dir.x * R(0, 6) + shore.perp.x * (-60 + i * 22), 0, shore.p0.z - shore.dir.z * R(0, 6) + shore.perp.z * (-60 + i * 22)); const [h, c] = pick(boatCols); const b = makeBoat(h, c); b.position.set(p.x, groundY(p.x, p.z) + 0.2, p.z); b.rotation.set(0.05, Math.atan2(-shore.dir.z, shore.dir.x) + R(-0.3, 0.3), 0.1); boats.push({ g: b, kind: 'beached' }); }
for (let i = 0; i < 4; i++) { const [h, c] = pick(boatCols), b = makeBoat(h, c); b.scale.setScalar(1.25); const cc = pierPoint(R(180, 300), R(-150, 150)); boats.push({ g: b, kind: 'cruise', cx: cc.x, cz: cc.z, r: R(50, 90), sp: R(0.03, 0.05) * (i % 2 ? 1 : -1), a: rng() * 6.28 }); }
const ferry = new THREE.Group();
{ mesh(new THREE.BoxGeometry(30, 3.2, 8), std('#f4f4f0'), 0, 1.6, 0, ferry); mesh(new THREE.BoxGeometry(30.2, 0.7, 8.2), std('#1d5fa8'), 0, 0.9, 0, ferry); mesh(new THREE.BoxGeometry(18, 2.6, 6.5), std('#f4f4f0'), -1, 4.5, 0, ferry); mesh(new THREE.BoxGeometry(7, 2.2, 5.5), std('#f4f4f0'), -4, 6.8, 0, ferry); mesh(new THREE.CylinderGeometry(0.8, 0.9, 3, 10), std('#c43a2f'), -8, 8, 0, ferry); scene.add(ferry); pickables.push({ get: () => ferry.position.clone().setY(5), r: 14, onPick: () => { sound.horn(); discover('ferry'); } }); }

// props at POIs
for (const hub of hubs) {
  const m = hub.pois.market, c = hub.pois.chai, t = hub.pois.temple;
  { const y = groundY(m.c[0], m.c[1]); for (const [dx, dz] of [[-5, -2.5], [5, -2.5], [-5, 2.5], [5, 2.5]]) mesh(new THREE.CylinderGeometry(0.1, 0.1, 3.2, 6), woodM, m.c[0] + dx, y + 1.6, m.c[1] + dz); const rf = mesh(new THREE.BoxGeometry(11.5, 0.12, 6.2), tarpBlue, m.c[0], y + 3.3, m.c[1]); rf.rotation.x = 0.08; for (let k = 0; k < 3; k++) mesh(new THREE.BoxGeometry(2.6, 0.9, 1.2), std('#ccd3d6'), m.c[0] - 4 + k * 4, y + 0.45, m.c[1] + 0.8); mkLight(m.c[0], 4.5, m.c[1], 400); }
  { const y = groundY(c.c[0], c.c[1]); mesh(new THREE.BoxGeometry(3, 1, 1.3), std('#a8321f'), c.c[0], y + 0.5, c.c[1]); mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.5, 10), new THREE.MeshStandardMaterial({ color: 0xaaaaaa, emissive: 0xff8a30, emissiveIntensity: 0.2, metalness: 0.7 }), c.c[0] - 0.8, y + 1.25, c.c[1]); for (const dx of [-1.6, 1.6]) for (const dz of [-1.2, 1.2]) mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.4, 5), woodM, c.c[0] + dx, y + 1.2, c.c[1] + dz); const cn = mesh(new THREE.BoxGeometry(3.8, 0.1, 3), tarpRed, c.c[0], y + 2.5, c.c[1]); cn.rotation.x = -0.12; mkLight(c.c[0], 3.6, c.c[1], 380); }
  { const y = groundY(t.c[0], t.c[1]), stone = std('#e7dcc6'), sand = std('#f0b36b'); mesh(new THREE.BoxGeometry(9, 0.8, 9), std('#b9ad98'), t.c[0], y + 0.4, t.c[1]); mesh(new THREE.BoxGeometry(5, 3.6, 5), stone, t.c[0], y + 2.6, t.c[1]); for (let k = 0; k < 5; k++) mesh(new THREE.BoxGeometry(4.2 - k * 0.75, 1.1, 4.2 - k * 0.75), k % 2 ? sand : stone, t.c[0], y + 5 + k * 1.05, t.c[1]); mesh(new THREE.ConeGeometry(0.7, 1.6, 8), std('#d8a331', { metalness: 0.6, roughness: 0.3 }), t.c[0], y + 10.9, t.c[1]); const fl = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.7), new THREE.MeshBasicMaterial({ color: 0xff7a1a, side: THREE.DoubleSide })); fl.position.set(t.c[0] + 0.6, y + 12.6, t.c[1]); scene.add(fl); mkLight(t.c[0], 5, t.c[1] - 4, 400);
    const bell = mesh(new THREE.SphereGeometry(0.45, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.62), std('#d8a331', { metalness: 0.7, roughness: 0.3 }), t.c[0] - 3.6, y + 2.9, t.c[1] - 5); bell.rotation.x = Math.PI;
    pickables.push({ get: () => new THREE.Vector3(t.c[0] - 3.6, y + 2.8, t.c[1] - 5), r: 2.4, onPick: () => { sound.bell(); discover('bell'); } }); }
}
{ // bombil racks near the shore
  const s = shore, p = pierPoint(-18, 30), y = groundY(p.x, p.z), fish = inst(new THREE.BoxGeometry(0.1, 0.55, 0.06), std('#c9b79a'), 80, false, false), ry = Math.atan2(s.perp.x, s.perp.z);
  for (const dx of [-3.5, 3.5]) mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.6, 5), woodM, p.x + s.perp.x * dx, y + 1.3, p.z + s.perp.z * dx);
  for (let i = 0; i < 80; i++) setI(fish, i, p.x + s.perp.x * (-3.3 + (i % 40) * 0.165), y + (i < 40 ? 2.2 : 1.2), p.z + s.perp.z * (-3.3 + (i % 40) * 0.165), ry, 1, 1, 1);
  fish.instanceMatrix.needsUpdate = true; pickables.push({ get: () => new THREE.Vector3(p.x, y + 1.8, p.z), r: 4.5, onPick: () => discover('bombil') });
}

// ───────── birds / plane ─────────
const wingG = new THREE.BufferGeometry(); wingG.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.3, 0, 0, -0.3, 1.4, 0, 0], 3)); wingG.setIndex([0, 1, 2]); wingG.computeVertexNormals();
const NG = 24, NF = 15, birds = [];
const wingsMesh = new THREE.InstancedMesh(wingG, new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }), (NG + NF) * 2), bodyMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.22, 6, 5).scale(1, 0.8, 2), new THREE.MeshBasicMaterial({ color: 0xffffff }), NG + NF);
wingsMesh.frustumCulled = bodyMesh.frustumCulled = false; scene.add(wingsMesh, bodyMesh);
for (let i = 0; i < NG; i++) { const c = pierPoint(R(-40, 80), R(-80, 80)); birds.push({ kind: 'gull', cx: c.x, cz: c.z, r: R(15, 60), a: rng() * 6.28, sp: R(0.15, 0.35) * (rng() < 0.5 ? -1 : 1), alt: R(10, 30), ph: rng() * 6 }); }
for (let i = 0; i < NF; i++) birds.push({ kind: 'flam', i });
const tc = new THREE.Color(); birds.forEach((b, i) => { tc.set(b.kind === 'gull' ? '#f4f4f4' : '#ff8fb0'); wingsMesh.setColorAt(i * 2, tc); wingsMesh.setColorAt(i * 2 + 1, tc); bodyMesh.setColorAt(i, tc); });
const _q = new THREE.Quaternion(), _qf = new THREE.Quaternion(), Yv = new THREE.Vector3(0, 1, 0), Zv = new THREE.Vector3(0, 0, 1), _s = new THREE.Vector3(), _p = new THREE.Vector3(), flamPos = new THREE.Vector3();
function placeBird(i, x, y, z, yaw, flap, sc) { _q.setFromAxisAngle(Yv, yaw); _p.set(x, y, z); for (const side of [1, -1]) { _qf.setFromAxisAngle(Zv, flap * side); _s.set(side * sc, sc, sc); dummy.matrix.compose(_p, _q.clone().multiply(_qf), _s); wingsMesh.setMatrixAt(i * 2 + (side > 0 ? 0 : 1), dummy.matrix); } dummy.matrix.compose(_p, _q, _s.set(sc, sc, sc)); bodyMesh.setMatrixAt(i, dummy.matrix); }
const FA = new THREE.Vector3(-900, 70, 900), FB = new THREE.Vector3(900, 55, -900);
function updateBirds(t) {
  const dayish = env.hour > 5 && env.hour < 19.8;
  birds.forEach((b, i) => {
    if (b.kind === 'gull') { b.a += b.sp * 0.016; const x = b.cx + Math.cos(b.a) * b.r, z = b.cz + Math.sin(b.a) * b.r, sg = Math.sign(b.sp); placeBird(i, x, b.alt + Math.sin(t * 0.7 + b.ph) * 2, z, Math.atan2(-Math.sin(b.a) * sg, Math.cos(b.a) * sg), Math.sin(t * 7 + b.ph) * 0.6, dayish ? 1 : 0.0001); }
    else { const k = b.i, rank = Math.ceil(k / 2) * (k % 2 ? 1 : -1), u = (t / 140) % 1, dir = FB.clone().sub(FA), L = dir.length(); dir.normalize(); const lead = FA.clone().addScaledVector(dir, u * L), side = new THREE.Vector3(-dir.z, 0, dir.x); lead.addScaledVector(side, rank * 3.8).addScaledVector(dir, -Math.abs(rank) * 3.2); placeBird(i + NG, lead.x, lead.y + Math.sin(t * 2 + k) * 0.4, lead.z, Math.atan2(dir.x, dir.z), Math.sin(t * 3.4 + k * 0.4) * 0.5, dayish ? 2 : 0.0001); if (k === 0) flamPos.copy(lead); }
  });
  wingsMesh.instanceMatrix.needsUpdate = bodyMesh.instanceMatrix.needsUpdate = true; wingsMesh.instanceColor.needsUpdate = bodyMesh.instanceColor.needsUpdate = true;
}
pickables.push({ get: () => flamPos, r: 20, onPick: () => discover('flamingo') });
const standFlam = [];
{ // standing flamingos on the tidal flats / wetlands nearest the coast
  let spots = []; for (let i = 0; i < 40000 && spots.length < 400; i++) { const x = R(-1600, 1600), z = R(-1600, 1600); if (G.wetAt(x, z) > 0.6 && G.waterAt(x, z) < 0.3 && G.waterAt(x + 12, z) > 0.05 || (G.waterAt(x, z) > 0.1 && G.waterAt(x, z) < 0.5 && G.sdfAt(x, z) > 5)) spots.push([x, z]); }
  const anchor = spots[0]; if (anchor) spots = spots.filter((s) => Math.hypot(s[0] - anchor[0], s[1] - anchor[1]) < 120);
  const bodyG = new THREE.SphereGeometry(0.45, 8, 6).scale(1, 0.8, 1.5), legG = new THREE.CylinderGeometry(0.03, 0.03, 1.1, 4).translate(0, 0.55, 0), neckG = new THREE.CylinderGeometry(0.05, 0.07, 0.9, 5).translate(0, 0.45, 0), pink = new THREE.MeshStandardMaterial({ color: 0xf08aa8, roughness: 0.8 });
  spots.slice(0, 14).forEach(([x, z]) => { const g = new THREE.Group(); mesh(bodyG, pink, 0, 1.4, 0, g); mesh(legG, std('#e58aa5'), 0.1, 0.3, 0, g); mesh(legG, std('#e58aa5'), -0.1, 0.3, 0, g); const neck = mesh(neckG, pink, 0, 1.6, 0.4, g); neck.rotation.x = 0.4; mesh(new THREE.SphereGeometry(0.12, 6, 5), pink, 0, 2.4, 0.7, g); g.position.set(x, Math.max(groundY(x, z), -0.4), z); g.rotation.y = rng() * 6.28; scene.add(g); standFlam.push({ g, ph: rng() * 6, neck }); pickables.push({ get: () => g.position.clone().setY(g.position.y + 1.5), r: 2.2, onPick: () => discover('flamingo') }); });
  window.__flam = anchor;
}
const plane = new THREE.Group();
{ const wm = std('#f2f2f2'); mesh(new THREE.CylinderGeometry(1.6, 1.6, 34, 10).rotateX(Math.PI / 2), wm, 0, 0, 0, plane); mesh(new THREE.BoxGeometry(34, 0.3, 5), wm, 0, -0.5, 1, plane); mesh(new THREE.BoxGeometry(11, 0.25, 3), wm, 0, 0.3, -15, plane); mesh(new THREE.BoxGeometry(0.3, 5, 3.5), std('#1d5fa8'), 0, 2.8, -15, plane); const bl = new THREE.Mesh(new THREE.SphereGeometry(0.6, 6, 5), new THREE.MeshBasicMaterial({ color: 0xff2222 })); bl.position.set(0, 1.8, 0); plane.add(bl); plane.userData.blink = bl; plane.scale.setScalar(2.2); scene.add(plane); pickables.push({ get: () => plane.position.clone(), r: 45, onPick: () => discover('plane') }); }

// ───────── villagers ─────────
const skinTones = ['#8d5a3b', '#a8714a', '#c28a5e', '#74472e', '#b07a52'], shirtM = ['#2f5d8a', '#e9e4d8', '#6b7f4a', '#a8472f', '#4a4a52', '#c2a24a'], shirtF = ['#c2185b', '#e65100', '#00897b', '#6a1b9a', '#f9a825', '#1565c0'], tourCols = ['#ff5a5f', '#00a699', '#fc642d', '#7b61ff', '#ffd23f'];
const specs = [];
const mixes = [{ fisher: 10, kolin: 9, kid: 6, old: 3, tourist: 3 }, { fisher: 6, kolin: 6, kid: 5, old: 3, tourist: 1 }, { fisher: 5, kolin: 5, kid: 4, old: 2, tourist: 0 }];
const namedLeft = NAMED.slice(); const hubOf = { 'Narendra Kaka': 0, 'Sulochana Tai': 0, Pintya: 0, Meera: 0, Ganesh: 1, 'Kamal Aaji': 1, Guruji: 1 };
NAMED.forEach((n) => specs.push({ ...n, g: n.g || (n.role === 'kolin' ? 'f' : 'm'), hub: hubOf[n.name] ?? 0 }));
hubs.forEach((h, hi) => { for (const [role, c] of Object.entries(mixes[hi] || mixes[2])) for (let i = 0; i < c; i++) specs.push({ role, hub: hi, g: role === 'kolin' ? 'f' : role === 'fisher' ? 'm' : rng() < 0.5 ? 'm' : 'f' }); });
const agents = [];
specs.forEach((s, i) => {
  const hub = hubs[Math.min(s.hub, hubs.length - 1)], kind = s.role === 'kid' ? 'k' : s.role === 'tourist' ? 't' : s.g || 'm', home = hub.homes.length ? pick(hub.homes) : null;
  const fx = s.fixed ? { ...s.fixed } : null;
  const a = { id: i, hub, role: s.role, g: s.g || 'm', name: s.name || pick(NAMES[kind] || NAMES.m), named: !!s.name, bio: s.bio || '', fixed: fx, scale: s.role === 'kid' ? 0.62 : s.role === 'old' || s.old ? 0.93 : R(0.95, 1.05), skin: pick(skinTones), home, pos: new THREE.Vector3(), yaw: rng() * 6.28, speed: s.role === 'kid' ? 1.6 : s.role === 'old' ? 0.9 : R(1.1, 1.45), route: null, ri: 0, state: 'inside', timer: R(0, 30), poi: null, slot: -1, phase: rng() * 6, nextSay: R(2, 10), say: null, vis: true, pose: '', act: '', face: null, node: home ? home.node : null, off: R(-1, 1) };
  const f = s.g === 'f' || (!s.g && s.role === 'kolin'); a.shirt = s.role === 'tourist' ? pick(tourCols) : f ? pick(shirtF) : pick(shirtM); a.legs = f ? a.shirt : s.role === 'tourist' ? '#2b3a55' : '#2b2b2b'; a.hair = s.role === 'old' || s.old ? '#e8e8e8' : '#141414'; a.flare = f ? 1.3 : 1;
  if (s.name === 'Guruji') { a.shirt = '#f2b134'; a.legs = '#f2f2f2'; } if (s.name === 'Ganesh') a.shirt = '#8a2f1f';
  if (a.node == null) a.node = hub.pois.chai.node;
  agents.push(a);
});
const NA = agents.length;
const torsoM = inst(new THREE.CylinderGeometry(0.19, 0.24, 0.72, 8), std(0xffffff), NA), headM = inst(new THREE.SphereGeometry(0.17, 10, 8), std(0xffffff), NA), hairM = inst(new THREE.SphereGeometry(0.18, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), std(0xffffff), NA);
const legM = inst(new THREE.BoxGeometry(0.15, 0.8, 0.15).translate(0, -0.4, 0), std(0xffffff), NA * 2), armM = inst(new THREE.BoxGeometry(0.1, 0.62, 0.1).translate(0, -0.31, 0), std(0xffffff), NA * 2);
agents.forEach((a, i) => { torsoM.setColorAt(i, new THREE.Color(a.shirt)); headM.setColorAt(i, new THREE.Color(a.skin)); hairM.setColorAt(i, new THREE.Color(a.hair)); for (const k of [0, 1]) { legM.setColorAt(i * 2 + k, new THREE.Color(a.legs)); armM.setColorAt(i * 2 + k, new THREE.Color(a.skin)); } });
for (const m of [torsoM, headM, hairM, legM, armM]) m.instanceColor.needsUpdate = true;

let simTime = 0, hour = 17.5;
function slotPos(p, i) {
  if (p.jetty) return [pierPoint(8 + 3.2 * Math.floor(i / 2), i % 2 ? 1.2 : -1.2)].map((v) => [v.x, v.z])[0];
  if (p.id === 'cricket') { if (i === 0) return [p.c[0], p.c[1] + 6]; if (i === 1) return [p.c[0], p.c[1] - 6]; const a = (i - 2) * 2.4 + 0.5, r = 9 + (i % 3) * 2; return [p.c[0] + Math.cos(a) * r, p.c[1] + Math.sin(a) * r * 0.8]; }
  const a = i * 2.39996, r = p.r0 + p.dr * Math.sqrt(i); return [p.c[0] + Math.cos(a) * r, p.c[1] + Math.sin(a) * r];
}
function facePos(p, i, pos) {
  if (p.jetty) return [pos[0] + (i % 2 ? -shore.perp.x : shore.perp.x) * 3, pos[1] + (i % 2 ? -shore.perp.z : shore.perp.z) * 3];
  if (p.id === 'cricket') return i === 0 ? [p.c[0], p.c[1] - 6] : i === 1 ? [p.c[0], p.c[1] + 6] : p.c;
  if (p.id === 'beach') return [pos[0] + shore.dir.x * 100, pos[1] + shore.dir.z * 100]; return p.c;
}
const freeSlot = (p, a) => { if (a.fixed && !p.slots[0]) return 0; for (let i = a.fixed ? 0 : 1; i < p.cap; i++) if (!p.slots[i]) return i; return -1; };
const releaseSlot = (a) => { if (a.poi) { a.poi.slots[a.slot] = null; a.poi = null; a.slot = -1; } };
function pickGoal(a) {
  const h = hour; let w;
  if (h >= 22.5 || h < 5) w = { home: 1 }; else { const p = h < 9 ? 0 : h < 16 ? 1 : h < 20 ? 2 : 3; w = SCHED[a.role][p]; }
  if (a.fixed && h >= a.fixed.from && h < a.fixed.to) w = { [a.fixed.poi]: 1 };
  const opts = Object.entries(w).filter(([k]) => k === 'home' ? !!a.home : a.hub.pois[k] && freeSlot(a.hub.pois[k], a) >= 0);
  if (!opts.length) return 'home';
  let r = rng() * opts.reduce((s, [, v]) => s + v, 0); for (const [k, v] of opts) { r -= v; if (r <= 0) return k; } return opts[0][0];
}
function pathPts(from, to, last) { const p = gr.path(from, to); if (!p) return null; const pts = p.map((i) => ({ x: gr.nodes[i].x, z: gr.nodes[i].z })); if (last) pts.push(last); return pts; }
const homePt = (a) => { const b = bInfo[a.home.b], n = gr.nodes[a.home.node]; return { x: lerp(n.x, b.cx, 0.55), z: lerp(n.z, b.cz, 0.55) }; };
function startGoal(a, goal, teleport) {
  if (goal === 'home' && a.home) {
    releaseSlot(a); const hp = homePt(a);
    if (teleport) { a.state = 'inside'; a.timer = R(10, 90); a.vis = false; a.pos.set(hp.x, 0, hp.z); return; }
    const r = pathPts(a.node, a.home.node, hp); if (!r) { a.state = 'inside'; a.vis = false; a.timer = 30; return; }
    a.route = r; a.ri = 0; a.state = 'walk'; a.goalHome = true; a.act = 'Heading home'; a.destNode = a.home.node; return;
  }
  const p = a.hub.pois[goal]; if (!p) return;
  if (a.poi === p && a.state === 'stay') { a.timer = R(25, 60); return; }
  const i = freeSlot(p, a); if (i < 0) return;
  releaseSlot(a); p.slots[i] = a; a.poi = p; a.slot = i; a.goalHome = false;
  const sp = slotPos(p, i); a.target = sp; a.face = facePos(p, i, sp); a.pose = p.pose || ''; a.act = p.act;
  if (teleport) { a.pos.set(sp[0], groundYAgent(sp[0], sp[1]), sp[1]); a.state = 'stay'; a.timer = R(10, 60); a.vis = true; a.yaw = Math.atan2(a.face[0] - sp[0], a.face[1] - sp[1]); a.node = p.node; return; }
  const r = pathPts(a.node, p.node, { x: sp[0], z: sp[1] }); if (!r) { releaseSlot(a); return; }
  a.route = r; a.ri = 0; a.state = 'walk'; a.act = 'Walking to ' + p.label; a.destNode = p.node;
}
function groundYAgent(x, z) { const d = shoreDist(x, z); return d !== null ? JETTY_Y : groundY(x, z); }
function shoreDist(x, z) { const rx = x - shore.p0.x, rz = z - shore.p0.z, t = rx * shore.dir.x + rz * shore.dir.z, s = rx * shore.perp.x + rz * shore.perp.z; return t > -2 && t < pierLen && Math.abs(s) < 2.3 ? t : null; }
agents.forEach((a) => { const g = pickGoal(a); if (rng() < 0.85 || a.fixed) startGoal(a, g, true); else startGoal(a, 'home', true); if (a.state === 'inside' && a.home) { const hp = homePt(a); a.pos.set(hp.x, 0, hp.z); } });
const setSay = (a, key) => { const L = LINES[key]; if (!L) return; const [mr, en] = pick(L); a.say = { mr, en, until: simTime + 5 }; a.lastSay = a.say; };
function stepAgent(a, dt) {
  if (a.state === 'inside') { a.timer -= dt; if (a.timer <= 0) { a.vis = true; const g = pickGoal(a); a.node = a.home ? a.home.node : a.node; if (g === 'home') { a.state = 'inside'; a.vis = false; a.timer = R(20, 60); } else startGoal(a, g, false); if (a.state === 'inside') a.vis = false; else if (a.home) { const hp = homePt(a); a.pos.set(hp.x, groundY(hp.x, hp.z), hp.z); } } return; }
  if (a.state === 'walk') {
    const t = a.route[a.ri], dx = t.x - a.pos.x, dz = t.z - a.pos.z, d = Math.hypot(dx, dz), step = a.speed * dt;
    if (d <= step) {
      a.pos.x = t.x; a.pos.z = t.z; a.ri++;
      if (a.ri >= a.route.length) { a.node = a.destNode; if (a.goalHome) { a.state = 'inside'; a.vis = false; a.timer = R(20, 70); } else { a.state = 'stay'; a.timer = R(15, 55); a.yaw = Math.atan2(a.face[0] - a.pos.x, a.face[1] - a.pos.z); } }
    } else { a.pos.x += (dx / d) * step; a.pos.z += (dz / d) * step; const ty = Math.atan2(dx, dz); let dy = ty - a.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); a.yaw += dy * Math.min(1, dt * 8); a.phase += dt * a.speed * 5.2; }
    a.pos.y = groundYAgent(a.pos.x, a.pos.z);
    if (a.state === 'walk' && simTime > a.nextSay) { a.nextSay = simTime + R(30, 70); if (rng() < 0.3) setSay(a, 'walk'); }
  } else if (a.state === 'stay') {
    a.timer -= dt; const dyaw = Math.atan2(a.face[0] - a.pos.x, a.face[1] - a.pos.z) - a.yaw; a.yaw += Math.atan2(Math.sin(dyaw), Math.cos(dyaw)) * Math.min(1, dt * 5);
    const p = a.poi, cnt = p.slots.filter(Boolean).length;
    if (simTime > a.nextSay) { a.nextSay = simTime + R(6, 16); if (cnt >= 2 && simTime > (p.nextSay || 0)) { p.nextSay = simTime + R(2.5, 5); setSay(a, p.id); } }
    if (a.timer <= 0) { const g = pickGoal(a); startGoal(a, g, false); if (a.state === 'stay') a.timer = R(25, 60); }
  }
  if (a.say && simTime > a.say.until) a.say = null;
}
function put(m, i, x, y, z, yaw, lx, ly, lz, rx, sx, sy, sz) { const c = Math.cos(yaw), s = Math.sin(yaw); dummy.position.set(x + lx * c + lz * s, y + ly, z - lx * s + lz * c); dummy.rotation.set(rx, yaw, 0, 'YXZ'); dummy.scale.set(sx, sy, sz); dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix); }
function drawAgents() {
  agents.forEach((a, i) => {
    if (!a.vis) { dummy.scale.setScalar(0); dummy.updateMatrix(); for (const m of [torsoM, headM, hairM]) m.setMatrixAt(i, dummy.matrix); for (const k of [0, 1]) { legM.setMatrixAt(i * 2 + k, dummy.matrix); armM.setMatrixAt(i * 2 + k, dummy.matrix); } return; }
    const s = a.scale, walking = a.state === 'walk', crouch = a.state === 'stay' && a.pose === 'crouch', drop = crouch ? 0.55 : 0, sw = walking ? Math.sin(a.phase) * 0.7 : 0, bob = walking ? Math.abs(Math.sin(a.phase)) * 0.03 * s : (a.state === 'stay' ? Math.sin(simTime * 1.5 + a.id) * 0.006 : 0), talk = a.say ? Math.sin(simTime * 7 + a.id) * 0.5 : 0;
    const x = a.pos.x, y = a.pos.y + bob - drop * s, z = a.pos.z, yw = a.yaw, hip = 0.8 * s;
    for (const k of [0, 1]) { const sg = k ? 1 : -1; put(legM, i * 2 + k, x, y, z, yw, sg * 0.1 * s, hip, 0, crouch ? -1.4 : sw * sg, s, s, s); put(armM, i * 2 + k, x, y, z, yw, sg * 0.27 * s * a.flare, 1.45 * s, 0, walking ? -sw * sg * 0.8 : (k ? talk : 0.05), s, s, s); }
    put(torsoM, i, x, y, z, yw, 0, 1.16 * s, 0, 0, s * a.flare, s, s * a.flare); put(headM, i, x, y, z, yw, 0, 1.62 * s, 0, 0, s, s, s); put(hairM, i, x, y, z, yw, 0, 1.635 * s, -0.01 * s, 0, s, s, s);
  });
  for (const m of [torsoM, headM, hairM, legM, armM]) m.instanceMatrix.needsUpdate = true;
}

// dog
const dog = { g: new THREE.Group(), pos: new THREE.Vector3(), route: null, ri: 0, wait: 3, tail: null, phase: 0, node: hubs[1] ? hubs[1].pois.chai.node : hubs[0].pois.chai.node };
{ const bm = std('#a68b5b'); mesh(new THREE.BoxGeometry(0.8, 0.35, 0.3), bm, 0, 0.5, 0, dog.g); mesh(new THREE.BoxGeometry(0.28, 0.26, 0.26), bm, 0.5, 0.68, 0, dog.g); dog.tail = mesh(new THREE.BoxGeometry(0.3, 0.07, 0.07), bm, -0.52, 0.65, 0, dog.g); for (const [x, z] of [[0.3, 0.1], [0.3, -0.1], [-0.3, 0.1], [-0.3, -0.1]]) mesh(new THREE.BoxGeometry(0.09, 0.35, 0.09), bm, x, 0.18, z, dog.g); dog.g.scale.setScalar(1.15); scene.add(dog.g); const n0 = gr.nodes[dog.node]; dog.pos.set(n0.x, groundY(n0.x, n0.z), n0.z); pickables.push({ get: () => dog.pos.clone().setY(dog.pos.y + 0.5), r: 1.6, onPick: () => { sound.woof(); discover('dog'); } }); }
function stepDog(dt) {
  if (!dog.route) { dog.wait -= dt; if (dog.wait <= 0) { const h = hubs[Math.floor(rng() * hubs.length)], c = mainNodesNear(h.c.x, h.c.z, 200); const t = pick(c), p = gr.path(dog.node, t); if (p) { dog.route = p.map((i) => gr.nodes[i]); dog.ri = 0; dog.dest = t; } else dog.wait = 5; } }
  else { const t = dog.route[dog.ri], dx = t.x - dog.pos.x, dz = t.z - dog.pos.z, d = Math.hypot(dx, dz), step = 1.8 * dt; if (d <= step) { dog.pos.x = t.x; dog.pos.z = t.z; dog.ri++; if (dog.ri >= dog.route.length) { dog.route = null; dog.node = dog.dest; dog.wait = R(6, 25); } } else { dog.pos.x += dx / d * step; dog.pos.z += dz / d * step; dog.g.rotation.y = Math.atan2(-dz, dx); dog.phase += dt * 12; } }
  dog.pos.y = groundY(dog.pos.x, dog.pos.z); dog.g.position.set(dog.pos.x, dog.pos.y + (dog.route ? Math.abs(Math.sin(dog.phase)) * 0.05 : 0), dog.pos.z); dog.tail.rotation.y = Math.sin(simTime * (dog.route ? 14 : 5)) * 0.6;
}
const ball = mesh(new THREE.SphereGeometry(0.11, 8, 6), std('#c0392b'), 0, -10, 0);
function stepBall() {
  const p = agents.find((a) => a.hub.pois.cricket && a.poi === a.hub.pois.cricket)?.poi; if (!p) { ball.visible = false; return; }
  const bowler = p.slots[1], bat = p.slots[0]; if (!bowler || !bat || bowler.state !== 'stay' || bat.state !== 'stay') { ball.visible = false; return; }
  ball.visible = true; const u = (simTime % 3) / 3, w = Math.min(1, u * 1.6), y = groundY(p.c[0], p.c[1]); ball.position.set(p.c[0], y + 1 + Math.sin(w * Math.PI) * 0.6, p.c[1] - 6 + w * 12);
  if (u > 0.62) { const k = (u - 0.62) / 0.38; ball.position.set(p.c[0] + k * 18, y + 0.3 + Math.sin(k * Math.PI) * 6, p.c[1] + 6 + k * 14); }
}
const ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.62, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd58a, depthTest: false, transparent: true, opacity: 0.9 })); ring.renderOrder = 10; ring.visible = false; scene.add(ring);
let selected = null;

// ───────── UI ─────────
const bubbleEls = [], tagEls = [];
for (let i = 0; i < 7; i++) { const d = document.createElement('div'); d.className = 'bub'; d.style.display = 'none'; $('#bubbles').appendChild(d); bubbleEls.push(d); }
for (let i = 0; i < 8; i++) { const d = document.createElement('div'); d.className = 'tag'; d.style.display = 'none'; $('#tags').appendChild(d); tagEls.push(d); }
let bubblesOn = true; const _v = new THREE.Vector3();
const project = (x, y, z, el) => { _v.set(x, y, z).project(camera); if (_v.z > 1 || _v.z < -1) return false; el.style.transform = `translate(${(_v.x * 0.5 + 0.5) * innerWidth}px,${(-_v.y * 0.5 + 0.5) * innerHeight}px) translate(-50%,-100%)`; return true; };
function updateLabels() {
  const cp = camera.position, nearA = []; for (const a of agents) { if (!a.vis) continue; a._d = Math.hypot(a.pos.x - cp.x, a.pos.y - cp.y, a.pos.z - cp.z); if (a._d < 90) nearA.push(a); } nearA.sort((p, q) => p._d - q._d);
  const speakers = bubblesOn ? nearA.filter((a) => a.say).slice(0, bubbleEls.length) : [];
  bubbleEls.forEach((el, i) => { const a = speakers[i]; if (a && project(a.pos.x, a.pos.y + 2.1 * a.scale, a.pos.z, el)) { el.style.display = 'block'; if (el._t !== a.say) { el.innerHTML = `${a.say.mr}<small>${a.say.en}</small>`; el._t = a.say; } } else el.style.display = 'none'; });
  const named = nearA.filter((a) => a.named && a._d < 70 && !speakers.includes(a)).slice(0, tagEls.length);
  tagEls.forEach((el, i) => { const a = named[i]; if (a && project(a.pos.x, a.pos.y + 1.95 * a.scale, a.pos.z, el)) { el.style.display = 'block'; el.textContent = a.name; } else el.style.display = 'none'; });
}
function select(a) { selected = a; $('#card').hidden = !a; ring.visible = !!a; if (!a) return; $('#cname').textContent = a.name; $('#crole').textContent = ROLE_LABEL[a.role] + (a.named ? ' · featured' : ''); $('#cbio').textContent = a.bio || 'Lives nearby. Click others to meet them.'; }
$('#cardx').onclick = () => select(null);
const V = (p) => new THREE.Vector3(...p);
const h0 = hubs[0], h1 = hubs[1] || hubs[0];
const sp = pierPoint(0), above = (x, z, h) => [x, groundY(x, z) + h, z];
const views = [
  ['Coast & jetty', [sp.x + shore.dir.x * 120 + shore.perp.x * 55, 22, sp.z + shore.dir.z * 120 + shore.perp.z * 55], [sp.x + shore.dir.x * 20, 1, sp.z + shore.dir.z * 20]],
  ['Jetty', [sp.x + shore.dir.x * 8 + shore.perp.x * 9, 3.5, sp.z + shore.dir.z * 8 + shore.perp.z * 9], [sp.x + shore.dir.x * 28, 2, sp.z + shore.dir.z * 28]],
  ['Market', above(h0.pois.market.c[0] + 14, h0.pois.market.c[1] + 14, 4.5), [h0.pois.market.c[0], 1.5, h0.pois.market.c[1]]],
  ['Chai stall', above(h1.pois.chai.c[0] + 10, h1.pois.chai.c[1] + 10, 3.5), [h1.pois.chai.c[0], 1.5, h1.pois.chai.c[1]]],
  ['Temple', above(h1.pois.temple.c[0] + 20, h1.pois.temple.c[1] + 20, 6), [h1.pois.temple.c[0], 4, h1.pois.temple.c[1]]],
  ['Town aerial', [h1.c.x, 420, h1.c.z + 380], [h1.c.x, 0, h1.c.z]],
  ['Whole peninsula', [0, 2100, 1900], [0, 0, -100]],
];
if (window.__flam) views.splice(6, 0, ['Wetlands', [window.__flam[0] + 60, 30, window.__flam[1] + 60], [window.__flam[0], 0, window.__flam[1]]]);
let tween = null;
function fly(p, t) { select(null); tween = { t: 0, p0: camera.position.clone(), t0: controls.target.clone(), p1: V(p), t1: V(t) }; }
const vEl = $('#views'); views.forEach(([n, p, t]) => { const b = document.createElement('button'); b.textContent = n; b.onclick = () => fly(p, t); vEl.appendChild(b); });
camera.position.set(...views[0][1]); controls.target.set(...views[0][2]);
$('#time').oninput = (e) => { hour = +e.target.value; }; let paused = false;
$('#pause').onclick = () => { paused = !paused; $('#pause').textContent = paused ? '▶' : '⏸'; };
$('#sound').onclick = () => { $('#sound').textContent = sound.toggle() ? '🔊 Sound' : '🔇 Sound'; };
$('#labels').onclick = () => { bubblesOn = !bubblesOn; $('#labels').textContent = bubblesOn ? 'Bubbles ✓' : 'Bubbles ✗'; };
const ray = new THREE.Raycaster(), mouse = new THREE.Vector2(); let down = null; const keys = {};
canvas.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
canvas.addEventListener('pointerup', (e) => {
  if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return; down = null; mouse.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(mouse, camera);
  let best = null, bd = Infinity; const test = (pt, r, cb) => { const d2 = ray.ray.distanceSqToPoint(pt), dist = ray.ray.origin.distanceTo(pt), rr = r * Math.max(1, dist / 45); if (d2 < rr * rr && dist < bd) { bd = dist; best = cb; } };
  for (const a of agents) if (a.vis) test(new THREE.Vector3(a.pos.x, a.pos.y + 0.9 * a.scale, a.pos.z), 0.7 * a.scale + 0.3, () => select(a)); for (const p of pickables) test(p.get(), p.r, p.onPick); if (best) best();
});
addEventListener('keydown', (e) => { if (e.key === 'Escape') select(null); if (e.code === 'Space') { e.preventDefault(); $('#pause').click(); } keys[e.code] = true; });
addEventListener('keyup', (e) => { keys[e.code] = false; });

// ───────── loop ─────────
const clock = new THREE.Clock(); let cardT = 0; const HOURS_PER_SEC = 0.02;
function frame() {
  requestAnimationFrame(frame); const dt = Math.min(clock.getDelta(), 0.05); simTime += dt;
  if (!paused) { hour = (hour + dt * HOURS_PER_SEC) % 24; $('#time').value = hour; }
  $('#clock').textContent = `${String(Math.floor(hour)).padStart(2, '0')}:${String(Math.floor((hour % 1) * 60)).padStart(2, '0')} IST`;
  if (keys.KeyW || keys.KeyS || keys.KeyA || keys.KeyD) { const f = new THREE.Vector3(); camera.getWorldDirection(f); f.y = 0; f.normalize(); const r = new THREE.Vector3(-f.z, 0, f.x), spd = Math.max(8, camera.position.distanceTo(controls.target) * 0.8) * dt, mv = new THREE.Vector3(); if (keys.KeyW) mv.add(f); if (keys.KeyS) mv.sub(f); if (keys.KeyD) mv.add(r); if (keys.KeyA) mv.sub(r); mv.multiplyScalar(spd); camera.position.add(mv); controls.target.add(mv); select(null); }
  if (tween) { tween.t = Math.min(1, tween.t + dt / 2); const k = tween.t * tween.t * (3 - 2 * tween.t); camera.position.lerpVectors(tween.p0, tween.p1, k); controls.target.lerpVectors(tween.t0, tween.t1, k); if (tween.t >= 1) tween = null; }
  if (selected) { if (!selected.vis) select(null); else { const t = new THREE.Vector3(selected.pos.x, selected.pos.y + 1.2, selected.pos.z), d = t.clone().sub(controls.target).multiplyScalar(0.12); controls.target.add(d); camera.position.add(d); ring.position.set(selected.pos.x, selected.pos.y + 0.05, selected.pos.z); if (camera.position.distanceTo(controls.target) > 40) camera.position.copy(controls.target).add(camera.position.clone().sub(controls.target).setLength(14)); } }
  controls.update(); if (controls.target.y < 0.3) controls.target.y = 0.3; if (camera.position.y < 0.8) camera.position.y = 0.8;
  { const fd = 0.0009 / (1 + Math.max(0, camera.position.y - 40) / 160); scene.fog.density = fd; water.material.uniforms.uFogDensity.value = fd; }
  updateEnvironment(hour); water.material.uniforms.uTime.value = simTime; const tide = 0.45 * Math.sin(simTime * 0.05); water.material.uniforms.uTide.value = tide;
  agents.forEach((a) => stepAgent(a, dt)); stepDog(dt); stepBall(); drawAgents();
  boats.forEach((b) => {
    if (b.kind === 'moored') { b.g.position.set(b.x, tide + waveH(b.x, b.z, simTime) - 0.2, b.z); b.g.rotation.set(Math.sin(simTime * 0.9 + b.ph) * 0.04, b.ry, Math.sin(simTime * 0.7 + b.ph) * 0.03); }
    else if (b.kind === 'cruise') { b.a += b.sp * dt; const x = b.cx + Math.cos(b.a) * b.r, z = b.cz + Math.sin(b.a) * b.r, s = Math.sign(b.sp); b.g.position.set(x, tide + waveH(x, z, simTime) - 0.2, z); b.g.rotation.set(Math.sin(simTime + b.a) * 0.03, Math.atan2(Math.cos(b.a) * s, Math.sin(b.a) * s) + Math.PI, Math.sin(simTime * 0.8) * 0.03); }
  });
  { const u = ((simTime * 5 + 800) % 3200) / 3200 - 0.5, p = pierPoint(600, u * 3000); ferry.position.set(p.x, tide + waveH(p.x, p.z, simTime) - 0.1, p.z); ferry.rotation.set(0, Math.atan2(-shore.perp.z, shore.perp.x), Math.sin(simTime * 0.5) * 0.015); }
  { const pu = (simTime / 140) % 1; plane.position.set(lerp(-1500, 1500, pu), lerp(180, 300, pu), lerp(-1400, 500, pu)); plane.rotation.y = Math.atan2(3000, 1900) - Math.PI / 2 + Math.PI; plane.userData.blink.visible = Math.sin(simTime * 6) > 0; }
  standFlam.forEach((f) => { f.neck.rotation.x = 0.4 + Math.sin(simTime * 0.4 + f.ph) * 0.35; });
  updateBirds(simTime); updateLabels(); cardT -= dt;
  if (selected && cardT <= 0) { cardT = 0.3; $('#cact').textContent = selected.act || ''; const s = selected.lastSay; $('#csay').innerHTML = s ? `“${s.mr}”<br><span style="font-size:12px;opacity:.7">${s.en}</span>` : ''; }
  composer.render();
}
updateEnvironment(hour); frame();
requestAnimationFrame(() => setTimeout(() => $('#loading').classList.add('done'), 400));
window.kinara = { camera, controls, agents, hubs, shore, G, fly, setHour: (h) => { hour = h; }, select, scene, THREE, stats: { buildings: bInfo.length, roads: D.roads.length, graphNodes: gr.nodes.length } };
