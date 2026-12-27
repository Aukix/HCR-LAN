// 3D-radan palojen rakentaminen: maasto, reunat, esteet ja maisema valmiiksi puskureiksi.
// Ei koske WebGL:ään eikä sivuun, joten tätä voi ajaa myös taustasäikeessä (chunkworker.js) – ajo ei nyi.
import { Geo, tint, mix, packGeo, packGround, EMIT, LAVA, WATER } from './gl3.js';
import { obstacleGeo, bridgeGeo, decoGeo } from './models3d.js';
import { hash32, noise, smooth01, clamp } from './world.js';

export const CH = 20; // radan palan pituus (m): pieni pala = ei nykäystä puhelimessa
// Kenttien 3D-ilme. road/top: ajoradan ja reunan väri, kind: 0 maa, 1 asfaltti, 2 jää, 3 lankut.
// side: vasemman ja oikean puolen kaltevuus, bumpy: kumpujen koko, edge: reunan merkintä, n: koristeita / 40 m / puoli.
export const S3 = {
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
const lerp = (a, b, t) => a + (b - a) * t;
const norm = v => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export class ChunkBuilder {
  constructor(T, low, finishAt) { this.T = T; this.S = S3[T.stageId] || S3.niitty; this.low = low; this.finishAt = finishAt; }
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
    const T = this.T, st = T.stage, S = this.S, C = st.colors, W = T.wall, R = T.road;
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
        verts.push(q[0], q[1], q[2], n[0], n[1], n[2], t[0], t[1], t[2], warn, x - Math.floor(s0 / 80 + 1e-6) * 80, z);
        if (i < nr - 1 && j < nc - 1) { const a = i * nc + j; idx.push(a, a + nc, a + 1, a + 1, a + nc, a + nc + 1); }
      }
    }
    // kaukopaloille harvempi verkko samoista pisteistä (joka 4. rivi; reunarivit säilyvät, joten saumat eivät repeä)
    const near = idx.length, sk = this.low ? 2 : 4;
    for (let i = 0; i < nr - 1; i += sk) { const e = Math.min(i + sk, nr - 1); for (let j = 0; j < nc - 1; j++) { const a = i * nc + j, b = e * nc + j; idx.push(a, b, a + 1, a + 1, b, b + 1); } }
    chunk.ground = packGround(verts); chunk.idx = new Uint16Array(idx); chunk.near = near;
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
    chunk.solid = g.empty ? null : packGeo(g); chunk.fluid = f.empty ? null : packGeo(f);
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
}
