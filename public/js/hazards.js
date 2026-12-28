// Liikkuvat ja hajoavat esteet: paikat (samat kaikilla: siemen + kierroksen kello), törmäykset ja varoitukset.
// Oma auto lasketaan omalla laitteella. Piirto: hazards3d.js ja hazards2d.js.
import { SKINS, WARN } from '../shared/hazards.js';
import { clamp } from './world.js';

const isHaz = o => o.type === 'soft' || o.type === 'animal' || o.type === 'roller';
const tri = p => { const f = p - Math.floor(p); return f < 0.5 ? 4 * f - 1 : 3 - 4 * f; };
export class Hazards {
  constructor(T) { this.T = T; this.gone = new Map(); this.told = new Set(); this.a = this.b = NaN; this.list = []; }
  // Esteet välillä x0…x1 (lista rakennetaan uudelleen vasta, kun on liikuttu)
  near(x0, x1) {
    if (!this.T.stage.later) return this.list;
    if (!(x0 >= this.a && x1 <= this.b)) { this.a = x0 - 12; this.b = x1 + 25; this.list = this.T.obstsIn(this.a, this.b).filter(isHaz).map(o => ({ o, s: SKINS[o.skin], id: `${o.c.toFixed(2)}:${(o.z || 0).toFixed(2)}`, x: o.c, y: 0, z: o.z || 0, dir: 1, rot: 0, t: -1 })); }
    return this.list;
  }
  // Paikka hetkellä t. h.t = aika osumasta (−1 = ehjä)
  place(h, t) {
    const T = this.T, { o, s } = h, hit = this.gone.get(h.id), w = T.is3d ? T.road + 1.7 : 7;
    h.t = hit == null ? -1 : t - hit;
    if (s.v) {
      const at = q => clamp(tri((q * s.v) / (4 * w) + o.v) * 1.3, -1, 1) * w, z = at(hit ?? t);
      h.dir = at((hit ?? t) + 0.05) >= z ? 1 : -1; if (Math.abs(z) >= w - 0.01) h.dir = z > 0 ? -1 : 1; // odottaa pientareella
      h.z = z + (hit == null ? 0 : h.dir * (s.r ? 9 : 7) * h.t); // osuman jälkeen pois tieltä
      h.moving = Math.abs(z) < w - 0.01 || hit != null;
      if (s.r) h.rot = h.z / s.r;
    }
    const lim = T.is3d ? clamp(h.z, -T.wall, T.wall) : 0;
    h.y = (T.is3d ? T.heightAt(h.x, lim) : T.height(h.x)) + (h.t >= 0 && s.v ? Math.max(0, 5 * h.t - 9 * h.t * h.t) : 0);
    return h;
  }
  // api: { toast, snd, vib, fx, bump }. box = auton törmäyslaatikko, shield = kilpi päällä
  update(g, car, box, shield, api) {
    const T = this.T, t = g.time, z = T.is3d ? car.z : 0, alt = car.y - (T.is3d ? T.h0(car.x) : T.height(car.x)) - box.rest;
    this.warn(car, api);
    for (const h of this.near(car.x - 12, car.x + 16)) {
      const { s } = h;
      if (this.gone.has(h.id) || Math.abs(h.x - car.x) > 9) continue;
      this.place(h, t);
      const rx = s.r ? s.r * 0.8 : s.rx, rz = s.r ? s.r * 0.8 : s.rz, top = s.r ? s.r * 2 : s.h;
      if (Math.abs(h.x - car.x - box.cx) > box.hl * 0.96 + rx || Math.abs(h.z - z) > box.hw * 0.95 + rz || alt > top * 0.75) continue; // yli voi hypätä
      this.gone.set(h.id, t);
      const heavy = clamp(Math.pow(220 / (car.def.mass || 220), 0.45), 0.4, 1.25), k = shield ? 1 : 1 - (h.o.type === 'soft' ? 0.26 : 0.48) * heavy;
      for (const b of [car, ...car.trailers]) { b.vx *= k; for (const w of b.wh) { w.vx *= k; w.om *= k; } }
      if (T.is3d && s.r && !shield) { car.vz += h.dir * 4.5 * heavy; car.loose = 0.4; }
      const n = s.v ? 8 : 18;
      for (let i = 0; i < n; i++) api.fx(h.x + (Math.random() - 0.5), h.y + Math.random() * top, car.vx * 0.6 + (Math.random() - 0.5) * 7, 1.5 + Math.random() * 4.5, s.cols[i % s.cols.length], 0.12 + Math.random() * 0.12, 0.8, h.z + (Math.random() - 0.5));
      if (s.hit) api.toast(s.hit, '#ffcc80', 1.2, true);
      api.snd.hit(h.o.type, h.o.skin); api.vib(s.v ? 110 : 60); api.bump(s.v ? 0.8 : 0.45);
    }
  }
  // Ensimmäisellä kerralla kerrotaan, mitä uutta on edessä
  warn(car, api) {
    const later = this.T.stage.later;
    if (!later || car.x < (this.nw || 0)) return;
    this.nw = car.x + 8;
    for (const o of this.T.obstsIn(car.x + 14, car.x + 48)) {
      const key = isHaz(o) ? o.skin : o.type, text = isHaz(o) ? SKINS[key].warn : WARN[key];
      if (!text || this.told.has(key) || o.c < car.x + 14 || o.c > car.x + 52) continue;
      this.told.add(key); api.toast(`⚠️ ${text}`, '#ffe082', 1.7);
    }
  }
}
