// Ajoneuvojen piirrot (omat piirroshahmot). Paikalliset koordinaatit metreinä, y ylös, keula +x.
import { paintBody, drawHat } from './paint2d.js';
import { lookKey, tuneItem, hatSpot } from '../shared/tune.js';
import { BROKEN, VEHICLES } from '../shared/data.js';

const TAU = Math.PI * 2;
const OUT = '#1d1d1f';
const SKIN = '#f1c59a';

export function shade(hex, amt) {
  if (hex[0] !== '#') return hex;
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const f = v => Math.round(amt < 0 ? v * (1 + amt) : v + (255 - v) * amt);
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}

// ---------- perusmuodot ----------
function rpath(ctx, pts, r = 0.08) {
  const n = pts.length;
  ctx.beginPath();
  ctx.moveTo((pts[n - 1][0] + pts[0][0]) / 2, (pts[n - 1][1] + pts[0][1]) / 2);
  for (let i = 0; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % n];
    ctx.arcTo(p[0], p[1], q[0], q[1], r);
  }
  ctx.closePath();
}
function bbox(pts) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  return { x0, x1, y0, y1, w: x1 - x0, h: y1 - y0 };
}
function circle(ctx, x, y, r, fill, stroke, lw = 0.035) {
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
}
function shape(ctx, pts, fill, r = 0.05, lw = 0.04) {
  rpath(ctx, pts, r);
  ctx.fillStyle = fill; ctx.fill();
  if (lw) { ctx.strokeStyle = OUT; ctx.lineWidth = lw; ctx.lineJoin = 'round'; ctx.stroke(); }
}
function rect(ctx, x, y, w, h, fill, lw = 0.035, r = 0.03) {
  shape(ctx, [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], fill, r, lw);
}
function stroke(ctx, pts, col, lw) {
  ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke();
}
// Putki ääriviivalla
function tube(ctx, pts, lw = 0.08, col = '#9aa1a8') {
  stroke(ctx, pts, OUT, lw + 0.045);
  stroke(ctx, pts, col, lw);
  stroke(ctx, pts, 'rgba(255,255,255,0.35)', lw * 0.3);
}
// Kiiltävä kori: liukuväri, pyöränkaaret, kiiltoraita ja ääriviiva
const MAIN_COL = { poliisi: '#f2f2f2', paloauto: '#d32f2f' }; // korin väri autoissa, jotka eivät ole pelaajan värisiä
let LOOK = null; // piirrettävän auton tuunaus: { col, fx, pattern }
function bodyFill(ctx, pts, col, o = {}) {
  const b = bbox(pts), tuned = LOOK && col === (LOOK.main || LOOK.col);
  if (tuned && LOOK.main) col = LOOK.col;
  rpath(ctx, pts, o.r ?? 0.1);
  const g = ctx.createLinearGradient(0, b.y1, 0, b.y0);
  g.addColorStop(0, shade(col, 0.32)); g.addColorStop(0.45, col); g.addColorStop(1, shade(col, -0.32));
  ctx.fillStyle = g; ctx.fill();
  ctx.save();
  ctx.clip();
  if (tuned) paintBody(ctx, b, col, LOOK.fx, LOOK.pattern);
  if (o.inner) o.inner(ctx, b);
  if (o.shine !== false) { ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fillRect(b.x0, b.y1 - b.h * 0.3, b.w, Math.min(0.12, b.h * 0.14)); }
  for (const [x, y, R] of o.arches || []) {
    ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI); ctx.closePath();
    ctx.fillStyle = '#141414'; ctx.fill();
    ctx.strokeStyle = OUT; ctx.lineWidth = 0.05; ctx.stroke();
  }
  ctx.restore();
  rpath(ctx, pts, o.r ?? 0.1);
  ctx.strokeStyle = OUT; ctx.lineWidth = o.lw ?? 0.055; ctx.lineJoin = 'round'; ctx.stroke();
}
function glass(ctx, pts, alpha = 1, r = 0.05) {
  const b = bbox(pts);
  ctx.save();
  ctx.globalAlpha *= alpha;
  rpath(ctx, pts, r);
  const g = ctx.createLinearGradient(0, b.y1, 0, b.y0);
  g.addColorStop(0, '#dff6ff'); g.addColorStop(1, '#5e9fcf');
  ctx.fillStyle = g; ctx.fill();
  ctx.clip();
  stroke(ctx, [[b.x0 + b.w * 0.25, b.y0 - 0.2], [b.x0 + b.w * 0.65, b.y1 + 0.2]], 'rgba(255,255,255,0.55)', Math.max(0.05, b.w * 0.14));
  ctx.restore();
  rpath(ctx, pts, r);
  ctx.strokeStyle = OUT; ctx.lineWidth = 0.04; ctx.stroke();
}
function lamp(ctx, x, y, r, col = '#fff6c4') {
  circle(ctx, x, y, r * 1.9, 'rgba(255,240,170,0.25)');
  circle(ctx, x, y, r, col, OUT, 0.03);
  circle(ctx, x - r * 0.3, y + r * 0.3, r * 0.35, 'rgba(255,255,255,0.9)');
}
function taillight(ctx, x, y, w = 0.07, h = 0.14) { rect(ctx, x, y, w, h, '#e53935', 0.03, 0.02); }
function spring(ctx, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
  tube(ctx, [[ax, ay], [bx, by]], 0.07, '#7d848c');
  const n = 12;
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = 0.05 + (i / n) * 0.75, s = (i % 2 ? 1 : -1) * 0.09;
    pts.push([ax + dx * t + nx * s, ay + dy * t + ny * s]);
  }
  stroke(ctx, pts, OUT, 0.07); stroke(ctx, pts, '#ffc107', 0.04);
}

// ---------- kuljettajat ----------
export function head(ctx, x, y, r, col, type = 'full') {
  if (type === 'astro') {
    circle(ctx, x, y, r, '#f4f4f4', OUT, 0.04);
    rpath(ctx, [[x - r * 0.1, y + r * 0.45], [x + r * 0.85, y + r * 0.35], [x + r * 0.8, y - r * 0.45], [x - r * 0.1, y - r * 0.4]], r * 0.3);
    const g = ctx.createLinearGradient(0, y + r, 0, y - r); g.addColorStop(0, '#ffe082'); g.addColorStop(1, '#b8860b');
    ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 0.03; ctx.stroke();
    circle(ctx, x + r * 0.2, y + r * 0.15, r * 0.12, 'rgba(255,255,255,0.8)');
    return;
  }
  if (type === 'full') {
    const g = ctx.createRadialGradient(x - r * 0.3, y + r * 0.35, r * 0.1, x, y, r);
    g.addColorStop(0, shade(col, 0.5)); g.addColorStop(1, shade(col, -0.25));
    circle(ctx, x, y, r, g, OUT, 0.04);
    ctx.beginPath(); ctx.arc(x, y, r * 0.78, Math.PI * 0.42, Math.PI * 0.95);
    ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = r * 0.2; ctx.lineCap = 'butt'; ctx.stroke();
    rpath(ctx, [[x + r * 0.05, y + r * 0.3], [x + r * 1.02, y + r * 0.22], [x + r * 0.98, y - r * 0.32], [x + r * 0.05, y - r * 0.28]], r * 0.22);
    ctx.fillStyle = '#18222c'; ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 0.03; ctx.stroke();
    stroke(ctx, [[x + r * 0.35, y + r * 0.15], [x + r * 0.75, y + r * 0.12]], 'rgba(255,255,255,0.7)', r * 0.12);
    return;
  }
  // kasvot (cap, plain, shades)
  circle(ctx, x, y, r, SKIN, OUT, 0.035);
  circle(ctx, x + r * 0.95, y - r * 0.08, r * 0.24, shade(SKIN, -0.08), OUT, 0.025);
  if (type === 'shades') {
    rpath(ctx, [[x + r * 0.15, y + r * 0.28], [x + r * 0.85, y + r * 0.28], [x + r * 0.8, y - r * 0.02], [x + r * 0.2, y - r * 0.02]], r * 0.1);
    ctx.fillStyle = '#111'; ctx.fill();
  } else circle(ctx, x + r * 0.5, y + r * 0.15, r * 0.11, '#111');
  stroke(ctx, [[x + r * 0.35, y - r * 0.45], [x + r * 0.7, y - r * 0.4]], '#7a3b2e', r * 0.08);
  if (type === 'cap') {
    ctx.beginPath(); ctx.arc(x, y + r * 0.05, r * 1.02, -0.05, Math.PI + 0.05); ctx.closePath();
    ctx.fillStyle = col; ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 0.03; ctx.stroke();
    stroke(ctx, [[x + r * 0.5, y + r * 0.08], [x + r * 1.45, y + r * 0.02]], OUT, r * 0.24);
    stroke(ctx, [[x + r * 0.5, y + r * 0.08], [x + r * 1.42, y + r * 0.02]], shade(col, -0.2), r * 0.16);
  } else {
    ctx.beginPath(); ctx.arc(x, y + r * 0.1, r * 0.98, 0.25, Math.PI + 0.2); ctx.closePath();
    ctx.fillStyle = '#4a2e1c'; ctx.fill();
  }
}
// o: hip, head, hand?, elbow?, knee?, foot?, col, r, helmet, suit
function rider(ctx, o) {
  const suit = o.suit || '#2c3e50';
  const [hx, hy] = o.hip, [kx, ky] = o.head, r = o.r || 0.22;
  if (o.knee) {
    stroke(ctx, [o.hip, o.knee, o.foot], OUT, 0.18);
    stroke(ctx, [o.hip, o.knee, o.foot], o.pants || '#34495e', 0.13);
    rect(ctx, o.foot[0] - 0.06, o.foot[1] - 0.06, 0.17, 0.1, '#222', 0.02);
  }
  const sh = [hx + (kx - hx) * 0.8, hy + (ky - r * 0.9 - hy) * 1.0];
  stroke(ctx, [o.hip, sh], OUT, 0.31);
  stroke(ctx, [o.hip, sh], suit, 0.25);
  stroke(ctx, [[hx + (sh[0] - hx) * 0.3, hy + (sh[1] - hy) * 0.3], sh], shade(suit, 0.25), 0.06);
  if (o.hand) {
    const el = o.elbow || [(sh[0] + o.hand[0]) / 2, Math.min(sh[1], o.hand[1]) - 0.1];
    stroke(ctx, [sh, el, o.hand], OUT, 0.13);
    stroke(ctx, [sh, el, o.hand], suit, 0.085);
    circle(ctx, o.hand[0], o.hand[1], 0.055, o.glove || '#222');
  }
  stroke(ctx, [sh, [kx, ky]], OUT, 0.1);
  head(ctx, kx, ky, r, o.helmetCol || o.col, o.helmet || 'full');
}

