// Syntetisoidut äänet WebAudiolla (ei äänitiedostoja).
// Moottoriäänet: a/b = aaltomuodot, f0 + kierrokset · f1 = taajuus, r = toisen äänen suhde, cut = suodatin, v0/v1 = voimakkuus, am/dep = sykintä
const ENGINES = {
  std: { a: 'sawtooth', b: 'square', f0: 34, f1: 120, r: 0.5, cut: 700, v0: 0.035, v1: 0.05 },
  mopo: { a: 'square', b: 'sawtooth', f0: 95, f1: 290, r: 1.01, cut: 1900, v0: 0.02, v1: 0.03, am: 24, am2: 40, dep: 0.35 },
  sahko: { a: 'sine', b: 'triangle', f0: 170, f1: 900, r: 1.5, cut: 3000, v0: 0.012, v1: 0.035 },
  heppa: { a: 'sine', b: 'sine', f0: 40, f1: 10, r: 1, cut: 200, v0: 0, v1: 0, clop: true },
  kissa: { a: 'sawtooth', b: 'triangle', f0: 52, f1: 34, r: 0.5, cut: 480, v0: 0.09, v1: 0.05, am: 21, am2: 9, dep: 0.75 },
  v8: { a: 'sawtooth', b: 'square', f0: 27, f1: 78, r: 0.75, cut: 560, v0: 0.075, v1: 0.09, am: 9, am2: 26, dep: 0.55 },
  ufo: { a: 'sine', b: 'sine', f0: 240, f1: 520, r: 1.02, cut: 2600, v0: 0.03, v1: 0.03, vib: 45, am: 7, am2: 8, dep: 0.5 },
};
export class Sound {
  constructor() {
    this.ctx = null;
    this.opt = { sfx: true, sfxVol: 80, music: true, musicVol: 45 };
    this.muted = false;
  }
  // Asetukset: { sfx, sfxVol, music, musicVol }
  configure(opt) {
    this.opt = { ...this.opt, ...opt };
    this.muted = !this.opt.sfx || this.opt.sfxVol <= 0;
    if (!this.ctx) return;
    this.master.gain.value = this.muted ? 0 : 0.75 * (this.opt.sfxVol / 100);
    this.musicGain.gain.value = this.opt.music ? 0.35 * (this.opt.musicVol / 100) : 0;
    if (this.opt.music) this.startMusic(); else this.stopMusic();
  }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = (this.ctx = new AC());
    this.master = c.createGain();
    this.master.connect(c.destination);
    this.musicGain = c.createGain();
    this.musicGain.connect(c.destination);
    this.eng = c.createOscillator(); this.eng.type = 'sawtooth';
    this.eng2 = c.createOscillator(); this.eng2.type = 'square';
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 700; f.Q.value = 2;
    this.engGain = c.createGain(); this.engGain.gain.value = 0;
    this.eng.connect(f); this.eng2.connect(f); this.engF = f; this.engAm = c.createGain(); f.connect(this.engAm); this.engAm.connect(this.engGain); this.engGain.connect(this.master);
    this.lfo = c.createOscillator(); this.lfoG = c.createGain(); this.lfoG.gain.value = 0; this.lfo.connect(this.lfoG); this.lfoG.connect(this.engAm.gain); this.lfo.start(); // sykintä (V8, kissa, ufo)
    this.eng.start(); this.eng2.start();
    // turbo: korkea vihellys joka nousee kierrosten mukana
    this.tur = c.createOscillator(); this.tur.type = 'sine';
    this.turGain = c.createGain(); this.turGain.gain.value = 0;
    this.tur.connect(this.turGain); this.turGain.connect(this.master); this.tur.start();
    // luisu (3D-tila): jatkuva kohina, voimakkuus sivuluisun mukaan
    const n = c.sampleRate, nb = c.createBuffer(1, n, n), nd = nb.getChannelData(0);
    for (let i = 0; i < n; i++) nd[i] = Math.random() * 2 - 1;
    const sk = c.createBufferSource(); sk.buffer = nb; sk.loop = true;
    this.skF = c.createBiquadFilter(); this.skF.type = 'bandpass'; this.skF.Q.value = 1.2;
    this.skG = c.createGain(); this.skG.gain.value = 0;
    sk.connect(this.skF); this.skF.connect(this.skG); this.skG.connect(this.master); sk.start();
    this.configure({});
  }
  // ---------- taustamusiikki (syntetisoitu, iloinen kantrihenkinen lenkki) ----------
  startMusic() {
    if (!this.ctx || this.musicTimer) return;
    this.mStep = 0;
    this.mNext = this.ctx.currentTime + 0.15;
    this.musicTimer = setInterval(() => this.scheduleMusic(), 90);
  }
  stopMusic() { clearInterval(this.musicTimer); this.musicTimer = null; }
  note(midi, t, dur, type, vol, dest) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.value = 440 * Math.pow(2, (midi - 69) / 12);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.02);
  }
  scheduleMusic() {
    const c = this.ctx;
    if (c.state !== 'running') return;
    const eighth = 60 / 118 / 2;
    if (this.mNext < c.currentTime - 0.5) this.mNext = c.currentTime + 0.05;
    while (this.mNext < c.currentTime + 0.35) this.musicStep(this.mStep++, this.mNext), (this.mNext += eighth);
  }
  musicStep(i, t) {
    const out = this.musicGain;
    const bar = Math.floor(i / 8) % 8, pos = i % 8;
    // sointukierto G – D – Em – C, toisella kierroksella C – G – D – D
    const prog = [[55, 0], [50, 0], [52, 1], [48, 0], [48, 0], [55, 0], [50, 0], [50, 0]];
    const [root, minor] = prog[bar];
    const tri = [0, minor ? 3 : 4, 7];
    // basso: juuri ja kvintti vuorotellen
    if (pos === 0 || pos === 4) this.note(root - 12 + (pos === 4 ? 7 : 0), t, 0.32, 'triangle', 0.5, out);
    // komppi
    if (pos === 2 || pos === 6) for (const k of tri) this.note(root + k, t, 0.12, 'square', 0.035, out);
    // melodia (kaksi vuorottelevaa kuviota)
    const A = [2, -1, 1, 0, 2, -1, 1, 2], B = [0, 1, 2, -1, 2, 1, 0, -1];
    const pat = Math.floor(i / 32) % 2 ? B : A;
    const d = pat[pos];
    if (d >= 0 && !(bar % 4 === 3 && pos > 5)) this.note(root + 12 + tri[d] + (d === 2 && pos === 7 ? 2 : 0), t, 0.22, 'square', 0.05, out);
    // rummut: potku ja hi-hat
    if (pos % 4 === 0) {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.12);
      g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
      o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.16);
    }
    if (pos % 2 === 1) {
      if (!this.hatBuf) {
        const n = Math.floor(this.ctx.sampleRate * 0.04);
        this.hatBuf = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
        const dd = this.hatBuf.getChannelData(0);
        for (let k = 0; k < n; k++) dd[k] = (Math.random() * 2 - 1) * (1 - k / n);
      }
      const src = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
      f.type = 'highpass'; f.frequency.value = 7000; g.gain.value = 0.12;
      src.buffer = this.hatBuf; src.connect(f); f.connect(g); g.connect(out); src.start(t);
    }
  }
  turbo(rpm, gas) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tur.frequency.setTargetAtTime(1400 + rpm * 2600, t, 0.15);
    this.turGain.gain.setTargetAtTime(gas ? 0.012 * Math.min(1, rpm * rpm * 1.4) : 0, t, gas ? 0.25 : 0.05);
  }
  skid(v, tarmac) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.skF.frequency.setTargetAtTime(tarmac ? 1500 : 620, t, 0.05);
    this.skG.gain.setTargetAtTime(v * (tarmac ? 0.2 : 0.28), t, 0.06);
  }
  blowoff() {
    if (!this.ctx || this.muted) return;
    const c = this.ctx, n = Math.floor(c.sampleRate * 0.35);
    const b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 1.5);
    const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'bandpass'; f.frequency.setValueAtTime(3500, c.currentTime); f.frequency.linearRampToValueAtTime(1500, c.currentTime + 0.35); f.Q.value = 0.8;
    g.gain.value = 0.18;
    src.buffer = b; src.connect(f); f.connect(g); g.connect(this.master); src.start();
  }
  land(v) { this.blip(110, 0.18, 'sine', 0.35 * v, -70); this.noise(0.12, 0.25 * v); }
  bump(v) { this.blip(170, 0.14, 'square', 0.12 * v, -90); this.blip(620, 0.09, 'triangle', 0.1 * v, -260); this.noise(0.16, 0.45 * v); }
  chuff(v) {
    if (!this.ctx || this.muted) return;
    const c = this.ctx, n = Math.floor(c.sampleRate * 0.16);
    const b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 0.7; g.gain.value = 0.16 * v;
    src.buffer = b; src.connect(f); f.connect(g); g.connect(this.master); src.start();
  }
  whistle() {
    if (!this.ctx || this.muted) return;
    const c = this.ctx, t = c.currentTime;
    for (const fr of [523, 659, 784]) {
      const o = c.createOscillator(), g = c.createGain(), lfo = c.createOscillator(), lg = c.createGain();
      o.type = 'triangle'; o.frequency.value = fr;
      lfo.frequency.value = 6; lg.gain.value = 6; lfo.connect(lg); lg.connect(o.frequency);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.06, t + 0.05);
      g.gain.setValueAtTime(0.06, t + 0.55); g.gain.linearRampToValueAtTime(0, t + 0.9);
      o.connect(g); g.connect(this.master); o.start(t); lfo.start(t); o.stop(t + 0.95); lfo.stop(t + 0.95);
    }
  }
  engine(on, rpm, thr) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, E = ENGINES[this.engKind] || ENGINES.std, fr = E.f0 + rpm * E.f1 + (E.vib ? Math.sin(t * 11) * E.vib : 0);
    if (this.engSet !== E) { this.engSet = E; this.eng.type = E.a; this.eng2.type = E.b; this.engF.frequency.value = E.cut; }
    this.eng.frequency.setTargetAtTime(fr, t, 0.06);
    this.eng2.frequency.setTargetAtTime(fr * E.r, t, 0.06);
    this.lfo.frequency.setTargetAtTime(E.am ? E.am + rpm * (E.am2 || 0) : 1, t, 0.06); this.lfoG.gain.setTargetAtTime(E.dep || 0, t, 0.05);
    this.engGain.gain.setTargetAtTime(on ? E.v0 + E.v1 * thr : 0, t, 0.12);
    if (E.clop && on && rpm > 0.04 && t > (this.clopT || 0)) { // kavioiden kopse
      this.clopT = t + 0.42 / (0.8 + rpm * 2.6); this.clopN = ((this.clopN || 0) + 1) % 4;
      this.blip(this.clopN & 1 ? 760 : 610, 0.06, 'triangle', 0.3, -330); this.blip(1500, 0.02, 'square', 0.05, -700);
    }
    if (!on && this.turGain) { this.turGain.gain.setTargetAtTime(0, t, 0.05); this.skG.gain.setTargetAtTime(0, t, 0.05); }
  }
  // Näyte autotallissa: moottori kiihtyy pari sekuntia
  demo(kind) {
    this.init(); if (!this.ctx) return;
    const back = this.engKind, t0 = performance.now(); clearInterval(this.demoT); this.engKind = kind;
    this.demoT = setInterval(() => { const q = (performance.now() - t0) / 2200; if (q >= 1) { clearInterval(this.demoT); this.engine(false, 0, 0); this.engKind = back; } else this.engine(true, Math.sin(q * Math.PI) * 0.9, 1); }, 50);
  }
  // Tuuttaukset; vol = voimakkuus etäisyyden mukaan (0…1)
  horn(id, vol = 1) {
    const b = (f, d, ty, v, s, dl) => this.blip(f, d, ty, v * vol, s, dl);
    switch (id) {
      case 'ankka': for (const d of [0, 0.2]) { b(620, 0.15, 'sawtooth', 0.16, -260, d); b(930, 0.12, 'square', 0.06, -380, d); } break;
      case 'lehma': b(150, 0.45, 'sawtooth', 0.22, 60, 0); b(208, 0.8, 'sawtooth', 0.24, -85, 0.38); b(105, 1.1, 'triangle', 0.2, -20, 0.05); break;
      case 'laiva': for (const f of [92, 116, 139]) b(f, 1.7, 'sawtooth', 0.14, -3, 0); break;
      case 'robotti': [880, 440, 1170, 660, 990, 330].forEach((f, i) => b(f, 0.09, 'square', 0.1, 0, i * 0.09)); break;
      case 'sireeni': for (let i = 0; i < 3; i++) { b(620, 0.26, 'triangle', 0.24, 330, i * 0.5); b(950, 0.26, 'triangle', 0.24, -330, i * 0.5 + 0.25); } break;
      case 'fanfaari': [[523, 0], [523, 0.13], [659, 0.26], [784, 0.4], [659, 0.6], [1047, 0.74]].forEach(([f, d], i) => { b(f, i === 5 ? 0.6 : 0.17, 'sawtooth', 0.12, 0, d); b(f * 1.5, i === 5 ? 0.6 : 0.17, 'square', 0.04, 0, d); }); break;
      default: b(392, 0.38, 'square', 0.12, 0, 0); b(494, 0.38, 'sawtooth', 0.1, 0, 0);
    }
  }
  blip(freq, dur = 0.08, type = 'sine', vol = 0.2, slide = 0, delay = 0) {
    if (!this.ctx || this.muted) return;
    const c = this.ctx, t = c.currentTime + delay;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.linearRampToValueAtTime(freq + slide, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.02);
  }
  noise(dur = 0.4, vol = 0.3) {
    if (!this.ctx || this.muted) return;
    const c = this.ctx, n = Math.floor(c.sampleRate * dur);
    const b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2;
    const s = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = 900;
    s.buffer = b; g.gain.value = vol; s.connect(f); f.connect(g); g.connect(this.master); s.start();
  }
  coin() { this.blip(1300, 0.07, 'square', 0.05, 500); }
  fuel() { this.blip(500, 0.12, 'triangle', 0.2, 200); this.blip(800, 0.15, 'triangle', 0.2, 300, 0.1); }
  hit(kind, skin) {
    this.noise(kind === 'soft' ? 0.3 : 0.18, 0.5);
    if (kind === 'roller') { this.blip(90, 0.25, 'sine', 0.4, -45); return; }
    if (kind === 'soft') { this.blip(240, 0.12, 'square', 0.08, -140); return; }
    const V = { lehma: [150, 0.7, -35], vuohi: [420, 0.45, -60], tiikeri: [110, 0.6, 40], pingviini: [700, 0.2, -250], robotti: [1200, 0.25, 500], nallekarkki: [300, 0.3, 400] }[skin] || [190, 0.5, 60];
    this.blip(V[0], V[1], skin === 'robotti' ? 'square' : 'sawtooth', 0.17, V[2], 0.05);
  }
  crack() { this.blip(1700, 0.05, 'square', 0.07, -1200); this.blip(900, 0.09, 'sawtooth', 0.07, -700, 0.06); this.noise(0.12, 0.35); }
  splash() { this.noise(0.9, 0.6); this.blip(420, 0.35, 'sine', 0.14, -330); }
  thunder() { this.noise(1.8, 0.55); this.blip(70, 1.1, 'sawtooth', 0.09, -35); }
  crash() { this.noise(0.5, 0.5); }
  beep(hi) { this.blip(hi ? 880 : 440, hi ? 0.4 : 0.15, 'square', 0.1); }
  flip(n) { for (let i = 0; i < Math.min(n, 5); i++) this.blip(600 + i * 150, 0.14, 'triangle', 0.18, 300, i * 0.08); }

}
