// Kinara UI controller: calm, mostly-hidden controls. People drawer, settings popover, weather/speed pickers, auto-hide, captions.
export function initUI({ $, wx, getWeather, setSpeed }) {
  const body = document.body; let life = null, immersive = false, idleT = null;
  const panels = { people: $('#people'), settings: $('#settings'), about: $('#about') }, btns = { people: $('#bpeople'), settings: $('#bsettings'), about: $('#babout') };
  const ICON = { clear: '☀', fair: '🌤', overcast: '☁', drizzle: '🌦', rain: '🌧', storm: '⛈', mist: '🌫' };

  function open(which) { for (const k in panels) { const on = k === which && panels[k].hidden; panels[k].hidden = !on; btns[k].classList.toggle('on', on); } if (which === 'people') refreshPeople(); wake(); }
  btns.people.onclick = () => open('people'); btns.settings.onclick = () => open('settings'); btns.about.onclick = () => open('about');
  addEventListener('keydown', (e) => { if (e.key === 'Escape') for (const k in panels) { panels[k].hidden = true; btns[k].classList.remove('on'); } });

  // ── people drawer ──
  function refreshPeople() {
    if (!life || panels.people.hidden) return; const list = life.people(), el = $('#plist'); el.innerHTML = '';
    for (const p of list) {
      const d = document.createElement('div'); d.className = 'pp'; d.innerHTML = `<i style="background:${p.color}"></i><div><b>${p.name}</b><span>${p.role} · ${p.indoors ? 'indoors — ' : ''}${p.act}</span></div>`;
      d.onclick = () => { life.select(p.a); life.setChase(true); wake(); }; el.appendChild(d);
    }
  }
  setInterval(refreshPeople, 1500);

  // ── settings ──
  $('#speedseg').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; [...$('#speedseg').children].forEach((x) => x.classList.toggle('on', x === b)); setSpeed(+b.dataset.s); };
  $('#wxseg').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; [...$('#wxseg').children].forEach((x) => x.classList.toggle('on', x === b)); getWeather()?.setMode(b.dataset.w); };
  setInterval(() => { $('#wxlabel').textContent = `${ICON[wx.state] || ''} ${wx.label}`; }, 800);

  // ── auto-hide: controls fade when you stop moving, return on any input ──
  function wake() { body.classList.remove('idle'); clearTimeout(idleT); idleT = setTimeout(() => { if (!Object.values(panels).some((p) => !p.hidden)) body.classList.add('idle'); }, immersive ? 3500 : 7000); }
  for (const ev of ['pointermove', 'pointerdown', 'wheel', 'keydown', 'touchstart']) addEventListener(ev, wake, { passive: true });
  wake();

  return {
    attachLife(l) { life = l; refreshPeople(); },
    setImmersive(on) { immersive = on; if (on) { for (const k in panels) { panels[k].hidden = true; btns[k].classList.remove('on'); } body.classList.add('idle'); } else wake(); },
    setCaption(t) { const c = $('#caption'); if (t) { c.textContent = t; c.classList.add('show'); } else c.classList.remove('show'); },
  };
}
