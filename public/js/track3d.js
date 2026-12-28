// 3D-rata: sama pituussuuntainen fysiikka kuin 2D-pelissä (world.js), mutta tiellä on leveys, mutkat ja reunat.
// Koordinaatit: x = matka tien keskilinjaa pitkin, y = korkeus, z = sivusuunta (oikea +).
import { AIR_GRAVITY } from '../shared/data.js';
import { Terrain, Pickups, hash32, noise, smooth01, clamp, OBST_SEG, BOG_DRAG, bogDip, plankUp, overPit, waveH, hardX } from './world.js';

const DS = 1; // keskilinjan laskentaväli (m)

export class Terrain3 extends Terrain {
  constructor(stageId, seed) {
    super(stageId, seed);
    const st = this.stage;
    this.is3d = true;
    this.lz = 0; this.tw = 0.75;                 // näytteenottokaista: auton z ja puolikas raideväli
    this.deck = !!(st.coaster || st.roofs);           // rata on ilmassa: ei piennarta
    this.road = st.coaster ? 5 : 5.5;            // ajoradan puolileveys
    this.wall = st.coaster ? 5.7 : st.roofs ? 6.6 : st.ceiling ? 7.4 : 9; // reunavalli – tästä ei pääse ulos
    // huono pito tai kevyt painovoima → loivemmat mutkat
    this.curveL = clamp(9.81 / (st.grip * st.gravity), 1, 2.4) * (st.road ? 1.5 : st.coaster ? 1.25 : 1);
    this.px = [0]; this.pz = [0]; this.pth = [this.theta(this.x0)];
    this.pc0 = [Math.cos(this.pth[0])]; this.ps0 = [Math.sin(this.pth[0])];
    this.pc = new Map();
  }
  // ---------- mutkat ----------
  // Suunta pysyy rajoissa (n. ±1 rad), joten rata ei koskaan risteä itsensä kanssa.
  theta(s) {
    const L = this.curveL;
    const tight = 0.38 + 0.2 * smooth01(hardX(this.stage, s) / 3500); // mutkat jyrkkenevät matkan myötä
    return smooth01((s - 20) / 70) * (0.7 * noise(s / (140 * L), (this.seed + 9001) | 0) + tight * noise(s / (58 * L), (this.seed + 9002) | 0));
  }
  grow(i) {
    const { px, pz, pth } = this;
    while (px.length <= i) {
      const n = px.length, t = this.theta(this.x0 + n * DS), m = (t + pth[n - 1]) / 2;
      px.push(px[n - 1] + Math.cos(m) * DS); pz.push(pz[n - 1] + Math.sin(m) * DS); pth.push(t); this.pc0.push(Math.cos(t)); this.ps0.push(Math.sin(t));
    }
  }
  // Keskilinjan sijainti ja suunta: {x, z, th}
  pose(s, out = {}) {
    const f = Math.max(0, (s - this.x0) / DS), i = Math.floor(f), t = f - i;
    this.grow(i + 1);
    // Hermite-käyrä suunnan mukaan: ei kulmia pisteiden kohdalla
    const t2 = t * t, t3 = t2 * t, a = 2 * t3 - 3 * t2 + 1, b = t3 - 2 * t2 + t, c = 3 * t2 - 2 * t3, d = t3 - t2;
    out.x = this.px[i] * a + this.pc0[i] * DS * b + this.px[i + 1] * c + this.pc0[i + 1] * DS * d;
    out.z = this.pz[i] * a + this.ps0[i] * DS * b + this.pz[i + 1] * c + this.ps0[i + 1] * DS * d;
    out.th = this.pth[i] + (this.pth[i + 1] - this.pth[i]) * t;
    return out;
  }
  curv(s) { // kaarevuus 1/m, oikealle + (taulukosta: tätä luetaan satoja kertoja kehyksessä)
    const f = Math.max(0, (s - this.x0) / DS - 0.5), i = Math.floor(f), t = f - i, p = this.pth;
    if (p.length <= i + 3) this.grow(i + 3);
    const a = p[i + 1] - p[i], b = p[i + 2] - p[i + 1];
    return (a + (b - a) * t) / DS;
  }

