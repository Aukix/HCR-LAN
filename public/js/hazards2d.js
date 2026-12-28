// Liikkuvat ja hajoavat esteet sivukuvassa. Tien yli kulkevat piirretään syvyyden mukaan: takana pienempinä, edessä isompina.
import { SKINS } from '../shared/hazards.js';

const OUT = '#1c1c1c', TAU = Math.PI * 2;
const C = (x, a, b, r, f, ry = r) => { x.beginPath(); x.ellipse(a, b, r, ry, 0, 0, TAU); x.fillStyle = f; x.fill(); x.stroke(); };
const R = (x, a, b, w, h, f) => { x.fillStyle = f; x.fillRect(a, b, w, h); x.strokeRect(a, b, w, h); };
const L = (x, p, c, w) => { x.save(); x.strokeStyle = c; x.lineWidth = w; x.lineCap = x.lineJoin = 'round'; x.beginPath(); p.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.stroke(); x.restore(); };
const BEAST = { lehma: { L: 1.7, H: 1.35, col: '#f6f3ee', leg: '#e6e0d6', spots: '#26221f' }, kameli: { L: 1.6, H: 1.6, col: '#d9a860', leg: '#c7954f', hump: 1, neck: 0.4 }, poro: { L: 1.35, H: 1.15, col: '#8d6e55', leg: '#5d4636', horn: 0.55, nose: '#c62828', neck: 0.15 }, hirvi: { L: 1.75, H: 1.75, col: '#6b4a33', leg: '#a08a74', horn: 0.8, neck: 0.1 }, vuohi: { L: 1.05, H: 0.9, col: '#eeeae2', leg: '#cfc8ba', horn: 0.3, neck: 0.12 }, tiikeri: { L: 1.6, H: 0.95, col: '#f28a1e', leg: '#e07a12', stripes: '#1c1410' } };
function beast(x, b, t) {
  const h = b.L / 2, w = Math.sin(t * 9) * 0.12;
  for (const [a, s] of [[-h * 0.7, 1], [-h * 0.5, -1], [h * 0.5, 1], [h * 0.7, -1]]) L(x, [[a, b.H * 0.6], [a + s * w, 0]], b.leg, 0.13);
  if (b.hump) for (const a of [-0.35, 0.3]) C(x, a, b.H * 0.98, 0.26, '#c8954d', 0.32);
  C(x, 0, b.H * 0.75, h, b.col, b.H * 0.27);
  if (b.spots) for (const [a, c, r] of [[-0.4, 1.08, 0.2], [0.25, 0.95, 0.24], [0.6, 1.12, 0.13]]) { x.beginPath(); x.ellipse(a, c, r, r * 0.7, 0.4, 0, TAU); x.fillStyle = b.spots; x.fill(); }
  if (b.stripes) for (let i = 0; i < 6; i++) L(x, [[-h * 0.7 + i * 0.24, b.H * 0.98], [-h * 0.66 + i * 0.24, b.H * 0.68]], b.stripes, 0.06);
  const hx = h + 0.24, hy = b.H * 0.95 + (b.neck || 0);
  L(x, [[h * 0.75, b.H * 0.8], [hx - 0.1, hy]], b.col, 0.24);
  if (b.horn) for (const s of [0, 0.12]) L(x, [[hx - 0.08 + s, hy + 0.1], [hx - 0.2 * b.horn + s, hy + 0.1 + 0.55 * b.horn], [hx + 0.1 * b.horn + s, hy + 0.12 + 0.95 * b.horn]], '#cdb58a', 0.06);
  C(x, hx + 0.04, hy, 0.26, b.col, 0.16); C(x, hx + 0.26, hy - 0.04, 0.08, b.nose || '#3b2a20'); x.fillStyle = '#111'; x.fillRect(hx + 0.04, hy + 0.04, 0.05, 0.05);
}
const D = {
  heina(x) { R(x, -0.7, 0, 1.4, 0.6, '#e0bb4c'); R(x, -0.5, 0.6, 1, 0.6, '#efd06c'); L(x, [[-0.25, 0.02], [-0.25, 1.16]], '#9c7a26', 0.05); L(x, [[0.25, 0.02], [0.25, 1.16]], '#9c7a26', 0.05); },
  tynnyri(x) { for (const [a, b, c] of [[-0.68, 0, 0], [0.02, 0, 0], [-0.33, 0.8, 1]]) { R(x, a, b, 0.66, 0.78, c ? '#f5f5f5' : '#ff7a1a'); x.fillStyle = c ? '#ff7a1a' : '#f5f5f5'; x.fillRect(a, b + 0.16, 0.66, 0.12); x.fillRect(a, b + 0.5, 0.66, 0.12); } },
  lumiukko(x) { C(x, 0, 0.45, 0.52, '#fff'); C(x, 0, 1.1, 0.36, '#fff'); C(x, 0, 1.56, 0.26, '#fff'); L(x, [[-0.1, 1.55], [-0.42, 1.52]], '#ff8a1f', 0.08); x.fillStyle = '#111'; x.fillRect(-0.12, 1.63, 0.05, 0.05); x.fillRect(0.05, 1.63, 0.05, 0.05); R(x, -0.3, 1.76, 0.6, 0.05, '#23232a'); R(x, -0.18, 1.8, 0.36, 0.25, '#23232a'); L(x, [[-0.25, 1.3], [0.25, 1.3]], '#d32f2f', 0.12); },
  laatikot(x) { for (const [a, b, s] of [[-0.75, 0, 0.74], [0.02, 0, 0.72], [-0.32, 0.74, 0.64]]) { R(x, a, b, s, s, '#b98548'); L(x, [[a + 0.06, b + 0.06], [a + s - 0.06, b + s - 0.06]], '#8a5f30', 0.07); } },
  ilmapallot(x, s) { for (let i = 0; i < 6; i++) { const a = Math.cos(i * 2.4) * 0.45, b = 1.1 + ((i * 0.41) % 1) * 0.8; L(x, [[a, b - 0.3], [0, 0]], '#eee', 0.02); C(x, a, b, 0.28, s.cols[i % 4], 0.33); } },
  piparkakku(x) { const c = '#a9652f'; L(x, [[-0.5, 1.05], [0.5, 1.05]], c, 0.24); L(x, [[-0.15, 0.5], [-0.2, 0.12]], c, 0.26); L(x, [[0.15, 0.5], [0.2, 0.12]], c, 0.26); C(x, 0, 0.8, 0.3, c, 0.42); C(x, 0, 1.42, 0.31, c); x.fillStyle = '#fff'; for (const [a, b] of [[-0.12, 1.5], [0.08, 1.5], [-0.03, 0.95], [-0.03, 0.75]]) x.fillRect(a, b, 0.07, 0.07); L(x, [[-0.13, 1.32], [0, 1.26], [0.13, 1.32]], '#fff', 0.045); },
  pingviini(x) { C(x, 0, 0.45, 0.3, '#263238', 0.44); C(x, 0.06, 0.42, 0.21, '#fff', 0.35); C(x, 0.03, 0.95, 0.2, '#263238'); L(x, [[0.2, 0.93], [0.34, 0.9]], '#ffa726', 0.08); x.fillStyle = '#fff'; x.fillRect(0.07, 0.98, 0.06, 0.06); L(x, [[-0.12, 0], [0.2, 0]], '#ffa726', 0.08); },
  robotti(x) { R(x, -0.6, 0.28, 1.2, 0.42, '#90a4ae'); R(x, -0.25, 0.7, 0.62, 0.28, '#cfd8dc'); x.fillStyle = '#29e0ff'; x.fillRect(0.12, 0.77, 0.22, 0.14); L(x, [[-0.42, 0.7], [-0.42, 1.2]], '#607d8b', 0.04); C(x, -0.42, 1.24, 0.06, '#ff5252'); for (const a of [-0.42, 0, 0.42]) C(x, a, 0.19, 0.19, '#263238'); },
  nallekarkki(x) { const c = '#ff4f8b'; for (const s of [-1, 1]) { C(x, s * 0.22, 1.46, 0.11, c); C(x, s * 0.36, 0.78, 0.14, c); C(x, s * 0.2, 0.16, 0.18, c); } C(x, 0, 0.58, 0.38, c, 0.44); C(x, 0, 1.2, 0.31, '#ff7aa8'); x.fillStyle = '#5a0f2c'; x.fillRect(-0.13, 1.24, 0.06, 0.06); x.fillRect(0.07, 1.24, 0.06, 0.06); C(x, 0, 1.1, 0.08, '#ffb3cb'); },
};
function ball(x, h, s) {
  const r = s.r, [a, b, c] = s.cols;
  x.save(); x.translate(0, r); x.rotate(-h.rot); C(x, 0, 0, r, a);
  if (h.o.skin === 'rengas') { C(x, 0, 0, r * 0.52, b); C(x, 0, 0, r * 0.2, '#555'); L(x, [[-r * 0.45, 0], [r * 0.45, 0]], '#777', 0.06); L(x, [[0, -r * 0.45], [0, r * 0.45]], '#777', 0.06); } else if (h.o.skin === 'paali') { x.strokeStyle = b; x.lineWidth = 0.05; for (const q of [0.75, 0.5, 0.25]) { x.beginPath(); x.arc(0, 0, r * q, 0, TAU); x.stroke(); } } else if (c) { for (let i = 0; i < 6; i++) { x.beginPath(); x.moveTo(0, 0); x.arc(0, 0, r, (i * TAU) / 6, ((i + 1) * TAU) / 6); x.fillStyle = [a, b, c, b, '#ffeb3b', b][i]; x.fill(); } } else for (let i = 0; i < 6; i++) { x.beginPath(); x.ellipse(Math.cos(i * 2.4) * r * 0.55, Math.sin(i * 2.4) * r * 0.55, r * 0.24, r * 0.17, i, 0, TAU); x.fillStyle = b; x.fill(); }
  x.restore();
}
// front = piirretäänkö auton edessä vai takana olevat
export function drawHazards(ctx, list, front, time) {
  for (const h of list) {
    const s = h.s, z = s.v ? h.z : 0;
    if ((z > 0.8) !== front || (h.t >= 0 && (!s.v || h.t > 1.6))) continue;
    const k = 1 + z * 0.045, near = Math.abs(z) < 2.1;
    ctx.save(); ctx.translate(h.x, h.y - z * 0.1); ctx.scale(k, k); ctx.globalAlpha = s.v && !near ? 0.55 : 1; ctx.strokeStyle = OUT; ctx.lineWidth = 0.035;
    if (s.r) ball(ctx, h, s);
    else { if (BEAST[h.o.skin]) { if (h.o.v > 0.5) ctx.scale(-1, 1); beast(ctx, BEAST[h.o.skin], h.moving ? time : 0); } else D[h.o.skin]?.(ctx, s); }
    if (s.v && near && h.t < 0) { ctx.globalAlpha = 0.6 + 0.4 * Math.sin(time * 10); ctx.fillStyle = '#ff3d00'; ctx.beginPath(); const y = (s.r ? s.r * 2 : s.h) + 0.55; ctx.moveTo(-0.22, y + 0.3); ctx.lineTo(0.22, y + 0.3); ctx.lineTo(0, y); ctx.fill(); } // tiellä juuri nyt
    ctx.restore();
  }
}
