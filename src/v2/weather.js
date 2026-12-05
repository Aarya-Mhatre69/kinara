// Kinara weather: an unpredictable-but-plausible (monsoon-ish) state machine driving a shared `wx` object that the renderer,
// villagers, animals and traffic all read. Visuals: drifting clouds, camera-local rain streaks, lightning flashes, wet ground.
export const WX_STATES = {
  clear:    { cloud: 0.08, rain: 0.0, mist: 0.0,  label: 'Clear' },
  fair:     { cloud: 0.4,  rain: 0.0, mist: 0.02, label: 'Fair' },
  overcast: { cloud: 0.85, rain: 0.0, mist: 0.12, label: 'Overcast' },
  drizzle:  { cloud: 0.85, rain: 0.3, mist: 0.25, label: 'Drizzle' },
  rain:     { cloud: 0.95, rain: 0.7, mist: 0.35, label: 'Rain' },
  storm:    { cloud: 1.0,  rain: 1.0, mist: 0.45, label: 'Thunderstorm', thunder: true },
  mist:     { cloud: 0.5,  rain: 0.0, mist: 0.85, label: 'Mist' },
};
const NEXT = {
  clear: [['fair', 5], ['clear', 3], ['mist', 1], ['overcast', 1]],
  fair: [['clear', 3], ['overcast', 4], ['drizzle', 2], ['fair', 1]],
  overcast: [['drizzle', 4], ['rain', 3], ['fair', 3], ['clear', 1]],
  drizzle: [['rain', 4], ['overcast', 3], ['fair', 2], ['clear', 1]],
  rain: [['drizzle', 4], ['storm', 2], ['overcast', 3]],
  storm: [['rain', 6], ['drizzle', 3], ['overcast', 1]],
  mist: [['clear', 5], ['fair', 4], ['overcast', 1]],
};