// ---------- renkaat ----------
const LUGS = { std: 18, offroad: 12, monster: 10, tractor: 9, sport: 0, spoke: 16, moon: 0, road: 0, truck: 16 };
const DEPTH = { std: 0.05, offroad: 0.13, monster: 0.16, tractor: 0.22, spoke: 0.07, truck: 0.06 };
export function drawWheel(ctx, x, y, r, rot, style = 'std', rimCol = '#c3c8ce') {
  const lugs = LUGS[style] ?? 12, depth = DEPTH[style] || 0;
  if (lugs) {
    ctx.fillStyle = '#121212';
    for (let i = 0; i < lugs; i++) {
      const a = rot + (i * TAU) / lugs;
      ctx.save();
      ctx.translate(x + Math.cos(a) * r * (1 - depth * 0.5), y + Math.sin(a) * r * (1 - depth * 0.5));
      ctx.rotate(a);
      if (style === 'tractor') { ctx.rotate(0.5); ctx.fillRect(-r * depth * 0.6, -r * 0.2, r * depth * 1.2, r * 0.4); }
      else ctx.fillRect(-r * depth * 0.6, -r * 0.1, r * depth * 1.2, r * 0.2);
      ctx.restore();
    }
  }
  if (style === 'moon') {
    circle(ctx, x, y, r, '#a9aeb4', OUT, 0.04);
    ctx.beginPath();
    for (let i = 0; i < 14; i++) { const a = rot + (i * TAU) / 14; ctx.moveTo(x + Math.cos(a) * r * 0.25, y + Math.sin(a) * r * 0.25); ctx.lineTo(x + Math.cos(a + 0.6) * r * 0.95, y + Math.sin(a + 0.6) * r * 0.95); }
    ctx.strokeStyle = '#6a7077'; ctx.lineWidth = 0.025; ctx.stroke();
    circle(ctx, x, y, r * 0.88, null, '#80868d', 0.03);
    circle(ctx, x, y, r * 0.25, '#d4a017', OUT, 0.03);
    return;
  }
  if (style === 'road') {
    circle(ctx, x, y, r, '#3e423b', OUT, 0.04);
    circle(ctx, x, y, r * 0.7, '#5d6457', OUT, 0.025);
    for (let i = 0; i < 6; i++) { const a = rot + (i * TAU) / 6; circle(ctx, x + Math.cos(a) * r * 0.45, y + Math.sin(a) * r * 0.45, r * 0.07, '#2a2d27'); }
    circle(ctx, x, y, r * 0.18, '#2a2d27');
    return;
  }
  const tr = r * (1 - depth * 0.45);
  circle(ctx, x, y, tr, '#262626', OUT, 0.04);
  circle(ctx, x, y, tr * 0.86, '#303030');
  const rr = style === 'sport' ? r * 0.68 : style === 'tractor' ? r * 0.56 : style === 'monster' ? r * 0.48 : style === 'spoke' ? r * 0.72 : r * 0.56;
  if (style === 'spoke') {
    circle(ctx, x, y, rr, null, '#b9bfc6', 0.045);
    ctx.beginPath();
    for (let i = 0; i < 16; i++) { const a = rot + (i * TAU) / 16; ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
    ctx.strokeStyle = '#c9ced4'; ctx.lineWidth = 0.015; ctx.stroke();
    circle(ctx, x, y, r * 0.13, '#888', OUT, 0.02);
    return;
  }
  const g = ctx.createRadialGradient(x - rr * 0.3, y + rr * 0.3, rr * 0.1, x, y, rr);
  g.addColorStop(0, shade(rimCol, 0.4)); g.addColorStop(1, shade(rimCol, -0.25));
  circle(ctx, x, y, rr, g, OUT, 0.03);
  if (style === 'sport') {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) { const a = rot + (i * TAU) / 6; ctx.moveTo(x + Math.cos(a) * rr * 0.25, y + Math.sin(a) * rr * 0.25); ctx.lineTo(x + Math.cos(a) * rr * 0.95, y + Math.sin(a) * rr * 0.95); }
    ctx.strokeStyle = shade(rimCol, -0.45); ctx.lineWidth = rr * 0.16; ctx.lineCap = 'round'; ctx.stroke();
  } else {
    circle(ctx, x, y, rr * 0.72, shade(rimCol, -0.12));
    for (let i = 0; i < 5; i++) { const a = rot + (i * TAU) / 5; circle(ctx, x + Math.cos(a) * rr * 0.48, y + Math.sin(a) * rr * 0.48, rr * 0.1, '#3a3a3a'); }
  }
  circle(ctx, x, y, rr * 0.26, shade(rimCol, -0.35), OUT, 0.02);
}

