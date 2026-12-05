// Kinara brag video director. Injected into the running app: each call to __frame(t) puts the real app in the state for time t,
// draws the title overlay (the app's own fonts/colours) and renders exactly one frame. Every frame is a pure function of t.
(() => {
  const v = window.v2, T = v.THREE, FPS = 30, B = 0.75; // 80 BPM: one beat = 0.75 s, every cut lands on a beat
  const $ = (s) => document.querySelector(s);
  // ── look: hide the app's own UI, keep speech bubbles and name tags ──
  const css = document.createElement('style'); css.textContent = `
    #brand,#topbtns,#views,#info,#credit,#byline,#caption,#toast,#card,#people,#settings,#about,#loading,#veil,#flash,#readout,#controls,#hint{display:none!important}
    #vo{position:fixed;inset:0;z-index:50;pointer-events:none;font-family:'Mukta',sans-serif;color:#eef2f6}
    #vo .l{position:absolute;left:0;right:0;text-align:center;will-change:opacity,transform}
    #vo .big{font:600 92px/1 'Josefin Sans',sans-serif;letter-spacing:.06em;text-shadow:0 4px 40px rgba(0,0,0,.55)}
    #vo .mark{font:600 150px/1 'Josefin Sans',sans-serif;letter-spacing:.42em;padding-left:.42em;text-shadow:0 6px 60px rgba(0,0,0,.5)}
    #vo .dev{font:500 54px/1 'Mukta',sans-serif;color:#f2b14e;letter-spacing:.08em;text-shadow:0 3px 30px rgba(0,0,0,.6)}
    #vo .sub{font:400 40px/1.25 'Mukta',sans-serif;opacity:.92;text-shadow:0 2px 24px rgba(0,0,0,.7)}
    #vo .cap{font:600 64px/1.1 'Josefin Sans',sans-serif;letter-spacing:.02em;text-shadow:0 4px 34px rgba(0,0,0,.6)}
    #vo .pill{display:inline-block;padding:16px 34px;border-radius:40px;background:rgba(14,20,32,.56);backdrop-filter:blur(14px);border:1px solid rgba(255,255,255,.13)}
    #vo .acc{color:#f2b14e}
    #vo .small{font:500 28px/1.3 'Mukta',sans-serif;letter-spacing:.06em;opacity:.8}
    #vo .grad{position:absolute;left:0;right:0;bottom:0;height:42%;background:linear-gradient(to top,rgba(5,8,15,.55),rgba(5,8,15,0))}
    .bub{transform-origin:50% 100%;font-size:22px!important;max-width:340px!important}.bub small{font-size:16px!important}.ntag{font-size:17px!important}`;
  document.head.appendChild(css);
  const vo = document.createElement('div'); vo.id = 'vo'; vo.innerHTML = `<div class="grad" id="g"></div>
    <div class="l" id="h1" style="top:40%"><div class="big"><span class="acc">16,504</span> real buildings.</div></div>
    <div class="l" id="h2" style="top:55%"><div class="sub">One coastal town, alive in your browser.</div></div>
    <div class="l" id="m1" style="top:33%"><div class="mark">KINARA</div></div>
    <div class="l" id="m2" style="top:52%"><div class="dev">किनारा</div></div>
    <div class="l" id="m3" style="top:62%"><div class="sub">a calm, living day on the Uran coast</div></div>
    <div class="l" id="c1" style="bottom:9%"><div class="cap">322 people. Each with their own day.</div><div class="sub" style="margin-top:14px">Follow anyone. They chat in Marathi.</div></div>
    <div class="l" id="c2" style="bottom:9%"><div class="cap">Trains, traffic, fishing boats.</div><div class="sub" style="margin-top:14px">On the real railway, roads and coastline.</div></div>
    <div class="l" id="c3" style="bottom:9%"><div class="cap">Monsoons. Festivals. Its own music.</div><div class="sub" style="margin-top:14px">Generated live, never looped.</div></div>
    <div class="l" id="o1" style="top:34%"><div class="mark" style="font-size:120px">KINARA</div></div>
    <div class="l" id="o2" style="top:53%"><div class="sub">Built by <b class="acc">Aarya Mhatre</b></div></div>
    <div class="l" id="o3" style="top:63%"><div class="small">three.js · OpenStreetMap · Overture Maps · Copernicus Sentinel-2</div></div>`;
  document.body.appendChild(vo);
  const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x)), lerp = (a, b, k) => a + (b - a) * k;
  // a line fades/slides in at `a`, holds, and leaves at `b` (always fully settled long enough to read)
  const show = (id, t, a, b, dy = 26) => { const el = document.getElementById(id), i = ease((t - a) / 0.45), o = ease((b - t) / 0.35), k = Math.min(i, o); el.style.opacity = k; el.style.transform = `translateY(${(1 - i) * dy}px)`; };

  // ── shots: setup once, then a camera function of local time ──
  const town = v.town, m = v.life.hubs.find((h) => h.pois.market).pois.market.c, temple = v.life.hubs.find((h) => h.pois.temple).pois.temple.c;
  const speed0 = () => document.querySelector('#speedseg [data-s="0"]').click();
  const warm = (mode, n = 240) => { v.weather.setMode(mode); for (let i = 0; i < n; i++) v.weather.update(0.5); };
  const look = (p, t) => { v.camera.position.set(...p); v.controls.target.set(...t); };
  const gy = (x, z) => v.groundH(x, z);
  let walker = null, train = null, boat = null;
  const shots = [
    { a: 0, b: 4 * B, set() { v.setHour(16.85); warm('clear'); v.festival.set('none'); v.life.select(null); },
      cam(u) { const k = ease(u); look([town.x + lerp(1150, 820, k), lerp(560, 400, k), town.z + lerp(1250, 900, k)], [town.x + lerp(40, 0, k), 0, town.z + lerp(60, 0, k)]); } },
    { a: 4 * B, b: 8 * B, set() { v.setHour(17.3); },
      cam(u) { const k = ease(u), a = lerp(2.2, 1.75, k), r = lerp(1500, 1250, k); look([town.x + Math.cos(a) * r, lerp(330, 260, k), town.z + Math.sin(a) * r], [town.x - 250, 0, town.z - 150]); } },
    { a: 8 * B, b: 14 * B, set() { v.setHour(10.4); warm('clear', 60);
        const md = (x) => Math.hypot(x.pos.x - m[0], x.pos.z - m[1]);
        walker = v.life.agents.filter((x) => x.vis && x.state === 'walk' && x.route && x.route.length - x.ri > 30).sort((p, q) => md(p) - md(q) - (p.named ? 60 : 0) + (q.named ? 60 : 0))[0];
        v.life.select(walker); v.life.setChase(false); window.__fy = walker.yaw; const a = walker; look([a.pos.x - Math.sin(a.yaw) * 9, a.pos.y + 10.5, a.pos.z - Math.cos(a.yaw) * 9], [a.pos.x, a.pos.y + 1.4, a.pos.z]);
        a.say = { mr: 'आज बाजारात खूप गर्दी आहे!', en: 'So crowded at the market today!', until: 1e9 }; a.lastSay = a.say; },
      cam() { const a = walker, d = Math.atan2(Math.sin(a.yaw - window.__fy), Math.cos(a.yaw - window.__fy)); window.__fy += d * 0.04;   // heading smoothed over ~1 s
        const des = new T.Vector3(a.pos.x - Math.sin(window.__fy) * 9, a.pos.y + 10.5, a.pos.z - Math.cos(window.__fy) * 9); v.camera.position.lerp(des, 0.12); v.controls.target.lerp(new T.Vector3(a.pos.x, a.pos.y + 1.4, a.pos.z), 0.25); } },
    { a: 14 * B, b: 17 * B, set() { v.life.select(null); v.setHour(16.3); warm('clear', 30);
        train = v.rail.trains.reduce((best, T) => (T.route.len > (best?.route.len || 0) ? T : best), null); train.dir = 1; train.s = train.route.len * (window.__TS ?? 0.25); train.state = 'run'; train.v = train.vmax * 0.8; v.rail.update(0); },
      cam(u) { const c = train.cars[2].position, yaw = train.cars[2].rotation.y, sx = Math.cos(yaw), sz = -Math.sin(yaw); look([c.x - sx * 30 + Math.sin(yaw) * lerp(-16, 8, u), c.y + 17, c.z - sz * 30 + Math.cos(yaw) * lerp(-16, 8, u)], [c.x, c.y + 1, c.z]); } },
    { a: 17 * B, b: 20 * B, set() { v.setHour(6.8); warm('clear', 30); boat = v.fleet.reduce((best, f) => (Math.hypot(f.bx - f.ax, f.bz - f.az) > Math.hypot((best?.bx ?? 0) - (best?.ax ?? 0), (best?.bz ?? 0) - (best?.az ?? 0)) ? f : best), null); },
      cam(u) { const p = boat.g.position, r = boat.g.rotation.y, bx = Math.cos(r), bz = -Math.sin(r); look([p.x - bx * 34 + bz * 16, p.y + lerp(16, 12, u), p.z - bz * 34 - bx * 16], [p.x + bx * 6, p.y, p.z + bz * 6]); } },
    { a: 20 * B, b: 23 * B, set() { v.setHour(15.6); warm('storm', 300); },
      cam(u) { look([m[0] + lerp(-30, -22, u), gy(m[0], m[1]) + 19, m[1] + lerp(44, 36, u)], [m[0], gy(m[0], m[1]) + 1, m[1]]); } },
    { a: 23 * B, b: 26 * B, set() { v.setHour(19.4); warm('clear', 300); v.festival.set('diwali'); },
      cam(u) { const a = lerp(0.6, 1.1, u), y = gy(temple[0], temple[1]); look([temple[0] + Math.cos(a) * 26, y + 12, temple[1] + Math.sin(a) * 26], [temple[0], y + 2.5, temple[1]]); } },
    { a: 26 * B, b: 30 * B, set() { v.festival.set('none'); v.setHour(17.72); warm('clear', 300); },
      cam(u) { const k = ease(u), a = lerp(-0.25, 0.15, k); look([town.x + Math.cos(a) * 1900, lerp(300, 360, k), town.z + Math.sin(a) * 1900 + 400], [town.x - 1600, 0, town.z - 1100]); } },
  ];
  let cur = -1;
  window.__DUR = 30 * B;
  window.__frame = (t) => {
    const i = shots.findIndex((s) => t >= s.a && t < s.b), s = shots[Math.max(0, i)];
    if (i !== cur) { cur = i; speed0(); s.set(); v.capture.step(1); }
    s.cam((t - s.a) / (s.b - s.a));
    v.capture.step(1000 / FPS); // advance the living world one frame (weather, people, traffic, trains, water)
    if (shots[cur] === shots[2] && walker) { /* chase camera is driven by the app itself */ }
    // overlay timeline (all on the beat grid)
    show('h1', t, 0.35, 4 * B - 0.2); show('h2', t, 1.2, 4 * B - 0.2);
    show('m1', t, 4 * B + 0.15, 8 * B - 0.15, 0); show('m2', t, 4 * B + 0.75, 8 * B - 0.15); show('m3', t, 4 * B + 1.2, 8 * B - 0.15);
    show('c1', t, 8 * B + 0.4, 14 * B - 0.15); show('c2', t, 14 * B + 0.3, 20 * B - 0.15); show('c3', t, 20 * B + 0.3, 26 * B - 0.15);
    show('o1', t, 26 * B + 0.2, 30 * B + 1, 0); show('o2', t, 26 * B + 0.8, 30 * B + 1); show('o3', t, 26 * B + 1.2, 30 * B + 1);
    document.getElementById('g').style.opacity = t < 4 * B || t > 26 * B ? 0.5 : 1;
    return cur;
  };
  v.capture.pause();
  return 'director ready';
})();