  // ---------- maanpinta ----------
  raw(x) { return this.raw0(x); } // esteet lisätään erikseen kaistan mukaan
  hBase(i) { return super.hi(i); }
  hi(i) {
    const h = super.hi(i);
    if (!this.stage.obst || i < 0) return h;
    const ps = this.cell(i);
    return ps ? h + this.obsLane(this.x0 + i * this.dx, ps) : h;
  }
  h0(x) { // ilman esteitä
    const f = (x - this.x0) / this.dx, i = Math.floor(f), t = f - i;
    const a = super.hi(i), b = super.hi(i + 1);
    return a + (b - a) * t;
  }
  heightAt(x, z) { return this.h0(x) + this.obsAt(x, z); }
  ci(i) { const z = this.lz; this.lz = 1e6; const c = super.ci(i); this.lz = z; return c; }

  // ---------- esteet kaistoittain ----------
  // Sama este kuin 2D-kentässä, mutta sillä on paikka ja leveys tiellä; kiviä voi olla useita rinnakkain.
  parts(k) {
    if (this.pc.has(k)) return this.pc.get(k);
    const o = this.obstK(k), out = [], R = this.road;
    if (o) {
      const r = n => hash32(k * 13 + n, this.seed + 7717);
      const wrap = (z, m) => { const L = 2 * (R - m); return ((((z + R - m) % L) + L) % L) - (R - m); };
      const z0 = (r(1) * 2 - 1);
      switch (o.type) {
        case 'rock': case 'ice': case 'stump': {
          const n = 1 + (r(2) < 0.55 ? 1 : 0) + (r(3) < Math.min(0.6, o.c / 4000) ? 1 : 0);
          for (let i = 0; i < n; i++) {
            const sc = i ? 0.75 + r(10 + i) * 0.4 : 1, w = o.w * sc;
            out.push({ ...o, c: o.c + (i ? (r(20 + i) - 0.5) * 5 : 0), w, h: o.h * sc, hw: o.type === 'stump' ? w / 2 : w * (0.5 + r(30 + i) * 0.2),
              z: wrap(z0 * (R - 0.8) + i * (3.4 + r(40 + i) * 1.6), 0.8), v: (o.v + i * 0.37) % 1 });
          }
          break;
        }
        case 'log': { // puunrunko: joskus koko tien poikki, yleensä jää väistötilaa
          const full = r(2) < 0.22, hw = full ? this.wall : 2.2 + r(3) * 1.6;
          out.push({ ...o, hw, z: full ? 0 : (z0 < 0 ? -1 : 1) * (R + 0.6 - hw) });
          break;
        }
        case 'vent': out.push({ ...o, hw: 0.9 + r(3) * 0.8, z: z0 * (R - 1) }); if (r(2) < 0.4) out.push({ ...o, hw: 0.9, c: o.c + 5, z: wrap(z0 * (R - 1) + 5, 1), v: 1 - o.v }); break;
        case 'jelly': out.push({ ...o, hw: 2.2 + r(3) * 1.2, z: z0 * (R - 2) }); break;
        case 'hump': case 'ditch': out.push({ ...o, hw: this.wall + 40, z: 0 }); break;
        case 'soft': { // yhdestä kolmeen kasaa neljällä kaistalla: väistötila jää aina
          const n = 1 + (r(2) < 0.6 ? 1 : 0) + (r(3) < Math.min(0.75, hardX(this.stage, o.c) / 4000) ? 1 : 0), f = Math.floor(r(4) * 4), st = r(5) < 0.5 ? 1 : 3;
          for (let i = 0; i < n; i++) out.push({ ...o, hw: 0.8, z: (((f + i * st) % 4) - 1.5) * 2.75, c: o.c + (r(20 + i) - 0.5) * 3 });
          break;
        }
        case 'animal': case 'roller': out.push({ ...o, hw: 1, z: 0 }); break;
        case 'crater': out.push({ ...o, hw: o.w * 0.5, z: z0 * (R - 2) }); break;
        case 'bog': out.push({ ...o, hw: this.wall + 40, z: 0, zb: z0 * (R - 2.6), hwb: 2.1 }); break;
      }
    }
    this.pc.set(k, out);
    return out;
  }
  obstsIn(x0, x1) {
    const out = [];
    for (let k = Math.floor(x0 / OBST_SEG) - 1; k <= Math.floor(x1 / OBST_SEG) + 1; k++) out.push(...this.parts(k));
    return out;
  }
  each(x, fn) {
    const f = x / OBST_SEG, k = Math.floor(f), t = f - k;
    for (const o of this.parts(k)) fn(o);
    if (t < 0.36) for (const o of this.parts(k - 1)) fn(o);
    else if (t > 0.64) for (const o of this.parts(k + 1)) fn(o);
  }
  // Esteet, jotka osuvat ruudukon väliin i…i+1 (null = ei mitään). Lasketaan kerran, luetaan usein.
  cell(i) {
    const ob = (this.ob ||= []);
    while (ob.length <= i) {
      const a = this.x0 + ob.length * this.dx - 0.05, b = a + this.dx + 0.1, k = Math.floor((a + b) / 2 / OBST_SEG);
      let l = null;
      for (let j = k - 1; j <= k + 1; j++) for (const o of this.parts(j)) {
        if (o.skin) continue; // liikkuvat ja hajoavat eivät ole osa maastoa
        const r = o.type === 'bog' ? o.w / 2 + 0.7 : o.type === 'crater' ? o.w * 0.86 : o.w / 2;
        if (o.c + r > a && o.c - r < b) (l ||= []).push(o);
      }
      if (this.stage.pits?.bridge) { const p = this.pitAt(a) || this.pitAt(b); if (p?.bridge && p.a - 0.9 < b && p.b + 0.9 > a) (l ||= []).push(p); else { const q = this.pitAt(a - 1); if (q?.bridge && q.b + 0.9 > a) (l ||= []).push(q); } }
      ob.push(l);
    }
    return ob[i];
  }
  partsAt(x) { const i = Math.floor((x - this.x0) / this.dx); return i < 0 ? null : this.cell(i); }
  // Yhden esteen korkeusvaikutus kohdassa (x, z)
  partH(o, x, z) {
    const u = (x - o.c) / (o.w / 2), q = (z - o.z) / o.hw;
    switch (o.type) {
      case 'rock': case 'ice': { const p = u * u + q * q; return p < 1 ? o.h * Math.pow(1 - p, 0.6) : 0; }
      case 'stump': { const p = u * u + q * q; return p < 1 ? o.h * Math.sqrt(1 - p * p) : 0; }
      case 'vent': return Math.abs(q) < 1 && Math.abs(u) < 1 ? o.h * Math.pow(1 - Math.pow(u, 4), 0.5) : 0;
      case 'jelly': { const p = u * u + q * q; return p < 1 ? o.h * (1 - p) : 0; }
      case 'hump': case 'ditch': return waveH(o, x);
      case 'pit': return x > o.a - 0.8 && x < o.b + 0.8 && Math.abs(z - o.zb) < o.hwb ? Math.max(0, this.deckY(o, x) - this.h0(x)) : 0; // riippusilta
      case 'log': return Math.abs(q) < 1 && Math.abs(u) < 1 ? o.h * Math.sqrt(1 - u * u) : 0;
      case 'crater': {
        const p = Math.hypot(u, q);
        if (p > 1.7) return 0;
        return (p < 1 ? -o.h * (1 - p * p) : 0) + o.rim * Math.exp(-(((p - 1) / 0.28) ** 2));
      }
      case 'bog': {
        if (x < o.a - 0.6 || x > o.b + 0.6) return 0;
        if (o.bridge && Math.abs(z - o.zb) < o.hwb) {
          const ya = this.h0(o.a - 0.6), yb = this.h0(o.b + 0.6), t = (x - (o.a - 0.6)) / (o.w + 1.2);
          return Math.max(0, ya + (yb - ya) * t + plankUp(o, x) - this.h0(x));
        }
        return -bogDip(o, x);
      }
    }
    return 0;
  }
  obsAt(x, z) {
    const ps = this.stage.obst ? this.partsAt(x) : null;
    return ps ? this.sumH(ps, x, z) : 0;
  }
  sumH(ps, x, z) { let s = 0; for (let i = 0; i < ps.length; i++) s += this.partH(ps[i], x, z); return s; }
  // Akselin korkeus: vasemman ja oikean pyörän keskiarvo; pyörien väliin jäävä este nostaa pohjasta
  obsLane(x, ps) {
    const c = this.sumH(ps, x, this.lz);
    if (ps[0].type === 'pit') return c; // riippusilta: auto on joko sillalla tai ei
    if (this.tw < 0.3) return c;
    const m = (this.sumH(ps, x, this.lz - this.tw) + this.sumH(ps, x, this.lz + this.tw)) / 2;
    return c > 0 ? Math.max(m, c * 0.7) : m;
  }
  jellyAt(x) { const ps = this.partsAt(x); return ps ? ps.find(o => o.type === 'jelly' && ((x - o.c) / (o.w / 2)) ** 2 + ((this.lz - o.z) / o.hw) ** 2 < 0.75) || null : null; }
  dragAt(x) {
    let d = Math.abs(this.lz) > this.road + 0.2 && !this.deck ? 0.8 : 0; // piennar hidastaa
    const ps = this.stage.obst?.bog ? this.partsAt(x) : null;
    if (ps) for (const o of ps) if (o.type === 'bog' && x > o.a + 0.4 && x < o.b - 0.4 && !(o.bridge && Math.abs(this.lz - o.zb) < o.hwb)) d += BOG_DRAG;
    return d;
  }
  safeX(x) {
    for (let n = 0; n < 12; n++) {
      const o = this.obstsIn(x - 8, x + 12).find(p => x > p.c - p.w / 2 - 6 && x < p.c + p.w / 2 + 3);
      const y = o ? o.c - o.w / 2 - 6.5 : x;
      const pit = this.pitAt(y) || this.pitAt(y + 6) || this.pitAt(y - 7), rp = this.rampAt(y) || this.rampAt(y + 4) || this.rampAt(y - 7);
      const nx = pit ? pit.a - pit.kick - 6 : rp ? rp.p - 5 : y;
      if (nx === x) break;
      x = nx;
    }
    return Math.max(0, x);
  }
}