// ---------- ajoneuvot ----------
// back: ennen koria, body: kori, front: pyörien päälle. wheel/rim: rengastyyli, strut: jousitus
const ART = {
  maasturi: {
    wheel: 'offroad', strut: 'spring',
    back(ctx, c) {
      drawWheel(ctx, -1.55, 0.12, 0.28, 0.4, 'offroad');
      tube(ctx, [[-1.1, 0.36], [-1.0, 1.06], [-0.52, 1.06], [-0.44, 0.4]], 0.075, '#7b8189');
      shape(ctx, [[-0.8, 0.36], [-0.55, 0.36], [-0.5, 0.9], [-0.74, 0.92]], '#2b2b2b', 0.06);
      rider(ctx, { hip: [-0.42, 0.46], head: [-0.22, 1.02], hand: [0.28, 0.74], col: c });
      tube(ctx, [[0.5, 0.38], [0.3, 0.75]], 0.04, '#444');
    },
    body(ctx, c) {
      bodyFill(ctx, [[-1.42, -0.3], [1.44, -0.3], [1.48, 0.06], [1.32, 0.24], [0.62, 0.3], [0.52, 0.4], [-1.34, 0.42], [-1.44, 0.26]], c, {
        arches: [[-0.98, -0.62, 0.55], [1.0, -0.62, 0.55]],
        inner: ctx => { ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.fillRect(-1.45, 0.03, 2.95, 0.06); },
      });
      stroke(ctx, [[-0.36, 0.38], [-0.38, -0.05], [0.32, -0.05], [0.36, 0.3]], 'rgba(0,0,0,0.35)', 0.025);
      rect(ctx, 1.37, -0.22, 0.11, 0.28, '#2a2a2a');
      lamp(ctx, 1.38, 0.15, 0.075);
      taillight(ctx, -1.48, 0.1);
      glass(ctx, [[0.6, 0.32], [0.44, 0.95], [0.34, 0.95], [0.5, 0.32]], 0.85, 0.02);
      tube(ctx, [[0.62, 0.3], [0.44, 0.98]], 0.05, '#555');
    },
  },
  mx: {
    wheel: 'spoke', strut: 'arm', fork: { i: 1, from: [0.62, 0.62] },
    back(ctx, c) {
      tube(ctx, [[0.15, 0.05], [-0.4, 0.22], [-0.9, 0.36]], 0.08, '#cfd3d8');
      shape(ctx, [[-1.08, 0.3], [-0.72, 0.3], [-0.72, 0.45], [-1.08, 0.45]], '#9aa0a6', 0.05);
    },
    body(ctx, c) {
      tube(ctx, [[-0.2, 0.0], [0.6, 0.58]], 0.06, '#444');
      bodyFill(ctx, [[-0.32, -0.14], [0.3, -0.14], [0.36, 0.28], [-0.26, 0.3]], '#7b828a', { shine: false, r: 0.06 });
      for (let i = 0; i < 3; i++) stroke(ctx, [[-0.22, 0.0 + i * 0.09], [0.26, 0.0 + i * 0.09]], 'rgba(0,0,0,0.35)', 0.02);
      bodyFill(ctx, [[-1.1, 0.46], [-0.6, 0.42], [-0.22, 0.32], [-0.08, 0.44], [-0.35, 0.6], [-1.0, 0.63]], c, { r: 0.06 });
      shape(ctx, [[-0.88, 0.6], [0.02, 0.54], [0.1, 0.64], [-0.88, 0.71]], '#222', 0.05);
      bodyFill(ctx, [[-0.05, 0.46], [0.42, 0.38], [0.62, 0.6], [0.12, 0.7]], c, { r: 0.07 });
      ctx.beginPath(); ctx.ellipse(-0.62, 0.5, 0.17, 0.09, 0, 0, TAU); ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 0.025; ctx.stroke();
      tube(ctx, [[0.62, 0.6], [0.68, 0.86], [0.5, 0.92]], 0.04, '#333');
    },
    front(ctx, c) {
      bodyFill(ctx, [[0.58, 0.02], [0.98, 0.05], [1.26, -0.06], [1.0, 0.14], [0.6, 0.13]], c, { r: 0.04, shine: false });
      rider(ctx, { hip: [-0.32, 0.66], knee: [0.12, 0.6], foot: [-0.02, 0.14], head: [0.05, 1.12], hand: [0.55, 0.9], elbow: [0.36, 0.78], col: c, r: 0.22 });
    },
  },
  traktori: {
    wheel: 'tractor', rim: '#f2c200', strut: 'arm',
    back(ctx, c) {
      tube(ctx, [[0.95, 0.48], [0.95, 1.2]], 0.1, '#4a4a4a');
      rect(ctx, 0.88, 1.18, 0.14, 0.08, '#333');
      tube(ctx, [[-1.25, 0.5], [-1.25, 1.42]], 0.08, shade(c, -0.35));
      shape(ctx, [[-0.95, 0.55], [-0.7, 0.55], [-0.68, 0.95], [-0.9, 0.95]], '#2b2b2b', 0.05);
      rider(ctx, { hip: [-0.7, 0.62], head: [-0.55, 1.02], hand: [-0.05, 0.88], col: c, r: 0.21, helmet: 'cap' });
      tube(ctx, [[0.1, 0.55], [-0.05, 0.88]], 0.04, '#333');
    },
    body(ctx, c) {
      rect(ctx, -0.6, -0.42, 1.95, 0.27, '#3a3a3a');
      bodyFill(ctx, [[-1.35, -0.15], [0.12, -0.15], [0.12, 0.56], [-1.35, 0.56]], shade(c, -0.1), { r: 0.08 });
      bodyFill(ctx, [[0.05, -0.18], [1.42, -0.25], [1.56, -0.12], [1.56, 0.36], [1.42, 0.5], [0.05, 0.52]], c, { r: 0.1 });
      rect(ctx, 1.46, -0.15, 0.12, 0.42, '#2a2a2a');
      for (let i = 0; i < 4; i++) stroke(ctx, [[0.55 + i * 0.18, 0.0], [0.55 + i * 0.18, 0.35]], 'rgba(0,0,0,0.3)', 0.03);
      lamp(ctx, 1.48, 0.42, 0.07);
      glass(ctx, [[-1.2, 0.6], [0.06, 0.6], [0.06, 1.36], [-1.2, 1.36]], 0.35, 0.03);
      tube(ctx, [[0.1, 0.56], [0.08, 1.42]], 0.08, shade(c, -0.35));
      bodyFill(ctx, [[-1.45, 1.38], [0.28, 1.38], [0.28, 1.53], [-1.45, 1.53]], c, { r: 0.05 });
    },
    front(ctx, c) {
      for (const [x, y, R, lw] of [[-0.75, -0.55, 0.86, 0.17], [1.05, -0.85, 0.52, 0.1]]) {
        ctx.beginPath(); ctx.arc(x, y, R, 0.1, Math.PI - 0.1);
        ctx.strokeStyle = OUT; ctx.lineWidth = lw + 0.05; ctx.lineCap = 'butt'; ctx.stroke();
        ctx.strokeStyle = c; ctx.lineWidth = lw; ctx.stroke();
      }
    },
  },
  kirppu: {
    wheel: 'offroad', strut: 'spring',
    back(ctx, c) {
      bodyFill(ctx, [[-1.55, -0.08], [-0.85, -0.08], [-0.85, 0.45], [-1.55, 0.45]], '#6f767d', { r: 0.06 });
      circle(ctx, -1.3, 0.62, 0.15, '#d32f2f', OUT, 0.03);
      tube(ctx, [[-1.5, 0.2], [-1.78, 0.36]], 0.06, '#ccc');
      shape(ctx, [[-0.75, 0.25], [-0.5, 0.25], [-0.48, 0.8], [-0.7, 0.82]], '#2b2b2b', 0.05);
      rider(ctx, { hip: [-0.5, 0.34], head: [-0.3, 0.95], hand: [0.3, 0.66], col: c });
    },
    body(ctx, c) {
      bodyFill(ctx, [[-0.95, -0.2], [1.52, -0.14], [1.28, 0.2], [0.3, 0.26], [-0.85, 0.26]], c, { r: 0.08 });
      circle(ctx, 0.45, 0.03, 0.13, '#fff', OUT, 0.025);
      tube(ctx, [[-1.15, 0.0], [-0.85, 1.2], [0.25, 1.2], [1.15, 0.22]], 0.065, '#b0b6bc');
      tube(ctx, [[-0.85, 1.2], [-0.42, 0.26]], 0.05, '#b0b6bc');
      rect(ctx, -0.62, 1.2, 0.75, 0.1, '#222', 0.025);
      for (let i = 0; i < 3; i++) lamp(ctx, -0.5 + i * 0.25, 1.25, 0.035);
      lamp(ctx, 1.38, 0.06, 0.07);
    },
  },
  monkija: {
    wheel: 'offroad', strut: 'spring',
    body(ctx, c) {
      bodyFill(ctx, [[-1.0, -0.12], [1.0, -0.12], [0.95, 0.2], [-0.95, 0.2]], '#3d4247', { shine: false, r: 0.06 });
      bodyFill(ctx, [[-1.25, 0.1], [-0.25, 0.14], [-0.15, 0.42], [-1.15, 0.46]], c, { r: 0.08 });
      bodyFill(ctx, [[0.15, 0.24], [1.2, 0.1], [1.1, 0.42], [0.25, 0.46]], c, { r: 0.08 });
      tube(ctx, [[-1.2, 0.5], [-0.6, 0.5]], 0.035, '#333');
      tube(ctx, [[0.6, 0.48], [1.05, 0.45]], 0.035, '#333');
      shape(ctx, [[-0.82, 0.42], [0.08, 0.44], [0.05, 0.57], [-0.82, 0.57]], '#222', 0.05);
      tube(ctx, [[0.42, 0.44], [0.56, 0.82]], 0.05, '#444');
      lamp(ctx, 1.12, 0.3, 0.065);
    },
    front(ctx, c) {
      rider(ctx, { hip: [-0.32, 0.64], knee: [0.12, 0.56], foot: [0.06, 0.22], head: [-0.05, 1.15], hand: [0.55, 0.84], col: c });
    },
  },
  retkeily: {
    wheel: 'std', rim: '#f5f5f5', strut: 'hidden',
    body(ctx, c) {
      bodyFill(ctx, [[-2.12, -0.4], [2.12, -0.4], [2.18, 0.55], [1.7, 1.5], [-1.95, 1.55], [-2.12, 1.4]], c, {
        r: 0.2, arches: [[-1.45, -0.72, 0.56], [1.45, -0.72, 0.56]],
        inner: ctx => { ctx.fillStyle = '#f5f0e6'; ctx.fillRect(-2.3, -0.45, 4.6, 0.62); ctx.fillStyle = shade(c, -0.25); ctx.fillRect(-2.3, 0.17, 4.6, 0.07); },
      });
      head(ctx, 1.3, 0.98, 0.17, c, 'shades');
      glass(ctx, [[0.9, 0.72], [1.55, 0.72], [1.55, 1.36], [0.9, 1.36]], 0.75);
      glass(ctx, [[1.66, 0.66], [2.08, 0.62], [1.68, 1.38], [1.62, 1.38]], 0.8, 0.03);
      glass(ctx, [[-1.8, 0.78], [-0.4, 0.78], [-0.4, 1.3], [-1.8, 1.3]], 0.9);
      ctx.fillStyle = 'rgba(255,140,0,0.55)'; ctx.fillRect(-1.78, 1.05, 1.36, 0.22);
      stroke(ctx, [[0.2, 1.35], [0.2, -0.2]], 'rgba(0,0,0,0.35)', 0.025);
      tube(ctx, [[-1.5, 1.55], [-1.5, 1.66]], 0.04, '#555'); tube(ctx, [[0.6, 1.53], [0.6, 1.66]], 0.04, '#555');
      shape(ctx, [[-1.75, 1.64], [0.85, 1.64], [1.05, 1.72], [-1.6, 1.78]], '#ffca28', 0.06);
      lamp(ctx, 2.1, 0.15, 0.09);
      taillight(ctx, -2.17, 0.15, 0.07, 0.22);
      rect(ctx, 2.0, -0.45, 0.22, 0.18, '#888');
    },
  },
  bussi: {
    wheel: 'truck', rim: '#e0e0e0', strut: 'hidden',
    body(ctx, c) {
      bodyFill(ctx, [[-2.75, -0.45], [2.75, -0.45], [2.8, 1.28], [2.55, 1.68], [-2.6, 1.68], [-2.76, 1.5]], c, {
        r: 0.16, arches: [[-1.85, -0.77, 0.62], [1.85, -0.77, 0.62]],
        inner: ctx => { ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.fillRect(-2.8, 0.3, 5.6, 0.12); ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.fillRect(-2.8, -0.5, 5.6, 0.17); },
      });
      head(ctx, 2.3, 1.0, 0.17, c, 'plain');
      for (let i = 0; i < 4; i++) glass(ctx, [[-2.5 + i * 0.88, 0.7], [-1.78 + i * 0.88, 0.7], [-1.78 + i * 0.88, 1.42], [-2.5 + i * 0.88, 1.42]], 0.9);
      glass(ctx, [[1.08, -0.3], [1.72, -0.3], [1.72, 1.42], [1.08, 1.42]], 0.7);
      stroke(ctx, [[1.4, -0.3], [1.4, 1.42]], OUT, 0.03);
      glass(ctx, [[1.95, 0.62], [2.76, 0.62], [2.78, 1.25], [2.55, 1.5], [1.95, 1.5]], 0.75);
      rect(ctx, 2.0, 1.52, 0.6, 0.12, '#222', 0.02);
      stroke(ctx, [[2.06, 1.58], [2.5, 1.58]], '#ffb300', 0.04);
      shape(ctx, [[-1.2, 1.68], [0.2, 1.68], [0.1, 1.82], [-1.1, 1.82]], shade(c, -0.2), 0.04);
      rect(ctx, 2.7, -0.48, 0.18, 0.3, '#555'); rect(ctx, -2.88, -0.48, 0.18, 0.3, '#555');
      lamp(ctx, 2.74, 0.0, 0.09);
      taillight(ctx, -2.82, 0.0, 0.07, 0.22);
    },
  },
  chopper: {
    wheel: 'spoke', strut: 'arm', fork: { i: 1, from: [0.82, 0.88] },
    back(ctx, c) {
      tube(ctx, [[0.0, -0.05], [-1.25, 0.02]], 0.07, '#d5d9de');
      tube(ctx, [[0.05, 0.06], [-1.2, 0.14]], 0.07, '#d5d9de');
      tube(ctx, [[-0.8, 0.45], [-0.86, 0.98]], 0.04, '#cfd3d8');
    },
    body(ctx, c) {
      tube(ctx, [[-0.9, -0.05], [0.6, 0.0]], 0.06, '#333');
      tube(ctx, [[0.2, 0.0], [0.78, 0.66]], 0.06, '#333');
      bodyFill(ctx, [[-0.25, -0.16], [0.35, -0.16], [0.45, 0.3], [0.1, 0.12], [-0.2, 0.3]], '#a0a6ad', { r: 0.05, shine: false });
      ctx.beginPath(); ctx.arc(-1.05, -0.55, 0.52, 0.35, Math.PI - 0.25);
      ctx.strokeStyle = OUT; ctx.lineWidth = 0.15; ctx.stroke(); ctx.strokeStyle = c; ctx.lineWidth = 0.1; ctx.stroke();
      shape(ctx, [[-0.78, 0.28], [-0.05, 0.32], [0.0, 0.42], [-0.4, 0.42], [-0.78, 0.52]], '#3e2723', 0.06);
      bodyFill(ctx, [[0.0, 0.42], [0.55, 0.45], [0.74, 0.62], [0.2, 0.74], [-0.05, 0.6]], c, { r: 0.08 });
      tube(ctx, [[0.82, 0.86], [0.78, 1.18], [0.55, 1.2]], 0.035, '#cfd3d8');
    },
    front(ctx, c) {
      rider(ctx, { hip: [-0.45, 0.5], knee: [0.25, 0.58], foot: [0.6, 0.24], head: [-0.35, 1.12], hand: [0.56, 1.18], elbow: [0.15, 1.02], col: c, helmet: 'shades', r: 0.21 });
    },
  },
  hotrod: {
    wheel: 'std', rim: '#e8e8e8', strut: 'arm',
    back(ctx, c) {
      rider(ctx, { hip: [-0.62, 0.38], head: [-0.45, 0.95], hand: [0.0, 0.64], col: c, helmet: 'shades', r: 0.21 });
    },
    body(ctx, c) {
      bodyFill(ctx, [[-1.62, -0.25], [0.3, -0.28], [1.62, -0.3], [1.62, 0.1], [0.25, 0.34], [-0.2, 0.38], [-1.55, 0.42], [-1.66, 0.2]], c, {
        arches: [[-1.15, -0.48, 0.6]],
        inner: ctx => {
          ctx.fillStyle = '#ff9800';
          rpath(ctx, [[1.7, -0.3], [0.5, -0.3], [0.7, -0.05], [0.55, 0.15], [0.9, 0.0], [0.95, 0.22], [1.2, 0.02], [1.35, 0.2], [1.5, 0.0], [1.7, 0.12]], 0.03); ctx.fill();
          ctx.fillStyle = '#ffeb3b';
          rpath(ctx, [[1.7, -0.3], [0.85, -0.3], [1.0, -0.12], [0.95, 0.02], [1.2, -0.08], [1.3, 0.05], [1.5, -0.1], [1.7, 0.0]], 0.03); ctx.fill();
        },
      });
      bodyFill(ctx, [[0.35, 0.28], [1.0, 0.2], [1.0, 0.5], [0.4, 0.55]], '#bfc5cc', { r: 0.04 });
      bodyFill(ctx, [[0.5, 0.55], [0.86, 0.55], [0.86, 0.76], [0.5, 0.76]], '#9aa0a6', { r: 0.03 });
      tube(ctx, [[0.45, 0.1], [-0.35, -0.18]], 0.05, '#dfe3e7');
      tube(ctx, [[0.55, 0.12], [-0.3, -0.1]], 0.05, '#dfe3e7');
      glass(ctx, [[-0.2, 0.42], [-0.06, 0.42], [-0.12, 0.76], [-0.24, 0.76]], 0.8, 0.02);
      rect(ctx, 1.5, -0.26, 0.14, 0.36, '#d0d4d9');
      tube(ctx, [[1.45, 0.1], [1.5, 0.25]], 0.03, '#999');
      lamp(ctx, 1.52, 0.28, 0.085);
      taillight(ctx, -1.7, 0.15);
    },
  },
  ralli: {
    wheel: 'std', rim: '#ffffff', strut: 'hidden',
    body(ctx, c) {
      rect(ctx, -1.57, -0.52, 0.07, 0.26, '#222', 0.02); rect(ctx, 0.62, -0.52, 0.07, 0.26, '#222', 0.02);
      bodyFill(ctx, [[-1.64, -0.25], [1.68, -0.25], [1.72, 0.04], [1.55, 0.2], [0.95, 0.3], [0.45, 0.8], [-0.95, 0.82], [-1.5, 0.48], [-1.64, 0.34]], c, {
        arches: [[-1.1, -0.52, 0.47], [1.12, -0.52, 0.47]],
        inner: ctx => {
          ctx.fillStyle = 'rgba(255,255,255,0.92)';
          rpath(ctx, [[-0.75, -0.4], [-0.3, -0.4], [0.55, 1.0], [0.1, 1.0]], 0.01); ctx.fill();
          ctx.fillStyle = shade(c, -0.5);
          rpath(ctx, [[-0.25, -0.4], [-0.12, -0.4], [0.72, 1.0], [0.6, 1.0]], 0.01); ctx.fill();
        },
      });
      head(ctx, -0.12, 0.54, 0.16, c, 'full');
      glass(ctx, [[0.42, 0.74], [0.86, 0.34], [0.04, 0.34], [0.04, 0.74]], 0.75, 0.04);
      glass(ctx, [[-0.04, 0.74], [-0.04, 0.34], [-0.85, 0.38], [-0.9, 0.74]], 0.75, 0.04);
      circle(ctx, 0.4, 0.02, 0.17, '#fff', OUT, 0.03);
      circle(ctx, 0.4, 0.02, 0.1, null, shade(c, -0.4), 0.04);
      shape(ctx, [[-1.88, 0.6], [-1.3, 0.6], [-1.3, 0.7], [-1.88, 0.74]], shade(c, -0.45), 0.03);
      tube(ctx, [[-1.5, 0.46], [-1.56, 0.62]], 0.035, '#333');
      shape(ctx, [[-0.4, 0.82], [0.1, 0.82], [0.0, 0.9], [-0.35, 0.9]], shade(c, -0.3), 0.03);
      lamp(ctx, 1.6, 0.12, 0.06); lamp(ctx, 1.44, 0.14, 0.055);
      taillight(ctx, -1.68, 0.12);
    },
  },
  poliisi: {
    wheel: 'std', rim: '#cfd3d8', strut: 'hidden',
    body(ctx, c) {
      bodyFill(ctx, [[-1.82, -0.3], [1.86, -0.3], [1.9, 0.12], [0.88, 0.32], [0.48, 0.85], [-0.9, 0.86], [-1.5, 0.42], [-1.82, 0.36]], '#f2f2f2', {
        arches: [[-1.2, -0.55, 0.49], [1.25, -0.55, 0.49]],
        inner: ctx => { ctx.fillStyle = '#1f1f1f'; ctx.fillRect(-0.95, -0.4, 1.95, 0.75); ctx.fillStyle = c; ctx.fillRect(-1.9, 0.04, 3.85, 0.11); },
      });
      head(ctx, -0.15, 0.55, 0.16, '#1a237e', 'cap');
      glass(ctx, [[0.45, 0.78], [0.84, 0.36], [0.05, 0.36], [0.05, 0.78]], 0.75, 0.04);
      glass(ctx, [[-0.05, 0.78], [-0.05, 0.36], [-0.85, 0.4], [-0.9, 0.78]], 0.75, 0.04);
      const on = Math.floor(performance.now() / 250) % 2;
      rect(ctx, -0.62, 0.86, 0.84, 0.1, '#333', 0.025);
      rect(ctx, -0.6, 0.9, 0.38, 0.12, on ? '#ff1744' : '#7f0000', 0.025);
      rect(ctx, -0.18, 0.9, 0.38, 0.12, on ? '#0d47a1' : '#2979ff', 0.025);
      lamp(ctx, 1.8, 0.05, 0.07);
      taillight(ctx, -1.86, 0.12);
      rect(ctx, 1.78, -0.33, 0.14, 0.18, '#555'); rect(ctx, -1.9, -0.33, 0.14, 0.18, '#555');
    },
  },
  paloauto: {
    wheel: 'truck', rim: '#dddddd', strut: 'hidden',
    body(ctx, c) {
      const red = '#d32f2f';
      bodyFill(ctx, [[-2.85, -0.45], [1.0, -0.45], [1.0, 1.0], [-2.85, 1.0]], red, {
        r: 0.08, arches: [[-1.9, -0.77, 0.66]],
        inner: ctx => {
          ctx.fillStyle = c; ctx.fillRect(-2.9, 0.22, 4, 0.14);
          ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 0.025;
          for (let i = 0; i < 4; i++) ctx.strokeRect(-2.7 + i * 0.85, 0.42, 0.75, 0.48);
        },
      });
      circle(ctx, -0.95, 0.12, 0.24, '#e0e0e0', OUT, 0.03); circle(ctx, -0.95, 0.12, 0.1, '#9e9e9e', OUT, 0.02);
      bodyFill(ctx, [[1.0, -0.45], [2.8, -0.45], [2.88, 0.9], [2.25, 1.62], [1.0, 1.62]], red, {
        arches: [[2.0, -0.77, 0.66]],
        inner: ctx => { ctx.fillStyle = c; ctx.fillRect(0.95, 0.22, 2, 0.14); },
      });
      head(ctx, 1.75, 1.0, 0.17, '#fdd835', 'full');
      glass(ctx, [[1.2, 0.75], [1.95, 0.75], [1.95, 1.45], [1.2, 1.45]], 0.75);
      glass(ctx, [[2.08, 0.78], [2.76, 0.78], [2.3, 1.45], [2.08, 1.45]], 0.75, 0.03);
      const on = Math.floor(performance.now() / 220) % 2;
      rect(ctx, 1.2, 1.62, 0.8, 0.1, '#333', 0.02);
      rect(ctx, 1.22, 1.68, 0.36, 0.1, on ? '#ff1744' : '#8b0000', 0.02);
      rect(ctx, 1.62, 1.68, 0.36, 0.1, on ? '#8b0000' : '#ff1744', 0.02);
      tube(ctx, [[-2.8, 1.18], [0.9, 1.18]], 0.04, '#cfd3d8');
      tube(ctx, [[-2.8, 1.36], [0.9, 1.36]], 0.04, '#cfd3d8');
      for (let x = -2.7; x < 0.9; x += 0.3) stroke(ctx, [[x, 1.18], [x, 1.36]], '#cfd3d8', 0.03);
      tube(ctx, [[-2.3, 1.0], [-2.3, 1.18]], 0.05, '#888'); tube(ctx, [[0.5, 1.0], [0.5, 1.18]], 0.05, '#888');
      rect(ctx, 2.8, -0.48, 0.16, 0.3, '#cfd3d8');
      lamp(ctx, 2.84, 0.05, 0.09);
      taillight(ctx, -2.9, 0.1, 0.07, 0.2);
    },
  },
  kelkka: {
    strut: 'hidden', wheel: 'road',
    back(ctx, c) {
      rider(ctx, { hip: [-0.45, 0.52], knee: [-0.05, 0.44], foot: [-0.25, 0.2], head: [-0.2, 1.05], hand: [0.45, 0.8], col: c });
    },
    body(ctx, c) {
      tube(ctx, [[0.95, -0.1], [1.1, -0.62]], 0.06, '#555');
      bodyFill(ctx, [[-1.4, -0.1], [0.5, -0.14], [1.34, 0.0], [1.22, 0.24], [0.85, 0.5], [0.3, 0.56], [0.05, 0.36], [-1.4, 0.34]], c, {
        inner: ctx => { ctx.fillStyle = 'rgba(255,255,255,0.75)'; rpath(ctx, [[0.2, -0.2], [1.4, -0.05], [1.4, 0.05], [0.2, -0.05]], 0.01); ctx.fill(); },
      });
      shape(ctx, [[-1.15, 0.32], [-0.05, 0.32], [-0.05, 0.47], [-1.12, 0.47]], '#222', 0.06);
      glass(ctx, [[0.3, 0.55], [0.72, 0.88], [0.86, 0.85], [0.6, 0.5]], 0.7, 0.03);
      tube(ctx, [[0.5, 0.52], [0.45, 0.8]], 0.04, '#333');
      lamp(ctx, 1.2, 0.17, 0.07);
      rect(ctx, -1.47, -0.38, 0.07, 0.32, '#222', 0.02);
    },
  },
  urheilu: {
    wheel: 'sport', rim: '#d6d9dd', strut: 'hidden',
    body(ctx, c) {
      bodyFill(ctx, [[-1.74, -0.2], [1.78, -0.2], [1.82, -0.02], [1.6, 0.12], [0.6, 0.28], [0.0, 0.56], [-0.85, 0.58], [-1.45, 0.42], [-1.74, 0.32]], c, {
        r: 0.12, arches: [[-1.2, -0.42, 0.43], [1.22, -0.42, 0.43]],
        inner: ctx => { ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fillRect(-1.8, 0.1, 3.7, 0.04); ctx.fillRect(-1.8, 0.17, 3.7, 0.02); },
      });
      head(ctx, -0.3, 0.38, 0.14, c, 'full');
      glass(ctx, [[0.52, 0.28], [-0.02, 0.52], [-0.82, 0.54], [-0.98, 0.32]], 0.6, 0.05);
      shape(ctx, [[-0.95, -0.04], [-0.5, -0.02], [-0.55, 0.1], [-0.9, 0.1]], '#111', 0.04);
      shape(ctx, [[-2.02, 0.5], [-1.45, 0.5], [-1.45, 0.58], [-2.02, 0.63]], '#222', 0.03);
      tube(ctx, [[-1.6, 0.38], [-1.64, 0.52]], 0.03, '#333');
      lamp(ctx, 1.58, 0.05, 0.065);
      taillight(ctx, -1.78, 0.14, 0.06, 0.1);
    },
  },
  kuuauto: {
    wheel: 'moon', strut: 'spring',
    back(ctx, c) {
      tube(ctx, [[-1.25, 0.4], [-1.25, 1.15]], 0.035, '#888');
      ctx.beginPath(); ctx.arc(-1.25, 1.42, 0.3, Math.PI * 1.15, Math.PI * 1.85);
      ctx.strokeStyle = OUT; ctx.lineWidth = 0.1; ctx.stroke(); ctx.strokeStyle = '#e8e8e8'; ctx.lineWidth = 0.065; ctx.stroke();
      shape(ctx, [[-1.62, 0.5], [-0.7, 0.6], [-0.72, 0.72], [-1.64, 0.62]], '#24458c', 0.02);
      rider(ctx, { hip: [-0.05, 0.3], head: [0.1, 1.1], hand: [0.82, 0.66], col: c, helmet: 'astro', suit: '#ececec', r: 0.24 });
    },
    body(ctx, c) {
      tube(ctx, [[-1.6, -0.15], [1.6, -0.15]], 0.1, '#b8bcc4');
      bodyFill(ctx, [[-1.55, -0.12], [-0.6, -0.12], [-0.6, 0.4], [-1.55, 0.4]], c, { r: 0.05 });
      bodyFill(ctx, [[0.5, -0.12], [1.5, -0.12], [1.45, 0.3], [0.55, 0.34]], '#d4a017', {
        r: 0.04, inner: ctx => { ctx.strokeStyle = 'rgba(120,80,0,0.4)'; ctx.lineWidth = 0.02; for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.moveTo(0.55 + i * 0.16, -0.1); ctx.lineTo(0.62 + i * 0.16, 0.3); ctx.stroke(); } },
      });
      tube(ctx, [[0.8, 0.32], [0.85, 0.64]], 0.04, '#666');
    },
    front(ctx, c) {
      for (const x of [-1.2, 0, 1.2]) {
        ctx.beginPath(); ctx.arc(x, -0.68, 0.5, 0.25, Math.PI - 0.25);
        ctx.strokeStyle = OUT; ctx.lineWidth = 0.07; ctx.stroke(); ctx.strokeStyle = '#c9cdd3'; ctx.lineWidth = 0.04; ctx.stroke();
      }
    },
  },
  monsteri: {
    wheel: 'monster', strut: 'spring',
    body(ctx, c) {
      rect(ctx, -1.5, -0.62, 3.0, 0.3, '#2e2e2e');
      bodyFill(ctx, [[-1.78, -0.3], [1.78, -0.3], [1.8, 0.36], [1.05, 0.46], [0.82, 1.12], [-0.45, 1.12], [-0.6, 0.46], [-1.78, 0.48]], c, {
        r: 0.12,
        inner: ctx => {
          ctx.fillStyle = '#ffb300';
          rpath(ctx, [[1.85, -0.3], [0.1, -0.3], [0.4, 0.0], [0.25, 0.28], [0.75, 0.05], [0.8, 0.32], [1.1, 0.08], [1.25, 0.33], [1.45, 0.06], [1.85, 0.25]], 0.03); ctx.fill();
          ctx.fillStyle = '#ff6f00';
          rpath(ctx, [[1.85, -0.3], [0.6, -0.3], [0.8, -0.1], [0.75, 0.08], [1.05, -0.08], [1.2, 0.1], [1.45, -0.12], [1.85, 0.05]], 0.03); ctx.fill();
        },
      });
      head(ctx, 0.22, 0.78, 0.17, c, 'full');
      glass(ctx, [[-0.32, 1.02], [0.68, 1.02], [0.88, 0.52], [-0.4, 0.52]], 0.7, 0.05);
      rect(ctx, -0.38, 1.12, 1.1, 0.09, '#222', 0.025);
      for (let i = 0; i < 4; i++) lamp(ctx, -0.25 + i * 0.28, 1.17, 0.04);
      tube(ctx, [[-1.1, 0.48], [-1.0, 0.92], [-0.62, 0.92]], 0.06, '#aaa');
      lamp(ctx, 1.74, 0.2, 0.08);
      taillight(ctx, -1.84, 0.2);
    },
  },
  formula: {
    wheel: 'sport', rim: '#333333', strut: 'arm',
    body(ctx, c) {
      shape(ctx, [[-2.05, 0.46], [-1.48, 0.46], [-1.48, 0.62], [-2.05, 0.68]], shade(c, -0.35), 0.03);
      rect(ctx, -2.08, 0.38, 0.06, 0.34, '#222', 0.02);
      tube(ctx, [[-1.6, 0.2], [-1.7, 0.48]], 0.035, '#333');
      head(ctx, -0.25, 0.48, 0.17, c, 'full');
      bodyFill(ctx, [[-1.75, -0.15], [-0.6, -0.2], [1.0, -0.15], [1.95, -0.12], [1.95, -0.02], [0.9, 0.12], [0.15, 0.3], [-0.05, 0.34], [-0.45, 0.36], [-1.2, 0.3], [-1.75, 0.16]], c, {
        r: 0.06,
        inner: ctx => { ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fillRect(-1.8, 0.0, 3.8, 0.05); },
      });
      bodyFill(ctx, [[-0.9, 0.3], [-0.42, 0.34], [-0.5, 0.64], [-0.78, 0.64]], c, { r: 0.04 });
      shape(ctx, [[-0.4, -0.1], [0.1, -0.08], [0.05, 0.08], [-0.4, 0.06]], '#151515', 0.03);
      circle(ctx, 0.55, 0.0, 0.1, '#fff', OUT, 0.02);
      shape(ctx, [[1.6, -0.3], [2.12, -0.3], [2.12, -0.2], [1.6, -0.2]], shade(c, -0.35), 0.02);
      tube(ctx, [[-0.05, 0.34], [-0.25, 0.68], [-0.55, 0.36]], 0.03, '#333');
    },
  },
  rekka: {
    wheel: 'truck', rim: '#e0e0e0', strut: 'hidden',
    body(ctx, c) {
      rect(ctx, -2.15, -0.56, 4.3, 0.32, '#333');
      bodyFill(ctx, [[-2.15, -0.24], [0.15, -0.24], [0.15, 0.4], [-2.15, 0.4]], '#6d4c41', {
        r: 0.04, arches: [[-1.4, -0.85, 0.72]], shine: false,
        inner: ctx => { ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 0.02; for (let x = -2.1; x < 0.2; x += 0.3) { ctx.beginPath(); ctx.moveTo(x, -0.24); ctx.lineTo(x, 0.4); ctx.stroke(); } },
      });
      tube(ctx, [[0.25, 0.2], [0.25, 2.3]], 0.1, '#dfe3e7');
      rect(ctx, 0.17, 2.28, 0.16, 0.08, '#777', 0.02);
      bodyFill(ctx, [[0.15, -0.45], [2.1, -0.45], [2.18, 0.7], [1.95, 1.92], [0.2, 1.98]], c, {
        r: 0.15, arches: [[1.5, -0.85, 0.72]],
        inner: ctx => { ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.fillRect(0.1, 0.55, 2.2, 0.08); },
      });
      head(ctx, 1.55, 1.3, 0.18, c, 'cap');
      glass(ctx, [[1.2, 1.0], [2.0, 1.0], [1.9, 1.75], [1.2, 1.75]], 0.75);
      bodyFill(ctx, [[1.98, -0.35], [2.2, -0.35], [2.2, 0.62], [1.98, 0.62]], '#cfd3d8', {
        r: 0.03, shine: false,
        inner: ctx => { ctx.strokeStyle = '#777'; ctx.lineWidth = 0.025; for (let y = -0.28; y < 0.6; y += 0.11) { ctx.beginPath(); ctx.moveTo(1.98, y); ctx.lineTo(2.2, y); ctx.stroke(); } },
      });
      bodyFill(ctx, [[0.4, -0.42], [1.0, -0.42], [1.0, -0.06], [0.4, -0.06]], '#dfe3e7', { r: 0.12 });
      for (let i = 0; i < 3; i++) lamp(ctx, 0.5 + i * 0.4, 1.98, 0.04, '#ffb300');
      lamp(ctx, 2.15, 0.05, 0.1);
      taillight(ctx, -2.2, 0.0);
    },
  },
  panssari: {
    wheel: 'road', strut: 'hidden',
    body(ctx, c) {
      const camo = ctx => { ctx.fillStyle = shade(c, -0.28); for (const [x, y, rx, ry] of [[-1.4, 0.1, 0.35, 0.14], [-0.2, 0.25, 0.4, 0.12], [1.0, 0.05, 0.3, 0.12], [-0.5, 0.8, 0.3, 0.1], [0.3, 0.7, 0.25, 0.1]]) { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0.3, 0, TAU); ctx.fill(); } };
      bodyFill(ctx, [[-2.04, -0.32], [1.96, -0.32], [2.14, 0.1], [1.66, 0.46], [-1.96, 0.48], [-2.06, 0.2]], c, { r: 0.1, inner: camo });
      rider(ctx, { hip: [-0.1, 0.85], head: [-0.1, 1.14], col: c, r: 0.2 });
      bodyFill(ctx, [[0.6, 0.62], [2.42, 0.66], [2.42, 0.8], [0.6, 0.84]], shade(c, -0.15), { r: 0.03 });
      shape(ctx, [[2.38, 0.58], [2.62, 0.58], [2.62, 0.88], [2.38, 0.88]], '#333', 0.03);
      bodyFill(ctx, [[-0.98, 0.45], [0.8, 0.45], [0.62, 0.96], [-0.84, 0.99]], shade(c, -0.05), { r: 0.08, inner: camo });
      circle(ctx, -0.25, 0.7, 0.12, '#fff', OUT, 0.025);
    },
    front(ctx, c) {
      bodyFill(ctx, [[-2.1, -0.52], [2.06, -0.52], [2.12, -0.3], [-2.12, -0.3]], shade(c, -0.18), { r: 0.04, shine: false });
    },
  },
  juna: {
    wheel: 'sport', rim: '#c62828', strut: 'hidden', rods: true,
    back(ctx, c) {
      rider(ctx, { hip: [-0.85, 0.5], head: [-0.75, 1.0], hand: [-0.4, 0.85], col: '#37474f', helmet: 'cap', suit: '#455a64', r: 0.2 });
    },
    body(ctx, c) {
      const dark = '#2b2b2b';
      rect(ctx, -1.4, -0.32, 2.85, 0.32, dark, 0.04, 0.05);
      shape(ctx, [[1.42, -0.32], [1.8, -0.78], [1.42, -0.78]], '#555', 0.02, 0.04);
      for (let i = 0; i < 4; i++) stroke(ctx, [[1.45, -0.36 - i * 0.1], [1.45 + (i + 1) * 0.08, -0.36 - i * 0.1]], '#888', 0.03);
      // ohjaamo
      bodyFill(ctx, [[-1.38, 0.0], [-0.3, 0.0], [-0.3, 1.4], [-1.38, 1.4]], c, {
        r: 0.06, inner: ctx => { ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.fillRect(-1.4, 0, 1.2, 0.2); },
      });
      glass(ctx, [[-1.18, 0.72], [-0.48, 0.72], [-0.48, 1.22], [-1.18, 1.22]], 0.55, 0.04);
      bodyFill(ctx, [[-1.52, 1.38], [-0.16, 1.38], [-0.2, 1.54], [-1.48, 1.54]], shade(c, -0.4), { r: 0.05 });
      // kattila
      bodyFill(ctx, [[-0.32, 0.25], [1.3, 0.25], [1.3, 0.98], [-0.32, 0.98]], c, {
        r: 0.34, inner: ctx => { ctx.fillStyle = '#d4a017'; ctx.fillRect(0.15, 0.2, 0.07, 0.85); ctx.fillRect(0.75, 0.2, 0.07, 0.85); },
      });
      ctx.beginPath(); ctx.arc(0.45, 0.96, 0.17, 0, Math.PI); ctx.closePath();
      ctx.fillStyle = '#e0b030'; ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 0.035; ctx.stroke();
      // savupiippu
      shape(ctx, [[0.9, 0.92], [1.1, 0.92], [1.12, 1.3], [1.22, 1.52], [0.78, 1.52], [0.88, 1.3]], dark, 0.03, 0.04);
      rect(ctx, 0.76, 1.5, 0.48, 0.07, '#444', 0.03, 0.02);
      circle(ctx, 1.3, 0.62, 0.3, shade(c, -0.25), OUT, 0.04);
      lamp(ctx, 1.36, 1.05, 0.09);
      tube(ctx, [[1.3, 0.98], [1.36, 0.96]], 0.04, '#444');
    },
  },
  raketti: {
    wheel: 'sport', rim: '#ff7043', strut: 'spring',
    back(ctx, c) {
      bodyFill(ctx, [[-1.85, 0.3], [-0.7, 0.3], [-0.7, 0.75], [-1.85, 0.75]], '#b0b6bd', {
        r: 0.2, inner: ctx => { ctx.fillStyle = '#e53935'; ctx.fillRect(-1.6, 0.25, 0.1, 0.6); ctx.fillRect(-1.0, 0.25, 0.1, 0.6); },
      });
      shape(ctx, [[-2.15, 0.22], [-1.85, 0.38], [-1.85, 0.67], [-2.15, 0.83]], '#4a4a4a', 0.02);
      shape(ctx, [[-1.8, 0.72], [-1.45, 0.72], [-1.7, 1.0]], shade(c, -0.2), 0.02);
      rider(ctx, { hip: [-0.45, 0.36], head: [-0.3, 0.95], hand: [0.3, 0.62], col: c });
    },
    body(ctx, c) {
      bodyFill(ctx, [[-1.55, -0.25], [1.0, -0.22], [1.7, -0.12], [1.55, 0.15], [0.6, 0.3], [-1.5, 0.36]], c, {
        arches: [[-1.05, -0.52, 0.49], [1.1, -0.52, 0.49]],
        inner: ctx => { ctx.fillStyle = 'rgba(255,255,255,0.85)'; rpath(ctx, [[-1.4, 0.02], [0.4, 0.02], [0.75, 0.1], [0.4, 0.18], [-1.4, 0.18]], 0.01); ctx.fill(); },
      });
      glass(ctx, [[0.4, 0.3], [0.56, 0.3], [0.36, 0.7], [0.26, 0.7]], 0.8, 0.02);
      lamp(ctx, 1.55, 0.03, 0.065);
    },
  },
};

