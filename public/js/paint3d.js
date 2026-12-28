// Tuunattu auto 3D:nä: erikoismaalit, kuviot ja hatut valmiin mallin päälle.
import { Geo, rgb, tint, mix, EMIT } from './gl3.js';
import { tuneItem, patternCols, hatSpot } from '../shared/tune.js';
import { VEHICLES } from '../shared/data.js';

const TAU = Math.PI * 2;
const hue = h => [0, 2, 4].map(k => { const t = Math.abs(((h * 6 + k) % 6 + 6) % 6 - 3) - 1; return 0.25 + 0.75 * Math.max(0, Math.min(1, t)); });
const wav = (x, y, z) => Math.sin(x * 2.3 + 1.7 * Math.sin(y * 3.1 + z * 1.3)) * Math.cos(y * 2.9 + z * 2.7 + 1.1 * Math.sin(x * 1.9)); // −1…1
// Maalin väri pisteessä p, pinnan normaali n
const PAINT = {
  metal: c => (p, n) => { const s = 0.5 + 0.5 * n[1], b = 0.5 + 0.5 * Math.sin(p[1] * 7 + p[0] * 1.6 + p[2]); return mix(tint(c, -0.26), tint(c, 0.8), Math.min(1, s * s * 0.55 + b * b * 0.45)); },
  neon: c => (p, n) => tint(c, -0.28 * (0.5 - 0.5 * n[1])),
  lava: () => p => { const t = 0.5 + 0.5 * wav(p[0] * 1.5, p[1] * 1.6, p[2] * 1.4); return t > 0.6 ? mix('#ff7a00', '#ffe14d', (t - 0.6) / 0.4) : mix('#3a0d08', '#d8360a', t / 0.6); },
  galaxy: () => p => { const t = 0.5 + 0.5 * wav(p[0], p[1] * 1.2, p[2]); return mix(mix('#120a33', '#5a2bb0', t), '#e04bc5', Math.max(0, t - 0.7) * 1.6); },
  rainbow: () => p => hue(p[0] * 0.24 + p[1] * 0.12),
};
// Kuvion kerrokset: f(p, n) > 0 → kerroksen väri. k = koko suhteessa autoon, B = korin rajat
function layers(id, B, k) {
  const flat = n => Math.abs(n[1]) > 0.72, end = n => Math.abs(n[0]) > 0.72, uv = (p, n) => (flat(n) ? [p[0], p[2]] : end(n) ? [p[2], p[1]] : [p[0], p[1]]), ym = (B.y0 + B.y1) / 2;
  switch (id) {
    case 'raidat': return [(p, n) => Math.max(0.085 * k - Math.abs(Math.abs(p[2]) - 0.17 * k), flat(n) ? -1 : 0.06 * k - Math.abs(p[1] - ym))];
    case 'pilkut': return [(p, n) => { const s = 0.52 * k, [a, b] = uv(p, n), r = Math.round(b / s), h = r & 1 ? 0.5 : 0; return 0.145 * k - Math.hypot(a - (Math.round(a / s - h) + h) * s, b - r * s); }];
    case 'shakki': return [(p, n) => { const s = Math.PI / (0.36 * k), [a, b] = uv(p, n); return Math.sin(a * s + 0.4) * Math.sin(b * s + 0.7); }];
    case 'salama': return [(p, n) => { const q = p[0] / (0.8 * k), z = Math.abs(q - Math.floor(q) - 0.5) * 2; return 0.075 * k - Math.abs((flat(n) ? Math.abs(p[2]) - 0.3 * k : p[1] - ym) - (z - 0.5) * 0.3 * k); }];
    case 'seepra': return [p => Math.sin(p[0] * 8.5 / k + 1.5 * Math.sin(p[1] * 4 + Math.abs(p[2]) * 3)) - 0.2];
    case 'maasto': return [p => wav(p[0] * 1.6 / k, p[1] * 2.2, p[2] * 1.7) - 0.12, p => wav(p[0] * 1.9 / k + 7, p[1] * 2 + 3, p[2] * 1.5 + 1) - 0.34];
    case 'liekit': { const L = B.x1 - B.x0, e = (p, o) => { const c = (p[1] + Math.abs(p[2])) / k; return 0.5 - o + 0.2 * Math.sin(c * 11 + 1) + 0.07 * Math.sin(c * 23) - (B.x1 - p[0]) / L; }; return [p => e(p, 0), p => e(p, 0.2)]; }
  }
  return [];
}
// a, b: sama malli mustalla ja valkoisella maalilla. Ero kertoo, mitkä pinnat ovat maalia: väri = a + (b − a) · maali
export function repaint(a, b, look, col, vid, patterned) {
  const it = tuneItem('paint', look.paint), base = it?.col || col, fn = PAINT[it?.fx]?.(base) || (() => rgb(base)), neon = it?.fx === 'neon';
  const def = VEHICLES[vid], xs = def.hull.map(q => q[0]), ys = def.hull.map(q => q[1]), B = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  const k = Math.max(0.85, Math.min(1.7, def.w / 3)), lay = patterned && look.pattern !== 'none' ? layers(look.pattern, B, k) : [], cols = patternCols(look.pattern, base).map(rgb);
  const fine = lay.length ? 0.26 * k : it?.fx && !neon ? 0.45 : 0, out = [], V = a.v, W = b.v;
  const mid = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t], d2 = (p, q) => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;
  for (let i = 0; i < V.length; i += 33) {
    const d = [7, 8, 9].map(j => W[i + j] - V[i + j]);
    if (Math.abs(d[0]) + Math.abs(d[1]) + Math.abs(d[2]) < 0.01) { for (let j = i; j < i + 33; j++) out.push(V[j]); continue; }
    const n = [V[i + 3], V[i + 4], V[i + 5]], base0 = [V[i + 7], V[i + 8], V[i + 9]], al = V[i + 10], mt = neon ? EMIT : V[i + 6];
    const emit = (P, c) => { for (const p of P) { const q = c || fn(p, n); out.push(p[0], p[1], p[2], n[0], n[1], n[2], mt, base0[0] + d[0] * q[0], base0[1] + d[1] * q[1], base0[2] + d[2] * q[2], al); } };
    const split = (P, c, l) => { // leikataan kuvion reunaa pitkin
      if (l >= lay.length) return emit(P, c);
      const f = P.map(p => lay[l](p, n)), m = f.filter(v => v > 0).length;
      if (m === 0) return split(P, c, l + 1);
      if (m === 3) return split(P, cols[l], l + 1);
      const s = f.findIndex(v => (m === 1) === (v > 0)), A = P[s], C = P[(s + 1) % 3], D = P[(s + 2) % 3], fa = f[s], u = mid(A, C, fa / (fa - f[(s + 1) % 3])), w = mid(A, D, fa / (fa - f[(s + 2) % 3]));
      split([A, u, w], m === 1 ? cols[l] : c, l + 1); split([u, C, D], m === 1 ? c : cols[l], l + 1); split([u, D, w], m === 1 ? c : cols[l], l + 1);
    };
    // Jaetaan pieniin kolmioihin vain kuvion reunoilla: yhtenäinen alue palautetaan luokkana (−1 = pelkkä maali) ja piirretään isona
    const cls = P => { let c = -1; for (let l = 0; l < lay.length; l++) { const m = P.filter(p => lay[l](p, n) > 0).length; if (m === 3) c = l; else if (m) return null; } return c; };
    const put = (P, c) => emit(P, c < 0 ? null : cols[c]), big = it?.fx && !neon ? 0.5 : 9;
    const cut = (P, dep) => {
      const e = [d2(P[0], P[1]), d2(P[1], P[2]), d2(P[2], P[0])], j = e[0] >= e[1] && e[0] >= e[2] ? 0 : e[1] >= e[2] ? 1 : 2;
      if (!fine || e[j] < fine * fine || dep > 11) { const c = cls(P); if (c === null) split(P, null, 0); return c; }
      const A = P[j], C = P[(j + 1) % 3], D = P[(j + 2) % 3], m = mid(A, C, 0.5);
      const p = [A, m, D], q = [m, C, D], a1 = cut(p, dep + 1), b1 = cut(q, dep + 1);
      if (a1 !== null && a1 === b1 && e[j] < big * big) return a1;
      if (a1 !== null) put(p, a1);
      if (b1 !== null) put(q, b1);
      return null;
    };
    const T = [0, 11, 22].map(o => [V[i + o], V[i + o + 1], V[i + o + 2]]), whole = cut(T, 0);
    if (whole !== null) put(T, whole);
  }
  const g = new Geo(); g.v = out; return g;
}
export function hatGeo(g, id, def) {
  const q = hatSpot(def);
  if (!q || id === 'none') return;
  g.at(q.x, q.y, def.z || 0, 0, q.s, 0.06);
  switch (id) {
    case 'tonttu': g.cyl('y', 0, 0, 0, 0.23, 0.08, '#ffffff', 10); g.cyl('y', 0, 0.07, 0, 0.21, 0.26, '#d32f2f', 9, 0.1); g.tube([[0, 0.32, 0], [-0.12, 0.42, 0], [-0.26, 0.34, 0]], 0.07, '#d32f2f', 6); g.sph(-0.29, 0.3, 0, 0.075, '#ffffff', { seg: 7 }); break;
    case 'party': for (let i = 0; i < 4; i++) g.cyl('y', 0, i * 0.12, 0, 0.17 - i * 0.04, 0.12, ['#e040fb', '#ffeb3b', '#00bcd4', '#ff5252'][i], 9, 0.13 - i * 0.04, { caps: false }); g.sph(0, 0.5, 0, 0.06, '#ffffff', { seg: 6, jit: 0.4 }); break;
    case 'olki': g.cyl('y', 0, 0, 0, 0.42, 0.035, '#e3c26b', 14); g.cyl('y', 0, 0.03, 0, 0.2, 0.17, '#edd188', 10, 0.17); g.cyl('y', 0, 0.035, 0, 0.205, 0.05, '#c62828', 10); break;
    case 'silinteri': g.cyl('y', 0, 0, 0, 0.31, 0.035, '#1b1b1f', 14); g.cyl('y', 0, 0.03, 0, 0.19, 0.36, '#23232a', 12, 0.21); g.cyl('y', 0, 0.035, 0, 0.196, 0.07, '#b71c1c', 12); break;
    case 'propelli': g.sph(0, 0, 0, 0.22, '#1e88e5', { seg: 10, half: true }); g.sph(0, 0.004, 0, 0.222, '#fdd835', { seg: 10, half: true, sx: 0.35 }); g.box(0.12, 0.38, 0, 0.03, -0.14, 0.14, '#e53935'); g.cyl('y', 0, 0.2, 0, 0.02, 0.13, '#eeeeee', 5); g.box(-0.05, 0.05, 0.33, 0.35, -0.3, 0.3, '#e53935'); g.sph(0, 0.35, 0, 0.04, '#fdd835', { seg: 6 }); break;
    case 'pupu': g.tube([[-0.02, -0.02, -0.2], [0, 0.1, 0], [-0.02, -0.02, 0.2]], 0.03, '#f8bbd0', 5); for (const s of [-1, 1]) { g.sph(-0.02, 0.32, s * 0.11, 0.1, '#ffffff', { seg: 8, sy: 2.6, sx: 0.6 }); g.sph(0.03, 0.32, s * 0.11, 0.06, '#f48fb1', { seg: 7, sy: 2.7, sx: 0.5 }); } break;
    case 'viikinki': g.sph(0, 0, 0, 0.24, '#9aa3ad', { seg: 10, half: true }); g.cyl('y', 0, -0.02, 0, 0.25, 0.06, '#c9a227', 12); g.box(-0.24, 0.24, 0.1, 0.24, -0.025, 0.025, '#c9a227'); for (const s of [-1, 1]) g.tube([[0, 0.06, s * 0.22], [0, 0.1, s * 0.36], [0.02, 0.26, s * 0.42], [0.04, 0.38, s * 0.38]], 0.055, '#fff3d6', 6); break;
    case 'kruunu': g.cyl('y', 0, 0, 0, 0.2, 0.12, '#ffc928', 12, 0.21, { caps: false }); for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU, c = Math.cos(a), s = Math.sin(a), px = -s * 0.1, pz = c * 0.1; g.tri([c * 0.21 + px, 0.11, s * 0.21 + pz], [c * 0.21 - px, 0.11, s * 0.21 - pz], [c * 0.24, 0.3, s * 0.24], '#ffd54f'); g.sph(c * 0.24, 0.31, s * 0.24, 0.028, i & 1 ? '#e53935' : '#29b6f6', { seg: 5, mt: EMIT }); g.sph(c * 0.21, 0.06, s * 0.21, 0.025, i & 1 ? '#43a047' : '#e53935', { seg: 5, mt: EMIT }); } break;
  }
  g.m = null;
}
