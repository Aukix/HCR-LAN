// Esineet pelissä: poiminta, käyttö ja vaikutukset. Oma auto lasketaan omalla laitteella, muille kerrotaan palvelimen kautta.
import { Boxes } from './items.js';
import { nudge } from './track3d.js';
import { TRACK_ITEMS, rollItem, TURBO_TIME, SHIELD_TIME, SLIP_TIME, FROST_TIME, BALL_TIME, OIL_LIFE } from '../shared/items.js';

const ICONS = Object.values(TRACK_ITEMS).map(i => i.icon);
// api: { me(), send, toast, snd, vib, fx, addCoins, btn }
export function itemPlay(api) {
  const show = (icon, cls) => { const b = api.btn; if (b.dataset.i !== icon) { b.dataset.i = icon; b.firstChild.textContent = icon; } if (b.dataset.c !== cls) { b.dataset.c = cls; b.className = cls; } };
  const mate = (g, gh) => g.team != null && gh.team === g.team;

  function start(g, on) {
    g.it = { on, boxes: on ? new Boxes(g.T) : null, held: null, roll: 0, oils: [], balls: [], turbo: 0, shield: 0, slip: 0, frost: 0 };
    api.btn.classList.toggle('hidden', !(on && g.car));
    if (on && g.car) show('?', 'empty');
  }
  // Palauttaa kaasun kertoimen (jäässä auto kulkee hitaammin)
  function update(g, dt, ghosts, canDrive) {
    const it = g.it, car = g.car;
    if (!it?.on) return 1;
    for (const b of it.balls) b.t += dt / BALL_TIME;
    for (const b of it.balls) if (b.t >= 1 && b.to === api.me() && car && !g.done) frozen(g, b);
    it.balls = it.balls.filter(b => b.t < 1);
    for (const o of it.oils) o.age += dt;
    it.oils = it.oils.filter(o => o.age < OIL_LIFE);
    if (!car) return 1;
    for (const k of ['turbo', 'shield', 'slip', 'frost']) it[k] = Math.max(0, it[k] - dt);
    if (!canDrive) it.turbo = 0;
    it.boxes.gen(car.x + 260);
    const z = car.z || 0, hw = car.hw || 0, near = (o, r, side) => Math.abs(o.x - car.x) < r && (!g.t3 || Math.abs(o.z - z) < hw + side);
    if (it.roll > 0) {
      it.roll -= dt;
      show(ICONS[Math.floor(it.roll * 14) % ICONS.length], 'rolling');
      if (it.roll <= 0) { it.held = it.next; show(TRACK_ITEMS[it.held].icon, 'full'); api.snd.blip(900, 0.12, 'triangle', 0.18, 400); }
    } else if (!it.held && canDrive) for (const b of it.boxes.list) {
      if (b.taken || !near(b, 1.9, 0.7) || Math.abs(b.y - car.y) > 2.4) continue;
      b.taken = true;
      const alive = ghosts.filter(gh => !gh.state.done), ahead = alive.filter(gh => gh.state.x > car.x).length;
      it.next = rollItem(alive.length ? ahead / alive.length : 0, !alive.length); it.roll = 0.75;
      api.snd.fuel(); api.vib(25);
      for (let i = 0; i < 10; i++) api.fx(b.x, b.y, (Math.random() - 0.5) * 8 + car.vx, Math.random() * 5, ['#b388ff', '#ffeb3b'][i & 1], 0.13, 0.5, b.z);
      break;
    }
    // öljy: omastakin voi liukastua, mutta ei heti pudotuksen jälkeen
    for (const o of it.oils) {
      if (o.hit || (o.from === api.me() && o.age < 1.5) || !near(o, 1.7, 0.9) || (car.airTime || 0) > 0.08) continue;
      if (o.team != null && o.team === g.team && o.from !== api.me()) continue;
      o.hit = true;
      api.send({ t: 'oilhit', id: o.id, r: g.round });
      if (it.shield > 0) { api.toast('🛡️ Kilpi suojasi öljyltä', '#80d8ff', 1.2); continue; }
      it.slip = SLIP_TIME;
      if (g.t3) { const s = Math.random() < 0.5 ? -1 : 1; car.loose = SLIP_TIME; car.vz += s * 3.5; nudge(car, s * 0.4); } else car.vx *= 0.8;
      api.toast('🛢️ Öljyä!', '#ff8a65', 1.2, true); api.snd.noise(0.7, 0.3); api.vib(120);
    }
    car.slick = it.slip > 0 ? 0.2 : 1;
    if (it.turbo > 0 && Math.random() < 0.9) for (const c of ['#ff7043', '#ffd54f']) api.fx(car.x - Math.cos(car.a) * 1.7, car.y - Math.sin(car.a) * 1.7, car.vx * 0.3 - 5, (Math.random() - 0.5) * 2, c, 0.18, 0.35);
    if (it.frost > 0 && Math.random() < 0.3) api.fx(car.x, car.y + 0.6, car.vx * 0.8, 1, '#ffffff', 0.12, 0.6);
    return it.frost > 0 ? 0.35 : 1;
  }
  function frozen(g, b) {
    const it = g.it, car = g.car;
    if (it.shield > 0) { api.toast('🛡️ Kilpi torjui lumipallon', '#80d8ff', 1.2); return; }
    it.frost = FROST_TIME;
    for (const q of [car, ...car.trailers]) { q.vx *= 0.5; for (const w of q.wh) { w.vx *= 0.5; w.om *= 0.5; } }
    for (let i = 0; i < 22; i++) api.fx(car.x + (Math.random() - 0.5) * 2, car.y + 0.6, car.vx + (Math.random() - 0.5) * 8, Math.random() * 6, '#ffffff', 0.16, 0.8);
    api.toast(`❄️ Lumipallo${b.name ? `: ${b.name}` : ''}!`, '#b3e5fc', 1.4, true); api.snd.bump(1); api.vib(120);
  }
  function use(g, ghosts) {
    const it = g?.it, car = g?.car;
    if (!it?.on || !it.held || !car || g.done || car.crashed || g.countdown > 0 || g.respawnT > 0) return;
    const k = it.held;
    if (k === 'snow') {
      const t = ghosts.filter(gh => !gh.state.done && !mate(g, gh) && gh.state.x > car.x + 2 && gh.state.x < car.x + 200).sort((a, b) => a.state.x - b.state.x)[0];
      if (!t) { api.toast('Ketään ei ole edessä', '#b3e5fc', 1); return; } // pallo jää käteen
      api.send({ t: 'item', k: 'snow', to: t.id, r: g.round });
      api.toast(`❄️ → ${t.name}`, '#b3e5fc', 1);
    } else if (k === 'oil') {
      let back = 1.6; for (const [x] of car.def.hull) back = Math.max(back, -x);
      if (car.trailers.length) back += 5;
      api.send({ t: 'item', k: 'oil', x: Math.round((car.x - back - 1.2) * 10) / 10, z: Math.round((car.z || 0) * 10) / 10, r: g.round });
      api.toast('🛢️ Öljyä radalle', '#ffcc80', 1);
    } else if (k === 'turbo') { it.turbo = TURBO_TIME; api.toast('🚀 Turbo!', '#ffab40', 1); api.snd.noise(0.6, 0.35); }
    else if (k === 'shield') { it.shield = SHIELD_TIME; api.toast('🛡️ Kilpi päällä', '#80d8ff', 1); }
    else if (k === 'coins') { const n = 80 + Math.floor(Math.random() * 13) * 10; api.addCoins(n); api.toast(`💰 +${n} kolikkoa`, '#ffd54f', 1.3); for (let i = 0; i < 4; i++) setTimeout(() => api.snd.coin(), i * 70); }
    else if (k === 'fuel') { g.fuel = 1; api.toast('⛽ Tankki täynnä!', '#ff8a80', 1.2); api.snd.fuel(); }
    if (k !== 'coins' && k !== 'fuel') api.snd.blip(700, 0.15, 'square', 0.1, -300);
    it.held = null; show('?', 'empty'); api.vib(30);
  }
  function message(g, m, parts) {
    const it = g?.it;
    if (!it?.on) return;
    if (m.t === 'oilgone') { it.oils = it.oils.filter(o => o.id !== m.id); return; }
    if (m.k === 'oil') it.oils.push({ id: m.id, x: m.x, z: m.z, y: g.t3 ? g.T.heightAt(m.x, m.z) : g.T.height(m.x), from: m.from, team: parts.get(m.from)?.team, age: 0 });
    else if (m.k === 'snow') it.balls.push({ from: m.from, to: m.to, name: parts.get(m.from)?.name, t: 0 });
  }
  // Lumipallojen paikat juuri nyt (ampujasta kohteeseen kaaressa)
  function balls(g, ghosts) {
    const at = id => (id === api.me() && g.car ? { x: g.car.x, y: g.car.y, z: g.car.z || 0 } : ghosts.find(gh => gh.id === id)?.state);
    return g.it?.on ? g.it.balls.map(b => { const a = at(b.from), c = at(b.to), t = Math.min(1, b.t); return a && c ? { x: a.x + (c.x - a.x) * t, y: a.y + 1 + (c.y - a.y) * t + Math.sin(t * Math.PI) * 4, z: (a.z || 0) + ((c.z || 0) - (a.z || 0)) * t } : null; }).filter(Boolean) : [];
  }
  const flags = g => (g.it?.on ? (g.it.shield > 0 ? 1 : 0) | (g.it.frost > 0 ? 2 : 0) | (g.it.turbo > 0 ? 4 : 0) : 0);
  return { start, update, use, message, balls, flags };
}