// Junan vaunu (matkustajat istuvat penkeillä)
const PASS = [['#e53935', 'cap'], ['#8e24aa', 'plain'], ['#1e88e5', 'shades'], ['#43a047', 'plain']];
function drawWagon(ctx, col, i) {
  const c = shade(col, 0.15 + i * 0.12);
  rect(ctx, -1.05, -0.32, 2.1, 0.22, '#2b2b2b', 0.04, 0.04);
  for (let k = 0; k < 2; k++) {
    const [hc, ht] = PASS[(i * 2 + k) % PASS.length];
    const x = -0.45 + k * 0.85;
    stroke(ctx, [[x - 0.05, 0.3], [x, 0.62]], OUT, 0.26); stroke(ctx, [[x - 0.05, 0.3], [x, 0.62]], hc, 0.2);
    head(ctx, x + 0.02, 0.8, 0.18, hc, ht);
  }
  bodyFill(ctx, [[-1.02, -0.12], [1.02, -0.12], [1.02, 0.5], [-1.02, 0.5]], c, {
    r: 0.07, inner: ctx => {
      ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 0.025;
      for (let k = 0; k < 3; k++) ctx.strokeRect(-0.9 + k * 0.62, 0.0, 0.52, 0.38);
      ctx.fillStyle = '#d4a017'; ctx.fillRect(-1.05, 0.42, 2.1, 0.06);
    },
  });
  for (const x of [-0.95, 0.95]) tube(ctx, [[x, 0.5], [x, 1.25]], 0.035, '#8d6e63');
  bodyFill(ctx, [[-1.12, 1.22], [1.12, 1.22], [1.0, 1.36], [-1.0, 1.36]], shade(c, -0.35), { r: 0.04 });
}

