// Maasto, kerättävät esineet ja ajoneuvofysiikka.
import { STAGES, AIR_GRAVITY, BROKEN, VEHICLES, WEATHER, WEATHER_FROM, WEATHER_SEG } from '../shared/data.js';

export function hash32(i, seed) {
  let h = Math.imul(i ^ 0x27d4eb2d, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const lat = (i, s) => hash32(i, s) * 2 - 1;
export function noise(x, s) {
  const i = Math.floor(x), t = x - i;
  const p0 = lat(i - 1, s), p1 = lat(i, s), p2 = lat(i + 1, s), p3 = lat(i + 2, s);
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
}
export const smooth01 = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// Vaikeutumisen tahti: mäet, kuopat ja esteet kasvavat kuin matkaa olisi takana PACE-kertainen määrä.
// Kentän oma pace hidastaa tai nopeuttaa sitä (esim. Karkkimaa pienimmille).
export const PACE = { k: 2.2 };
export const hardX = (st, x) => x * PACE.k * (st.pace ?? 1);
// Vaikeutuminen pitkällä matkalla (vaikeusmetreinä): 0 ennen 2500, ~1 kun 6000, jatkaa hitaasti kasvuaan (max 1.6)
export const LATE = { start: 2500, len: 3500, big: 0.3, mid: 0.8, small: 1.6 };
export function lateHard(x) {
  return smooth01((x - LATE.start) / LATE.len) + Math.min(0.6, Math.max(0, x - LATE.start - LATE.len) / 8000);
}

// Töyssyt (kolme aaltoa) ja oja: koko tien levyisiä
export const waveH = (o, x) => { const t = (x - o.c) / o.w + 0.5; return t <= 0 || t >= 1 ? 0 : o.type === 'hump' ? o.h * (0.5 - 0.5 * Math.cos(t * 6 * Math.PI)) : -o.h * Math.min(smooth01(t / 0.42), smooth01((1 - t) / 0.58)); }; // ojan nousureuna on loivempi
export const OBST_SEG = 28, BOG_DRAG = 4.5;
// Suonsilmän syvyys kohdassa x: loiva painanne, jonka poistumisreuna on loivempi – auto vajoaa ja nousee pehmeästi eikä pomppaa
export const bogDip = (o, x) => o.h * 0.6 * Math.min(smooth01((x - o.a) / (o.w * 0.4)), smooth01((o.b - x) / (o.w * 0.6)));
// Kolikon korkeus kuopan päällä: hypyn kaaressa, ei kuopan pohjalla
export const overPit = (p, x) => { const t = clamp((x - p.a) / p.w, 0, 1); return p.ya + (p.yb - p.ya) * t + 1.6 + 1.5 * Math.sin(t * Math.PI); };
// Pitkospuiden korkeus maasta: päät viistottu
export const plankUp = (o, x) => 0.12 * smooth01(Math.min(x - o.a + 0.6, o.b + 0.6 - x) / 1.2);

export class Terrain {
  constructor(stageId, seed) {
    this.stageId = stageId;
    this.stage = STAGES[stageId];
    this.seed = seed >>> 0;
    this.dx = 0.5;
    this.x0 = -60;
    this.h = [];
  }
  base(x) {
    if (x < -6) { const d = -6 - x; return this.base(-6) + d * d * 0.3 + d * 0.4; }
    const st = this.stage;
    let h = 0;
    const xp = hardX(st, Math.max(0, x));
    const L = lateHard(xp) * (st.late ?? 1), last = st.octaves.length - 1;
    st.octaves.forEach((o, k) => {
      // pitkällä matkalla: isot mäet hieman isommiksi, keskikokoiset jyrkemmiksi, pinta kuoppaisemmaksi
      const boost = 1 + L * (k === 0 ? LATE.big : k === last ? LATE.small : LATE.mid);
      const amp = Math.min(o.max, o.a * (1 + xp * o.g)) * boost;
      let n = noise(x / o.wl + k * 31.7, (this.seed + k * 7919) | 0);
      if (o.ridge) n = (1 - Math.abs(n)) * 1.6 - 0.8;
      h += amp * n;
    });
    const ramp = smooth01((x - 12) / 45);
    if (st.roofs) h += this.roofLevel(x);
    return h * ramp + st.trend * Math.max(0, x - 30) * smooth01((x - 30) / 80);
  }
  // Hyppyri (Valtatie): palauttaa {p, len, h} jos x osuu hyppyrin kohdalle
  rampAt(x) {
    const r = this.stage.ramps;
    if (!r || x < r.start) return null;
    const k = Math.floor((x - r.start) / r.every);
    const p = r.start + k * r.every + hash32(k, this.seed + 31) * (r.every - r.len - 40);
    if (x < p || x >= p + r.len) return null;
    return { p, len: r.len, h: r.h * Math.min(1.7, 1 + k * 0.05) };
  }
  // Laavakuoppa (Tulivuori): {a, b, kick, level}
  // kind: laava (oletus), 'water' tai 'gap' (kattojen väli). bridge: leveä kuoppa, jonka yli mennään siltaa pitkin.
  pitSpan(k) { // paikka ja leveys ilman korkeuksia
    const r = this.stage.pits, bridge = !!r.bridge && hash32(k, this.seed + 78) < r.bridge;
    const a = r.start + k * r.every + r.kick + 20 + hash32(k, this.seed + 77) * (r.every - r.kick - 60);
    return { a, bridge, w: bridge ? r.bw0 + hash32(k, this.seed + 79) * (r.bw1 - r.bw0) : Math.min(r.wMax, r.w0 + hardX(this.stage, a) * r.wInc) };
  }
  pitK(k) {
    const pc = (this.pitCache ||= new Map());
    let p = pc.get(k);
    if (p) return p;
    const r = this.stage.pits, { a, w, bridge } = this.pitSpan(k), b = a + w;
    const level = Math.min(this.base(a), this.base(b)) - r.depth * 0.45;
    p = { type: 'pit', a, b, c: (a + b) / 2, w, kick: r.kick, kickH: bridge ? 0 : r.kickH, depth: r.depth, level, bridge, sag: r.sag || 0, zb: (hash32(k, this.seed + 80) * 2 - 1) * 2.8, hwb: 2.4, ya: this.base(a - 0.8), yb: this.base(b + 0.8) };
    pc.set(k, p);
    return p;
  }
  // Riippusillan pinta kohdassa x (roikkuu keskeltä)
  deckY(p, x) { const t = clamp((x - p.a + 0.8) / (p.w + 1.6), 0, 1); return p.ya + (p.yb - p.ya) * t + 0.1 - p.sag * 4 * t * (1 - t); }
  // Kattojen korkeus: jokainen talo omalla tasollaan, vaihtuu kuilun keskellä
  roofLevel(x) {
    const r = this.stage.pits, f = this.stage.roofs, lv = (this.roofLv ||= [0]);
    let k = Math.floor((x - r.start) / r.every);
    if (k < 0) return 0;
    const s = this.pitSpan(k);
    if (x > s.a + s.w / 2) k++;
    while (lv.length <= k) {
      const n = lv.length, prev = lv[n - 1], q = hash32(n, this.seed + 91);
      lv.push(prev + (prev < -7 ? q * f.up : prev > 7 ? -q * f.down : -f.down + q * (f.up + f.down)));
    }
    return lv[k];
  }
  // Heikko jää (Järven jää): {a, b} jos x on sellaisen päällä
  weakAt(x) {
    const r = this.stage.weak;
    if (!r || x < r.start) return null;
    const k = Math.floor((x - r.start) / r.every), a = r.start + k * r.every + hash32(k, this.seed + 95) * (r.every - r.len - r.vary), b = a + r.len + hash32(k, this.seed + 96) * r.vary;
    return x >= a && x <= b && !this.pitAt(x) ? { a, b, k } : null;
  }
  // Sää kohdassa x: { type, k } (k = voimakkuus 0…1) tai null
  weatherAt(x) {
    const w = this.stage.weather;
    if (!w || x < WEATHER_FROM) return null;
    const n = Math.floor((x - WEATHER_FROM) / WEATHER_SEG), wc = (this.wxCache ||= new Map());
    let s = wc.get(n);
    if (s === undefined) { s = n === 0 || hash32(n, this.seed + 301) < 0.6 ? w[Math.floor(hash32(n, this.seed + 302) * w.length)] : null; wc.set(n, s); }
    if (!s) return null;
    const u = x - WEATHER_FROM - n * WEATHER_SEG, k = smooth01(Math.min(u, WEATHER_SEG - u) / 70);
    return k > 0.01 ? { type: s, k } : null;
  }
  pitAt(x) {
    const r = this.stage.pits;
    if (!r || x < r.start) return null;
    const k = Math.floor((x - r.start) / r.every);
    const pit = this.pitK(k);
    return x >= pit.a - pit.kick && x <= pit.b ? pit : null;
  }
  pitsIn(x0, x1) {
    const r = this.stage.pits, out = [];
    if (!r) return out;
    for (let k = Math.max(0, Math.floor((x0 - r.start) / r.every) - 1); r.start + k * r.every < x1; k++) out.push(this.pitK(k));
    return out;
  }
  // Turvallinen uudelleensyntymäkohta (ei hyppyrin tai kuopan päällä)
  safeX(x) {
    if (this.stage.obst) { const o = this.obstAt(x) || this.obstAt(x - 2) || this.obstAt(x + 3) || this.obstAt(x + 6); if (o) x = o.c - o.w / 2 - 5; }
    // myös takana: pitkän auton perä ei saa jäädä hyppyrin tai kuopan päälle
    const pit = this.pitAt(x) || this.pitAt(x + 6) || this.pitAt(x - 7);
    if (pit) return pit.a - pit.kick - 6;
    const rp = this.rampAt(x) || this.rampAt(x + 4) || this.rampAt(x - 7);
    if (rp) return rp.p - 5;
    return x;
  }
  // ---------- esteet (kivet, rungot, kannot, jää, kraatterit, suonsilmät) ----------
  // Yksi mahdollinen este per OBST_SEG metrin pätkä; sama siemen → sama rata kaikilla pelaajilla.
  obstK(k) {
    const cfg = this.stage.obst;
    if (!cfg || k < 3) return null;
    const oc = (this.oc ||= new Map());
    if (oc.has(k)) return oc.get(k);
    let o = null;
    const r = (n) => hash32(k * 7 + n, this.seed + 4049);
    const c = k * OBST_SEG + 7 + r(1) * (OBST_SEG - 14);
    const hc = hardX(this.stage, c), grow = Math.min(1.7, 0.55 + hc / 2500); // enemmän ja isompia matkan myötä
    const types = Object.entries(cfg).filter(([t]) => t !== 'bridge' && t !== 'meteor'), nearWeak = this.stage.weak && (this.weakAt(c - 5) || this.weakAt(c + 5));
    // matkan varrella avautuvat uudet lajit; alussa harvassa, sitten tiheämmin
    const list = types.map(([t, p]) => [t, p * grow]);
    for (const [t, from, p, skin] of this.stage.later || []) if (c > from) list.push([t, p * Math.min(1.3, 0.7 + (c - from) / 900), skin]);
    const tot = list.reduce((q, e) => q + e[1], 0), fit = Math.min(1, 0.82 / (tot || 1));
    let roll = r(2), pick = null, skin = null;
    for (const [t, p, sk] of list) { if (roll < p * fit) { pick = t; skin = sk; break; } roll -= p * fit; }
    const nearRamp = this.stage.ramps && (this.rampAt(c - 10) || this.rampAt(c) || this.rampAt(c + 10));
    const nearPit = this.stage.pits && (this.pitAt(c - 12) || this.pitAt(c) || this.pitAt(c + 12));
    if (pick && !nearRamp && !nearPit && !nearWeak) {
      const big = Math.min(1.5, 0.8 + hc / 5000) * (0.85 + r(3) * 0.3);
      switch (pick) {
        case 'rock': o = { type: 'rock', c, w: (1.4 + r(4) * 0.9) * big, h: (0.32 + r(5) * 0.35) * big, v: r(6) }; break;
        case 'ice': o = { type: 'ice', c, w: (1.5 + r(4) * 1.0) * big, h: (0.35 + r(5) * 0.35) * big, v: r(6) }; break;
        case 'log': o = { type: 'log', c, w: 1.0 + r(4) * 0.3, h: 0.42 + r(5) * 0.12, v: r(6) }; break;
        case 'vent': o = { type: 'vent', c, w: 1.5 + r(4) * 0.8, h: 0.4 + r(5) * 0.25, v: r(6) }; break;
        case 'jelly': o = { type: 'jelly', c, w: 5 + r(4) * 2.5, h: 0.65 + r(5) * 0.3, v: r(6) }; break;
        case 'stump': o = { type: 'stump', c, w: 0.95, h: 0.5 + r(5) * 0.25 * big, v: r(6) }; break;
        case 'hump': o = { type: 'hump', c, w: 6.6, h: (0.17 + r(5) * 0.1) * Math.min(1.2, big), v: r(6) }; break;
        case 'ditch': // ei jyrkän ylämäen juurelle: vauhti loppuisi eikä vakioauto pääsisi enää ylös
          if (this.raw0(c + 10) - this.raw0(c) < 2 && this.raw0(c + 5) - this.raw0(c - 3) < 1.6) o = { type: 'ditch', c, w: 2.8 + r(4) * 1.2, h: (0.4 + r(5) * 0.22) * Math.min(1.25, big), v: r(6) }; break;
        case 'soft': case 'animal': case 'roller': o = { type: pick, skin, c, w: 2, h: 1, v: r(6) }; break;
        case 'crater': o = { type: 'crater', c, w: (6.5 + r(4) * 3.5) * Math.min(1.3, big), h: 0.9 + r(5) * 0.7, rim: 0.35 + r(7) * 0.25,
          meteor: r(8) < (cfg.meteor || 0), v: r(6) }; break;
        case 'bog': {
          const w = (5 + r(4) * 4) * Math.min(1.25, big);
          // vain tasaiselle maalle (muuten vesi ei näytä luonnolliselta) – rinteessä tilalle kaatunut puu
          const ya = this.raw0(c - w / 2), yb = this.raw0(c + w / 2), ym = this.raw0(c);
          if (Math.abs(ya - yb) < 0.8 && Math.abs(ym - (ya + yb) / 2) < 0.7)
            o = { type: 'bog', c, w, a: c - w / 2, b: c + w / 2, h: 0.75 + r(5) * 0.3, bridge: r(9) < (cfg.bridge || 0), v: r(6) };
          else if (cfg.log) o = { type: 'log', c, w: 1.0 + r(4) * 0.3, h: 0.42 + r(5) * 0.12, v: r(6) };
          break;
        }
      }
    }
    oc.set(k, o);
    return o;
  }
  obstAt(x) {
    const k = Math.floor(x / OBST_SEG);
    for (const kk of [k, k - 1, k + 1]) {
      const o = this.obstK(kk);
      if (o && Math.abs(x - o.c) <= o.w / 2 + (o.type === 'crater' ? o.w * 0.2 : 0)) return o;
    }
    return null;
  }
  obstsIn(x0, x1) {
    const out = [];
    for (let k = Math.floor(x0 / OBST_SEG) - 1; k <= Math.floor(x1 / OBST_SEG) + 1; k++) { const o = this.obstK(k); if (o) out.push(o); }
    return out;
  }
  obstH(x, o, h0) {
    const u = (x - o.c) / (o.w / 2), au = Math.abs(u);
    switch (o.type) {
      case 'rock': case 'ice': case 'log':
        return au < 1 ? o.h * Math.pow(1 - u * u, o.type === 'log' ? 0.5 : 0.6) : 0;
      case 'stump': case 'vent':
        return au < 1 ? o.h * Math.pow(1 - Math.pow(au, 4), 0.5) : 0;
      case 'jelly': return au < 1 ? o.h * (1 - u * u) : 0;
      case 'hump': case 'ditch': return waveH(o, x);
      case 'crater': // kuoppa + reunavallit
        return (au < 1 ? -o.h * (1 - u * u) : 0) + o.rim * Math.exp(-(((au - 1) / 0.28) ** 2));
      case 'bog': {
        if (o.bridge) return null; // silta käsitellään raw():ssa
        return -bogDip(o, x);
      }
    }
    return 0;
  }
  jellyAt(x) { const o = this.obstAt(x); return o && o.type === 'jelly' && Math.abs(x - o.c) < o.w * 0.42 ? o : null; }
  // Suonsilmän lisävastus (ei sillan kohdalla)
  dragAt(x) {
    if (!this.stage.obst?.bog) return 0;
    const o = this.obstAt(x);
    return o && o.type === 'bog' && !o.bridge && x > o.a + 0.4 && x < o.b - 0.4 ? BOG_DRAG : 0;
  }
  raw(x) {
    let h = this.raw0(x);
    if (this.stage.obst) {
      const o = this.obstAt(x);
      if (o) {
        if (o.type === 'bog' && o.bridge) {
          if (x >= o.a - 0.6 && x <= o.b + 0.6) {
            const ya = this.raw0(o.a - 0.6), yb = this.raw0(o.b + 0.6), t = (x - (o.a - 0.6)) / (o.w + 1.2);
            h = Math.max(h, ya + (yb - ya) * t + plankUp(o, x));
          }
        } else h += this.obstH(x, o, h);
      }
    }
    return h;
  }
  raw0(x) {
    let h = this.base(x);
    const rp = this.rampAt(x);
    if (rp) { const t = (x - rp.p) / rp.len; h += rp.h * t * t; }
    if (this.stage.pits) {
      const pit = this.pitAt(x);
      if (pit) {
        if (pit.bridge) { if (x >= pit.a - 0.8) { if (this.is3d) { const e = Math.min(x - pit.a, pit.b - x); if (e > 0) h -= pit.depth * smooth01(e / 1.2); } else h = this.deckY(pit, x); } }
        else if (x < pit.a) { const t = (x - (pit.a - pit.kick)) / pit.kick; h += pit.kickH * t * t; }
        else { const e = Math.min(x - pit.a, pit.b - x); h -= pit.depth * smooth01(e / 1.2); }
      }
    }
    return h;
  }
  // Katto (Kaivos)
  get hasCeil() { return !!this.stage.ceiling; }
  ci(i) {
    if (i < 0) i = 0;
    const c = (this.c ||= []);
    const cf = this.stage.ceiling;
    while (c.length <= i) {
      const x = this.x0 + c.length * this.dx;
      const sm = (this.base(x - 5) + this.base(x) + this.base(x + 5)) / 3;
      const gap = cf.gap + cf.vary * noise(x / 22, (this.seed + 555) | 0) + (x < 20 ? (20 - x) * 0.3 : 0);
      c.push(Math.max(sm + gap, this.hi(c.length) + cf.gap - cf.vary - 0.5));
    }
    return c[i];
  }
  ceil(x) {
    const f = (x - this.x0) / this.dx, i = Math.floor(f), t = f - i;
    const a = this.ci(i), b = this.ci(i + 1);
    return a + (b - a) * t;
  }
  hi(i) {
    if (i < 0) i = 0;
    const h = this.h;
    while (h.length <= i) h.push(this.raw(this.x0 + h.length * this.dx));
    return h[i];
  }
  height(x) {
    const f = (x - this.x0) / this.dx, i = Math.floor(f), t = f - i;
    const a = this.hi(i), b = this.hi(i + 1);
    return a + (b - a) * t;
  }
  slope(x) {
    const i = Math.floor((x - this.x0) / this.dx);
    return (this.hi(i + 1) - this.hi(i)) / this.dx;
  }
  normal(x, out) {
    const s = this.slope(x), l = Math.sqrt(1 + s * s);
    out.nx = -s / l; out.ny = 1 / l;
    return out;
  }
  // Ympyrän ja maaston kosketus. Palauttaa tunkeuman, normaali out.nx/out.ny
  circle(cx, cy, r, out) {
    const hc = this.height(cx);
    if (cy < hc) { this.normal(cx, out); out.d = (hc - cy) * out.ny + r; return out.d; }
    let best = 0;
    const dx = this.dx;
    const i0 = Math.floor((cx - r - this.x0) / dx), i1 = Math.floor((cx + r - this.x0) / dx);
    for (let i = i0; i <= i1; i++) {
      const ax = this.x0 + i * dx, ay = this.hi(i), by = this.hi(i + 1);
      const ex = dx, ey = by - ay, L2 = ex * ex + ey * ey;
      let t = ((cx - ax) * ex + (cy - ay) * ey) / L2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const vx = cx - (ax + ex * t), vy = cy - (ay + ey * t);
      const d2 = vx * vx + vy * vy;
      if (d2 < r * r) {
        const d = Math.sqrt(d2), pen = r - d;
        if (pen > best) {
          best = pen;
          if (d > 1e-6) { out.nx = vx / d; out.ny = vy / d; } else { const L = Math.sqrt(L2); out.nx = -ey / L; out.ny = ex / L; }
        }
      }
    }
    out.d = best;
    return best;
  }
}

// Kolikot ja bensakanisterit – deterministiset siemenestä, joten kaikilla pelaajilla samat paikat.
export class Pickups {
  constructor(terrain, seed) {
    this.t = terrain;
    this.coins = []; this.fuel = [];
    this.rc = mulberry32(seed ^ 0x5bd1e995);
    this.rf = mulberry32(seed ^ 0x1b873593);
    this.nextFuel = 140; this.fi = 0; this.nextCoin = 30;
    this.ci = 0; this.fiDone = 0; // ensimmäinen mahdollisesti näkyvä indeksi
  }
  gen(upTo) {
    while (this.nextFuel < upTo + 60) {
      let x = this.nextFuel;
      const pit = this.t.pitAt(x) || this.t.pitAt(x + 3);
      if (pit) x = pit.b + 5; // ei kuoppaan
      this.fuel.push({ x, y: this.t.height(x) + 0.6, taken: false });
      this.fi++;
      this.nextFuel += Math.min(700, 220 + 42 * this.fi) + this.rf() * 40; // väli kasvaa hitaasti 220 m → 700 m
    }
    while (this.nextCoin < upTo) {
      const x0 = this.nextCoin;
      const n = 5 + Math.floor(this.rc() * 5);
      const v = x0 < 600 ? 5 : x0 < 1500 ? 10 : x0 < 3000 ? 20 : 40;
      for (let k = 0; k < n; k++) {
        const x = x0 + k * 1.15;
        if (this.fuel.some(f => Math.abs(f.x - x) < 4)) continue;
        const pit = this.t.pitAt(x);
        this.coins.push({ x, y: pit && !pit.bridge && x > pit.a - 1 ? overPit(pit, x) : this.t.height(x) + 1.0, v, taken: false });
      }
      this.nextCoin += n * 1.15 + 50 + this.rc() * 60;
    }
  }
}

// ---------------- ajoneuvo ----------------
const SUB_HZ = 600;
// Ilmaohjauksen säätö: kaasu/jarru-kiihtyvyys, maksimipyörimisnopeus ja pyörien reaktion osuus ilmassa
// gas/brake = kuinka nopeasti kaasu/jarru alkaa kääntää, hold = pyörimisnopeus kaasu pohjassa, flip = kun kaasu painetaan
// vasta ilmassa (voltti), nose = jarrulla (osuuksina auton airMax-arvosta),
// ease = kuinka paljon pohjassa pidetyn kaasun pyöritys hidastuu, kun keula on jo korkealla, free = pyörimisen
// rauhoittuminen (1/s), kun kumpaakaan poljinta ei paineta ilmassa
export const AIR = { gas: 1.6, brake: 1.0, hold: 0.32, flip: 0.85, nose: 0.8, ease: 0.9, free: 1.8, rate: 8, wheel: 0.35, r0: 0.0, r1: 0.06 };
// Jousituspäivityksen teho laskeutumisen jälkeen: pull = lisäpaino pompussa, turn = keinunnan vaimennus (1/s)
export const SOAK = { pull: 2.2, turn: 5 };
// Keulimisen hillintä: ground = vääntöreaktion osuus maassa kaasulla, cut = vedon kevennys keulan noustessa,
// damp = keulan nousun vaimennus maassa, down = kuinka tiukasti pystyyn laskeutunut auto palaa pyörilleen (rad/s²). Ilmassa kaasu nostaa keulaa heti, mutta rauhallisesti.
export const WHEELIE = { ground: 0.25, cut: 0.85, damp: 7, down: 16 };
const PERP_W = 230; // jousituksen sivuttaistuen jäykkyys (rad/s)
// Junan vakaus: vaunut eivät saa heittää veturia nurin (steady = keinunnan vaimennus 1/s, max = suurin vetovoima painoon nähden)
export const TRAIN = { steady: 3, max: 60 };
const HITCH_K = 1.2e6, HITCH_C = 12000, HITCH_ANG = 0.65; // perävaunujen kytkin

function trailerParams(td) {
  return {
    mass: td.mass, wheelMass: td.wheelMass, k: td.k, zeta: td.zeta, travel: td.travel, susLen: td.susLen,
    grip: 1, torque: 0, maxSpeed: 1, reverse: 0, reaction: 0, airAcc: 0, airMax: 0, soak: 0, mud: 1, stageGrip: {}, thrust: 0, fuelUse: 0,
  };
}

export class Car {
  constructor(def, params, terrain, x = 0) {
    this.def = def; this.p = params; this.T = terrain;
    const st = terrain.stage;
    this.g = st.gravity;
    this.airG = st.airG ?? AIR_GRAVITY;
    this.soak = params.soak || 0; this.mud = params.mud ?? 1; this.settle = 0; this.flew = 0;
    this.fresh = 0; this.airOn = 0; this.righting = false;
    this.gScale = Math.min(1, this.g / 9.81);
    this.mu = st.grip * params.grip * ((params.stageGrip || {})[terrain.stageId] || 1);
    this.drag = st.drag || 0;
    this.m = params.mass;
    this.I = (this.m * (def.w * def.w + def.h * def.h)) / 12;
    const mc = this.m / def.wheels.length;
    this.c = 2 * params.zeta * Math.sqrt(params.k * mc);
    this.wh = def.wheels.map(wd => {
      const m = params.wheelMass;
      return {
        ax: wd.ax, ay: wd.ay, r: wd.r, drive: wd.drive, gripF: wd.grip ?? 1,
        m, I: 0.5 * m * wd.r * wd.r, x: 0, y: 0, vx: 0, vy: 0, rot: 0, om: 0, tq: 0, fx: 0, fy: 0,
        contact: false, cn: { d: 0, nx: 0, ny: 1 },
        kp: m * PERP_W * PERP_W, cp: 2 * 0.8 * Math.sqrt(m * PERP_W * PERP_W * m),
      };
    });
    this.tmp = { d: 0, nx: 0, ny: 1 };
    this.cab = !!def.roof; this.roofed = false;
    this.hull = def.hull; this.crash = def.crash; // muuttuvat, jos katto hajoaa
    // katolta pyörilleen: riittävä vääntö nostaa auton päänsä yli painovoimasta ja pituudesta riippumatta
    this.rollAcc = this.cab ? ((def.trailers ? 3 : 2.1) * this.m * this.g * Math.max(...def.hull.map(q => Math.abs(q[0])))) / this.I : 0;
    this.slick = 1; this.grab = 1; this.boing = 0; this.boinged = false; // slick: öljy, grab: öljy × sää, boing: hyytelön pomppu
    this.pull = 1; this.calm = 0;
    this.ex = [0, 0, 0]; this.push = [0, 0]; // ex: vaunujen kytkimet, push: ilokaasu
    this.trailers = (def.trailers || []).map(td => new Car({ ...td, crash: [] }, trailerParams(td), terrain, x));
    this.place(x);
  }
  place(x) {
    const T = this.T; this.righting = false;
    const s = T.slope(x);
    this.a = Math.atan(s);
    let maxDrop = 0;
    for (const w of this.wh) maxDrop = Math.max(maxDrop, -(w.ay - this.p.susLen - w.r));
    this.x = x;
    this.y = T.height(x) + maxDrop / Math.cos(this.a) + 0.15;
    this.vx = this.vy = this.w = 0;
    const c = Math.cos(this.a), sn = Math.sin(this.a);
    for (const w of this.wh) {
      const lx = w.ax, ly = w.ay - this.p.susLen;
      w.x = this.x + lx * c - ly * sn; w.y = this.y + lx * sn + ly * c;
      w.vx = w.vy = w.om = 0;
    }
    this.crashed = false; this.grounded = false; this.hullContact = false; this.roofed = false;
    if (this.trailers && this.trailers.length) {
      let px = x, back = this.def.hitch;
      this.def.trailers.forEach((td, i) => {
        px = px + back[0] - td.hitchFront[0] - 0.05;
        this.trailers[i].place(px);
        back = td.hitchBack;
      });
    }
  }
  // Kytkinvoimat veturin ja vaunujen välillä (jousi + vaimennin + taittumisraja)
  hitches() {
    let a = this, ha = this.def.hitch;
    this.ex[0] = this.ex[1] = this.ex[2] = 0;
    this.def.trailers.forEach((td, i) => {
      const b = this.trailers[i], hb = td.hitchFront;
      b.ex[0] = b.ex[1] = b.ex[2] = 0;
      const ca = Math.cos(a.a), sa = Math.sin(a.a), cb = Math.cos(b.a), sb = Math.sin(b.a);
      const rax = ha[0] * ca - ha[1] * sa, ray = ha[0] * sa + ha[1] * ca;
      const rbx = hb[0] * cb - hb[1] * sb, rby = hb[0] * sb + hb[1] * cb;
      const dx = b.x + rbx - (a.x + rax), dy = b.y + rby - (a.y + ray);
      const vx = (b.vx - b.w * rby) - (a.vx - a.w * ray), vy = (b.vy + b.w * rbx) - (a.vy + a.w * rax);
      let Fx = -HITCH_K * dx - HITCH_C * vx, Fy = -HITCH_K * dy - HITCH_C * vy;
      const F = Math.hypot(Fx, Fy), lim = TRAIN.max * 9.81 * b.m;
      if (F > lim) { Fx *= lim / F; Fy *= lim / F; }
      b.ex[0] += Fx; b.ex[1] += Fy; b.ex[2] += rbx * Fy - rby * Fx;
      a.ex[0] -= Fx; a.ex[1] -= Fy; a.ex[2] -= rax * Fy - ray * Fx;
      const da = b.a - a.a, ex = Math.abs(da) - HITCH_ANG;
      if (ex > 0) {
        const tq = -Math.sign(da) * ex * 6000 - (b.w - a.w) * 300;
        b.ex[2] += tq; a.ex[2] -= tq;
      }
      a = b; ha = td.hitchBack;
    });
  }
  get speed() { return Math.hypot(this.vx, this.vy); }
  // gas/brake 0..1, air = ilmaohjaus -1/0/1 (toimii myös tyhjällä tankilla)
  step(dt, gas, brake, air = gas > 0 ? 1 : brake > 0 ? -1 : 0) {
    const n = Math.max(1, Math.ceil(dt * SUB_HZ)), h = dt / n;
    let g = false, hc = false;
    const tr = this.trailers.length;
    const wx = this.T.weatherAt(this.x);
    this.grab = this.slick * (wx ? 1 - (1 - WEATHER[wx.type].grip) * wx.k : 1);
    // hyytelömäki pomppauttaa ilmaan, kun auto osuu siihen
    this.boing = Math.max(0, this.boing - dt); this.boinged = false;
    if (this.T.stage.obst?.jelly && this.boing <= 0 && this.groundedAny && Math.cos(this.a) > 0.2 && this.T.jellyAt(this.x)) {
      const J = Math.min(9, 4.5 + Math.abs(this.vx) * 0.2 + Math.max(0, -this.vy) * 0.5);
      for (const b of [this, ...this.trailers]) { b.vy = Math.max(b.vy, 0) + J; for (const w of b.wh) w.vy = Math.max(w.vy, 0) + J; }
      this.w *= 0.4; this.boing = 0.7; this.boinged = true;
    }
    // hyppyristä ja laavakuopan yli on tarkoituskin lentää: siellä jousitus ei paina autoa maahan
    const S = this.T.stage;
    if (this.settle > 0 && ((S.pits && (this.T.pitAt(this.x) || this.T.pitAt(this.x + 4))) || (S.ramps && (this.T.rampAt(this.x) || this.T.rampAt(this.x + 4))))) this.settle = 0;
    // painettiinko kaasu (1) tai jarru (-1) vasta ilmassa?
    const dir = Math.sign(air), t = this.airTime || 0;
    if (dir !== this.fresh || t < 0.03) this.fresh = 0;
    if (dir && dir !== this.airOn && t > 0.06) this.fresh = dir;
    this.airOn = dir;
    this.nose(gas > 0 || air > 0);
    for (let i = 0; i < n; i++) {
      if (tr) this.hitches();
      this.sub(h, gas, brake, air);
      if (tr) for (const t of this.trailers) t.sub(h, 0, 0);
      g ||= this.grounded; hc ||= this.hullContact;
    }
    this.groundedAny = g; this.hullAny = hc;
    this.roofed = this.cab && (hc || g) && Math.cos(this.a) < 0.3; // katollaan tai pystyssä nokallaan
  }
  // Katto on hajonnut: hytti ei enää suojaa, vaan pää osuu maahan
  breakRoof() {
    const b = BROKEN[Object.keys(BROKEN).find(k => VEHICLES[k] === this.def)];
    if (!b || !this.cab) return;
    this.cab = this.roofed = this.righting = false;
    this.hull = this.def.hull.map(([x, y]) => [x, x >= (b.x0 ?? -99) && x <= (b.x1 ?? 99) ? Math.min(y, b.cut) : y]);
    this.crash = [[b.head[0], b.head[1], 0.22]];
  }
  // Kerran kehyksessä: kuinka paljon keula on ylhäällä maahan nähden
  nose(on) {
    this.pull = this.slow = 1; this.calm = this.down = 0;
    if (!on || !this.wh.length) return;
    let f = this.wh[0], r = f;
    for (const w of this.wh) { if (w.ax > f.ax) f = w; if (w.ax < r.ax) r = w; }
    if (f === r || Math.cos(this.a) < 0.2) return; // selällään: täysi ohjaus takaisin pyörille
    const rel = Math.atan2(Math.sin(this.a), Math.cos(this.a)) - Math.atan((this.T.height(f.x) - this.T.height(r.x)) / Math.max(0.3, f.x - r.x));
    this.pull = 1 - WHEELIE.cut * clamp((rel - 0.08) / 0.35, 0, 1);
    this.slow = 1 - AIR.ease * clamp((rel - 0.5) / 0.5, 0, 1);
    this.calm = rel > 0.05 && this.w > 0 && this.groundedAny ? WHEELIE.damp : 0;
    this.down = this.groundedAny && rel < 1.8 ? WHEELIE.down * clamp((rel - 0.2) / 0.4, 0, 1) : 0;
  }
  applyImp(jx, jy, rx, ry) {
    this.vx += jx / this.m; this.vy += jy / this.m;
    this.w += (rx * jy - ry * jx) / this.I;
  }
  bodyContact(rx, ry, nx, ny, depth, mu, e) {
    const vpx = this.vx - this.w * ry, vpy = this.vy + this.w * rx;
    const vn = vpx * nx + vpy * ny;
    if (vn < 0) {
      const rn = rx * ny - ry * nx;
      const Jn = (-(1 + e) * vn) / (1 / this.m + (rn * rn) / this.I);
      this.applyImp(Jn * nx, Jn * ny, rx, ry);
      const tx = ny, ty = -nx;
      const vt = (this.vx - this.w * ry) * tx + (this.vy + this.w * rx) * ty;
      const rt = rx * ty - ry * tx;
      let Jt = -vt / (1 / this.m + (rt * rt) / this.I);
      const lim = mu * Jn;
      Jt = clamp(Jt, -lim, lim);
      this.applyImp(Jt * tx, Jt * ty, rx, ry);
    }
    const corr = Math.max(0, depth - 0.005) * 0.35;
    this.x += nx * corr; this.y += ny * corr;
  }
  sub(h, gas, brake, air = 0) {
    const p = this.p, T = this.T;
    if (T.is3d) { T.lz = this.z || 0; T.tw = this.tw || 0; } // 3D: maasto luetaan auton omalta kaistalta
    const c = Math.cos(this.a), s = Math.sin(this.a);
    const ux = s, uy = -c, nx = c, ny = s;
    // Jousitus imee laskeutumisen: hetken hypyn jälkeen auto painuu takaisin maahan eikä lähde uuteen pomppuun, ja keinunta vaimenee
    if (!this.grounded) { if (this.settle <= 0) this.flew += h; } else { if (this.flew > 0.25) this.settle = 0.9; this.flew = 0; }
    this.settle = Math.max(0, this.settle - h);
    const soak = this.settle > 0 ? this.soak : 0;
    const grav = this.g * (this.grounded || this.hullContact ? 1 : this.airG * (1 + SOAK.pull * soak));
    let fx = this.ex[0] + this.push[0], fy = -this.m * grav + this.ex[1] + this.push[1], tq = this.ex[2];
    const lo = p.susLen - p.travel, hi = p.susLen + p.travel * 0.35;
    for (const w of this.wh) {
      const rax = w.ax * c - w.ay * s, ray = w.ax * s + w.ay * c;
      const dx = w.x - (this.x + rax), dy = w.y - (this.y + ray);
      const sl = dx * ux + dy * uy, el = dx * nx + dy * ny;
      const rvx = w.vx - (this.vx - this.w * ray), rvy = w.vy - (this.vy + this.w * rax);
      const vs = rvx * ux + rvy * uy, ve = rvx * nx + rvy * ny;
      let Fs = -(p.k * (sl - p.susLen) + this.c * vs);
      if (sl < lo) Fs += -w.kp * 0.25 * (sl - lo) * (vs > 0 ? 1 - 0.9 * this.soak : 1) - w.cp * 0.5 * vs; // pohjaan lyönti ei viritettynä ponnauta
      else if (sl > hi) Fs += -w.kp * 0.25 * (sl - hi) - w.cp * 0.5 * vs;
      const Fe = -(w.kp * el + w.cp * ve);
      const Fx = ux * Fs + nx * Fe, Fy = uy * Fs + ny * Fe;
      w.fx = Fx; w.fy = Fy - w.m * grav;
      fx -= Fx; fy -= Fy;
      tq -= rax * Fy - ray * Fx;
      // moottori
      let tw = 0;
      if (w.drive) {
        const omMax = p.maxSpeed / w.r;
        if (gas > 0) tw = -p.torque * gas * this.pull * clamp(1 - -w.om / omMax, 0, 1);
        else if (brake > 0) tw = p.torque * p.reverse * brake * clamp(1 - w.om / (omMax * 0.45), 0, 1);
      } else if (brake > 0 && w.om < 0) {
        tw = Math.min(p.torque * 0.4, (-w.om * w.I) / h); // jarru vapaasti pyörivään pyörään
      }
      if (!gas && !brake) tw += -w.om * w.I * 0.8;
      w.tq = tw;
      // ilmassa pyörien jarrutus/kiihdytys kääntää koria vain vähän (muuten jarru on liian herkkä)
      if (w.drive) tq -= tw * p.reaction * this.gScale * (this.grounded ? (tw < 0 ? WHEELIE.ground : 1) : AIR.wheel);
    }
    // rakettimoottori
    if (p.thrust && gas > 0 && !this.crashed && this.vx * c + this.vy * s < 45) {
      fx += c * p.thrust * this.m * gas; fy += s * p.thrust * this.m * gas;
    }
    // ilmaohjaus
    // lyhyt pyörän hipaisu ei nollaa ilma-aikaa (muuten ohjaus katkeilee kuoppaisessa maastossa)
    if (this.grounded && c > 0.5) this.righting = false;
    this.airTime = this.grounded ? Math.max(0, (this.airTime || 0) - h * 4) : (this.airTime || 0) + h;
    if (!this.grounded && !this.crashed) {
      const dir = air;
      const k = clamp((this.airTime - AIR.r0) / AIR.r1, 0, 1); // pehmeä alku
      // katolta takaisin pyörille: voima on täysi, kunnes auto on pystyssä, ja pyöriminen hidastuu juuri ennen sitä
      if (this.cab && this.hullContact && c < 0.35) this.righting = true;
      const roof = this.righting;
      // kaasu nostaa keulaa heti, mutta tasaisen rauhallisesti; pyöriminen ei kiihdy hallitsemattomaksi
      const acc = roof ? Math.max(this.rollAcc, p.airAcc) : p.airAcc * (dir > 0 ? AIR.gas : AIR.brake);
      const lim = roof ? 0.9 + 2.1 * clamp((0.7 - c) / 0.7, 0, 1) : p.airMax * (dir < 0 ? AIR.nose : this.fresh === 1 ? AIR.flip : AIR.hold * this.slow), v = dir * this.w;
      if (dir && k > 0 && v < lim) tq += dir * acc * this.I * k;
      else if (v > lim && (dir > 0 || roof)) tq -= dir * (v - lim) * AIR.rate * this.I * k; // liian vauhdikas pyörintä rauhoittuu
    }
    if (this.down && this.grounded) tq -= this.down * this.I;
    this.vx += (fx / this.m) * h; this.vy += (fy / this.m) * h; this.w += (tq / this.I) * h;
    this.w *= 1 - (0.12 + (air || this.grounded || this.hullContact ? 0 : AIR.free) + this.calm + SOAK.turn * soak + (this.trailers.length && !this.righting ? TRAIN.steady : 0)) * h;
    this.vx *= 1 - 0.015 * h;
    for (const w of this.wh) {
      w.vx += (w.fx / w.m) * h; w.vy += (w.fy / w.m) * h; w.om += (w.tq / w.I) * h;
    }
    // pyörät vs maa
    let any = false;
    for (const w of this.wh) {
      const d = T.circle(w.x, w.y, w.r, w.cn);
      w.contact = d > 0;
      if (d > 0) {
        any = true;
        const cnx = w.cn.nx, cny = w.cn.ny;
        w.x += cnx * d; w.y += cny * d;
        const vn = w.vx * cnx + w.vy * cny;
        let Jn = 0;
        if (vn < 0) { Jn = -vn * w.m; w.vx -= vn * cnx; w.vy -= vn * cny; }
        const tx = cny, ty = -cnx;
        const rcx = -cnx * w.r, rcy = -cny * w.r;
        const vt = (w.vx - w.om * rcy) * tx + (w.vy + w.om * rcx) * ty;
        let Jt = -vt / (1 / w.m + (w.r * w.r) / w.I);
        const lim = this.mu * this.grab * w.gripF * Jn;
        Jt = clamp(Jt, -lim, lim);
        w.vx += (Jt * tx) / w.m; w.vy += (Jt * ty) / w.m; w.om += (w.r * Jt) / w.I;
        w.slip = Math.abs(vt);
        const dr = (this.drag + T.dragAt(w.x)) * this.mud; // kentän muta + suonsilmät
        if (dr) { w.om *= 1 - dr * h; w.vx *= 1 - dr * 0.5 * h; }
      }
      if (T.hasCeil) {
        const cy = T.ceil(w.x), d2 = w.y + w.r - cy;
        if (d2 > 0) { w.y -= d2; if (w.vy > 0) w.vy = 0; }
      }
    }
    this.grounded = any;
    // runko vs maa
    let hcon = false;
    const tmp = this.tmp;
    for (const [lx, ly] of this.hull) {
      const rx = lx * c - ly * s, ry = lx * s + ly * c;
      const px = this.x + rx, py = this.y + ry;
      const hgt = T.height(px);
      if (py < hgt) {
        T.normal(px, tmp);
        this.bodyContact(rx, ry, tmp.nx, tmp.ny, (hgt - py) * tmp.ny, 0.6, 0.15);
        hcon = true;
      }
    }
    for (const [lx, ly, r] of this.crash) {
      const rx = lx * c - ly * s, ry = lx * s + ly * c;
      const d = T.circle(this.x + rx, this.y + ry, r, tmp);
      if (d > 0) {
        this.crashed = true; hcon = true;
        this.bodyContact(rx - tmp.nx * r, ry - tmp.ny * r, tmp.nx, tmp.ny, d, 0.6, 0.2);
      }
      if (T.hasCeil) {
        const top = this.y + ry + r - T.ceil(this.x + rx);
        if (top > 0) { this.crashed = true; this.bodyContact(rx, ry + r, 0, -1, top, 0.5, 0.2); }
      }
    }
    if (this.cab) for (const [lx, ly, r] of this.def.roof) { // hytti kestää: katto liukuu maata tai kaivoksen kattoa vasten
      const rx = lx * c - ly * s, ry = lx * s + ly * c;
      if (c < 0.8) {
        const d = T.circle(this.x + rx, this.y + ry, r, tmp);
        if (d > 0) { hcon = true; this.bodyContact(rx - tmp.nx * r, ry - tmp.ny * r, tmp.nx, tmp.ny, d, 0.45, 0.12); }
      }
      if (T.hasCeil) {
        const top = this.y + ry + r - T.ceil(this.x + rx);
        if (top > 0) { hcon = true; this.bodyContact(rx, ry + r, 0, -1, top, 0.4, 0.15); }
      }
    }
    if (T.hasCeil) {
      for (const [lx, ly] of this.hull) {
        const rx = lx * c - ly * s, ry = lx * s + ly * c;
        const d = this.y + ry - T.ceil(this.x + rx);
        if (d > 0) { this.bodyContact(rx, ry, 0, -1, d, 0.5, 0.1); hcon = true; }
      }
    }
    this.hullContact = hcon;
    // integrointi
    this.x += this.vx * h; this.y += this.vy * h; this.a += this.w * h;
    for (const w of this.wh) { w.x += w.vx * h; w.y += w.vy * h; w.rot += w.om * h; }
  }
  // Osuuko auto laavaan?
  inLava() {
    if (!this.T.stage.pits) return false;
    const pit = this.T.pitAt(this.x);
    const chk = (x, y) => { const p = this.T.pitAt(x); return p && x > p.a && x < p.b && y < p.level; };
    if (pit && chk(this.x, this.y - 0.2)) return true;
    return this.wh.some(w => chk(w.x, w.y - w.r * 0.3));
  }
  // verkkoa varten tiivis tila
  pack() {
    const r = v => Math.round(v * 1000) / 1000;
    const out = [r(this.x), r(this.y), r(this.a)];
    for (const w of this.wh) out.push(r(w.x), r(w.y), r(w.rot % (Math.PI * 2)));
    for (const t of this.trailers) {
      out.push(r(t.x), r(t.y), r(t.a));
      for (const w of t.wh) out.push(r(w.x), r(w.y), r(w.rot % (Math.PI * 2)));
    }
    return out;
  }
}