export function initWeather({ THREE, scene, camera, wx, sound, getHour, groundH }) {
  let seed = 9001; const rng = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const R = (a, b) => a + rng() * (b - a), clamp = (x, a, b) => Math.min(b, Math.max(a, x)), sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  Object.assign(wx, { cloud: 0.1, rain: 0, mist: 0, flash: 0, wet: 0, wind: 0.3, day: 1, mode: 'auto', state: 'clear', label: 'Clear' });
  let timer = R(60, 140), thunderT = R(5, 12), pendingThunder = [];

  function setState(s) { wx.state = s; wx.label = WX_STATES[s].label; }
  // seasons tilt the odds: monsoon is wet and grey, winter is clear with morning mist, summer is dry and hazy
  const SEAS = { monsoon: { drizzle: 3, rain: 3, storm: 3, overcast: 2.5, clear: 0.25, fair: 0.5 }, summer: { clear: 2.5, fair: 1.5, rain: 0.1, storm: 0.1, drizzle: 0.2, mist: 0.3 }, winter: { clear: 2, fair: 1.5, mist: 2, rain: 0.3, storm: 0.1, drizzle: 0.5 } }, HAZE = { monsoon: 1, summer: 1.6, winter: 0.8 };
  const autoSeason = () => { const m = new Date().getMonth() + 1; return m >= 6 && m <= 9 ? 'monsoon' : m >= 3 && m <= 5 ? 'summer' : 'winter'; };
  function setSeason(s) { wx.seasonMode = s; wx.season = s === 'auto' ? autoSeason() : s; wx.haze = HAZE[wx.season] || 1; if (wx.mode === 'auto') timer = Math.min(timer, 2); }
  function chooseNext() { const sw = SEAS[wx.season] || {}, opts = NEXT[wx.state].map(([s, w]) => [s, w * (sw[s] ?? 1)]); let r = rng() * opts.reduce((a, [, w]) => a + w, 0); for (const [s, w] of opts) { r -= w; if (r <= 0) return s; } return opts[0][0]; }
  function setMode(m) { wx.mode = m; if (m === 'auto') { timer = R(40, 100); return; } setState(m === 'clear' ? 'clear' : m); }

  // ── clouds: soft billboards drifting on the wind ──
  const tex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
    for (let i = 0; i < 26; i++) { const x = 70 + Math.random() * 116, y = 100 + Math.random() * 56, r = 34 + Math.random() * 52, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,0.28)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 256, 256); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const clouds = []; const NCL = 36;
  for (let i = 0; i < NCL; i++) {
    const m = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false, opacity: 0 }), s = new THREE.Sprite(m);
    const a = rng() * 6.283, r = R(1400, 7000); s.position.set(Math.cos(a) * r, R(650, 1300), Math.sin(a) * r); const sc = R(1100, 2800); s.scale.set(sc, sc * 0.55, 1); s.renderOrder = -5; scene.add(s); clouds.push({ s, m, v: R(0.6, 1.4), rank: i / NCL });
  }

  // ── rain streaks that wrap around the camera ──
  const NR = 11000, W = 130, H = 70, pos = new Float32Array(NR * 6), aEnd = new Float32Array(NR * 2), aSeed = new Float32Array(NR * 6);
  for (let i = 0; i < NR; i++) { const x = rng(), y = rng(), z = rng(), sd = rng(); for (let k = 0; k < 2; k++) { pos.set([x, y, z], i * 6 + k * 3); aSeed.set([sd, rng(), 0], i * 6 + k * 3); aEnd[i * 2 + k] = k; } aSeed.set([sd, sd, 0], i * 6); aSeed.set([sd, sd, 0], i * 6 + 3); }
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); rg.setAttribute('aEnd', new THREE.BufferAttribute(aEnd, 1)); rg.setAttribute('aSeed', new THREE.BufferAttribute(aSeed, 3));
  const rmat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uCam: { value: new THREE.Vector3() }, uTime: { value: 0 }, uRain: { value: 0 }, uWind: { value: 0.3 } },
    vertexShader: /* glsl */`
      attribute float aEnd; attribute vec3 aSeed; uniform vec3 uCam; uniform float uTime,uRain,uWind; varying float vA;
      void main(){ float sp=24.+aSeed.x*14.;
        vec3 b=position*vec3(${W}.,${H}.,${W}.);
        vec3 p; p.x=uCam.x+mod(b.x-uCam.x+${W / 2}.,${W}.)-${W / 2}.-uTime*uWind*6.;
        p.x=uCam.x+mod(p.x-uCam.x+${W / 2}.,${W}.)-${W / 2}.;
        p.z=uCam.z+mod(b.z-uCam.z+${W / 2}.,${W}.)-${W / 2}.;
        p.y=uCam.y+mod(b.y-uTime*sp-uCam.y+${H / 2}.,${H}.)-${H / 2}.;
        p+=aEnd*vec3(uWind*0.6,1.1+aSeed.x*0.7,0.1);
        float d=length(p-uCam); vA=uRain*(1.-smoothstep(18.,64.,d))*(.5+.5*aSeed.x);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
    fragmentShader: /* glsl */`varying float vA; void main(){ gl_FragColor=vec4(.78,.84,.92,vA*.6); }`,
  });
  const rain = new THREE.LineSegments(rg, rmat); rain.frustumCulled = false; rain.renderOrder = 20; scene.add(rain);

  let t = 0;
  function update(dt) {
    t += dt;
    // state machine
    if (wx.mode === 'auto') { timer -= dt; if (timer <= 0) { setState(chooseNext()); timer = R(70, 210); } }
    const tgt = WX_STATES[wx.state], k = 1 - Math.exp(-dt / 14);
    wx.cloud += (tgt.cloud - wx.cloud) * k; wx.rain += (tgt.rain - wx.rain) * (1 - Math.exp(-dt / 9)); wx.mist += (tgt.mist - wx.mist) * k;
    wx.wind = 0.25 + wx.cloud * 0.45 + wx.rain * 0.4;
    wx.wet = clamp(wx.wet + (wx.rain * 0.05 - 0.004) * dt * (wx.rain > 0.05 ? 1 : 1), 0, 1);
    // lightning (decay first, then trigger, so a fresh flash is visible for the frame that follows)
    wx.flash *= Math.exp(-dt * 7);
    if (tgt.thunder && wx.rain > 0.6) { thunderT -= dt; if (thunderT <= 0) { thunderT = R(7, 24); wx.flash = 1; pendingThunder.push(R(0.4, 2.6)); setTimeout(() => { wx.flash = Math.max(wx.flash, 0.7); }, 120); } }
    for (let i = pendingThunder.length - 1; i >= 0; i--) { pendingThunder[i] -= dt; if (pendingThunder[i] <= 0) { sound.thunder?.(); pendingThunder.splice(i, 1); } }
    sound.rain?.(wx.rain);
    // clouds
    const day = wx.day, sunTint = 0.2 + 0.8 * day, dark = wx.cloud;
    for (const c of clouds) {
      c.s.position.x += wx.wind * 7 * c.v * dt; if (c.s.position.x > 7500) c.s.position.x = -7500;
      const shown = c.rank < 0.15 + wx.cloud * 0.85; c.m.opacity += ((shown ? Math.min(1, 0.3 + wx.cloud * 0.7) * (0.55 + 0.45 * day) : 0) - c.m.opacity) * Math.min(1, dt * 0.6);
      const g = (1 - dark * 0.55) * sunTint; c.m.color.setRGB(g, g * 1.01, g * 1.04); if (wx.flash > 0.05) c.m.color.addScalar(wx.flash * 0.5);
    }
    // rain streaks only matter near ground level
    const alt = camera.getWorldPosition(rmat.uniforms.uCam.value).y - (groundH ? Math.max(groundH(rmat.uniforms.uCam.value.x, rmat.uniforms.uCam.value.z), 0) : 0);
    rmat.uniforms.uTime.value = t; rmat.uniforms.uRain.value = wx.rain * (1 - sm(50, 140, alt)); rmat.uniforms.uWind.value = wx.wind; rain.visible = rmat.uniforms.uRain.value > 0.02;
  }
  setSeason('auto');
  return { update, setMode, setSeason, label: () => wx.label, state: () => wx.state };
}