export function vehicleArt(vid) { return ART[vid] || ART.maasturi; }

// s = { x, y, a, wheels: [{x,y,rot}] } maailmakoordinaateissa
export function drawVehicle(ctx, vid, col, s, alpha = 1, look = null) {
  const def = VEHICLES[vid];
  if (!def) return;
  LOOK = null;
  if (lookKey(look)) { const p = tuneItem('paint', look.paint); const main = MAIN_COL[vid]; if (p?.col && !main) col = p.col; LOOK = { main, col: p?.col || main || col, fx: p?.fx, pattern: look.pattern }; }
  const art = vehicleArt(vid);
  ctx.save();
  ctx.globalAlpha = alpha;
  const c = Math.cos(s.a), sn = Math.sin(s.a);
  const torn = s.fl & 8 ? BROKEN[vid] : null; // hajonnut katto: yläosa leikataan pois repaleista reunaa pitkin
  const local = (fn, whole) => {
    if (!fn) return;
    ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.a);
    if (torn && !whole) {
      ctx.beginPath(); ctx.moveTo(-5, -5);
      for (let x = -5, i = 0; x <= 5; x += 0.17, i++) ctx.lineTo(x, x < (torn.x0 ?? -99) || x > (torn.x1 ?? 99) ? 5 : torn.cut + (i & 1 ? 0.09 : -0.05));
      ctx.lineTo(5, -5); ctx.closePath(); ctx.clip();
    }
    fn(ctx, col); ctx.restore();
  };
  const toW = (lx, ly) => [s.x + lx * c - ly * sn, s.y + lx * sn + ly * c];
  // jousitus
  def.wheels.forEach((wd, i) => {
    const w = s.wheels[i];
    if (!w || (art.fork && art.fork.i === i)) return;
    const [ax, ay] = toW(wd.ax, wd.ay);
    if (art.strut === 'spring') spring(ctx, ax, ay, w.x, w.y);
    else tube(ctx, [[ax, ay], [w.x, w.y]], Math.max(0.05, wd.r * 0.16), '#6d737a');
  });
  // perävaunut ja kytkimet
  if (def.trailers && s.trailers) {
    let a = s, ha = def.hitch;
    def.trailers.forEach((td, i) => {
      const t = s.trailers[i];
      if (!t) return;
      const ca = Math.cos(a.a), sa = Math.sin(a.a), ct = Math.cos(t.a), st = Math.sin(t.a);
      tube(ctx, [[a.x + ha[0] * ca - ha[1] * sa, a.y + ha[0] * sa + ha[1] * ca], [t.x + td.hitchFront[0] * ct - td.hitchFront[1] * st, t.y + td.hitchFront[0] * st + td.hitchFront[1] * ct]], 0.07, '#444');
      td.wheels.forEach((wd, k) => { const w = t.wheels[k]; if (w) tube(ctx, [[t.x + wd.ax * ct - wd.ay * st, t.y + wd.ax * st + wd.ay * ct], [w.x, w.y]], 0.06, '#6d737a'); });
      ctx.save(); ctx.translate(t.x, t.y); ctx.rotate(t.a); drawWagon(ctx, col, i); ctx.restore();
      td.wheels.forEach((wd, k) => { const w = t.wheels[k]; if (w) drawWheel(ctx, w.x, w.y, wd.r, w.rot, art.wheel || 'std', art.rim); });
      a = t; ha = td.hitchBack;
    });
  }
  if (torn) { const [x, y] = torn.head; local(c2 => rider(c2, { hip: [x - 0.12, y - 0.6], head: [x, y], hand: [x + 0.42, y - 0.3], col, r: 0.2 }), true); }
  local(art.back);
  local(art.body);
  if (def.track) {
    const pts = def.track.map(i => [s.wheels[i].x, s.wheels[i].y]);
    const r = def.wheels[def.track[0]].r;
    stroke(ctx, pts, OUT, r * 2 + 0.2);
    stroke(ctx, pts, '#3b3b3b', r * 2 + 0.1);
    ctx.save(); ctx.setLineDash([0.08, 0.1]);
    stroke(ctx, pts, '#262626', r * 2 + 0.1);
    ctx.restore();
  }
  def.wheels.forEach((wd, i) => {
    const w = s.wheels[i];
    if (!w) return;
    if (wd.grip !== undefined && wd.grip < 0.5) { // suksi
      ctx.save(); ctx.translate(w.x, w.y); ctx.rotate(s.a);
      shape(ctx, [[-0.45, -0.16], [0.3, -0.16], [0.55, 0.04], [0.45, 0.06], [0.28, -0.08], [-0.45, -0.08]], '#333', 0.02, 0.03);
      ctx.restore();
      return;
    }
    if (def.track) drawWheel(ctx, w.x, w.y, wd.r, w.rot, 'road');
    else drawWheel(ctx, w.x, w.y, wd.r, w.rot, art.wheel || 'std', art.rim);
  });
  if (art.rods && s.wheels.length >= 2) {
    const crank = (w, r) => [w.x + Math.cos(w.rot) * r * 0.5, w.y + Math.sin(w.rot) * r * 0.5];
    const r0 = def.wheels[0].r;
    const p0 = crank(s.wheels[0], r0), p1 = crank(s.wheels[1], r0);
    tube(ctx, [p0, p1], 0.06, '#b0b6bc');
    circle(ctx, p0[0], p0[1], 0.05, '#666', OUT, 0.02); circle(ctx, p1[0], p1[1], 0.05, '#666', OUT, 0.02);
  }
  if (art.fork) {
    const w = s.wheels[art.fork.i];
    const [fx, fy] = toW(art.fork.from[0], art.fork.from[1]);
    tube(ctx, [[fx, fy], [w.x, w.y]], 0.08, '#cfd3d8');
    circle(ctx, w.x, w.y, 0.06, '#555', OUT, 0.02);
  }
  local(art.front);
  if (LOOK && look.hat !== 'none') local(c2 => drawHat(c2, look.hat, hatSpot(torn ? { crash: [[...torn.head.slice(0, 2), 0.21]] } : def)), true);
  LOOK = null;
  ctx.restore();
}