// Kolikot ja kanisterit saavat kaistan; paikat pituussuunnassa ovat samat kuin 2D-kentässä.
export class Pickups3 extends Pickups {
  gen(upTo) {
    const c0 = this.coins.length, f0 = this.fuel.length, T = this.t;
    super.gen(upTo);
    for (let i = f0; i < this.fuel.length; i++) {
      const f = this.fuel[i];
      let z = (hash32(Math.round(f.x * 10), T.seed + 71) * 2 - 1) * 2.6;
      for (const o of T.obstsIn(f.x - 4, f.x + 4)) if (o.hw < 9 && Math.abs(o.c - f.x) < o.w / 2 + 2 && Math.abs(o.z - z) < o.hw + 1.2) z = clamp(o.z > 0 ? o.z - o.hw - 1.8 : o.z + o.hw + 1.8, -4, 4);
      f.z = z; f.y = T.heightAt(f.x, z) + 0.75;
    }
    for (let i = c0; i < this.coins.length; i++) {
      const c = this.coins[i], p = this.coins[i - 1];
      if (!p || c.x - p.x0 > 40 || c.x - p.x > 6) {
        const r = n => hash32(Math.round(c.x * 10) + n, T.seed + 72);
        c.x0 = c.x; c.lane = (r(1) * 2 - 1) * (T.road - 1.9); c.amp = (r(2) * 2 - 1) * 1.8;
      } else { c.x0 = p.x0; c.lane = p.lane; c.amp = p.amp; }
      c.z = clamp(c.lane + c.amp * Math.sin((c.x - c.x0) * 0.42), -T.road + 0.7, T.road - 0.7);
      const pit = T.pitAt(c.x);
      if (pit?.bridge) c.z = clamp(pit.zb + (c.z - c.lane) * 0.3, pit.zb - 1.4, pit.zb + 1.4); // kolikot opastavat sillalle
      c.y = pit && !pit.bridge && c.x > pit.a - 1 ? overPit(pit, c.x) : T.heightAt(c.x, c.z) + 0.95;
    }
  }
}

