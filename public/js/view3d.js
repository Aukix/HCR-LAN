// 3D-näkymä: seurantakamera (tai ohjaamo), rata paloina, ajoneuvot, esineet, valot ja hiukkaset.
import { Engine, Geo, rgb, tint, mix, chain, mul, T4, S4, yaw, pitch, roll, perspective, EMIT, LAVA, WATER } from './gl3.js';
import { M3, dims, vehicleGeo, wheelGeo, wagonGeo, barsGeo, wheelSteerGeo, obstacleGeo, bridgeGeo, coinGeo, fuelGeo, decoGeo } from './models3d.js';
import { hash32, noise, smooth01, clamp } from './world.js';
import { VEHICLES } from '../shared/data.js';

const CH = 20; // radan palan pituus (m): pieni pala = ei nykäystä puhelimessa
// Kenttien 3D-ilme. road/top: ajoradan ja reunan väri, kind: 0 maa, 1 asfaltti, 2 jää, 3 lankut.
// side: vasemman ja oikean puolen kaltevuus, bumpy: kumpujen koko, edge: reunan merkintä, n: koristeita / 40 m / puoli.
const S3 = {
  niitty: { road: '#b58a58', top: '#5cc23f', edge: 'wood', n: 6 },
  aavikko: { road: '#c4924f', top: '#efc77c', edge: 'poles', n: 4, bumpy: 1.4 },
  tunturi: { road: '#bccddc', top: '#f8fcff', dirt: '#8396a8', edge: 'poles', n: 8, bumpy: 1.2 },
  vuoristo: { road: '#a08a70', top: '#7fa350', edge: 'stones', side: [1.0, -0.9], n: 7 },
  kuu: { road: '#92959f', top: '#c2c4cc', edge: 'beacon', n: 6, bumpy: 0.8 },
  valtatie: { road: '#4a4d54', top: '#7faa58', kind: 1, edge: 'guard', n: 3, extra: 'tree', bumpy: 0.7 },
  kaivos: { road: '#8a6a4b', top: '#6b4f38', n: 0 },
  suo: { road: '#77603c', top: '#5d6d33', edge: 'poles', side: [0.02, 0.02], bumpy: 0.35, n: 12 },
  mars: { road: '#b9623a', top: '#d67a48', edge: 'beacon', n: 7, bumpy: 1.1 },
  tulivuori: { road: '#5d4c47', top: '#3a2d2a', edge: 'stones', side: [0.5, 0.1], n: 7, bumpy: 1.3 },
  vuoristorata: { road: '#a47b4f', top: '#a47b4f', kind: 3, n: 0 },
  yoajo: { road: '#7b5f42', top: '#3f8238', edge: 'guard', n: 7 },
  jaatikko: { road: '#a9d8ee', top: '#eefaff', dirt: '#7fb3d0', kind: 2, edge: 'poles', n: 6 },
  metsa: { road: '#855f3b', top: '#4a8a2a', edge: 'wood', n: 13 },
};
const SUN = (() => { const v = [-0.52, 0.72, -0.46], l = Math.hypot(...v); return v.map(q => q / l); })();
const lerp = (a, b, t) => a + (b - a) * t;
const norm = v => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export class View3D {
  constructor(canvas) {
    this.c = canvas; this.ok = false; this.mode = 'chase'; this.q = 1;
    this.particles = []; this.emitZ = 0; this.shake = 0; this.blend = 0;
    this.cam = { x: 0, y: 0, z: 0, ly: 0, lz: 0, snap: true };
    try { this.init(); this.ok = true; } catch (e) { console.warn('3D ei käytettävissä:', e.message); return; }
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { try { this.init(); this.lost = false; } catch (e) { console.error(e); } });
    this.resize();
    addEventListener('resize', () => this.resize());
  }
  init() {
    this.E = new Engine(this.c);
    this.chunks = new Map(); this.T = null; this.cars = new Map();
    const E = this.E, g = new Geo();
    for (let i = 0; i < 16; i++) { // pehmeä varjoläiskä
      const a = (i / 16) * Math.PI * 2, b = ((i + 1) / 16) * Math.PI * 2;
      g.v.push(0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, Math.cos(a), 0, Math.sin(a), 0, 1, 0, 0, 0, 0, 0, 0, Math.cos(b), 0, Math.sin(b), 0, 1, 0, 0, 0, 0, 0, 0);
    }
    this.mShadow = E.mesh(g);
    this.mCoin = {}; for (const v of [5, 10, 20, 40]) this.mCoin[v] = E.mesh(coinGeo(v));
    this.mFuel = E.mesh(fuelGeo());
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
  setLow(v) { if (this.low !== v) { this.low = v; this.q = 1; if (this.ok) { this.clear(); this.resize(); } } }
  resize() {
    this.W = innerWidth; this.H = innerHeight;
    const dpr = (this.low ? 0.85 : Math.min(window.devicePixelRatio || 1, 1.75)) * this.q;
    this.c.width = Math.max(1, Math.round(this.W * dpr)); this.c.height = Math.max(1, Math.round(this.H * dpr));
    this.c.style.width = this.W + 'px'; this.c.style.height = this.H + 'px';
  }
  clear() { for (const c of this.chunks.values()) { this.E.free(c.g); this.E.free(c.o); this.E.free(c.f); } this.chunks.clear(); this.T = null; }
  toggle() { this.mode = this.mode === 'chase' ? 'fp' : 'chase'; return this.mode; }
  cut() { this.cam.snap = true; this.particles = []; this.shake = 0; } // kamera suoraan paikalleen (uusi kierros)
  bump(v) { this.shake = Math.min(1, Math.max(this.shake, v)); }
  emit(x, y, vx, vy, col, size = 0.12, life = 0.6, z = this.emitZ + (Math.random() - 0.5) * 1.1) {
    if (this.low && Math.random() < 0.5) return;
    if (this.particles.length > 260) this.particles.shift();
    this.particles.push({ x, y, z, vx, vy, vz: (Math.random() - 0.5) * 1.2, col: rgb(col.length === 4 ? '#' + [...col.slice(1)].map(q => q + q).join('') : col), size: size * 1.3, life, max: life });
  }

  // ---------- radan geometria ----------
  P(x, z) { const p = this.T.pose(x); return [p.x - Math.sin(p.th) * z, p.z + Math.cos(p.th) * z, p.th]; }
  rampH(x) { const r = this.T.rampAt(x); return r ? r.h * ((x - r.p) / r.len) ** 2 : 0; }
  groundY(x, z) {
    const T = this.T, az = Math.abs(z), W = T.wall, h = T.h0(x);
    if (az <= W + 0.05) {
      let d = 0;
      if (T.stage.obst) T.each(x, o => { if (o.type === 'crater') d += T.partH(o, x, z); else if (o.type === 'bog') d += T.partH(o.bridge ? { ...o, bridge: false } : o, x, z); });
      return h + d;
    }
    const S = this.S, d = az - W, k = z < 0 ? 0 : 1, sl = S.side?.[k], sd = k * 57 + 11, bump = S.bumpy ?? 1;
    const lip = (S.bumpy < 0.5 ? 0.35 : 1) * smooth01(d / 1.4);
    const n1 = noise(x / 43 + sd, T.seed + 501 | 0), n2 = noise(x / 15 + sd * 3 + d * 0.06, T.seed + 502 | 0), n3 = noise(x / 7 + d * 0.4 + sd, T.seed + 503 | 0);
    let y = lip + (sl ?? 0.2) * d + bump * (n1 * 0.3 * d + n2 * Math.min(d, 12) * 0.16 + n3 * Math.min(d, 5) * 0.09);
    if (d > 26) y -= (d - 26) * (sl > 0.5 ? 0.2 : 0.55);
    return h - this.rampH(x) * smooth01(d / 1.2) + y;
  }
  // Sisäkaarteessa maisema ei saa mennä kaarteen keskipisteen yli
  limZ(x, z) { const k = this.T.curv(x); return k * z > 0 ? Math.sign(z) * Math.min(Math.abs(z), 0.8 / Math.abs(k)) : z; }

  buildChunk(k) {
    const T = this.T, st = T.stage, S = this.S, C = st.colors, W = T.wall, R = T.road, E = this.E;
    const s0 = Math.max(-15, k * CH), s1 = (k + 1) * CH;
    const p0 = T.pose(s0), org = { x: p0.x, y: T.h0(s0), z: p0.z, th: p0.th };
    const chunk = { k, org, lights: [] };
    // maanpinta
    const half = [0, R * 0.2, R * 0.4, R * 0.6, R * 0.8, R];
    if (st.coaster) half.push(W);
    else { half.push((R + W) / 2, W); if (!st.ceiling) half.push(W + 0.7, W + 1.5, W + 4, W + 9, W + 17, W + 27, W + 42); }
    const cols = [...half.slice(1).reverse().map(v => -v), ...half], nc = cols.length, step = this.low ? 1 : 0.5, nr = Math.round((s1 - s0) / step) + 1;
    const pos = [];
    for (let i = -1; i <= nr; i++) {
      const x = s0 + i * step, p = T.pose(x), c = Math.cos(p.th), s = Math.sin(p.th), kv = T.curv(x);
      for (const z0 of cols) {
        const z = kv * z0 > 0 ? Math.sign(z0) * Math.min(Math.abs(z0), 0.8 / Math.abs(kv)) : z0;
        pos.push([p.x - s * z - org.x, this.groundY(x, z) - org.y, p.z + c * z - org.z]);
      }
    }
    const verts = [], idx = [];
    for (let i = 0; i < nr; i++) {
      const x = s0 + i * step, pit = st.pits && T.pitAt(x), rp = st.ramps && T.rampAt(x);
      const hx = T.h0(x), warn = pit && x < pit.a && x > pit.a - 3.5 || rp && x > rp.p + rp.len * 0.62 ? 1 : 0;
      for (let j = 0; j < nc; j++) {
        const at = (a, b) => pos[(i + 1 + a) * nc + clamp(j + b, 0, nc - 1)], q = at(0, 0), u = at(1, 0), d = at(-1, 0), r = at(0, 1), l = at(0, -1);
        const n = norm(cross([r[0] - l[0], r[1] - l[1], r[2] - l[2]], [u[0] - d[0], u[1] - d[1], u[2] - d[2]]));
        const z = cols[j], dep = Math.abs(z) <= W ? q[1] + org.y - hx : 0;
        let t = [0.5, 0.5, 0.5];
        if (dep < -0.1) t = t.map(v => v * (1 + Math.max(-0.35, dep * 0.3)));
        if (pit && x > pit.a - 0.3) t = [0.42, 0.3, 0.27];
        verts.push(q[0], q[1], q[2], n[0], n[1], n[2], t[0], t[1], t[2], warn, x, z);
        if (i < nr - 1 && j < nc - 1) { const a = i * nc + j; idx.push(a, a + nc, a + 1, a + 1, a + nc, a + nc + 1); }
      }
    }
    chunk.g = E.ground(verts, idx);
    const g = new Geo(), f = new Geo();
    const place = (x, z, y, h = 0, sc = 1, pt = 0) => { const p = this.P(x, z); g.at(p[0] - org.x, y - org.y, p[1] - org.z, p[2] + h, sc, pt); };
    const slope = x => (T.h0(x + 0.6) - T.h0(x - 0.6)) / 1.2;
    const rel = (x, y, z) => { const p = this.P(x, z); return [p[0] - org.x, y - org.y, p[1] - org.z]; };
    const inC = x => x >= s0 && x < s1;
    this.edges(g, chunk, s0, s1, place, rel);
    this.scenery(g, chunk, k, s0, s1, place, rel);
    // esteet, vesi ja laava
    for (const o of st.obst ? T.obstsIn(s0, s1) : []) {
      if (!inC(o.c)) continue;
      if (o.type === 'bog') {
        const lv = Math.min(T.h0(o.a), T.h0(o.b)) - 0.18, zz = [-W - 2, -W / 2, 0, W / 2, W + 2];
        for (let i = 0; i < 4; i++) f.quad(rel(o.a - 0.3, lv, zz[i]), rel(o.b + 0.3, lv, zz[i]), rel(o.b + 0.3, lv, zz[i + 1]), rel(o.a - 0.3, lv, zz[i + 1]), '#46552a', WATER);
        if (o.bridge) { const a = o.a - 0.6, b = o.b + 0.6, pa = this.P(a, o.zb), pb = this.P(b, o.zb); g.at(pa[0] - org.x, 0, pa[1] - org.z, Math.atan2(pb[1] - pa[1], pb[0] - pa[0])); bridgeGeo(g, Math.hypot(pb[0] - pa[0], pb[1] - pa[1]), T.h0(a) + 0.14 - org.y, T.h0(b) + 0.14 - org.y, o.hwb); g.m = null; }
        for (const e of [o.a - 0.4, o.b + 0.4]) for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const z = s * (R + 0.4 + i * 1.1); place(e, z, this.groundY(e, z)); decoGeo(g, 'reed', 0.1, (i * 0.31 + e) % 1, C, i); }
      } else if (o.type !== 'crater') { place(o.c, o.z, T.h0(o.c), 0, 1, Math.atan(slope(o.c))); obstacleGeo(g, o, 0, C); }
      g.m = null;
    }
    for (const pit of T.pitsIn(s0 - 20, s1 + 20)) {
      if (!inC(pit.a)) continue;
      const zz = [-W - 34, -W - 14, -W, 0, W, W + 14, W + 34], m = (pit.a + pit.b) / 2;
      for (const [a, b] of [[pit.a - 0.4, m], [m, pit.b + 0.4]]) for (let i = 0; i < 6; i++) f.quad(rel(a, pit.level, this.limZ(a, zz[i])), rel(b, pit.level, this.limZ(b, zz[i])), rel(b, pit.level, this.limZ(b, zz[i + 1])), rel(a, pit.level, this.limZ(a, zz[i + 1])), '#ff9800', LAVA);
    }
    chunk.o = g.empty ? null : E.mesh(g); chunk.f = f.empty ? null : E.mesh(f);
    return chunk;
  }
  // Reunat: aidat, kaiteet, mutkanuolet, matkakyltit, lähtö- ja maaliportti, kaivoksen ja vuoristoradan rakenteet
  edges(g, chunk, s0, s1, place, rel) {
    const T = this.T, st = T.stage, S = this.S, C = st.colors, W = T.wall, R = T.road, cave = st.ceiling;
    const seg = (d, fn) => { for (let i = Math.ceil(s0 / d - 1e-6); i * d < s1 - 1e-6; i++) if (i * d > -14) fn(i * d, i); };
    const zE = W + 1.05, y = (x, z) => this.groundY(x, z), skip = x => st.pits && T.pitAt(x) && x > T.pitAt(x).a - 1;
    for (const s of [-1, 1]) {
      if (S.edge === 'wood') seg(4, x => {
        const a = rel(x, y(x, s * zE), s * zE), b = rel(x + 4, y(x + 4, s * zE), s * zE);
        g.tube([[a[0], a[1] - 0.2, a[2]], [a[0], a[1] + 1.0, a[2]]], 0.09, '#8a6238', 4);
        for (const h of [0.45, 0.85]) g.tube([[a[0], a[1] + h, a[2]], [b[0], b[1] + h, b[2]]], 0.055, '#a87c4c', 4);
      });
      else if (S.edge === 'guard') seg(4, x => {
        const a = rel(x, y(x, s * zE), s * zE), b = rel(x + 4, y(x + 4, s * zE), s * zE), U = (p, h) => [p[0], p[1] + h, p[2]];
        g.tube([U(a, -0.2), U(a, 0.75)], 0.07, '#7d848c', 4); g.quad(U(a, 0.42), U(b, 0.42), U(b, 0.78), U(a, 0.78), '#c5cbd1');
        g.quad(U(a, 0.5), U(a, 0.7), U(a, 0.7).map((v, i) => v + (b[i] - a[i]) * 0.04), U(a, 0.5).map((v, i) => v + (b[i] - a[i]) * 0.04), s < 0 ? '#ffffff' : '#ff7043', EMIT);
      });
      else if (S.edge === 'poles') seg(8, x => { place(x, s * (W + 0.5), y(x, s * (W + 0.5))); g.box(-0.05, 0.05, -0.2, 1.7, -0.05, 0.05, '#e8501e'); g.box(-0.055, 0.055, 1.1, 1.4, -0.055, 0.055, '#ffffff'); g.m = null; });
      else if (S.edge === 'beacon') seg(12, (x, i) => { place(x, s * (W + 0.6), y(x, s * (W + 0.6))); g.cyl('y', 0, -0.2, 0, 0.12, 0.9, '#d9dde2', 6, 0.08); g.sph(0, 0.8, 0, 0.13, s < 0 ? '#4fc3f7' : '#ff5252', { seg: 6, mt: EMIT }); g.m = null; });
      else if (S.edge === 'stones') seg(5, (x, i) => { if (skip(x)) return; const r = hash32(i * 2 + (s > 0), T.seed + 88), z = s * (W + 0.7 + r * 0.5); place(x, z, y(x, z), r * 6); g.sph(0, -0.1, 0, 0.55 + r * 0.45, tint(C.stone, r * 0.3 - 0.1), { seg: 6, sy: 0.9, jit: 0.4, seed: r * 90, half: true }); g.m = null; });
    }
    if (st.coaster) {
      const low = x => -34 + 5 * noise(x / 80, T.seed + 640 | 0);
      this.lowY = low;
      for (const s of [-1, 1]) seg(4, x => {
        const a = rel(x, T.h0(x), s * W), b = rel(x + 4, T.h0(x + 4), s * W), m = rel(x + 2, T.h0(x + 2), s * W), U = (p, h) => [p[0], p[1] + h, p[2]];
        g.tube([U(a, -0.4), U(a, 1.0)], 0.07, '#f5f5f5', 4);
        g.tube([U(a, 1.0), U(m, 1.0), U(b, 1.0)], 0.1, '#e53935', 6); g.tube([U(a, 0.5), U(m, 0.5), U(b, 0.5)], 0.06, '#ff8a80', 4); g.tube([U(a, -0.35), U(m, -0.35), U(b, -0.35)], 0.22, '#7a1010', 5);
      });
      seg(8, (x, i) => {
        const h = T.h0(x), l = low(x), A = [-1, 1].map(s => rel(x, h - 0.4, s * (W - 0.7))), B = [-1, 1].map(s => rel(x, l, s * (W + 2.5)));
        for (let q = 0; q < 2; q++) g.tube([A[q], B[q]], 0.16, '#eceff1', 5);
        g.tube([A[0], A[1]], 0.14, '#cfd8dc', 4);
        const mid = (a, b, t) => a.map((v, j) => lerp(v, b[j], t)); if (h - l > 6) { g.tube([mid(A[0], B[0], 0.4), mid(A[1], B[1], 0.05)], 0.07, '#cfd8dc', 4); g.tube([mid(A[1], B[1], 0.4), mid(A[0], B[0], 0.05)], 0.07, '#cfd8dc', 4); }
      });
      seg(10, x => { const zz = [-75, -30, 0, 30, 75]; for (let i = 0; i < 4; i++) g.quad(rel(x, low(x), this.limZ(x, zz[i])), rel(x + 10, low(x + 10), this.limZ(x + 10, zz[i])), rel(x + 10, low(x + 10), this.limZ(x + 10, zz[i + 1])), rel(x, low(x), this.limZ(x, zz[i + 1])), (Math.round(x / 10) + i) & 1 ? '#69b052' : '#74bd5b'); });
      seg(7, (x, i) => { for (const s of [-1, 1]) { const r = hash32(i * 2 + (s > 0), T.seed + 31), z = this.limZ(x, s * (16 + r * 45)); place(x, z, low(x), r * 6, 1.3); decoGeo(g, 'tree', r, (r * 7) % 1, C, i); g.m = null; } });
    }
    if (cave) {
      const D = 2, ring = (x, i) => {
        const H = T.ceil(x) - T.h0(x), b = T.h0(x), j = n => (hash32(i * 11 + n, T.seed + 63) - 0.5) * 0.9;
        const half = [[W + 0.1, -0.3], [W + 0.7 + j(1), H * 0.35], [W - 0.2 + j(2), H * 0.7], [W - 2.4 + j(3), H * 0.96], [W - 5, H + 0.15 + j(4) * 0.3], [0, H + 0.3 + j(5) * 0.3]];
        const half2 = half.slice(0, 5).map(([z, h], n) => [-(z + j(n + 6) * 0.6), h]);
        return [...half2, ...half.slice().reverse()].map(([z, h]) => rel(x, b + h, z));
      };
      for (let x = Math.ceil(s0 / D) * D; x < s1 - 0.01; x += D) {
        const i = Math.round(x / D), a = ring(x, i), b = ring(x + D, i + 1);
        for (let n = 0; n + 1 < a.length; n++) g.quad(a[n], b[n], b[n + 1], a[n + 1], tint(mix(C.ground, C.ceil, n > 2 && n < 8 ? 0.8 : 0.35), (hash32(i * 13 + n, T.seed + 9) - 0.5) * 0.35));
      }
      seg(14, (x, i) => {
        if (x < 6) return;
        const h = T.h0(x), H = T.ceil(x) - h, z = i & 1 ? 2.8 : -2.8, ly = h + H - 1.1;
        for (const s of [-1, 1]) { place(x, s * (W - 0.35), h); g.box(-0.2, 0.2, -0.3, H * 0.93, -0.2, 0.2, '#7a5636'); g.m = null; }
        const a = rel(x, h + H - 0.35, -W + 0.4), b = rel(x, h + H - 0.35, W - 0.4); g.tube([a, b], 0.22, '#8a6340', 4);
        place(x + 0.6, z, ly); g.cyl('y', 0, 0.3, 0, 0.02, 0.7, '#222222', 4); g.cyl('y', 0, -0.15, 0, 0.17, 0.36, '#ffcc66', 7, 0.17, { mt: EMIT }); g.cyl('y', 0, 0.2, 0, 0.22, 0.12, '#3a2a10', 7, 0.08); g.m = null;
        chunk.lights.push([x + 0.6, ly, z, 15]);
      });
    }
    // mutkanuolet ulkokaarteeseen
    if (!cave) seg(13, x => {
      const k = T.curv(x + 12);
      if (Math.abs(k) < 0.0105 / Math.sqrt(T.curveL) || skip(x)) return;
      const d = Math.sign(k), z = -d * (W + (st.coaster ? 0.5 : 1.3)); // d = +1: tie kääntyy oikealle
      place(x, z, st.coaster ? T.h0(x) + 0.4 : y(x, z), d * 0.35);
      g.box(0, 0.08, -0.3, 1.0, -0.06, 0.06, '#555555'); g.box(-0.02, 0.05, 0.9, 1.9, -0.95, 0.95, '#1c1c1c');
      for (const o of [-0.45, 0.35]) { const a = z0 => o + d * z0; g.quad([-0.05, 1.85, a(-0.2)], [-0.05, 1.85, a(0.05)], [-0.05, 1.4, a(0.4)], [-0.05, 1.4, a(0.12)], '#ffca28', EMIT); g.quad([-0.05, 0.95, a(-0.2)], [-0.05, 0.95, a(0.05)], [-0.05, 1.4, a(0.4)], [-0.05, 1.4, a(0.12)], '#ffca28', EMIT); }
      g.m = null;
    });
    seg(100, x => {
      if (x < 50 || x === this.finishAt) return;
      const z = cave ? W - 1.1 : W + 0.4;
      place(x, z, st.coaster ? T.h0(x) : y(x, z), -0.12);
      g.box(0, 0.1, -0.3, 2.0, -0.07, 0.07, '#795548'); g.box(-0.04, 0.06, 1.5, 2.7, -1.25, 1.25, '#795548'); g.box(-0.06, 0.0, 1.58, 2.62, -1.17, 1.17, '#fafafa'); g.text(String(x), -0.075, 2.1, 0, 0.66, '#263238'); g.m = null;
    });
    const gate = (x, txt, col) => {
      if (!(x >= s0 && x < s1)) return;
      place(x, 0, T.h0(x));
      const zz = W - (cave ? 0.7 : 0.2), H = cave ? 4.4 : 5.4;
      for (const s of [-1, 1]) g.box(-0.16, 0.16, -1, H + 1.1, s * zz - 0.16, s * zz + 0.16, col);
      g.box(-0.1, 0.1, H, H + 1.3, -zz, zz, '#fafafa');
      const n = 24, w = (2 * zz) / n;
      for (let i = 0; i < n; i++) for (let j = 0; j < 4; j++) if ((i + j) & 1 && (i < 6 || i >= n - 6)) g.quad([-0.11, H + j * 0.325, -zz + i * w], [-0.11, H + j * 0.325, -zz + (i + 1) * w], [-0.11, H + (j + 1) * 0.325, -zz + (i + 1) * w], [-0.11, H + (j + 1) * 0.325, -zz + i * w], '#151515');
      g.text(txt, -0.12, H + 0.65, 0, 0.9, col); g.m = null;
      for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) { const a = x + j * 0.6, z0 = -R + (i * R) / 8, z1 = z0 + R / 8, c = (i + j) & 1 ? '#151515' : '#fafafa'; g.quad(rel(a, T.h0(a) + 0.05, z0), rel(a + 0.6, T.h0(a + 0.6) + 0.05, z0), rel(a + 0.6, T.h0(a + 0.6) + 0.05, z1), rel(a, T.h0(a) + 0.05, z1), c); }
    };
    gate(3, 'LÄHTÖ', '#2e7d32');
    if (this.finishAt) gate(this.finishAt, 'MAALI', '#c62828');
  }
  scenery(g, chunk, k, s0, s1, place, rel) {
    const T = this.T, st = T.stage, S = this.S, C = st.colors, W = T.wall, n = Math.ceil((((S.n || 0) * CH) / 40) * (this.low ? 0.5 : 1));
    for (const s of [-1, 1]) for (let i = 0; i < n; i++) {
      const id = (k * 64 + i) * 2 + (s > 0 ? 1 : 0), r = q => hash32(id * 5 + q, T.seed + 1201), x = k * CH + ((i + r(1)) / n) * CH;
      if (x < s0 || x < -12 || (st.pits && T.pitAt(x))) continue;
      const z = this.limZ(x, s * (W + 2.6 + r(2) ** 1.7 * 30));
      if (Math.abs(z) < W + 2) continue;
      place(x, z, this.groundY(x, z), r(3) * 6.28);
      let t = st.deco === 'lamp' ? S.extra : st.deco;
      decoGeo(g, t, r(4), r(5), C, id); g.m = null;
    }
    if (st.deco === 'lamp') for (let i = Math.ceil(s0 / 30); i * 30 < s1; i++) { // katuvalot
      const x = i * 30 + 8, s = i & 1 ? 1 : -1, z = s * (W + 1.6);
      if (x < 0) continue;
      place(x, z, this.groundY(x, z)); g.cyl('y', 0, -0.3, 0, 0.12, 6.6, '#8a9199', 6, 0.08); g.tube([[0, 6.2, 0], [0, 6.6, -s * 2.4]], 0.07, '#8a9199', 5); g.box(-0.2, 0.2, 6.5, 6.66, -s * 2.4 - 0.5, -s * 2.4 + 0.5, '#40464d'); g.box(-0.15, 0.15, 6.45, 6.5, -s * 2.4 - 0.42, -s * 2.4 + 0.42, '#fff7c2', EMIT); g.m = null;
    }
  }
  setTrack(world) {
    if (this.T === world.T) return;
    this.clear();
    this.T = world.T; this.S = S3[world.T.stageId] || S3.niitty;
    this.finishAt = world.mode === 'race' ? world.raceLen : 0;
    this.cut();
  }
  stream(cx, view) { // tee puuttuvat palat lähimmästä alkaen, hävitä ohitetut
    const a = Math.max(-1, Math.floor((cx - 26) / CH)), b = Math.floor((cx + view) / CH);
    for (const [k, c] of this.chunks) if (k < a - 1 || k > b + 2) { this.E.free(c.g); this.E.free(c.o); this.E.free(c.f); this.chunks.delete(k); }
    let n = this.chunks.has(Math.max(a, Math.floor(cx / CH))) ? 1 : 99;
    for (let k = a; k <= b && n > 0; k++) if (!this.chunks.has(k)) { this.chunks.set(k, this.buildChunk(k)); n--; }
  }

  // ---------- kamera ----------
  camera(world, dt) {
    const T = this.T, c = this.cam, tgt = world.me || world.follow, st = tgt?.state, snap = c.snap;
    c.snap = false;
    const k = r => (snap ? 1 : 1 - Math.exp(-dt * r)), G = (x, z) => this.groundY(x, clamp(z, -T.wall, T.wall));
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
    this.view = this.low ? 150 : T.hasCeil ? 150 : 250;
    this.VP = mul(perspective((fov * Math.PI) / 180, asp, 0.12, this.view + 260), new Float32Array([r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, 0, 0, 0, 1]));
  }
  // Rata- tai maailmakoordinaatti → ruudun pikselit (nimilaput). null = kameran takana
  project(x, y, z) {
    const p = this.P(x, z), d = [p[0] - this.eye[0], y - this.eye[1], p[1] - this.eye[2]], dot = v => d[0] * v[0] + d[1] * v[1] + d[2] * v[2], w = dot(this.f);
    return w < 0.3 ? null : [this.W / 2 * (1 + dot(this.r) / (w * this.tx)), this.H / 2 * (1 - dot(this.u) / (w * this.ty)), w];
  }

  // ---------- ajoneuvot ----------
  carMesh(vid, col) {
    const key = vid + col;
    if (this.cars.has(key)) return this.cars.get(key);
    const E = this.E, d = dims(vid), g = vehicleGeo(vid, col), def = VEHICLES[vid], wm = new Map();
    const wheel = (r, w) => { const q = r + '/' + w; if (!wm.has(q)) wm.set(q, E.mesh(wheelGeo(d.wheel, r, w, d.rim))); return wm.get(q); };
    const m = { d, body: E.mesh(g.body), hide: E.mesh(g.hide), wheels: d.wheel === 'none' ? [] : def.wheels.map(w => wheel(w.r, w.ax > 0.5 && d.wf || d.ww)),
      rest: def.susLen - Math.min(...def.wheels.map(w => w.ay - w.r)), trailers: (def.trailers || []).map((t, i) => ({ body: E.mesh(wagonGeo(col, i)), wheel: wheel(t.wheels[0].r, d.ww), rest: t.susLen - t.wheels[0].ay + t.wheels[0].r })) };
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
    const E = this.E, st = g.state, m = this.carMesh(g.vid, g.col), d = m.d, def = VEHICLES[g.vid], e = this.eye;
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
  light(u, world) {
    const gl = this.E.gl, st = this.T.stage, C = st.colors, n = st.night || 0, sky = rgb(C.sky[0]), space = st.stars && !n;
    const day = 1 - n * 0.8, sun = st.night ? 0.12 * (1 - n) + 0.05 : space ? 0.95 : st.pits ? 0.45 : st.sun ? 0.62 : 0.38, amb = (space ? 0.42 : st.pits ? 0.72 : st.sun ? 0.62 : 0.76) * day;
    const as = mix('#ffffff', st.pits ? [1, 0.7, 0.6] : sky, space ? 0.1 : 0.3).map(v => v * amb), ag = mix('#ffffff', C.ground, 0.5).map(v => v * amb * 0.72);
    gl.uniform3fv(u.uSun, SUN); gl.uniform3f(u.uSunCol, sun, sun * 0.96, sun * 0.86); gl.uniform3fv(u.uAmbS, as); gl.uniform3fv(u.uAmbG, ag);
    gl.uniform3fv(u.uFog, this.fog); gl.uniform2f(u.uFogR, this.view * (space ? 0.55 : 0.3), this.view * 0.97); gl.uniform1f(u.uAlpha, 1); gl.uniform1f(u.uT, this.time % 1000);
    if (u.uCam) gl.uniform3fv(u.uCam, this.eye);
    if (!this.night) return;
    const e = this.eye, hl = [], hd = [], list = [world.me || world.follow, ...world.ghosts].filter((g, i, a) => g?.state && a.indexOf(g) === i).slice(0, 3);
    for (let i = 0; i < 3; i++) {
      const g = list[i];
      if (!g) { hl.push(0, 0, 0, 0); hd.push(1, 0, 0); continue; }
      const M = this.bodyMat(g.state, g.vid).world, x = VEHICLES[g.vid].w * 0.5, y = 0.35;
      hl.push(this.bp[0] + M[0] * x + M[4] * y - e[0], this.bp[1] + M[1] * x + M[5] * y - e[1], this.bp[2] + M[2] * x + M[6] * y - e[2], i ? 0.7 : 1.15);
      hd.push(...norm([M[0] - M[4] * 0.05, M[1] - M[5] * 0.05, M[2] - M[6] * 0.05]));
    }
    gl.uniform4fv(u.uHL, hl); gl.uniform3fv(u.uHD, hd);
    const pl = [], cx = this.cam.x + 8, L = [];
    for (const c of this.chunks.values()) L.push(...c.lights);
    L.sort((a, b) => Math.abs(a[0] - cx - 8) - Math.abs(b[0] - cx - 8));
    for (let i = 0; i < 4; i++) { const l = L[i]; if (!l) { pl.push(0, 0, 0, 0); continue; } const p = this.P(l[0], l[2]); pl.push(p[0] - e[0], l[1] - e[1], p[1] - e[2], l[3]); }
    gl.uniform4fv(u.uPL, pl);
  }

  // world = { T, P, stage, mode, raceLen, me, follow, ghosts, time, meteors, craterHits, fly }
  draw(world, dt) {
    if (!this.ok || this.lost) return;
    const { E } = this, gl = E.gl, st = world.stage;
    this.setTrack(world);
    this.time = world.time;
    for (const g of [world.me, ...world.ghosts]) if (g?.state) this.tow(g);
    this.camera(world, dt);
    this.stream(this.cam.x + 10, this.view);
    this.night = !!st.night;
    const C = st.colors;
    this.fog = st.ceiling ? rgb('#120b06') : st.stars && !st.night ? mix(C.sky[1], '#000000', 0.3) : rgb(C.sky[1]);
    // tarkkuus joustaa, jos laite ei pysy perässä
    this.ft = (this.ft || 0) + dt; this.fn = (this.fn || 0) + 1;
    if (this.fn >= 50) { if (this.ft / this.fn > 0.027 && this.q > 0.5) { this.q *= 0.84; this.resize(); } this.ft = this.fn = 0; }

    gl.viewport(0, 0, this.c.width, this.c.height);
    gl.clearColor(...this.fog, 1); gl.depthMask(true); gl.disable(gl.BLEND);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const e = this.eye, off = o => T4(o.x - e[0], o.y - e[1], o.z - e[2]);
    // maa
    let u = E.use(E.prog('gnd', this.night));
    gl.uniformMatrix4fv(u.uVP, false, this.VP); this.light(u, world);
    gl.uniform3fv(u.uRoad, rgb(this.S.road)); gl.uniform3fv(u.uTop, rgb(this.S.top)); gl.uniform3fv(u.uDirt, rgb(this.S.dirt || C.ground)); gl.uniform2f(u.uRd, this.T.road, this.S.kind || 0);
    for (const c of this.chunks.values()) E.drawGround(c.g, off(c.org));
    // kiinteät kohteet
    u = E.use(E.prog('obj', this.night));
    gl.uniformMatrix4fv(u.uVP, false, this.VP); this.light(u, world);
    for (const c of this.chunks.values()) { const M = off(c.org); E.draw(c.o, M); E.draw(c.f, M); }
    const at = (x, y, z) => { const p = this.P(x, z); return T4(p[0] - e[0], y - e[1], p[1] - e[2]); }, th = x => this.T.pose(x).th;
    const a = this.cam.x + 2.5, b = this.cam.x + Math.min(this.view, 190);
    if (world.P) {
      for (const c of world.P.coins) if (!c.taken && c.x > a && c.x < b) E.draw(this.mCoin[c.v], chain(at(c.x, c.y, c.z), yaw(world.time * 2.6 + c.x * 0.7)));
      for (const f of world.P.fuel) if (!f.taken && f.x > a && f.x < b) E.draw(this.mFuel, chain(at(f.x, f.y + 0.1 + Math.sin(world.time * 3 + f.x) * 0.1, f.z), yaw(th(f.x) + world.time * 1.4)));
    }
    if (this.T.stage.obst?.meteor) for (const o of this.T.obstsIn(a, b)) { const hit = o.meteor && world.craterHits?.get(o.c); if (hit != null && hit !== false) E.draw(world.time - hit < 4 ? this.mHot : this.mMeteor, at(o.c, this.T.heightAt(o.c, o.z) + 0.4, o.z)); }
    for (const m of world.meteors || []) { const t = Math.min(1, m.t / m.T); E.draw(this.mHot, chain(at(lerp(m.sx, m.tx, t), lerp(m.sy, m.ty, t), m.tz || 0), S4(1.3))); }
    // ajoneuvot: läpikuultavaksi, jos toinen auto on kameran ja oman auton välissä
    const me = world.me || world.follow, fade = [];
    for (const g of world.ghosts) {
      if (!g.state || g.state.x < this.cam.x - 8 || g.state.x > this.cam.x + this.view) continue;
      const mine = me && g !== me ? me.state : null;
      if (mine && g.state.x < mine.x + (this.inCar ? 5 : 1.5) && Math.abs(g.state.z - mine.z) < 3.4) fade.push(g); else if (!(this.inCar && g === me)) this.drawCar(g);
    }
    if (world.me && !this.inCar) this.drawCar(world.me);
    // taivas
    u = E.use(E.prog('sky'));
    const F = this.f, sc = (v, k) => v.map(q => q * k), dim = 1 - (st.night || 0) * 0.35;
    gl.uniform3fv(u.uF, F); gl.uniform3fv(u.uR, sc(this.r, this.tx)); gl.uniform3fv(u.uU, sc(this.u, this.ty));
    const cv = c => (st.ceiling ? this.fog : rgb(c));
    gl.uniform3fv(u.uS0, cv(C.sky[0])); gl.uniform3fv(u.uS1, this.fog); gl.uniform3fv(u.uFar, cv(C.far)); gl.uniform3fv(u.uMid, cv(C.mid)); gl.uniform3fv(u.uLow, st.ceiling ? this.fog : tint(st.coaster ? '#74bd5b' : this.S.top, -0.15).map(v => v * (st.night ? 0.12 : 1)));
    gl.uniform1f(u.uT, this.time % 1000); gl.uniform1f(u.uStars, st.stars ? 1 : 0); gl.uniform1f(u.uCloud, !this.low && !st.stars && !st.night && !st.ceiling && !st.pits ? 1 : 0);
    const earth = st.stars && !st.moon;
    gl.uniform3fv(u.uDisc, earth ? norm([0.86, 0.36, 0.35]) : st.moon ? norm([0.86, 0.34, 0.3]) : norm([0.8, 0.42, -0.42])); gl.uniform1f(u.uDiscR, st.stars ? 0.075 : st.sun ? 0.05 : 0);
    gl.uniform3fv(u.uDiscCol, earth ? rgb('#4b8fe8') : st.moon ? rgb('#f3f1dc').map(v => v * dim) : [1, 0.96, 0.8]);
    gl.depthMask(false); E.drawSky();
    // läpikuultavat: varjot, valokeilat, haamut, hiukkaset
    u = E.use(E.prog('obj', this.night));
    gl.enable(gl.BLEND); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-2, -4);
    for (const g of [world.me, ...world.ghosts]) {
      if (!g?.state || g.state.x < this.cam.x - 6 || g.state.x > this.cam.x + 120) continue;
      const s = g.state, d = dims(g.vid), blob = (x, z, l, y) => {
        const gy = this.T.h0(x), sl = (this.T.h0(x + 1) - this.T.h0(x - 1)) / 2, alt = Math.max(0, y - gy - 0.8);
        gl.uniform1f(u.uAlpha, 0.62 * clamp(1 - alt / 12, 0.12, 1));
        E.draw(this.mShadow, chain(at(x, Math.max(gy, Math.abs(z) < 90 ? this.T.heightAt(x, z) - 0.1 : gy) + 0.06, z), yaw(th(x) + s.psi), pitch(Math.atan(sl)), S4(l, 1, d.hw * 1.25)));
      };
      blob(s.x, s.z, VEHICLES[g.vid].w * 0.62, s.y);
      (s.trailers || []).forEach((t, i) => blob(t.x, s.tz?.[i]?.z ?? s.z, 1.4, t.y));
    }
    gl.disable(gl.POLYGON_OFFSET_FILL);
    if (world.P) for (const f of world.P.fuel) if (!f.taken && f.x > a && f.x < b + 40) { gl.uniform1f(u.uAlpha, 0.8 + 0.2 * Math.sin(world.time * 4)); E.draw(this.mBeam, at(f.x, f.y - 0.6, f.z)); }
    if (fade.length) { gl.depthMask(true); gl.uniform1f(u.uAlpha, 0.35); for (const g of fade) this.drawCar(g); gl.depthMask(false); }
    this.drawParts(dt);
    gl.disable(gl.BLEND); gl.depthMask(true);
    if (this.inCar) { // oma auto ohjaamosta: aina maaston päällä
      gl.clear(gl.DEPTH_BUFFER_BIT);
      u = E.use(E.prog('obj', this.night)); gl.uniform1f(u.uAlpha, 1);
      this.drawCar(world.me || world.follow, true);
    }
  }
  drawParts(dt) {
    const v = [], { r, u, eye: e } = this;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) { this.particles.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vy -= 2 * dt;
      const w = this.P(p.x, p.z), x = w[0] - e[0], y = p.y - e[1], z = w[1] - e[2], t = p.life / p.max, s = p.size * (2.1 - 1.2 * t);
      if (x * this.f[0] + y * this.f[1] + z * this.f[2] < 0.4) continue;
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) v.push(x + (r[0] * a + u[0] * b) * s, y + (r[1] * a + u[1] * b) * s, z + (r[2] * a + u[2] * b) * s, p.col[0], p.col[1], p.col[2], t * 0.75, a, b);
    }
    if (!v.length) return;
    const U = this.E.use(this.E.prog('prt'));
    this.E.gl.uniformMatrix4fv(U.uVP, false, this.VP);
    this.E.drawParticles(v);
  }
}
