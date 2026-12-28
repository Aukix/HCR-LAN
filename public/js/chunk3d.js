// 3D-radan palojen rakentaminen: maasto, reunat, esteet ja maisema valmiiksi puskureiksi.
// Ei koske WebGL:ään eikä sivuun, joten tätä voi ajaa myös taustasäikeessä (chunkworker.js) – ajo ei nyi.
import { Geo, tint, mix, packGeo, packGround, EMIT, LAVA, WATER } from './gl3.js';
import { obstacleGeo, bridgeGeo, decoGeo, ropeBridgeGeo } from './models3d.js';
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
  viidakko: { road: '#8d6742', top: '#43a038', edge: 'stones', side: [0.55, 0.3], n: 13, bumpy: 0.9, pit: [0.42, 0.36, 0.26], water: '#2f8c8a' },
  kaupunki: { road: '#5b6274', top: '#6d7488', edge: 'roof', n: 0, pit: [0.2, 0.2, 0.26] },
  jarvi: { road: '#c4e4f3', top: '#f2fafe', dirt: '#9fc9de', kind: 2, edge: 'poles', side: [0.03, 0.03], bumpy: 0.3, n: 4, pit: [0.36, 0.5, 0.6], water: '#1d5f86' },
  karkkimaa: { road: '#e9b98a', top: '#ff9fd2', dirt: '#8a5636', edge: 'candy', n: 7, bumpy: 1.1 },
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
      if (T.stage.obst) T.each(x, o => { if (o.type === 'crater') d += T.partH(o, x, z); else if (o.type === 'hump' || o.type === 'ditch') d += T.partH(o, x, z); else if (o.type === 'bog') d += T.partH(o.bridge ? { ...o, bridge: false } : o, x, z); });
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
    if (T.deck) half.push(W);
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
      const hx = T.h0(x), warn = pit && !pit.bridge && x < pit.a && x > pit.a - 3.5 || rp && x > rp.p + rp.len * 0.62 ? 1 : 0;
      for (let j = 0; j < nc; j++) {
        const at = (a, b) => pos[(i + 1 + a) * nc + clamp(j + b, 0, nc - 1)], q = at(0, 0), u = at(1, 0), d = at(-1, 0), r = at(0, 1), l = at(0, -1);
        const n = norm(cross([r[0] - l[0], r[1] - l[1], r[2] - l[2]], [u[0] - d[0], u[1] - d[1], u[2] - d[2]]));
        const z = cols[j], dep = Math.abs(z) <= W ? q[1] + org.y - hx : 0;
        let t = [0.5, 0.5, 0.5];
        if (dep > 0.05 && (st.road || st.roofs) && T.obstAt(x)?.type === 'hump') { t = [0.62, 0.5, 0.12]; } // hidastetöyssyt keltaisiksi
        else if (dep > 0.03 && T.obstAt(x)?.type === 'hump') t = t.map(v => v * (0.8 + dep * 1.5)); // aallot erottuvat: harjat vaaleina
        if (dep < -0.1) t = t.map(v => v * (1 + Math.max(-0.35, dep * 0.3)));
        if (pit && x > pit.a - 0.3) t = S.pit || [0.42, 0.3, 0.27];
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
    if (st.later) for (const o of T.obstsIn(s0, s1 + 12)) if ((o.type === 'hump' || o.type === 'ditch') && inC(o.c - o.w / 2 - 3)) for (const q of [-1, 1]) this.sign(g, place, o.c - o.w / 2 - 3, q * (R + 1.3));
    for (const o of st.obst ? T.obstsIn(s0, s1) : []) {
      if (!inC(o.c)) continue;
      if (o.type === 'bog') {
        const lv = Math.min(T.h0(o.a), T.h0(o.b)) - 0.1, zz = [-W - 2, -W / 2, 0, W / 2, W + 2];
        for (let i = 0; i < 4; i++) f.quad(rel(o.a - 0.3, lv, zz[i]), rel(o.b + 0.3, lv, zz[i]), rel(o.b + 0.3, lv, zz[i + 1]), rel(o.a - 0.3, lv, zz[i + 1]), '#46552a', WATER);
        if (o.bridge) { const a = o.a - 0.6, b = o.b + 0.6, pa = this.P(a, o.zb), pb = this.P(b, o.zb); g.at(pa[0] - org.x, 0, pa[1] - org.z, Math.atan2(pb[1] - pa[1], pb[0] - pa[0])); bridgeGeo(g, Math.hypot(pb[0] - pa[0], pb[1] - pa[1]), T.h0(a) + 0.14 - org.y, T.h0(b) + 0.14 - org.y, o.hwb); g.m = null; }
        for (const e of [o.a - 0.4, o.b + 0.4]) for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const z = s * (R + 0.4 + i * 1.1); place(e, z, this.groundY(e, z)); decoGeo(g, 'reed', 0.1, (i * 0.31 + e) % 1, C, i); }
      } else if (o.type !== 'crater' && o.type !== 'hump' && o.type !== 'ditch' && !o.skin) { place(o.c, o.z, T.h0(o.c), 0, 1, Math.atan(slope(o.c))); obstacleGeo(g, o, 0, C); }
      g.m = null;
    }
    if (st.weak) this.weakIce(g, s0, s1, place, rel);
    for (const pit of T.pitsIn(s0 - 20, s1 + 20)) {
      if (!inC(pit.a)) continue;
      if (pit.bridge) { ropeBridgeGeo(g, pit, (x, dz, dy) => rel(x, T.deckY(pit, x) + dy, pit.zb + dz)); }
      if (st.pits.kind === 'gap') { // katu talojen välissä: pimeää ja autojen valoja
        const y0 = pit.level - 5, r = q => hash32(Math.round(pit.a) * 7 + q, T.seed + 71);
        g.quad(rel(pit.a - 1, y0, -W), rel(pit.b + 1, y0, -W), rel(pit.b + 1, y0, W), rel(pit.a - 1, y0, W), '#0b0d18');
        for (let i = 0; i < 6; i++) { const x = pit.a + 0.8 + (i % 2) * (pit.w - 1.6), z = (r(i) * 2 - 1) * (W - 1); g.quad(rel(x - 0.2, y0 + 0.1, z), rel(x + 0.2, y0 + 0.1, z), rel(x + 0.2, y0 + 0.1, z + 0.5), rel(x - 0.2, y0 + 0.1, z + 0.5), i % 2 ? '#ff4d4d' : '#fff3c4', EMIT); }
        continue;
      }
      const zz = [-W - 34, -W - 14, -W, 0, W, W + 14, W + 34], m = (pit.a + pit.b) / 2;
      for (const [a, b] of [[pit.a - 0.4, m], [m, pit.b + 0.4]]) for (let i = 0; i < 6; i++) f.quad(rel(a, pit.level, this.limZ(a, zz[i])), rel(b, pit.level, this.limZ(b, zz[i])), rel(b, pit.level, this.limZ(b, zz[i + 1])), rel(a, pit.level, this.limZ(a, zz[i + 1])), S.water || '#ff7a1a', S.water ? WATER : LAVA);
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
      else if (S.edge === 'candy') seg(6, (x, i) => { // polkagrisit
        const z = s * (W + 0.7); place(x, z, y(x, z), s * 1.57);
        for (let q = 0; q < 6; q++) g.cyl('y', 0, -0.2 + q * 0.32, 0, 0.11, 0.32, q & 1 ? '#ffffff' : i & 1 ? '#e53965' : '#2bb5c9', 6, 0.11, { caps: false });
        for (let q = 0; q < 4; q++) { const a = (q / 4) * 3.14, b = ((q + 1) / 4) * 3.14, P = t => [0.26 - Math.cos(t) * 0.26, 1.7 + Math.sin(t) * 0.3, 0]; g.tube([P(a), P(b)], 0.11, q & 1 ? '#ffffff' : i & 1 ? '#e53965' : '#2bb5c9', 6); }
        g.m = null;
      });
      else if (S.edge === 'stones') seg(5, (x, i) => { if (skip(x)) return; const r = hash32(i * 2 + (s > 0), T.seed + 88), z = s * (W + 0.7 + r * 0.5); place(x, z, y(x, z), r * 6); g.sph(0, -0.1, 0, 0.55 + r * 0.45, tint(C.stone, r * 0.3 - 0.1), { seg: 6, sy: 0.9, jit: 0.4, seed: r * 90, half: true }); g.m = null; });
    }
    if (st.roofs) this.city(g, chunk, s0, s1, place, rel);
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
      const d = Math.sign(k), z = -d * (W + (T.deck ? 0.5 : 1.3)); // d = +1: tie kääntyy oikealle
      place(x, z, T.deck ? T.h0(x) + 0.4 : y(x, z), d * 0.35);
      g.box(0, 0.08, -0.3, 1.0, -0.06, 0.06, '#555555'); g.box(-0.02, 0.05, 0.9, 1.9, -0.95, 0.95, '#1c1c1c');
      for (const o of [-0.45, 0.35]) { const a = z0 => o + d * z0; g.quad([-0.05, 1.85, a(-0.2)], [-0.05, 1.85, a(0.05)], [-0.05, 1.4, a(0.4)], [-0.05, 1.4, a(0.12)], '#ffca28', EMIT); g.quad([-0.05, 0.95, a(-0.2)], [-0.05, 0.95, a(0.05)], [-0.05, 1.4, a(0.4)], [-0.05, 1.4, a(0.12)], '#ffca28', EMIT); }
      g.m = null;
    });
    seg(100, x => {
      if (x < 50 || x === this.finishAt) return;
      const z = cave ? W - 1.1 : W + 0.4;
      if (T.pitAt(x)) return;
      place(x, z, T.deck ? T.h0(x) : y(x, z), -0.12);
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
  // Keltainen varoituskolmio tien reunaan
  sign(g, place, x, z) {
    const y = this.T.h0(x);
    place(x, z, y); g.box(0, 0.08, -0.3, 1.3, -0.05, 0.05, '#6d4c41'); g.m = null;
    place(x - 0.03, z, y + 1.6); g.tri([0, -0.55, -0.7], [0, -0.55, 0.7], [0, 0.7, 0], '#d32f2f', EMIT); g.tri([-0.02, -0.42, -0.5], [-0.02, -0.42, 0.5], [-0.02, 0.48, 0], '#ffeb3b', EMIT); g.text('!', -0.04, -0.06, 0, 0.6, '#111111', EMIT); g.m = null;
  }
  // Heikko jää: tumma, säröinen laikku tien poikki ja varoituskyltit
  weakIce(g, s0, s1, place, rel) {
    const T = this.T, W = T.wall, y = (x, d) => T.h0(x) + d;
    for (let x = s0; x < s1; x++) {
      const w = T.weakAt(x + 0.02) || T.weakAt(x + 0.98);
      if (!w) continue;
      const a = Math.max(w.a, x), b = Math.min(w.b, x + 1);
      for (let j = -4; j < 4; j++) { const z0 = (j * W) / 4, z1 = z0 + W / 4; g.quad(rel(a, y(a, 0.05), z0), rel(b, y(b, 0.05), z0), rel(b, y(b, 0.05), z1), rel(a, y(a, 0.05), z1), tint('#5f9fc0', (hash32(x * 9 + j, T.seed + 41) - 0.5) * 0.22)); }
      for (let i = 0; i < 2; i++) { // säröt
        const r = q => hash32(x * 11 + i * 5 + q, T.seed + 43), z = (r(1) * 2 - 1) * (W - 1), dz = (r(2) - 0.5) * 3, q = 0.05;
        g.quad(rel(x + 0.05, y(x, 0.08), z), rel(x + 0.95, y(x + 0.95, 0.08), z + dz), rel(x + 0.95, y(x + 0.95, 0.08), z + dz + q), rel(x + 0.05, y(x, 0.08), z + q), '#f4fbff');
      }
      if (Math.floor(w.a) === x) for (const s of [-1, 1]) {
        this.sign(g, place, w.a - 5, s * (W - 0.4));
      }
    }
  }
  // Kaupunki: ajetaan talojen katoilla. Kaide, talojen seinät ja naapuritalot ikkunoineen.
  city(g, chunk, s0, s1, place, rel) {
    const T = this.T, W = T.wall, NEON = ['#ff3d9a', '#29e0ff', '#b26bff', '#ffd23d', '#4dff9d'];
    const bk = x => { const r = T.stage.pits; let k = Math.floor((x - r.start) / r.every); if (k >= 0) { const p = T.pitSpan(k); if (x > p.a + p.w / 2) k++; } return Math.max(0, k); };
    for (let x = s0; x < s1 - 0.01; x += 2) {
      const e = Math.min(x + 2, s1), pit = T.pitAt(x + 1) || T.pitAt(x) || T.pitAt(e), id = bk(x + 1), neon = NEON[Math.floor(hash32(id, T.seed + 61) * 5)];
      for (const s of [-1, 1]) {
        const A = T.h0(x), B = T.h0(e), P = (q, h, z = W) => rel(q ? e : x, (q ? B : A) + h, s * z);
        if (!pit || e < pit.a) {
          g.quad(P(0, 0), P(1, 0), P(1, 0.55), P(0, 0.55), '#7d8598'); g.quad(P(0, 0.55), P(1, 0.55), P(1, 0.55, W + 0.35), P(0, 0.55, W + 0.35), '#9aa2b5');
          g.quad(P(0, 0.3, W - 0.02), P(1, 0.3, W - 0.02), P(1, 0.42, W - 0.02), P(0, 0.42, W - 0.02), neon, EMIT);
          g.quad(P(0, 0.55, W + 0.35), P(1, 0.55, W + 0.35), P(1, -24, W + 0.35), P(0, -24, W + 0.35), '#23263a');
        }
      }
    }
    // päätyjen seinät kuilun reunoille
    for (const pit of T.pitsIn(s0 - 20, s1 + 20)) for (const x of [pit.a, pit.b]) if (x >= s0 && x < s1) { const q = x === pit.a ? x + 0.25 : x - 0.25, h = T.h0(x === pit.a ? x - 0.3 : x + 0.3); for (let z = -W + 1; z < W - 1; z += 2.2) for (let j = 0; j < 3; j++) if (hash32(Math.round(z * 10 + j * 77 + x), T.seed + 66) < 0.55) g.quad(rel(q, h - 2.2 - j * 1.7, z), rel(q, h - 2.2 - j * 1.7, z + 1.1), rel(q, h - 1.3 - j * 1.7, z + 1.1), rel(q, h - 1.3 - j * 1.7, z), '#ffd98a', EMIT); }
    // naapuritalot
    const D = 14;
    for (let i = Math.ceil(s0 / D); i * D < s1; i++) for (const s of [-1, 1]) for (let row = 0; row < (this.low ? 1 : 2); row++) {
      const r = q => hash32((i * 2 + (s > 0)) * 31 + row * 13 + q, T.seed + 1301), x = i * D + r(1) * 4, z = this.limZ(x, s * (W + 11 + row * 20 + r(2) * 7));
      if (x < -10 || Math.abs(z) < W + 9) continue;
      const w = 4 + r(3) * 2, d = 4 + r(4) * 3, h0 = T.h0(x) * 0.5, top = h0 + (row ? 4 : -3) + r(5) * (row ? 22 : 13), base = -30, col = tint('#262b44', (r(6) - 0.5) * 0.4);
      place(x, z, 0, 0); const f = s * -d; // julkisivu tielle päin
      g.box(-w, w, base, top, -d, d, col); g.box(-w - 0.15, w + 0.15, top, top + 0.4, -d - 0.15, d + 0.15, tint(col, 0.25));
      const lit = ['#ffd98a', '#ffe9b8', '#9fd8ff'][Math.floor(r(7) * 3)];
      for (let j = 0; j < (row ? 5 : 6); j++) for (let c = 0; c < 4; c++) {
        const y = top - 1.6 - j * 2.1, on = q => hash32(Math.floor(r(8) * 1e5) + j * 8 + c + q * 50, 7) < 0.5;
        if (on(0)) { const x0 = -w + 0.6 + (c * (2 * w - 1)) / 4; g.quad([x0, y, f * 1.004], [x0 + 1, y, f * 1.004], [x0 + 1, y + 1, f * 1.004], [x0, y + 1, f * 1.004], lit, EMIT); }
        if (!row && on(1)) { const z0 = -d + 0.5 + (c * (2 * d - 1)) / 4; g.quad([-w - 0.02, y, z0], [-w - 0.02, y, z0 + 1], [-w - 0.02, y + 1, z0 + 1], [-w - 0.02, y + 1, z0], lit, EMIT); }
      }
      if (r(9) < 0.5) { // neonkyltti katolla
        const n = NEON[Math.floor(r(10) * 5)], q = Math.floor(r(11) * 3), y = top + 1.7;
        g.box(-0.08, 0.08, top, y, f * 0.5 - 0.08, f * 0.5 + 0.08, '#444a5c');
        if (q === 0) g.text(['HOTEL', 'TAXI', 'KAHVI', 'RALLI', 'LAHTI'][Math.floor(r(12) * 5)], -0.1, y + 0.9, f * 0.5, 1.8, n, EMIT);
        else if (q === 1) { g.sph(0, y + 0.8, f * 0.5, 0.9, n, { seg: 8, mt: EMIT }); } else { g.box(-0.1, 0.1, y, y + 2.2, f * 0.5 - 1.6, f * 0.5 + 1.6, '#12142a'); for (const t of [0.15, 2.0]) g.box(-0.14, 0.14, y + t - 0.1, y + t + 0.1, f * 0.5 - 1.6, f * 0.5 + 1.6, n, EMIT); g.text('MM', -0.16, y + 1.1, f * 0.5, 1.2, '#ffffff', EMIT); }
      }
      g.m = null;
    }
    for (let i = Math.ceil(s0 / 34); i * 34 < s1; i++) { // kattovalot
      const x = i * 34 + 10, s = i & 1 ? 1 : -1;
      if (x >= s1 || T.pitAt(x)) continue;
      const n = NEON[Math.floor(hash32(i, T.seed + 62) * 5)], z = s * (W - 0.35);
      place(x, z, T.h0(x)); g.cyl('y', 0, 0, 0, 0.09, 4.2, '#6b7285', 6, 0.07); g.sph(0, 4.3, 0, 0.3, n, { seg: 7, mt: EMIT }); g.m = null;
      chunk.lights.push([x, T.h0(x) + 3.6, s * (W - 1.2), 15]);
    }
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