// ---------------- sivuttaisliike ----------------
// dims: { hw: puolileveys, tw: puolikas raideväli, bike: kallistuuko mutkaan }
export function initLateral(car, dims, z = 0) {
  const ax = car.def.wheels.map(w => w.ax);
  car.hw = dims.hw; car.tw = dims.tw; car.bike = !!dims.bike;
  car.wb = Math.max(1.2, Math.max(...ax) - Math.min(...ax));
  resetLateral(car, z);
}
export function resetLateral(car, z = 0) {
  car.z = z; car.vz = 0; car.psi = 0; car.yr = 0; car.roll = 0; car.st = 0; car.latA = 0; car.skid = 0; car.wallHit = 0; car.loose = 0;
  for (const t of car.trailers) { t.z = z; t.tw = car.tw; }
}
function scaleSpeed(car, f) {
  for (const b of [car, ...car.trailers]) { b.vx *= f; for (const w of b.wh) { w.vx *= f; w.om *= f; } }
}
// steer: -1 (vasen) … 1 (oikea). assist 0…1: kuinka paljon ohjausapu seuraa tietä puolestasi.
const STEER = { wheel: 9, body: 11 }; // vasteen nopeus (1/s): isompi = terävämpi
export function stepLateral(car, dt, steer, assist) {
  const T = car.T, n = Math.max(1, Math.ceil(dt / 0.01)), h = dt / n, W = T.wall - car.hw;
  car.wallHit = 0;
  car.loose = Math.max(0, (car.loose || 0) - dt); // tönäisyn jälkeen renkaat luistavat hetken
  let skid = 0;
  for (let i = 0; i < n; i++) {
    const v = car.vx, sp = Math.abs(v), k = T.curv(car.x), air = (car.airTime || 0) > 0.06;
    car.st += (steer - car.st) * (1 - Math.exp(-h * STEER.wheel)); // ratti kääntyy ja palautuu liukuen
    let acc = 0;
    if (car.crashed) { car.vz *= 1 - 2 * h; }
    else if (!air) {
      const grip = Math.max(car.slick < 0.5 ? 1.2 : 2.6, car.mu * car.grab * car.g * Math.max(0.4, Math.cos(car.a)));
      const rmax = Math.min((sp * 0.55) / car.wb, (1.25 * grip) / Math.max(sp, 3));
      let r = car.st * rmax * (v < 0 ? -1 : 1);
      r += assist * k * v - assist * 2.6 * car.psi * (1 - Math.min(1, Math.abs(car.st) * 1.5)) * Math.min(1, sp / 4);
      r = clamp(r, -1.35 * rmax, 1.35 * rmax);
      car.yr += (r - car.yr) * (1 - Math.exp(-h * STEER.body)); // korilla on hitautta: kääntyminen alkaa ja loppuu pehmeästi
      car.psi += (car.yr - k * v) * h;
      const want = v * Math.tan(car.psi) + (assist * k * v * v) / 9, slip = car.vz - want;
      const hold = car.loose > 0 ? 0.3 : 1;
      acc = clamp(-slip * 9 * hold, -grip * hold, grip * hold);
      car.vz += (acc - k * v * v) * h;
      const sl = Math.abs(slip) - 1.2;
      if (sl > 0) { skid = Math.max(skid, Math.min(1, sl / 4)); scaleSpeed(car, 1 - Math.min(0.5, sl * 0.07) * h); }
    } else { // ilmassa auto jatkaa suoraan, vaikka tie kääntyy; pieni ohjausvara
      car.yr += (car.st * 0.35 - car.yr) * Math.min(1, h * 5);
      car.psi += (-k * v * (1 - 0.5 * assist) + car.yr) * h;
      car.vz += (-k * v * v * (1 - 0.6 * assist) + car.st * 4) * h;
    }
    car.latA += (acc - car.latA) * Math.min(1, h * 8);
    car.psi = clamp(car.psi, -0.75, 0.75);
    car.z += car.vz * h;
    if (Math.abs(car.z) > W) {
      const s = Math.sign(car.z);
      car.z = s * W;
      if (car.vz * s > 0) {
        const hit = car.vz * s;
        if (hit > 0.8) { car.wallHit = Math.max(car.wallHit, hit); scaleSpeed(car, 1 - Math.min(0.35, hit * 0.035)); car.vz *= -0.3; } else car.vz = 0;
      }
      if (car.psi * s > 0) car.psi *= 1 - Math.min(1, 7 * h);
      scaleSpeed(car, 1 - 0.5 * h);
    }
  }
  // vaunut seuraavat veturin kaistaa, joten ne väistävät samat esteet
  let lead = car.z;
  for (const t of car.trailers) { t.z += (lead - t.z) * Math.min(1, (Math.abs(car.vx) * dt) / 2.4); lead = t.z; }
  car.skid += (skid - car.skid) * Math.min(1, dt * 10);
  // kallistus: toinen puoli kiven päällä tai mutkassa
  let roll = 0;
  if (car.groundedAny) {
    if (!car.bike) roll = Math.atan((T.obsAt(car.x, car.z - car.tw) - T.obsAt(car.x, car.z + car.tw)) / (2 * car.tw)) - car.latA * 0.009;
    else roll = Math.atan(car.latA / 9.81) * 0.75;
  } else if (car.bike) roll = car.st * 0.25;
  car.roll += (clamp(roll, -0.7, 0.7) - car.roll) * Math.min(1, dt * 11);
}

