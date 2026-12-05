// Kinara soundscape — no audio files, everything is synthesised. Must be started from a user gesture.
//  • ambience : surf, rain, thunder, bells, horns
//  • music    : slow generative raga-flavoured plucks over a tanpura-like drone, shifting with the hour and the weather
//  • chatter  : soft babble of voices around the person you follow and in crowds (syllables, not words)
export class Sound {
  constructor() { this.ctx = null; this.on = false; this.musicOn = false; this.mood = { hour: 12, rain: 0 }; this.chLevel = 0; this.chTalk = false; this.nextPluck = 0; this.nextPad = 0; this.nextPhrase = 0; this.root = 146.83; }
  #ensure() { if (!this.ctx) this.#init(); this.ctx.resume(); }
  toggle() { this.#ensure(); this.on = !this.on; this.master.gain.setTargetAtTime(this.on ? 0.55 : 0, this.ctx.currentTime, 0.3); return this.on; }
  music(on = !this.musicOn) { this.#ensure(); this.musicOn = on; this.mgain.gain.setTargetAtTime(on ? 0.9 : 0, this.ctx.currentTime, 1.2); if (on) this.nextPluck = this.ctx.currentTime + 1.5; return on; }
  setMood(hour, rain) { this.mood.hour = hour; this.mood.rain = rain; }
  #init() {
    const ctx = (this.ctx = new (window.AudioContext || window.webkitAudioContext)());
    this.master = ctx.createGain(); this.master.gain.value = 0; this.master.connect(ctx.destination);
    // surf: looping noise -> lowpass, slow LFO on gain
    const buf = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
    const d = buf.getChannelData(0); let last = 0;
    for (let i = 0; i < d.length; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.5; }
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700;
    const g = ctx.createGain(); g.gain.value = 0.5;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.11;
    const lg = ctx.createGain(); lg.gain.value = 0.3;
    lfo.connect(lg); lg.connect(g.gain);
    src.connect(lp); lp.connect(g); g.connect(this.master);
    src.start(); lfo.start();
    // white noise bed shared by rain / thunder / murmur / train rumble
    const wb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), wd = wb.getChannelData(0);
    for (let i = 0; i < wd.length; i++) wd[i] = Math.random() * 2 - 1;
    this.noise = wb;
    const rs = ctx.createBufferSource(); rs.buffer = wb; rs.loop = true;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1200;
    this.rainGain = ctx.createGain(); this.rainGain.gain.value = 0; rs.connect(hp); hp.connect(this.rainGain); this.rainGain.connect(this.master); rs.start();
    // crowd murmur bed (band-passed noise, gently wobbling)
    const ms = ctx.createBufferSource(); ms.buffer = wb; ms.loop = true; ms.playbackRate.value = 0.7;
    const mb = ctx.createBiquadFilter(); mb.type = 'bandpass'; mb.frequency.value = 650; mb.Q.value = 0.7;
    this.murmur = ctx.createGain(); this.murmur.gain.value = 0; const ml = ctx.createOscillator(), mlg = ctx.createGain(); ml.frequency.value = 3.1; mlg.gain.value = 0.02; ml.connect(mlg); mlg.connect(this.murmur.gain);
    ms.connect(mb); mb.connect(this.murmur); this.murmur.connect(this.master); ms.start(); ml.start();
    // train rumble
    const ts = ctx.createBufferSource(); ts.buffer = wb; ts.loop = true; ts.playbackRate.value = 0.4; const tl = ctx.createBiquadFilter(); tl.type = 'lowpass'; tl.frequency.value = 160;
    this.trainGain = ctx.createGain(); this.trainGain.gain.value = 0; ts.connect(tl); tl.connect(this.trainGain); this.trainGain.connect(this.master); ts.start();
    // music bus: dry + a long soft reverb, with its own volume
    this.mgain = ctx.createGain(); this.mgain.gain.value = 0; this.mgain.connect(ctx.destination);
    const len = ctx.sampleRate * 3.2, ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const ch = ir.getChannelData(c); for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
    this.verb = ctx.createConvolver(); this.verb.buffer = ir; const vg = ctx.createGain(); vg.gain.value = 0.55; this.verb.connect(vg); vg.connect(this.mgain);
    this.dry = ctx.createGain(); this.dry.gain.value = 0.7; this.dry.connect(this.mgain);
    this.send = ctx.createGain(); this.send.connect(this.verb);
    // tanpura-ish drone: root + fifth + octave, slow beating
    this.drone = ctx.createGain(); this.drone.gain.value = 0.05; this.drone.connect(this.dry); this.drone.connect(this.send);
    this.droneOsc = [[1, 0], [1.5, 3], [2, -2], [0.5, 1]].map(([r, det]) => { const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = this.root * r; o.detune.value = det; const og = ctx.createGain(); og.gain.value = r === 0.5 ? 0.9 : 0.5; o.connect(og); og.connect(this.drone); o.start(); return o; });
    const dl = ctx.createOscillator(), dlg = ctx.createGain(); dl.frequency.value = 0.07; dlg.gain.value = 0.02; dl.connect(dlg); dlg.connect(this.drone.gain); dl.start();
    this._timer = setInterval(() => this.#tick(), 200);
  }
  // scale degrees: Bhoopali by day, Malkauns after dark, a touch of komal when it rains
  #scale() { const h = this.mood.hour, night = h >= 19.5 || h < 5; return night ? [1, 6 / 5, 4 / 3, 8 / 5, 9 / 5] : [1, 9 / 8, 5 / 4, 3 / 2, 5 / 3]; }
  #pluck(freq, t, vol = 0.12, dur = 3.4) {
    const c = this.ctx; for (const [m, v, ty] of [[1, 1, 'sine'], [2, 0.28, 'sine'], [3.01, 0.08, 'triangle']]) {
      const o = c.createOscillator(), g = c.createGain(); o.type = ty; o.frequency.value = freq * m; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol * v, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur / m);
      o.connect(g); g.connect(this.dry); g.connect(this.send); o.start(t); o.stop(t + dur + 0.1);
    }
  }
  #pad(t) {
    const c = this.ctx, sc = this.#scale(), deg = [0, 2, 3].map((i) => sc[i]); const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05, t + 4.5); g.gain.linearRampToValueAtTime(0, t + 11); g.connect(this.dry); g.connect(this.send);
    for (const r of deg) { const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = this.root * 2 * r; o.detune.value = (Math.random() - 0.5) * 6; o.connect(g); o.start(t); o.stop(t + 11.2); }
  }
  #tick() {
    const c = this.ctx; if (!c) return; const now = c.currentTime, rain = this.mood.rain;
    if (this.musicOn) {
      const sc = this.#scale();
      if (now > this.nextPluck - 0.4) { // a slow stepwise melody that wanders
        this.step = Math.max(0, Math.min(sc.length * 2 - 1, (this.step ?? 4) + Math.round((Math.random() - 0.5) * 3)));
        const deg = this.step % sc.length, oct = this.step >= sc.length ? 4 : 2; this.#pluck(this.root * oct * sc[deg], Math.max(now, this.nextPluck), 0.11 * (1 - rain * 0.3), 3.6);
        this.nextPluck = Math.max(now, this.nextPluck) + (Math.random() < 0.2 ? 0.7 + Math.random() * 0.5 : 2.4 + Math.random() * 3.4) * (1 + rain * 0.4);
      }
      if (now > this.nextPad) { this.#pad(now + 0.1); this.nextPad = now + 14 + Math.random() * 6; }
    }
    // murmur follows the crowd level; syllables when a voice is actually "speaking"
    const lv = this.chLevel; this.murmur.gain.setTargetAtTime(lv * 0.045, now, 0.5);
    if (this.on && lv > 0.08 && now > this.nextPhrase) { this.#phrase(lv); this.nextPhrase = now + (this.chTalk ? 1.1 : 2.2) + Math.random() * (this.chTalk ? 2.2 : 4.5); }
  }
  /** crowd level 0..1 (call a few times a second); talking=true means the followed person is standing and chatting */
  chatter(level, talking = false) { this.chLevel = level; this.chTalk = talking; }
  #phrase(level) {
    const c = this.ctx, V = [[800, 1200], [500, 1900], [300, 2300], [500, 900], [320, 800]], female = Math.random() < 0.5, f0 = female ? 190 + Math.random() * 60 : 100 + Math.random() * 30;
    const pan = c.createStereoPanner(); pan.pan.value = Math.random() * 1.2 - 0.6; pan.connect(this.master);
    let t = c.currentTime + 0.05; const n = 2 + Math.floor(Math.random() * 5);
    for (let i = 0; i < n; i++) {
      const [a, b] = V[Math.floor(Math.random() * V.length)], d = 0.07 + Math.random() * 0.1, o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f0 * (1 + (Math.random() - 0.5) * 0.25), t); o.frequency.linearRampToValueAtTime(f0 * (0.9 + Math.random() * 0.2), t + d);
      const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05 * level, t + 0.02); g.gain.linearRampToValueAtTime(0, t + d);
      const f1 = c.createBiquadFilter(), f2 = c.createBiquadFilter(); f1.type = f2.type = 'bandpass'; f1.frequency.value = a; f2.frequency.value = b; f1.Q.value = f2.Q.value = 5; const m = c.createGain(); m.gain.value = 1;
      o.connect(f1); o.connect(f2); f1.connect(g); f2.connect(g); g.connect(pan); o.start(t); o.stop(t + d + 0.02); t += d + 0.03 + Math.random() * 0.06;
    }
  }
  /** a short melodic sting used when someone shares a secret */
  motif(i = 0) {
    if (!this.ctx) return; this.#ensure(); const sc = this.#scale(), seq = [[0, 2, 3, 4], [4, 3, 2, 0], [0, 1, 3, 2], [2, 4, 3, 1]][i % 4], t0 = this.ctx.currentTime + 0.05;
    const keepOn = this.musicOn; if (!keepOn) this.mgain.gain.setTargetAtTime(0.8, this.ctx.currentTime, 0.1);
    seq.forEach((k, j) => this.#pluck(this.root * 4 * sc[k], t0 + j * 0.42, 0.14, 3.2)); if (!keepOn) this.mgain.gain.setTargetAtTime(0, t0 + 6, 0.8);
  }
  /** weather rain level 0..1 (call every frame; cheap) */
  rain(level) { if (this.rainGain) this.rainGain.gain.setTargetAtTime(level * 0.22, this.ctx.currentTime, 0.6); }
  /** distance-based train rumble, 0..1 */
  trainRumble(level) { if (this.trainGain) this.trainGain.gain.setTargetAtTime(level * 0.3, this.ctx.currentTime, 0.4); }
  thunder() {
    if (!this.ctx || !this.on) return; const c = this.ctx, t = c.currentTime, s = c.createBufferSource(); s.buffer = this.noise;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(260, t); lp.frequency.exponentialRampToValueAtTime(70, t + 3);
    const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.9, t + 0.15); g.gain.exponentialRampToValueAtTime(0.001, t + 3.4);
    s.connect(lp); lp.connect(g); g.connect(this.master); s.start(t); s.stop(t + 3.5);
  }
  #tone(freqs, dur, type = 'sine', vol = 0.2) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (const f of freqs) {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = type; o.frequency.value = f;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol / freqs.length, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(this.ctx.destination); o.start(t); o.stop(t + dur + 0.05);
    }
  }
  bell(vol = 0.5) { if (!this.on && !this.musicOn) return; this.#tone([523, 1318, 1760, 2349], 3.2, 'sine', vol); }
  /** level-crossing warning: two alternating high dings, volume 0..1 */
  crossing(level = 1) { if (!this.on) return; this.#tone([1480], 0.22, 'sine', 0.22 * level); setTimeout(() => this.#tone([1250], 0.22, 'sine', 0.2 * level), 280); }
  horn() { this.#tone([98, 123, 147], 1.8, 'sawtooth', 0.25); }
  trainHorn() { this.#tone([311, 392], 1.4, 'sawtooth', 0.18); }
  woof() { this.#tone([220, 330], 0.18, 'square', 0.15); setTimeout(() => this.#tone([200, 300], 0.2, 'square', 0.15), 220); }
  chirp() { this.#tone([1800, 2400], 0.12, 'sine', 0.1); }
}
