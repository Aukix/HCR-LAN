// 3D-näkymä: seurantakamera (tai ohjaamo), rata paloina, ajoneuvot, esineet, valot ja hiukkaset.
import { Engine, Geo, rgb, tint, mix, chain, mul, T4, S4, yaw, pitch, roll, perspective, EMIT } from './gl3.js';
import { dims, vehicleGeo, tearRoof, exposedDriver, wheelGeo, wagonGeo, barsGeo, wheelSteerGeo, coinGeo, fuelGeo, itemBoxGeo, oilGeo, holeGeo } from './models3d.js';
import { ChunkBuilder, S3, CH } from './chunk3d.js';
import { hash32, smooth01, clamp } from './world.js';
import { VEHICLES, WEATHER, BROKEN } from '../shared/data.js';
import { drops3 } from './weather.js';
import { repaint, hatGeo } from './paint3d.js';
import { hazardGeo } from './hazards3d.js';
import { lookKey } from '../shared/tune.js';

const SUN = (() => { const v = [-0.52, 0.72, -0.46], l = Math.hypot(...v); return v.map(q => q / l); })();
const TAU = Math.PI * 2, PP = {}; // PP: P():n työtila
// Laatutasot: q = tarkkuuskerroin, view = näkyvyys (m)
const LEVELS = [{ q: 1, view: 250 }, { q: 0.84, view: 220 }, { q: 0.7, view: 185 }, { q: 0.58, view: 150 }];
const lerp = (a, b, t) => a + (b - a) * t;
const norm = v => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export class View3D {
  constructor(canvas, opt = {}) {
    this.opt = opt; // { aa: reunanpehmennys, mobile }
    this.c = canvas; this.ok = false; this.low = false; this.mode = 'chase'; this.q = 1;
    this.particles = []; this.emitZ = 0; this.shake = 0; this.blend = 0;
    this.cam = { x: 0, y: 0, z: 0, ly: 0, lz: 0, snap: true };
    this.lv = { n: 0, t: 0, c: 0, before: 0, floor: 0, good: false, slow: false, lock: false, tried: -1 };
    try { this.lv.n = clamp(Number(localStorage.getItem('mm_q3')) | 0, 0, LEVELS.length - 1); } catch {}
    this.q = LEVELS[this.lv.n].q; this.pending = new Set(); this.ready = [];
    try { this.init(); this.ok = true; } catch (e) { console.warn('3D ei käytettävissä:', e.message); return; }
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; this.lostAt = performance.now(); });
    canvas.addEventListener('webglcontextrestored', () => { try { this.init(); this.lost = false; } catch (e) { console.error(e); } });
    this.startWorker();
    this.resize();
    addEventListener('resize', () => this.resize());
  }
  init() {
    this.E = new Engine(this.c, this.opt);
    this.chunks = new Map(); this.T = null; this.cars = new Map(); this.sky = null;
    const E = this.E, g = new Geo();
    for (let i = 0; i < 16; i++) { // pehmeä varjoläiskä
      const a = (i / 16) * Math.PI * 2, b = ((i + 1) / 16) * Math.PI * 2;
      g.v.push(0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, Math.cos(a), 0, Math.sin(a), 0, 1, 0, 0, 0, 0, 0, 0, Math.cos(b), 0, Math.sin(b), 0, 1, 0, 0, 0, 0, 0, 0);
    }
    this.mShadow = E.mesh(g);
    this.mCoin = {}; for (const v of [5, 10, 20, 40]) this.mCoin[v] = E.mesh(coinGeo(v));
    this.mFuel = E.mesh(fuelGeo()); this.mBox = E.mesh(itemBoxGeo()); this.mOil = E.mesh(oilGeo()); this.mHole = E.mesh(holeGeo());
    const sn = new Geo(); sn.sph(0, 0, 0, 0.5, '#ffffff', { seg: 8, jit: 0.12, seed: 2 }); this.mBall = E.mesh(sn);
    const bu = new Geo(); bu.sph(0, 0, 0, 1, '#8fe3ff', { seg: 14, mt: EMIT }); this.mBubble = E.mesh(bu);
    const b = new Geo(), c = rgb('#ff5a4a');
    for (const [x, z] of [[0.45, 0], [0, 0.45], [0.32, 0.32], [0.32, -0.32]]) for (const [p, q, r] of [[0, 0, 1], [0, 1, 1]]) {
      const V = [[-x, 0, -z, 0.42], [x, 0, z, 0.42], [x, 9, z, 0], [-x, 9, -z, 0]];
      for (const i of q ? [0, 2, 3] : [0, 1, 2]) b.v.push(V[i][0], V[i][1], V[i][2], 0, 1, 0, EMIT, ...c, V[i][3]);
    }
    this.mBeam = E.mesh(b);
    const m = new Geo(); m.sph(0, 0, 0, 0.7, '#4a3530', { seg: 8, jit: 0.4, seed: 3 }); this.mMeteor = E.mesh(m);
    const h = new Geo(); h.sph(0, 0, 0, 0.74, '#ff8a30', { seg: 8, jit: 0.3, seed: 5, mt: EMIT }); this.mHot = E.mesh(h);
    const s1 = new Geo(); s1.cyl('y', 0, 0, 0, 0.045, 1, '#8b929a', 6); s1.cyl('y', 0, 0.35, 0, 0.085, 0.5, '#ffc107', 7); this.mStrut = E.mesh(s1);
    const ax = new Geo(); ax.cyl('z', 0, 0, -1, 0.05, 2, '#4a4f55', 6); this.mAxle = E.mesh(ax);
    this.mBars = E.mesh(barsGeo()); this.mSteer = E.mesh(wheelSteerGeo());
  }
  setLow(v) { if (this.low !== v) { this.low = v; if (this.ok) { this.clear(); this.resize(); } } }
  resize() {
    this.W = innerWidth; this.H = innerHeight;
    const dpr = this.low ? 0.85 : Math.min(window.devicePixelRatio || 1, this.touch ? 1.6 : 1.75) * this.q;
    this.c.width = Math.max(1, Math.round(this.W * dpr)); this.c.height = Math.max(1, Math.round(this.H * dpr));
    this.c.style.width = this.W + 'px'; this.c.style.height = this.H + 'px';
  }
  clear() { for (const c of this.chunks.values()) this.freeChunk(c); this.chunks.clear(); this.T = null; }
  // Osallistujien mallit valmiiksi lähtölaskennan aikana
  prepare(list) { if (this.ok && !this.lost) for (const p of list) this.carMesh(p.vid, p.col, p.look, p.torn); }
  toggle() { this.mode = this.mode === 'chase' ? 'fp' : 'chase'; return this.mode; }
  cut() { this.cam.snap = true; this.particles = []; this.shake = 0; } // kamera suoraan paikalleen (uusi kierros)
  bump(v) { this.shake = Math.min(1, Math.max(this.shake, v)); }
  emit(x, y, vx, vy, col, size = 0.12, life = 0.6, z = this.emitZ + (Math.random() - 0.5) * 1.1) {
    if (this.low && Math.random() < 0.5) return;
    if (this.particles.length > 260) this.particles.shift();
    this.particles.push({ x, y, z, vx, vy, vz: (Math.random() - 0.5) * 1.2, col: rgb(col.length === 4 ? '#' + [...col.slice(1)].map(q => q + q).join('') : col), size: size * 1.3, life, max: life });
  }

  // ---------- rata ----------
  P(x, z) { const p = this.T.pose(x, PP), s = Math.sin(p.th), c = Math.cos(p.th); return [p.x - s * z, p.z + c * z, p.th]; }
  setTrack(world) {
    if (this.T === world.T) return;
    const st = world.stage;
    this.clear();
    this.T = world.T; this.S = S3[world.T.stageId] || S3.niitty;
    this.finishAt = world.mode === 'race' ? world.raceLen : 0;
    this.B = new ChunkBuilder(this.T, this.low, this.finishAt);
    this.gen = (this.gen || 0) + 1; this.pending.clear(); this.ready = [];
    this.worker?.postMessage({ init: 1, gen: this.gen, stageId: this.T.stageId, seed: this.T.seed, low: this.low, finishAt: this.finishAt });
    this.night = !!st.night;
    const C = st.colors;
    this.fog = st.ceiling ? rgb('#120b06') : st.stars && !st.night ? mix(C.sky[1], '#000000', 0.3) : rgb(C.sky[1]);
    this.buildSky(st);
    // varjostimet valmiiksi, ettei ensimmäinen käyttö nykäise
    for (const [n, k] of [['gnd', this.S.kind || 0], ['obj'], ['flu'], ['sky'], ['cld'], ['prt']]) this.E.prog(n, this.night && 'gnd obj flu'.includes(n), k);
    this.mHaz = {};
    for (const [, , , skin] of st.later || []) if (skin) this.mHaz[skin] = (this.hazPool ||= {})[skin] ||= this.E.mesh(hazardGeo(skin));
    const l = this.lv;
    if (l.good && !l.slow && l.n > l.floor) this.setLevel(l.n - 1); // edellinen kierros sujui: kokeillaan tarkempaa
    l.lock = l.good = l.slow = false; l.t = l.c = l.before = 0;
    this.cut();
  }
  startWorker() {
    try {
      const w = (this.worker = new Worker(new URL('./chunkworker.js', import.meta.url), { type: 'module' }));
      w.onmessage = ({ data: m }) => {
        if (m.gen !== this.gen) return;
        if (m.error) { console.error('Radan pala', m.k, m.error); this.pending.delete(m.k); this.chunks.set(m.k, { k: m.k, lights: [] }); } else this.ready.push(m.c);
      };
      w.onerror = e => { console.warn('Taustasäie ei käytössä', e.message || ''); this.worker = null; this.pending.clear(); }; // vanha selain → rakennetaan pääsäikeessä
    } catch { this.worker = null; }
  }
  upload(c) {
    const E = this.E;
    this.pending.delete(c.k);
    if (this.chunks.has(c.k)) this.freeChunk(this.chunks.get(c.k));
    this.chunks.set(c.k, { k: c.k, org: c.org, lights: c.lights, g: E.ground(c.ground, c.idx, c.near), o: c.solid && E.mesh(c.solid), f: c.fluid && E.mesh(c.fluid) });
  }
  freeChunk(c) { this.E.free(c.g); this.E.free(c.o); this.E.free(c.f); }
  stream(cx, view) { // pyydä puuttuvat palat lähimmästä alkaen, hävitä ohitetut
    const a = Math.max(-1, Math.floor((cx - 26) / CH)), b = Math.floor((cx + view + 30) / CH);
    for (const [k, c] of this.chunks) if (k < a - 1 || k > b + 3) { this.freeChunk(c); this.chunks.delete(k); }
    for (let n = this.chunks.size < 4 ? 6 : 1; n > 0 && this.ready.length; n--) this.upload(this.ready.shift()); // enintään yksi siirto / kehys
    for (let k = a, n = this.chunks.size < 3 ? 99 : 1; k <= b; k++) {
      if (this.chunks.has(k) || this.pending.has(k)) continue;
      if (this.worker) { this.pending.add(k); this.worker.postMessage({ gen: this.gen, k }); } else if (n-- > 0) this.upload(this.B.buildChunk(k)); else break;
    }
  }
  // Taivas: kupu, tähdet/aurinko, pilvikupu ja kaksi vuorijonoa geometriana kameran ympärillä
  buildSky(st) {
    const E = this.E, C = st.colors, S0 = rgb(C.sky[0]), S1 = this.fog, sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    for (const m of this.sky || []) E.free(m);
    this.sky = null;
    if (st.ceiling) return; // kaivoksessa ei taivasta
    const D = (el, az) => [Math.cos(el) * Math.cos(az) * 50, Math.sin(el) * 50, Math.cos(el) * Math.sin(az) * 50];
    const put = (g, p, c, al = 1) => g.v.push(p[0], p[1], p[2], 0, 1, 0, 0, c[0], c[1], c[2], al);
    const quad = (g, a, b, c, d, ca, cb, al = 1, bl = al) => { put(g, a, ca, al); put(g, b, ca, al); put(g, c, cb, bl); put(g, a, ca, al); put(g, c, cb, bl); put(g, d, cb, bl); };
    const far = mix(C.far, S1, 0.4), mid = mix(C.mid, S1, 0.4), low = mix(tint(st.coaster ? '#74bd5b' : this.S.top, -0.15).map(q => q * (st.night ? 0.12 : 1)), S1, 0.45);
    const col = el => (el < 0 ? mix(mid, low, sm(0, 0.5, -el)) : mix(S1, S0, sm(0.02, 0.75, el)));
    const dome = new Geo(), els = [-1.57, -0.6, -0.4, -0.25, -0.12, -0.0001, 0.02, 0.1, 0.2, 0.3, 0.42, 0.56, 0.75, 1.57];
    for (let i = 0; i + 1 < els.length; i++) for (let j = 0; j < 20; j++) { const a = (j / 20) * TAU, b = ((j + 1) / 20) * TAU; quad(dome, D(els[i], a), D(els[i], b), D(els[i + 1], b), D(els[i + 1], a), col(els[i]), col(els[i + 1])); }
    const glow = new Geo();
    if (st.stars) for (let i = 0; i < 260; i++) {
      const az = hash32(i, 5) * TAU, el = Math.asin(hash32(i, 6) * 0.98 + 0.02), r = 0.0013 + hash32(i, 7) * 0.0016, w = r / Math.max(0.2, Math.cos(el)), al = 0.35 + 0.65 * hash32(i, 8);
      quad(glow, D(el - r, az - w), D(el - r, az + w), D(el + r, az + w), D(el + r, az - w), [1, 1, 1], [1, 1, 1], al);
    }
    const earth = st.stars && !st.moon, R = st.stars ? 0.075 : st.sun ? 0.05 : 0;
    if (R) {
      const c = earth ? rgb('#4b8fe8') : st.moon ? rgb('#d8d6c4') : [1, 0.96, 0.8], d = norm(earth ? [0.86, 0.36, 0.35] : st.moon ? [0.86, 0.34, 0.3] : [0.8, 0.42, -0.42]), u = norm(cross(d, [0, 1, 0])), w = cross(u, d);
      const at = (t, r) => [0, 1, 2].map(i => 50 * (d[i] + (u[i] * Math.cos(t) + w[i] * Math.sin(t)) * Math.tan(r)));
      for (let j = 0; j < 28; j++) { const a = (j / 28) * TAU, b = ((j + 1) / 28) * TAU; quad(glow, at(a, R), at(b, R), at(b, R * 3.4), at(a, R * 3.4), c, c, 0.35, 0); quad(glow, at(a, 0), at(b, 0), at(b, R), at(a, R), c, c); }
    }
    const cloud = new Geo();
    if (!st.stars && !st.night && (!st.pits || st.pits.kind)) { const e = [0.03, 0.12, 0.3, 0.6, 1.57]; for (let i = 0; i < 4; i++) for (let j = 0; j < 20; j++) { const a = (j / 20) * TAU, b = ((j + 1) / 20) * TAU; quad(cloud, D(e[i], a), D(e[i], b), D(e[i + 1], b), D(e[i + 1], a), S1, S1); } }
    const hills = new Geo(), N = 200, h1 = a => 0.105 + 0.045 * (Math.sin(a * 6 + 3) + 0.5 * Math.sin(a * 17 + 6) + 0.25 * Math.sin(a * 41)), h2 = a => 0.04 + 0.03 * (Math.sin(a * 9 + 7) + 0.5 * Math.sin(a * 23 + 1) + 0.25 * Math.sin(a * 53));
    for (const [h, c] of [[h1, far], [h2, mid]]) for (let j = 0; j < N; j++) { const a = (j / N) * TAU, b = ((j + 1) / N) * TAU; quad(hills, D(-0.002, a), D(-0.002, b), D(Math.max(0, h(b)), b), D(Math.max(0, h(a)), a), c, c); }
    this.sky = [dome, glow, cloud, hills].map(g => (g.empty ? null : E.mesh(g)));
  }
  drawSky() {
    if (!this.sky) return;
    const { E } = this, gl = E.gl, [dome, glow, cloud, hills] = this.sky, prog = n => { const u = E.use(E.prog(n)); gl.uniformMatrix4fv(u.uVP, false, this.VP); if (u.uHaze) gl.uniform4fv(u.uHaze, this.L.haze); return u; }, clear = this.L.haze[3] < 0.5;
    gl.depthMask(false);
    prog('sky'); E.draw(dome);
    gl.enable(gl.BLEND);
    E.draw(glow);
    if (cloud && clear && this.lv.n < 3 && !this.low) { const u = prog('cld'); gl.uniform1f(u.uT, this.time % 1000); E.draw(cloud); prog('sky'); }
    gl.disable(gl.BLEND);
    E.draw(hills);
    gl.depthMask(true);
  }

  // ---------- laadun säätö ----------
  // Mitataan todellista ruudunpäivitystä. Jos alle ~52 k/s, lasketaan tarkkuutta ja näkyvyyttä askel kerrallaan;
  // jos siitä ei ole apua (virransäästö, hidas suoritin), palataan takaisin eikä yritetä enää tällä kierroksella.
  setLevel(n) { const l = this.lv; l.n = n; try { localStorage.setItem('mm_q3', n); } catch {} this.q = LEVELS[n].q; this.resize(); }
  tick(ms) {
    const l = this.lv;
    if (ms > 250 || l.lock || this.low) { l.t = l.c = 0; return; }
    l.t += ms;
    if (++l.c < 50) return;
    const avg = l.t / l.c; l.t = l.c = 0;
    if (l.before) { const gain = l.before / avg; l.before = 0; if (gain < 1.06 && avg > 19.2) { this.setLevel(l.n - 1); l.lock = true; return; } }
    if (avg <= 19.2) { l.good = true; return; }
    l.slow = true;
    if (l.n < LEVELS.length - 1) { l.before = avg; l.floor = Math.max(l.floor, l.tried === l.n + 1 ? l.n + 1 : 0); l.tried = l.n + 1; this.setLevel(l.n + 1); } else l.lock = true;
  }

  // ---------- kamera ----------
  camera(world, dt) {
    const T = this.T, c = this.cam, tgt = world.me || world.follow, st = tgt?.state, snap = c.snap;
    c.snap = false;
    const k = r => (snap ? 1 : 1 - Math.exp(-dt * r)), G = (x, z) => this.B.groundY(x, clamp(z, -T.wall, T.wall));
    let eye, look, up = [0, 1, 0], fov = 62;
    if (!st) { // valikoiden taustalento
      const x = world.fly ?? 20, y = T.h0(x);
      c.y = lerp(c.y, Math.max(y + 5, T.h0(x - 9) + 3), k(2)); c.ly = lerp(c.ly, T.h0(x + 16) + 1.5, k(2));
      if (T.hasCeil) c.y = Math.min(c.y, T.ceil(x - 9) - 1.2);
      c.x = x - 9; c.z = Math.sin(x / 40) * 3;
      eye = [c.x, c.y, c.z]; look = [x + 16, c.ly, 0];
    } else {
      const def = VEHICLES[tgt.vid], len = def.w + (def.trailers ? 5.5 : 0), D = 4.9 + len * 0.72, hgt = 2.0 + def.h * 0.55 + len * 0.1;
      const sl = clamp((T.h0(st.x + 7) - T.h0(st.x - 7)) / 14, -1.2, 1.2), cx = st.x - D;
      c.z = lerp(c.z, clamp(st.z * 0.88, -T.wall + 0.9, T.wall - 0.9), k(6));
      let y = Math.max(st.y + hgt - sl * D * 0.3, G(cx, c.z) + 1.5, G(cx + 2, c.z) + 1.3);
      // näköyhteys: nouse harjanteen tai kuopan reunan yli, jos se peittäisi auton
      const y0 = st.y + 0.6, top = y0 + hgt + 9;
      for (const q of [0.3, 0.45, 0.6, 0.75, 0.9]) y = Math.max(y, Math.min(top, y0 + (G(st.x - D * q, lerp(st.z, c.z, q)) + 0.35 - y0) / q));
      if (T.hasCeil) y = Math.min(y, T.ceil(cx) - 0.7);
      c.y = lerp(c.y, y, k(7)); c.y = Math.max(c.y, G(cx, c.z) + 0.8);
      c.x = cx;
      c.lz = lerp(c.lz, st.z * 0.9 + st.psi * 3.2, k(7));
      c.ly = lerp(c.ly, st.y + 0.7 + clamp(T.h0(st.x + 16) - T.h0(st.x), -6, 6) * 0.22, k(9));
      eye = [c.x, c.y, c.z]; look = [st.x + 5, c.ly - (this.lift || 0), c.lz];
      fov = 60 + 12 * clamp((tgt.speed || 0) / 45, 0, 1);
    }
    const W = (x, y, z) => { const p = this.P(x, z); return [p[0], y, p[1]]; };
    let e = W(...eye), f = norm(((l) => [l[0] - e[0], l[1] - e[1], l[2] - e[2]])(W(...look)));
    // ohjaamokamera: kiinni korissa, liukuu seurantakameraan kaatuessa
    const fp = st && this.mode === 'fp' && !tgt.crashed ? 1 : 0;
    this.blend = snap ? fp : this.blend + clamp(fp - this.blend, -dt * 3, dt * 3);
    this.inCar = false;
    if (st && this.blend > 0) {
      const M = this.bodyMat(st, tgt.vid).world, [ex, ey, ez] = dims(tgt.vid).eye, b = smooth01(this.blend);
      const e2 = [0, 1, 2].map(i => M[i] * ex + M[4 + i] * ey + M[8 + i] * ez + (i === 0 ? this.bp[0] : i === 1 ? this.bp[1] : this.bp[2]));
      const f2 = norm([M[0] - M[4] * 0.07, M[1] - M[5] * 0.07, M[2] - M[6] * 0.07]), u2 = [M[4], M[5], M[6]];
      e = e.map((v, i) => lerp(v, e2[i], b)); f = norm(f.map((v, i) => lerp(v, f2[i], b))); up = norm(up.map((v, i) => lerp(v, u2[i], b)));
      fov = lerp(fov, 68 + 12 * clamp((tgt.speed || 0) / 45, 0, 1), b);
      this.inCar = this.blend > 0.85;
    }
    if (this.shake > 0.01) { const q = this.shake * this.shake * 0.22; e[1] += (Math.random() - 0.5) * q; f = norm(f.map(v => v + (Math.random() - 0.5) * q * 0.25)); this.shake *= Math.exp(-dt * 7); }
    const r = norm(cross(f, up)), u = cross(r, f), asp = this.W / this.H, ty = Math.tan((fov * Math.PI) / 360);
    this.eye = e; this.f = f; this.r = r; this.u = u; this.tx = ty * asp; this.ty = ty;
    this.view = this.low ? 150 : Math.min(T.hasCeil ? 150 : 250, LEVELS[this.lv.n].view);
    this.VP = mul(perspective((fov * Math.PI) / 180, asp, 0.12, this.view + 260), new Float32Array([r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, 0, 0, 0, 1])).slice();
  }
  // Rata- tai maailmakoordinaatti → ruudun pikselit (nimilaput). null = kameran takana
  project(x, y, z) {
    if (!this.T || !this.eye || this.lost) return null;
    const p = this.P(x, z), d = [p[0] - this.eye[0], y - this.eye[1], p[1] - this.eye[2]], dot = v => d[0] * v[0] + d[1] * v[1] + d[2] * v[2], w = dot(this.f);
    return w < 0.3 ? null : [this.W / 2 * (1 + dot(this.r) / (w * this.tx)), this.H / 2 * (1 - dot(this.u) / (w * this.ty)), w];
  }

  // ---------- ajoneuvot ----------
  carMesh(vid, col, look, torn = false) {
    const lk = lookKey(look), key = vid + col + lk + (torn ? '!' : '');
    if (this.cars.has(key)) return this.cars.get(key);
    const E = this.E, d = dims(vid), fix = lk && d.main, g = vehicleGeo(vid, lk && !fix ? '#000000' : col, fix ? '#000000' : null), def = VEHICLES[vid], wm = new Map();
    let far0 = null;
    if (lk) { // sama malli mustana ja valkoisena → tiedetään, mitkä pinnat ovat maalia
      const w = vehicleGeo(vid, fix ? col : '#ffffff', fix ? '#ffffff' : null), c = fix || col;
      if (look.pattern !== 'none') far0 = repaint(g.body, w.body, look, c, vid, false);
      g.body = repaint(g.body, w.body, look, c, vid, true); g.hide = repaint(g.hide, w.hide, look, c, vid, false);
      if (!torn) hatGeo(def.crash.length ? g.hide : g.body, look.hat, def);
    }
    if (torn) { const b = BROKEN[vid]; if (far0) tearRoof(far0, b); tearRoof(g.body, b); tearRoof(g.hide, b); exposedDriver(g.hide, b, col); if (lk) hatGeo(g.hide, look.hat, { crash: [[b.head[0], b.head[1], 0.21]], z: b.head[2] }); }
    const wagon = i => (lk ? repaint(wagonGeo('#000000', i), wagonGeo('#ffffff', i), look, col, vid, false) : wagonGeo(col, i));
    const wheel = (r, w) => { const q = r + '/' + w; if (!wm.has(q)) wm.set(q, E.mesh(wheelGeo(d.wheel, r, w, d.rim))); return wm.get(q); };
    const m = { d, body: E.mesh(g.body), hide: E.mesh(g.hide), wheels: d.wheel === 'none' ? [] : def.wheels.map(w => wheel(w.r, w.ax > 0.5 && d.wf || d.ww)),
      rest: def.susLen - Math.min(...def.wheels.map(w => w.ay - w.r)), trailers: (def.trailers || []).map((t, i) => ({ body: E.mesh(wagon(i)), wheel: wheel(t.wheels[0].r, d.ww), rest: t.susLen - t.wheels[0].ay + t.wheels[0].r })) };
    // kaukomalli: kaikki yhdessä verkossa = yksi piirtokutsu
    const far = new Geo(), add = (q, x = 0, y = 0, z = 0) => { const w = q.v; for (let i = 0; i < w.length; i += 11) far.v.push(w[i] + x, w[i + 1] + y, w[i + 2] + z, w[i + 3], w[i + 4], w[i + 5], w[i + 6], w[i + 7], w[i + 8], w[i + 9], w[i + 10]); };
    add(far0 || g.body); add(g.hide);
    if (d.wheel !== 'none') for (const w of def.wheels) { const f = w.ax > 0.5, q = wheelGeo(d.wheel, w.r, f && d.wf || d.ww, d.rim), t = f && d.twf || d.tw; for (const z of d.bike ? [0] : [-t, t]) add(q, w.ax, w.ay - def.susLen, z); }
    m.far = E.mesh(far);
    if (this.cars.size > 40) { for (const c of this.cars.values()) for (const q of new Set([c.body, c.hide, c.far, ...c.wheels, ...c.trailers.flatMap(t => [t.body, t.wheel])])) E.free(q); this.cars.clear(); } // värejä ja autoja vaihdeltu paljon
    this.cars.set(key, m);
    return m;
  }
  // Korin matriisi kameran (tai this.bp) suhteen
  bodyMat(st, vid, rest) {
    const def = VEHICLES[vid], hc = rest ?? def.susLen - Math.min(...def.wheels.map(w => w.ay - w.r)), p = this.P(st.x, st.z);
    this.bp = [p[0], st.y, p[1]];
    const base = chain(yaw(p[2] + st.psi), T4(0, -hc, 0), roll(st.roll || 0), T4(0, hc, 0));
    return { base, world: mul(base, pitch(st.a)) };
  }
  drawCar(g, inCar) {
    const E = this.E, st = g.state, m = this.carMesh(g.vid, g.col, g.look, !!(st.fl & 8) && !!BROKEN[g.vid]), d = m.d, def = VEHICLES[g.vid], e = this.eye, dist = st.x - this.cam.x;
    if (dist > 50 && !def.trailers) { const B = this.bodyMat(st, g.vid, m.rest); E.draw(m.far, mul(T4(this.bp[0] - e[0], this.bp[1] - e[1], this.bp[2] - e[2]), B.world)); return; }
    const draw = (S, body, hide, wdefs, wm, rest, steer) => {
      const B = this.bodyMat(S, g.vid, rest), O = T4(this.bp[0] - e[0], this.bp[1] - e[1], this.bp[2] - e[2]), M = chain(O, B.world), M0 = chain(O, B.base);
      E.draw(body, M);
      if (hide && !inCar) E.draw(hide, M);
      wdefs.forEach((wd, i) => {
        const w = S.wheels[i], mesh = wm[i] || wm[0];
        if (!w || !mesh) return;
        const front = wd.ax > 0.5, sa = steer && front ? (g.steer || 0) * 0.42 : 0, tw = front && d.twf || d.tw, spin = pitch(w.rot);
        const at = z => E.draw(mesh, chain(M0, T4(w.x - S.x, w.y - S.y, z), yaw(sa), spin));
        if (d.bike) { at(0); return; }
        at(-tw); at(tw);
        if (dist > 28) return;
        // akseli ja iskunvaimentimet seuraavat jousitusta
        const c = Math.cos(S.a), s = Math.sin(S.a), lx = (w.x - S.x) * c + (w.y - S.y) * s, ly = (w.y - S.y) * c - (w.x - S.x) * s, L = wd.ay + 0.12 - ly, zs = tw - (front && d.wf || d.ww) / 2 - 0.09;
        E.draw(this.mAxle, chain(M, T4(lx, ly, 0), S4(1, 1, tw)));
        if (L > 0.12) for (const q of [-1, 1]) E.draw(this.mStrut, chain(M, T4(lx, ly, q * zs), S4(1, L, 1)));
      });
      return M;
    };
    const M = draw(st, m.body, m.hide, def.wheels, m.wheels, m.rest, true);
    (st.trailers || []).forEach((t, i) => { const q = m.trailers[i], z = st.tz?.[i]; if (q) draw({ ...t, z: z ? z.z : st.z, psi: z ? z.psi : st.psi, roll: 0 }, q.body, null, def.trailers[i].wheels, [q.wheel], q.rest, false); });
    if (inCar) {
      const [x, y, z] = d.eye;
      if (d.bars) E.draw(this.mBars, chain(M, T4(d.bars[0], d.bars[1], 0), pitch(0.25), yaw((g.steer || 0) * 0.5)));
      else if (d.wheel !== 'none' && g.vid !== 'juna') E.draw(this.mSteer, chain(M, T4(x + 0.6, y - 0.43, z), pitch(-0.45), roll((g.steer || 0) * 1.6)));
    }
  }
  // Junan vaunut seuraavat veturia sivusuunnassa (traktrix)
  tow(g) {
    const st = g.state, def = VEHICLES[g.vid];
    if (!def.trailers) return;
    const mem = (this.tows ||= new Map()), key = g.id ?? 'me';
    let q = mem.get(key);
    if (!q || q.T !== this.T || Math.abs(st.x - q.x) > 15) mem.set(key, (q = { T: this.T, x: st.x, a: def.trailers.map(() => ({ z: st.z, psi: 0 })) }));
    const dx = Math.abs(st.x - q.x); q.x = st.x;
    let lead = st.z;
    for (const t of q.a) { t.z += (lead - t.z) * Math.min(1, dx / 2.4); t.psi = Math.atan((lead - t.z) / 2.4); lead = t.z; }
    st.tz = q.a;
  }

  // ---------- valot ----------
  // Kehyksen valot lasketaan kerran ja annetaan kaikille varjostimille
  lights(world) {
    const st = this.T.stage, C = st.colors, n = st.night || 0, space = st.stars && !n, lava = st.pits && !st.pits.kind, L = (this.L ||= {});
    if (L.T !== this.T) {
      const day = 1 - n * 0.8, sun = st.night ? 0.12 * (1 - n) + 0.05 : space ? 0.95 : lava ? 0.45 : st.sun ? 0.62 : 0.38, amb = (space ? 0.42 : lava ? 0.72 : st.sun ? 0.62 : 0.76) * day;
      Object.assign(L, { T: this.T, sun: [sun, sun * 0.96, sun * 0.86], as: mix('#ffffff', lava ? [1, 0.7, 0.6] : C.sky[0], space ? 0.1 : 0.3).map(v => v * amb), ag: mix('#ffffff', C.ground, 0.5).map(v => v * amb * 0.72) });
    }
    L.f0 = this.view * (space ? 0.55 : 0.3); L.f1 = this.view * 0.97;
    // sää: näkyvyys lyhenee, valo himmenee ja taivas peittyy
    const w = (this.wx = world.me || world.follow ? this.T.weatherAt((world.me || world.follow).state.x) : null), I = w && WEATHER[w.type], h = w ? I.haze * w.k : 0;
    if (!L.sun0 || L.sun0.T !== this.T) L.sun0 = { T: this.T, sun: L.sun, as: L.as, ag: L.ag, fog: this.fog };
    const B = L.sun0, dim = w ? 1 - I.dark * w.k * (n ? 0.4 : 1) : 1, fl = (world.flash || 0) * 0.7;
    const z = (L.haze ||= new Float32Array(4)), hc = w ? rgb(I.col) : B.fog, nd = n ? 0.22 : 1;
    this.fog = h || fl ? B.fog.map((v, i) => lerp(v, hc[i] * nd, h) + fl * 0.4) : B.fog;
    L.sun = B.sun.map(v => v * dim * (1 - h * 0.6)); L.as = B.as.map(v => v * dim + fl); L.ag = B.ag.map(v => v * dim + fl * 0.6);
    z[0] = this.fog[0]; z[1] = this.fog[1]; z[2] = this.fog[2]; z[3] = Math.min(0.97, h * 1.25);
    if (h) { const f1 = lerp(L.f1, 62, Math.sqrt(h) * 0.94); L.f0 = lerp(L.f0, f1 * 0.12, h); L.f1 = f1; }
    if (!this.night) return;
    const e = this.eye, hl = (L.hl ||= new Float32Array(12)), hd = (L.hd ||= new Float32Array(9)), pl = (L.pl ||= new Float32Array(16)), list = [world.me || world.follow, ...world.ghosts].filter((g, i, a) => g?.state && a.indexOf(g) === i);
    for (let i = 0; i < 3; i++) {
      const g = list[i];
      if (!g) { hl[i * 4 + 3] = 0; hd[i * 3] = 1; continue; }
      const M = this.bodyMat(g.state, g.vid).world, x = VEHICLES[g.vid].w * 0.5, y = 0.35, d = norm([M[0] - M[4] * 0.05, M[1] - M[5] * 0.05, M[2] - M[6] * 0.05]);
      for (let k = 0; k < 3; k++) { hl[i * 4 + k] = this.bp[k] + M[k] * x + M[4 + k] * y - e[k]; hd[i * 3 + k] = d[k]; }
      hl[i * 4 + 3] = i ? 0.7 : 1.15;
    }
    const near = [], cx = this.cam.x + 16;
    for (const c of this.chunks.values()) near.push(...c.lights);
    near.sort((a, b) => Math.abs(a[0] - cx) - Math.abs(b[0] - cx));
    for (let i = 0; i < 4; i++) { const l = near[i]; if (!l) { pl[i * 4 + 3] = 0; continue; } const p = this.P(l[0], l[2]); pl[i * 4] = p[0] - e[0]; pl[i * 4 + 1] = l[1] - e[1]; pl[i * 4 + 2] = p[1] - e[2]; pl[i * 4 + 3] = l[3]; }
  }
  begin(name, kind) {
    const E = this.E, gl = E.gl, u = E.use(E.prog(name, this.night, kind)), L = this.L;
    gl.uniformMatrix4fv(u.uVP, false, this.VP);
    gl.uniform3fv(u.uSun, SUN); gl.uniform3fv(u.uSunCol, L.sun); gl.uniform3fv(u.uAmbS, L.as); gl.uniform3fv(u.uAmbG, L.ag);
    gl.uniform3fv(u.uFog, this.fog); gl.uniform2f(u.uFogR, L.f0, L.f1);
    if (u.uAlpha) gl.uniform1f(u.uAlpha, 1);
    if (u.uT) gl.uniform1f(u.uT, this.time % 1000);
    if (u.uCam) gl.uniform3fv(u.uCam, this.eye);
    if (this.night) { gl.uniform4fv(u.uHL, L.hl); gl.uniform3fv(u.uHD, L.hd); gl.uniform4fv(u.uPL, L.pl); }
    return u;
  }

  // world = { T, P, stage, mode, raceLen, me, follow, ghosts, time, meteors, craterHits, fly }
  draw(world, dt) {
    if (!this.ok || this.lost) return;
    const { E } = this, gl = E.gl;
    this.setTrack(world);
    this.time = world.time;
    for (const g of world.ghosts) if (g.state) this.tow(g);
    if (world.me) this.tow(world.me);
    this.camera(world, dt);
    this.stream(this.cam.x + 10, this.view);
    this.lights(world);

    gl.viewport(0, 0, this.c.width, this.c.height);
    gl.clearColor(this.fog[0], this.fog[1], this.fog[2], 1); gl.depthMask(true); gl.disable(gl.BLEND);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const e = this.eye, cx = this.cam.x, off = o => T4(o.x - e[0], o.y - e[1], o.z - e[2]);
    const at = (x, y, z) => { const p = this.P(x, z); return T4(p[0] - e[0], y - e[1], p[1] - e[2]); }, th = x => this.T.pose(x, PP).th;
    const list = (this.order ||= []); list.length = 0;
    for (const c of this.chunks.values()) if (c.g) list.push(c);
    list.sort((p, q) => p.k - q.k); // lähimmät ensin: peitossa olevia pikseleitä ei lasketa turhaan
    // ajoneuvot ja kiinteät kohteet
    let u = this.begin('obj');
    const me = world.me || world.follow, fade = (this.fade ||= []); fade.length = 0;
    if (world.me && !this.inCar) this.drawCar(world.me);
    for (const g of world.ghosts) {
      if (!g.state || g.state.x < cx - 8 || g.state.x > cx + this.view) continue;
      const mine = me && g !== me ? me.state : null;
      // läpikuultavaksi: kierroksensa lopettaneet sekä autot kameran ja oman auton välissä
      if ((g.state.done || g.state.safe) && g !== me || mine && g.state.x < mine.x - 1.5 && Math.abs(g.state.z - mine.z) < 3.4) fade.push(g); else if (!(this.inCar && g === me)) this.drawCar(g);
    }
    for (const c of list) if (c.o) E.draw(c.o, off(c.org));
    const a = cx + 2.5, b = cx + Math.min(this.view, 130);
    if (world.P) {
      const spin = world.time * 2.6;
      for (const c of world.P.coins) if (!c.taken && c.x > a && c.x < b) E.draw(this.mCoin[c.v], mul(at(c.x, c.y, c.z), yaw(spin + c.x * 0.7)));
      for (const f of world.P.fuel) if (!f.taken && f.x > a && f.x < b + 40) E.draw(this.mFuel, mul(at(f.x, f.y + 0.1 + Math.sin(world.time * 3 + f.x) * 0.1, f.z), yaw(th(f.x) + world.time * 1.4)));
    }
    const it = world.items;
    if (it) {
      for (const q of it.boxes) if (!q.taken && q.x > a && q.x < b) E.draw(this.mBox, chain(at(q.x, q.y + Math.sin(world.time * 2.5 + q.x) * 0.12, q.z), yaw(th(q.x) + world.time * 1.3), S4(1.15)));
      for (const q of it.oils) if (q.x > a - 6 && q.x < b) E.draw(this.mOil, chain(at(q.x, q.y + 0.07, q.z), yaw(th(q.x)), pitch(Math.atan((this.T.h0(q.x + 1) - this.T.h0(q.x - 1)) / 2))));
      for (const q of it.balls) E.draw(this.mBall, at(q.x, q.y, q.z));
    }
    for (const h of world.haz || []) {
      const s = h.s, m = this.mHaz[h.o.skin];
      if (!m || h.x < a - 4 || h.x > b + 30 || (h.t >= 0 && (!s.v || h.t > 1.6))) continue;
      const step = h.moving && !s.r ? world.time * 9 : 0; // askellus: pieni keinunta
      const P = at(h.x, h.y + (s.r ? s.r * 0.96 : Math.abs(Math.sin(step)) * 0.05), h.z);
      E.draw(m, s.r ? chain(P, yaw(th(h.x)), roll(h.rot)) : s.v ? chain(P, yaw(th(h.x) + h.dir * Math.PI / 2), roll(Math.sin(step) * 0.05)) : chain(P, yaw(th(h.x) + (h.o.v - 0.5) * 0.7)));
    }
    for (const q of world.holes || []) if (q.x > a - 6 && q.x < b) E.draw(this.mHole, chain(at(q.x, this.T.h0(q.x) + 0.09, q.z), yaw(th(q.x)), pitch(Math.atan((this.T.h0(q.x + 1) - this.T.h0(q.x - 1)) / 2))));
    if (this.T.stage.obst?.meteor) for (const [cx0, hit] of world.craterHits || []) { if (cx0 < a || cx0 > b) continue; const o = this.T.obstsIn(cx0, cx0).find(q => q.c === cx0); if (o) E.draw(world.time - hit < 4 ? this.mHot : this.mMeteor, at(cx0, this.T.heightAt(cx0, o.z) + 0.4, o.z)); }
    for (const m of world.meteors || []) { const t = Math.min(1, m.t / m.T); E.draw(this.mHot, mul(at(lerp(m.sx, m.tx, t), lerp(m.sy, m.ty, t), m.tz || 0), S4(1.3))); }
    // maa
    u = this.begin('gnd', this.S.kind || 0);
    const C = this.T.stage.colors;
    gl.uniform3fv(u.uRoad, rgb(this.S.road)); gl.uniform3fv(u.uTop, rgb(this.S.top)); gl.uniform3fv(u.uDirt, rgb(this.S.dirt || C.ground)); gl.uniform2f(u.uRd, this.T.road, this.S.kind || 0);
    for (const c of list) E.drawGround(c.g, off(c.org), c.k * CH > cx + 75);
    if (list.some(c => c.f)) { this.begin('flu'); for (const c of list) if (c.f) E.draw(c.f, off(c.org)); }
    this.drawSky();
    // läpikuultavat: varjot, valokeilat, haamut, hiukkaset
    u = this.begin('obj');
    gl.enable(gl.BLEND); gl.depthMask(false); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-2, -4);
    const shadow = g => {
      if (!g?.state || g.state.x < cx - 6 || g.state.x > cx + 90) return;
      const s = g.state, hw = dims(g.vid).hw, blob = (x, z, l, y) => {
        const gy = this.T.h0(x), sl = (this.T.h0(x + 1) - this.T.h0(x - 1)) / 2, alt = Math.max(0, y - gy - 0.8);
        gl.uniform1f(u.uAlpha, 0.62 * clamp(1 - alt / 12, 0.12, 1));
        E.draw(this.mShadow, chain(at(x, Math.max(gy, this.T.heightAt(x, z) - 0.1) + 0.06, z), yaw(th(x) + s.psi), pitch(Math.atan(sl)), S4(l, 1, hw * 1.25)));
      };
      blob(s.x, s.z, VEHICLES[g.vid].w * 0.62, s.y);
      (s.trailers || []).forEach((t, i) => blob(t.x, s.tz?.[i]?.z ?? s.z, 1.4, t.y));
    };
    shadow(world.me); for (const g of world.ghosts) shadow(g);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    if (world.P) for (const f of world.P.fuel) if (!f.taken && f.x > a && f.x < cx + this.view) { gl.uniform1f(u.uAlpha, 0.8 + 0.2 * Math.sin(world.time * 4)); E.draw(this.mBeam, at(f.x, f.y - 0.6, f.z)); }
    if (fade.length) { gl.depthMask(true); gl.uniform1f(u.uAlpha, 0.35); for (const g of fade) this.drawCar(g); gl.depthMask(false); }
    for (const g of [world.me, ...world.ghosts]) if (g?.state && g.state.fl & 1 && !(this.inCar && g === me)) { // kilpi
      const s = g.state, d = VEHICLES[g.vid], h = 1.25 + d.h * 0.35;
      gl.uniform1f(u.uAlpha, 0.2 + 0.07 * Math.sin(world.time * 7)); E.draw(this.mBubble, chain(at(s.x, s.y + 0.25, s.z), yaw(th(s.x) + s.psi), S4(d.w * 0.5 + 0.75, h, dims(g.vid).hw + 0.55)));
    }
    this.drawParts(dt);
    gl.disable(gl.BLEND); gl.depthMask(true);
    if (this.inCar) { // oma auto ohjaamosta: aina maaston päällä
      gl.clear(gl.DEPTH_BUFFER_BIT);
      this.begin('obj');
      this.drawCar(world.me || world.follow, true);
    }
  }
  drawParts(dt) {
    const v = this.E.pbuf, { r, u, eye: e, f } = this;
    let n = 0;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) { this.particles[i] = this.particles[this.particles.length - 1]; this.particles.pop(); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vy -= 2 * dt;
      const w = this.P(p.x, p.z), x = w[0] - e[0], y = p.y - e[1], z = w[1] - e[2], t = p.life / p.max, s = p.size * (2.1 - 1.2 * t);
      if (x * f[0] + y * f[1] + z * f[2] < 0.4 || n >= 260) continue;
      let o = n++ * 54;
      for (let k = 0; k < 6; k++) {
        const a = k === 0 || k === 3 || k === 5 ? -s : s, b = k < 2 || k === 3 ? -s : s;
        v[o] = x + r[0] * a + u[0] * b; v[o + 1] = y + r[1] * a + u[1] * b; v[o + 2] = z + r[2] * a + u[2] * b;
        v[o + 3] = p.col[0]; v[o + 4] = p.col[1]; v[o + 5] = p.col[2]; v[o + 6] = t * 0.75; v[o + 7] = a / s; v[o + 8] = b / s; o += 9;
      }
    }
    if (this.wx) n = drops3(v, n, 420, this.wx, this.time, e, f, this.low ? 0.4 : this.lv.n > 2 ? 0.65 : 1);
    if (!n) return;
    const U = this.E.use(this.E.prog('prt'));
    this.E.gl.uniformMatrix4fv(U.uVP, false, this.VP);
    this.E.drawParticles(n);
  }
}