// Lähtöruudukko: kaikki samalla viivalla, tasavälein tien leveydellä
export function gridZ(i, n, road) { return n < 2 ? 0 : -(road - 1.2) + (2 * (road - 1.2) * i) / (n - 1); }

// ---------------- autot toisiaan vasten ----------------
// Jokainen laite ajaa omaa autoaan. Osuma lasketaan muiden autojen ennustettuja paikkoja vasten (advance), oma osuus
// käytetään heti ja toisen osuus lähetetään hänelle ('bump'), joten molemmat tuntevat saman tönäisyn.
const boxes = new Map();
export function carBox(vid, def, dims) { // törmäyslaatikko: puolipituus, keskikohta, puolileveys, korkeus, pohja
  let b = boxes.get(vid);
  if (b) return b;
  let x0 = Infinity, x1 = -Infinity, top = 0, bot = Infinity;
  for (const [x, y] of def.hull) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); top = Math.max(top, y); }
  for (const [, y, r] of def.roof || []) top = Math.max(top, y + r);
  for (const w of def.wheels) { x0 = Math.min(x0, w.ax - w.r); x1 = Math.max(x1, w.ax + w.r); bot = Math.min(bot, w.ay - def.susLen - w.r); }
  let px = 0, back = def.hitch;
  for (const t of def.trailers || []) { px += back[0] - t.hitchFront[0]; x0 = Math.min(x0, px - t.w / 2); back = t.hitchBack; }
  b = { hl: (x1 - x0) / 2, cx: (x1 + x0) / 2, hw: dims.hw, h: Math.max(0.9, top - bot), rest: -bot, m: Math.pow(def.mass, 0.7) };
  boxes.set(vid, b);
  return b;
}
// Osuma kääntää keulaa: annetaan kääntymisnopeutena, joten auto pyörähtää eikä hypähdä uuteen kulmaan
export const nudge = (car, angle) => { car.yr += angle * STEER.body; };
export function addSpeed(car, dx, dz) {
  for (const b of [car, ...car.trailers]) { b.vx += dx; for (const w of b.wh) { w.vx += dx; w.om -= dx / w.r; } }
  car.vz += dz;
  if (Math.abs(dz) > 1) car.loose = 0.45;
}
// o = toisen auton tila, A/B = laatikot, mem = parin muisti {armed, cool, ax}. Palauttaa osuman tai null.
// Uusi pari aktivoituu vasta, kun autot ovat kerran olleet irti toisistaan (lähtöviiva, uudelleensyntymä).
export function contact(car, A, o, B, mem, dt) {
  const T = car.T, dx = car.x + A.cx - (o.x + B.cx), dz = car.z - o.z, px = A.hl + B.hl - Math.abs(dx), pz = A.hw + B.hw - Math.abs(dz);
  mem.cool = Math.max(0, (mem.cool || 0) - dt);
  if (o.safe) { mem.armed = false; return null; } // juuri palannut tarkistuspisteelle: hetken koskematon
  if (px <= 0 || pz <= 0) { mem.armed = true; mem.ax = 0; return null; }
  if (!mem.armed) return null;
  const a0 = car.y - T.h0(car.x) - A.rest, b0 = o.y - T.h0(o.x) - B.rest; // korkeus maasta: yli voi hypätä
  if (Math.min(a0 + A.h, b0 + B.h) - Math.max(a0, b0) < 0.2) return null;
  mem.ax ||= px < pz ? 1 : 2; // 1 = perään/keulaan, 2 = kylkeen
  const lon = mem.ax === 1, s = Math.sign(lon ? dx : dz) || 1, pen = lon ? px : pz, share = B.m / (A.m + B.m);
  const close = -(lon ? car.vx - (o.vx || 0) : car.vz - (o.vz || 0)) * s; // > 0: lähestytään
  let hit = null;
  if (close > 0.5 && mem.cool <= 0) {
    mem.cool = 0.3;
    const J = Math.min(16, close * (lon ? 1.3 : 1.6) + (lon ? 0 : 0.8)), me = J * share, you = J * (1 - share);
    const rx = Math.max(-1, Math.min(1, -dx / Math.max(A.hl, B.hl))), rz = Math.max(-1, Math.min(1, -dz / A.hw)); // toisen paikka minuun nähden
    addSpeed(car, lon ? s * me : 0, lon ? 0 : s * me);
    nudge(car, lon ? -0.02 * s * me * rz : 0.05 * s * me * rx);
    hit = { v: J, vx: lon ? -s * you : 0, vz: lon ? 0 : -s * you, psi: lon ? -0.02 * s * you * rz : 0.05 * s * you * rx, z: (car.z + o.z) / 2, x: car.x - dx / 2 };
  }
  // kosketuksen ajan pehmeä työntö erilleen
  const f = (Math.min(14, pen * 26) + Math.max(0, close) * 3) * share * 2 * dt;
  addSpeed(car, lon ? s * f : 0, lon ? 0 : s * f);
  return hit;
}
// Ennusta toisen auton asento dt sekuntia eteenpäin: verkosta tuleva tieto on aina hieman vanhaa.
const slopeA = (T, x) => Math.atan((T.h0(x + 1.2) - T.h0(x - 1.2)) / 2.4);
export function advance(T, s, dt, rest) {
  const move = (b, vy, va, r, air) => {
    const nx = b.x + s.vx * dt, g0 = T.h0(b.x), g1 = T.h0(nx), k = air ? Math.max(0, Math.min(1, (b.y - g0 - r - 0.3) / 0.7)) : 0;
    const ny = (g1 + b.y - g0) * (1 - k) + (k ? Math.max(g1 + r * 0.9, b.y + vy * dt - 0.5 * T.stage.gravity * (T.stage.airG ?? AIR_GRAVITY) * dt * dt) * k : 0);
    const da = (slopeA(T, nx) - slopeA(T, b.x)) * (1 - k) + va * dt * k, c = Math.cos(da), q = Math.sin(da);
    for (const w of b.wheels) { const x = w.x - b.x, y = w.y - b.y; w.x = nx + x * c - y * q; w.y = ny + x * q + y * c; }
    b.x = nx; b.y = ny; b.a += da;
  };
  for (const t of s.trailers) move(t, 0, 0, 0, false);
  move(s, s.vy || 0, s.va || 0, rest, true);
  s.z = clamp(s.z + (s.vz || 0) * dt, -T.wall, T.wall);
  return s;
}
