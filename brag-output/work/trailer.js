// Kinara README trailer (≈24 s). Injected into the running app; __frame(t) sets the world for time t, draws the motion-graphics
// layer (the app's own fonts and colours) and renders one frame. Everything is a pure function of t, so the output is exact.
//   0–10 s   a seamless 24-hour time-lapse while the camera orbits the town once (ticking clock, kinetic title, counters)
//  10–21 s   five-shot montage with story-style progress bars, slide-in caption chips and punch-in cuts
//  21–24 s   end card
(() => {
  const v = window.v2, T = v.THREE, FPS = 24; window.__FPS = FPS;
  const $ = (s) => document.querySelector(s);
  const css = document.createElement('style'); css.textContent = `
    #brand,#topbtns,#views,#info,#credit,#byline,#caption,#toast,#card,#people,#settings,#about,#loading,#veil,#flash,#readout,#controls,#hint,#tags{display:none!important}
    #c{transform-origin:50% 50%;will-change:transform}
    #mg{position:fixed;inset:0;z-index:50;pointer-events:none;color:#eef1f6;font-family:'IBM Plex Sans','Mukta',sans-serif;overflow:hidden}
    #mg .a{position:absolute;will-change:opacity,transform}
    .vig{inset:0;background:radial-gradient(ellipse at 50% 45%,transparent 55%,rgba(4,7,14,.55) 100%)} #vig.endv{background:radial-gradient(ellipse at 50% 42%,rgba(4,7,14,.35) 0%,rgba(4,7,14,.6) 70%)}
    .clock{left:4%;top:6%;display:flex;align-items:baseline;gap:18px}
    .clock b{font:500 88px/1 'IBM Plex Mono',monospace;letter-spacing:-.02em;text-shadow:0 4px 30px rgba(0,0,0,.6)}
    .clock span{font:500 22px 'IBM Plex Sans';letter-spacing:.32em;color:#ffb454;text-transform:uppercase}
    .sunbar{left:4%;top:17.5%;width:300px;height:3px;background:rgba(255,255,255,.18);border-radius:2px;overflow:hidden}
    .sunbar i{display:block;height:100%;background:linear-gradient(90deg,#ffb454,#ffe0b0)}
    .title{left:0;right:0;top:36%;text-align:center}
    .title .w{display:inline-block;font:600 150px/1 'Josefin Sans',sans-serif;margin:0 .12em;text-shadow:0 8px 50px rgba(0,0,0,.55)}
    .title .line{margin:22px auto 0;height:3px;width:520px;background:linear-gradient(90deg,transparent,#ffb454,transparent);transform-origin:50% 50%}
    .title .dev{font:500 56px 'Mukta';color:#ffb454;margin-top:16px;text-shadow:0 3px 26px rgba(0,0,0,.6)}
    .stats{left:0;right:0;bottom:9%;display:flex;justify-content:center;gap:70px}
    .stat{text-align:center} .stat b{display:block;font:600 84px/1 'Josefin Sans';text-shadow:0 4px 30px rgba(0,0,0,.6)} .stat span{display:block;margin-top:10px;font:500 21px 'IBM Plex Sans';letter-spacing:.28em;color:#ffe0b0;text-transform:uppercase}
    .bars{left:3%;right:3%;top:3.2%;display:flex;gap:10px}
    .bars div{flex:1;height:5px;border-radius:3px;background:rgba(255,255,255,.28);overflow:hidden} .bars i{display:block;height:100%;width:0;background:#fff}
    .chip{left:4%;bottom:9%;display:flex;align-items:center;gap:22px;padding:22px 34px 22px 26px;border-radius:18px;background:rgba(10,17,30,.72);backdrop-filter:blur(12px);border:1px solid rgba(232,238,248,.16)}
    .chip .n{font:600 46px 'Josefin Sans';color:#ffb454} .chip .bar{width:4px;height:66px;background:#ffb454;border-radius:2px}
    .chip h3{margin:0;font:600 50px/1.05 'Josefin Sans'} .chip p{margin:8px 0 0;font:400 25px 'IBM Plex Sans';color:#cfd6e2}
    .flash{inset:0;background:#fff}
    .end{left:0;right:0;top:27%;text-align:center;text-shadow:0 4px 40px rgba(0,0,0,.75)}
    .end .w{display:inline-block;font:600 132px/1 'Josefin Sans'} .end .sub{font:400 34px 'IBM Plex Sans';color:#e4e9f1;margin-top:24px}
    .end .pill{display:inline-block;margin-top:38px;padding:18px 34px;border-radius:99px;background:rgba(255,180,84,.18);border:1.5px solid rgba(255,180,84,.7);font:500 34px 'IBM Plex Mono';color:#ffe0b0}
    .end .by{margin-top:30px;font:500 26px 'IBM Plex Sans';color:#cfd6e2} .end .by b{color:#ffb454}
    .bub{font-size:24px!important;max-width:360px!important}.bub small{font-size:17px!important}.ntag{font-size:18px!important}`;
  document.head.appendChild(css);
  const mg = document.createElement('div'); mg.id = 'mg'; mg.innerHTML = `
    <div class="a vig" id="vig"></div>
    <div class="a clock" id="mgclock"><b id="clk">06:00</b><span id="clkl">sunrise</span></div>
    <div class="a sunbar" id="sunbar"><i id="sunfill"></i></div>
    <div class="a title" id="title"><div>${[...'KINARA'].map((c, i) => `<span class="w" id="L${i}">${c}</span>`).join('')}</div><div class="line" id="tline"></div><div class="dev" id="tdev">किनारा</div></div>
    <div class="a stats" id="stats"><div class="stat" id="s0"><b id="n0">0</b><span>real buildings</span></div><div class="stat" id="s1"><b id="n1">0</b><span>people living their day</span></div><div class="stat" id="s2"><b id="n2">24h</b><span>in ten seconds</span></div></div>
    <div class="a bars" id="bars">${[0, 1, 2, 3, 4].map((i) => `<div><i id="b${i}"></i></div>`).join('')}</div>
    ${[['01', 'Follow anyone', 'They chat in Marathi, with subtitles'], ['02', 'The local train', 'On the real railway line'], ['03', 'Boats at dawn', 'The fishing fleet heads out at sunrise'], ['04', 'Monsoon afternoons', 'Rain, thunder, umbrellas'], ['05', 'Festival nights', 'Diwali lights around the temple']].map(([n, h, p], i) => `<div class="a chip" id="k${i}"><span class="n">${n}</span><span class="bar"></span><div><h3>${h}</h3><p>${p}</p></div></div>`).join('')}
    <div class="a flash" id="flash2"></div>
    <div class="a end" id="end"><div>${[...'KINARA'].map((c, i) => `<span class="w" id="E${i}">${c}</span>`).join('')}</div><div class="sub" id="esub">A calm, living day on India's Konkan coast</div><div class="pill" id="epill">kinara-omega.vercel.app</div><div class="by" id="eby">Free &amp; open source · made by <b>Aarya Mhatre</b> · ⭐ on GitHub</div></div>`;
  document.body.appendChild(mg);
  const E = (id) => document.getElementById(id);
  const cl = (x) => Math.min(1, Math.max(0, x)), sm = (x) => { x = cl(x); return x * x * (3 - 2 * x); }, eo = (x) => 1 - Math.pow(1 - cl(x), 3), lerp = (a, b, k) => a + (b - a) * k;
  const set = (id, o, tf = '') => { const e = E(id); e.style.opacity = o; e.style.transform = tf; };
  const vis = (t, a, b, fi = 0.35, fo = 0.3) => Math.min(sm((t - a) / fi), sm((b - t) / fo));

  const town = v.town, m = v.life.hubs.find((h) => h.pois.market).pois.market.c, temple = v.life.hubs.find((h) => h.pois.temple).pois.temple.c;
  const speed0 = () => document.querySelector('#speedseg [data-s="0"]').click();
  const warm = (mode, n = 240) => { v.weather.setMode(mode); for (let i = 0; i < n; i++) v.weather.update(0.5); };
  const look = (p, t) => { v.camera.position.set(...p); v.controls.target.set(...t); };
  const gy = (x, z) => v.groundH(x, z);
  let walker = null, train = null, boat = null;
  const TL = 10; // seconds of time-lapse
  const dayHour = (u) => (u < 0.78 ? 6 + (u / 0.78) * 13.6 : 19.6 + ((u - 0.78) / 0.22) * 10.4) % 24; // linger in daylight, pass quickly through the night
  const shots = [
    { a: 0, b: TL, set() { warm('clear'); v.festival.set('none'); v.life.select(null); },
      cam(u, t) { const h = dayHour(u); v.setHour(h); const a = 0.6 + u * Math.PI * 2, y = gy(town.x, town.z); look([town.x + Math.cos(a) * 1250, y + 430, town.z + Math.sin(a) * 1250], [town.x, y, town.z]); v.capture.env(); } },
    { a: TL, b: TL + 2.2, set() { v.setHour(10.6); warm('clear', 60);   // a person standing in the open market, the camera circling them
        const md = (x) => Math.hypot(x.pos.x - m[0], x.pos.z - m[1]);
        walker = v.life.agents.filter((x) => x.vis && x.state === 'stay' && md(x) < 40).sort((p, q) => (q.named ? 1 : 0) - (p.named ? 1 : 0) || md(p) - md(q))[0] || v.life.agents.find((x) => x.vis);
        v.life.select(walker); v.life.setChase(false); walker.say = { mr: 'आज बाजारात खूप गर्दी आहे!', en: 'So crowded at the market today!', until: 1e9 }; walker.lastSay = walker.say; v.capture.env(); },
      cam(u) { const a = walker.pos, ang = 0.4 + u * 0.9, y = a.y; look([a.x + Math.cos(ang) * 9, y + 3.2, a.z + Math.sin(ang) * 9], [a.x, y + 1.5, a.z]); } },
    { a: TL + 2.2, b: TL + 4.4, set() { v.life.select(null); v.setHour(16.3); warm('clear', 30); train = v.rail.trains.reduce((best, x) => (x.route.len > (best?.route.len || 0) ? x : best), null); train.dir = 1; train.s = train.route.len * 0.25; train.state = 'run'; train.v = train.vmax; v.rail.update(0); v.capture.env(); },
      cam(u) { const c = train.cars[2].position, yaw = train.cars[2].rotation.y, sx = Math.cos(yaw), sz = -Math.sin(yaw); look([c.x - sx * 30 + Math.sin(yaw) * lerp(-18, 10, u), c.y + 17, c.z - sz * 30 + Math.cos(yaw) * lerp(-18, 10, u)], [c.x, c.y + 1, c.z]); } },
    { a: TL + 4.4, b: TL + 6.6, set() { v.setHour(6.85); warm('clear', 30); boat = v.fleet.reduce((best, f) => (Math.hypot(f.bx - f.ax, f.bz - f.az) > Math.hypot((best?.bx ?? 0) - (best?.ax ?? 0), (best?.bz ?? 0) - (best?.az ?? 0)) ? f : best), null); v.capture.env(); },
      cam(u) { const p = boat.g.position, r = boat.g.rotation.y, bx = Math.cos(r), bz = -Math.sin(r); look([p.x - bx * 34 + bz * 16, p.y + lerp(16, 11, u), p.z - bz * 34 - bx * 16], [p.x + bx * 6, p.y, p.z + bz * 6]); } },
    { a: TL + 6.6, b: TL + 8.8, set() { v.setHour(15.6); warm('storm', 300); v.capture.env(); },
      cam(u) { look([m[0] + lerp(-34, -22, u), gy(m[0], m[1]) + 19, m[1] + lerp(48, 36, u)], [m[0], gy(m[0], m[1]) + 1, m[1]]); } },
    { a: TL + 8.8, b: TL + 11, set() { v.setHour(19.4); warm('clear', 300); v.festival.set('diwali'); v.capture.env(); },
      cam(u) { const a = lerp(0.5, 1.15, u), y = gy(temple[0], temple[1]); look([temple[0] + Math.cos(a) * 26, y + 12, temple[1] + Math.sin(a) * 26], [temple[0], y + 2.5, temple[1]]); } },
    { a: TL + 11, b: TL + 14.2, set() { v.festival.set('none'); v.setHour(17.5); warm('clear', 300); v.capture.env(); },
      cam(u) { const k = sm(u), a = lerp(-0.3, 0.1, k); look([town.x + Math.cos(a) * 1900, lerp(320, 380, k), town.z + Math.sin(a) * 1900 + 400], [town.x - 1600, 0, town.z - 1100]); } },
  ];
  let cur = -1;
  window.__DUR = TL + 14.2;
  window.__frame = (t) => {
    const i = shots.findIndex((s) => t >= s.a && t < s.b), s = shots[Math.max(0, i)];
    if (i !== cur) { cur = i; speed0(); s.set(); v.capture.step(1); }
    s.cam((t - s.a) / (s.b - s.a), t);
    v.capture.step(1000 / FPS);

    // ── motion graphics ──
    // act 1: clock + daylight bar
    const u = cl(t / TL), hr = dayHour(u), hh = Math.floor(hr), mm = Math.floor((hr % 1) * 60);
    E('clk').textContent = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    E('clkl').textContent = hr < 6.5 || hr > 22 ? 'night' : hr < 9 ? 'sunrise' : hr < 15.5 ? 'day' : hr < 18.3 ? 'golden hour' : 'evening';
    E('sunfill').style.width = `${u * 100}%`;
    const a1 = vis(t, 0.2, TL - 0.15, 0.4, 0.25); set('mgclock', a1, `translateY(${(1 - sm((t - 0.2) / 0.4)) * -20}px)`); set('sunbar', a1);
    // kinetic title: letters rise one by one, the accent line draws out, Devanagari follows
    const tIn = 0.5, tOut = 4.1;
    for (let k = 0; k < 6; k++) { const p = eo((t - tIn - k * 0.09) / 0.55), q = sm((tOut - t) / 0.35); E(`L${k}`).style.opacity = Math.min(p, q); E(`L${k}`).style.transform = `translateY(${(1 - p) * 70}px) scale(${1 + (1 - q) * 0.15})`; }
    E('title').style.opacity = 1; E('tline').style.transform = `scaleX(${eo((t - 1.1) / 0.7) * sm((tOut - t) / 0.35)})`;
    set('tdev', Math.min(sm((t - 1.4) / 0.4), sm((tOut - t) / 0.35)), `translateY(${(1 - eo((t - 1.4) / 0.5)) * 24}px)`);
    // counters
    for (let k = 0; k < 3; k++) { const a = 4.5 + k * 0.45, o = vis(t, a, TL - 0.2, 0.4, 0.3); set(`s${k}`, o, `translateY(${(1 - eo((t - a) / 0.5)) * 40}px)`); }
    E('n0').textContent = Math.round(16504 * eo((t - 4.5) / 1.6)).toLocaleString('en-IN'); E('n1').textContent = Math.round(322 * eo((t - 4.95) / 1.4));
    E('stats').style.opacity = 1;
    // act 2: story bars, chips, punch-in cuts
    const mt = t - TL, inM = mt >= 0 && mt < 11; set('bars', inM ? Math.min(sm(mt / 0.3), sm((11 - mt) / 0.3)) : 0);
    for (let k = 0; k < 5; k++) { E(`b${k}`).style.width = `${cl((mt - k * 2.2) / 2.2) * 100}%`; const a = TL + k * 2.2, o = vis(t, a + 0.12, a + 2.2 - 0.05, 0.3, 0.2); set(`k${k}`, o, `translateX(${(1 - eo((t - a - 0.12) / 0.45)) * -80}px)`); }
    const cut = shots.slice(1, 7).map((s) => s.a), sinceCut = Math.min(...cut.map((c) => (t >= c ? t - c : 99)));
    E('c').style.transform = `scale(${1 + 0.07 * (1 - eo(sinceCut / 0.5))})`;                                // punch-in on every cut
    set('flash2', inM || (t >= TL + 11 && t < TL + 11.4) ? Math.max(0, 0.55 * (1 - sinceCut / 0.12)) : 0);    // a quick white flash on the cut
    // act 3: end card
    const et = t - (TL + 11);
    for (let k = 0; k < 6; k++) { const p = eo((et - 0.15 - k * 0.07) / 0.5); E(`E${k}`).style.opacity = et > 0 ? p : 0; E(`E${k}`).style.transform = `translateY(${(1 - p) * 60}px)`; }
    E('end').style.opacity = 1; set('esub', et > 0 ? sm((et - 0.7) / 0.4) : 0); set('epill', et > 0 ? sm((et - 1.0) / 0.4) : 0, `scale(${et > 0 ? 0.9 + 0.1 * eo((et - 1.0) / 0.5) : 0.9})`); set('eby', et > 0 ? sm((et - 1.4) / 0.4) : 0);
    set('vig', t >= TL + 11 ? 1 : 0.6); E('vig').classList.toggle('endv', t >= TL + 11);
    return cur;
  };
  v.capture.pause();
  return 'trailer ready';
})();