// Lepoasento esikatselua varten
export function restPose(vid, x = 0, y = 0) {
  const def = VEHICLES[vid];
  const pose = { x, y, a: 0, wheels: def.wheels.map(w => ({ x: x + w.ax, y: y + w.ay - def.susLen, rot: 0 })) };
  if (def.trailers) {
    let px = x, back = def.hitch;
    pose.trailers = def.trailers.map(td => {
      px = px + back[0] - td.hitchFront[0];
      back = td.hitchBack;
      const ty = y + (def.wheels[0].ay - def.susLen - def.wheels[0].r) - (td.wheels[0].ay - td.susLen - td.wheels[0].r);
      return { x: px, y: ty, a: 0, wheels: td.wheels.map(w => ({ x: px + w.ax, y: ty + w.ay - td.susLen, rot: 0 })) };
    });
  }
  return pose;
}

export function drawPreview(canvas, vid, col, look = null) {
  const def = VEHICLES[vid];
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = canvas.clientWidth || canvas.width, H = canvas.clientHeight || canvas.height;
  canvas.width = W * dpr; canvas.height = H * dpr;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  const pose = restPose(vid);
  for (const [x, y] of def.hull) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); }
  for (const [, y, r] of def.roof || []) maxY = Math.max(maxY, y + r + 0.34);
  for (const [x, y, r] of def.crash) { maxY = Math.max(maxY, y + r); minX = Math.min(minX, x - r); maxX = Math.max(maxX, x + r); }
  pose.wheels.forEach((w, i) => { const r = def.wheels[i].r; minX = Math.min(minX, w.x - r); maxX = Math.max(maxX, w.x + r); minY = Math.min(minY, w.y - r); });
  if (pose.trailers) for (const t of pose.trailers) minX = Math.min(minX, t.x - 1.2);
  if (look && look.hat !== 'none') { const q = hatSpot(def); if (q) maxY = Math.max(maxY, q.y + 0.55 * q.s); }
  minX -= 0.55; maxX += 0.55; maxY += 0.2;
  const S = Math.min(W / (maxX - minX + 0.3), H / (maxY - minY + 0.3));
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  ctx.setTransform(dpr * S, 0, 0, -dpr * S, dpr * (W / 2 - cx * S), dpr * (H / 2 + cy * S));
  drawVehicle(ctx, vid, col, pose, 1, look);
}
