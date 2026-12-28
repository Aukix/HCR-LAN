// Piirtäminen: tausta, maasto, ajoneuvot, esineet ja HUD.
import { weather2 } from './weather.js';
import { drawHazards } from './hazards2d.js';
import { hash32 } from './world.js';
import { VEHICLES } from '../shared/data.js';
import { drawVehicle, drawPreview } from './art.js';
export { drawPreview, drawVehicle };

export function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const f = v => Math.round(amt < 0 ? v * (1 + amt) : v + (255 - v) * amt);
  r = f(r); g = f(g); b = f(b);
  return `rgb(${r},${g},${b})`;
}

function poly(ctx, pts, fill, stroke, lw = 0.05) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
}
function circle(ctx, x, y, r, fill, stroke, lw = 0.04) {
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
}
function line(ctx, pts, col, lw) {
  ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke();
}
function rect(ctx, x, y, w, h, fill, stroke, lw = 0.04) {
  ctx.beginPath(); ctx.rect(x, y, w, h);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
}

// ------------------------------------------------------------------
export class Renderer {
  constructor(canvas) {
    this.c = canvas; this.ctx = canvas.getContext('2d');
    this.cam = { x: 0, y: 0, s: 40 };
    this.particles = [];
    this.stars = Array.from({ length: 140 }, (_, i) => [hash32(i, 1), hash32(i, 2), hash32(i, 3)]);
    this.clouds = Array.from({ length: 7 }, (_, i) => [hash32(i, 11), hash32(i, 12), 0.6 + hash32(i, 13)]);
    this.resize();
    addEventListener('resize', () => this.resize());
  }
  setMax(v) { if (this.maxDpr !== v) { this.maxDpr = v; this.resize(); } } // 3D:ssä tämä kangas on vain mittaristo
  setLow(v) { if (this.low !== v) { this.low = v; this.resize(); } }
  resize() {
    this.dpr = this.low ? 1 : Math.min(window.devicePixelRatio || 1, this.maxDpr || 2);
    this.W = innerWidth; this.H = innerHeight;
    this.c.width = Math.round(this.W * this.dpr); this.c.height = Math.round(this.H * this.dpr);
    this.c.style.width = this.W + 'px'; this.c.style.height = this.H + 'px';
  }
  baseScale(stage) {
    return (Math.min(this.W, this.H * 1.8) / 19) * (stage?.zoom || 1);
  }
  toScreen(x, y) {
    const { cam, W, H } = this;
    return [W / 2 + (x - cam.x) * cam.s, H / 2 - (y - cam.y) * cam.s];
  }
  worldTf() {
    const { cam, W, H, dpr } = this;
    this.ctx.setTransform(dpr * cam.s, 0, 0, -dpr * cam.s, dpr * (W / 2 - cam.x * cam.s), dpr * (H / 2 + cam.y * cam.s));
  }
  wipe() { this.screenTf(); this.ctx.clearRect(0, 0, this.W, this.H); } // läpinäkyväksi (3D-kuva alla)
  screenTf() { this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); }

  emit(x, y, vx, vy, col, size = 0.12, life = 0.6) {
    if (this.low && Math.random() < 0.5) return;
    if (this.particles.length > 300) this.particles.shift();
    this.particles.push({ x, y, vx, vy, col, size, life, max: life });
  }

  background(stage, time) {
    const { ctx, W, H, cam } = this;
    const C = stage.colors;
    this.screenTf();
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, C.sky[0]); g.addColorStop(1, C.sky[1]);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    if (stage.stars) {
      ctx.fillStyle = '#fff';
      for (const [a, b, c] of this.stars) {
        const x = ((a * W * 1.5 - cam.x * 2) % W + W) % W, y = b * H * 0.7;
        ctx.globalAlpha = 0.4 + 0.6 * c; ctx.fillRect(x, y, 1.5 + c, 1.5 + c);
      }
      ctx.globalAlpha = 1;
      const ex = W * 0.78, ey = H * 0.2, er = Math.min(W, H) * 0.07;
      if (stage.moon) {
        circle(ctx, ex, ey, er * 2.2, 'rgba(200,210,255,0.08)');
        circle(ctx, ex, ey, er, '#f3f1dc');
        circle(ctx, ex - er * 0.3, ey - er * 0.2, er * 0.18, '#d9d6bd'); circle(ctx, ex + er * 0.3, ey + er * 0.3, er * 0.12, '#d9d6bd');
      } else {
        // maapallo
        circle(ctx, ex, ey, er, '#2f6fd6'); ctx.fillStyle = '#3fae4a';
        ctx.beginPath(); ctx.ellipse(ex - er * 0.2, ey - er * 0.1, er * 0.45, er * 0.3, 0.5, 0, 7); ctx.fill();
        ctx.beginPath(); ctx.ellipse(ex + er * 0.35, ey + er * 0.35, er * 0.25, er * 0.35, -0.4, 0, 7); ctx.fill();
      }
    } else if (stage.sun) {
      circle(ctx, W * 0.82, H * 0.16, Math.min(W, H) * 0.06, 'rgba(255,245,200,0.95)');
    }
    // pilvet
    if (!stage.stars && !stage.ceiling && !stage.night && (!stage.pits || stage.pits.kind)) {
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      for (const [a, b, c] of this.clouds) {
        const span = W + 400;
        const x = (((a * span - cam.x * 3 - time * 6 * c) % span) + span) % span - 200, y = H * (0.08 + b * 0.3);
        const s = 30 * c;
        ctx.beginPath();
        ctx.arc(x, y, s, 0, 7); ctx.arc(x + s, y - s * 0.4, s * 1.1, 0, 7); ctx.arc(x + s * 2.1, y, s * 0.9, 0, 7);
        ctx.fill();
      }
    }
    // parallaksikukkulat
    if (stage.roofs) return this.skyline(C);
    const layers = [[C.far, 0.1, 0.55, 0.11, 3], [C.mid, 0.25, 0.66, 0.09, 7]];
    for (const [col, p, base, amp, ph] of layers) {
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.moveTo(0, H);
      const yOff = Math.max(-H * 0.2, Math.min(H * 0.25, cam.y * cam.s * p * 0.25));
      for (let sx = 0; sx <= W + 10; sx += 10) {
        const u = sx + cam.x * cam.s * p;
        const y = H * base + yOff - H * amp * (Math.sin(u * 0.0031 + ph) + 0.5 * Math.sin(u * 0.0087 + ph * 2) + 0.25 * Math.sin(u * 0.021));
        ctx.lineTo(sx, y);
      }
      ctx.lineTo(W, H); ctx.fill();
    }
  }

  skyline(C) { // kaupungin siluetti: kolme kerrosta taloja ikkunoineen
    const { ctx, W, H, cam } = this;
    [[C.far, 0.1, 0.42, 46], [C.mid, 0.22, 0.56, 64]].forEach(([col, p, base, bw], n) => {
      const off = cam.x * cam.s * p, k0 = Math.floor(off / bw);
      for (let k = k0; k <= k0 + W / bw + 1; k++) {
        const h = H * (0.12 + hash32(k, 40 + n) * 0.34), x = k * bw - off, y = H * base - h + cam.y * cam.s * p * 0.12, w = bw * (0.7 + hash32(k, 50 + n) * 0.25);
        ctx.fillStyle = col; ctx.fillRect(x, y, w, H);
        ctx.fillStyle = n ? '#ffd98a' : '#8f7fae'; ctx.globalAlpha = n ? 0.75 : 0.5;
        for (let i = 0; i < 4; i++) for (let j = 0; j < 9; j++) if (hash32(k * 41 + i * 9 + j, 60 + n) < 0.4) ctx.fillRect(x + w * (0.12 + i * 0.21), y + 8 + j * 13, w * 0.11, 6);
        if (n && hash32(k, 70) < 0.25) { ctx.globalAlpha = 1; ctx.fillStyle = ['#ff3d9a', '#29e0ff', '#4dff9d'][k % 3 < 0 ? (k % 3) + 3 : k % 3]; ctx.fillRect(x + w * 0.2, y - 9, w * 0.6, 5); }
        ctx.globalAlpha = 1;
      }
    });
  }
  // Riippusilta 2D: rotko, joki, lankut ja köydet
  ropeBridge(T, p, C) {
    const ctx = this.ctx, a = p.a - 0.8, b = p.b + 0.8, floor = p.level - 1.6, pts = [];
    for (let x = a; x <= b + 0.01; x += 0.5) pts.push([x, T.deckY(p, x)]);
    ctx.beginPath(); ctx.moveTo(a + 0.5, p.ya - 0.35); ctx.lineTo(b - 0.5, p.yb - 0.35); ctx.lineTo(p.b - 0.6, floor); ctx.lineTo(p.a + 0.6, floor); ctx.closePath(); ctx.fillStyle = shade(C.mid, -0.35); ctx.fill();
    this.water(p, floor);
    line(ctx, pts.map(([x, y]) => [x, y - 0.12]), '#6d4528', 0.22); line(ctx, pts.map(([x, y]) => [x, y - 0.05]), '#b98a55', 0.14);
    line(ctx, pts.map(([x, y]) => [x, y + 0.95]), '#d8b878', 0.07);
    for (let i = 0; i < pts.length; i += 2) line(ctx, [pts[i], [pts[i][0], pts[i][1] + 0.95]], '#d8b878', 0.045);
    for (const [x, y] of [pts[0], pts[pts.length - 1]]) { rect(ctx, x - 0.12, y - 0.8, 0.24, 2.4, '#6d4528', '#3a2412', 0.04); rect(ctx, x - 0.16, y + 1.5, 0.32, 0.25, '#e53935'); }
  }
  water(p, floor) {
    const ctx = this.ctx, t = performance.now() / 1000, g = ctx.createLinearGradient(0, p.level, 0, floor);
    g.addColorStop(0, '#5cc3dc'); g.addColorStop(1, '#1b5f7d'); ctx.fillStyle = g; ctx.fillRect(p.a, floor - 0.4, p.b - p.a, p.level - floor + 0.4);
    for (let i = 0; i < 3; i++) { const bx = p.a + 0.2 + ((i * 1.9 + t * 0.7) % Math.max(0.5, p.w - 0.9)); line(ctx, [[bx, p.level - 0.08 - i * 0.12], [bx + 0.6, p.level - 0.08 - i * 0.12]], 'rgba(255,255,255,0.6)', 0.05); }
  }

  deco(T, stage, x0, x1) {
    const ctx = this.ctx, C = stage.colors;
    const D = stage.deco === 'forest' ? 5 : 9;
    if (stage.ceiling) {
      // kaivoksen tukipalkit
      for (let k = Math.floor(x0 / 14); k <= x1 / 14; k++) {
        const x = k * 14 + 5;
        if (x < 8) continue;
        const y0 = T.height(x) - 0.3, y1 = T.ceil(x) + 0.3;
        rect(ctx, x - 0.18, y0, 0.36, y1 - y0, '#6d4c2f', '#2a1d12', 0.05);
        rect(ctx, x - 1.1, y1 - 0.65, 2.2, 0.35, '#7a5636', '#2a1d12', 0.05);
      }
    }
    for (let k = Math.floor(x0 / D) - 1; k <= x1 / D + 1; k++) {
      const r1 = hash32(k, T.seed + 99), r2 = hash32(k, T.seed + 98);
      if ((stage.deco !== 'forest' && r1 < 0.45) || k * D < 4) continue;
      const x = k * D + r2 * D * 0.8, y = T.height(x) - 0.25;
      if (T.stage.pits && T.pitAt(x)) continue;
      const s = 0.7 + r1 * 0.7;
      switch (stage.deco) {
        case 'tree':
          rect(ctx, x - 0.15 * s, y, 0.3 * s, 2 * s, '#6d4c41');
          circle(ctx, x, y + 2.6 * s, 1.1 * s, '#3e8e41'); circle(ctx, x - 0.6 * s, y + 2.1 * s, 0.8 * s, '#43a047'); circle(ctx, x + 0.6 * s, y + 2.2 * s, 0.85 * s, '#388e3c');
          break;
        case 'forest':
          if (r1 > 0.35) {
            const h = 3 + r1 * 3;
            rect(ctx, x - 0.2 * s, y, 0.4 * s, h, '#5b3d27', '#2b1c10', 0.04);
            circle(ctx, x, y + h + 0.6, 1.4 * s, '#2f6b2a', '#1c4419', 0.05); circle(ctx, x - 0.9 * s, y + h, 1.0 * s, '#357a30'); circle(ctx, x + 0.9 * s, y + h + 0.1, 1.05 * s, '#2a6226');
          } else {
            rect(ctx, x - 0.06, y, 0.12, 0.45, '#f5ead5');
            ctx.beginPath(); ctx.arc(x, y + 0.42, 0.3, 0, Math.PI); ctx.closePath(); ctx.fillStyle = '#d32f2f'; ctx.fill();
            circle(ctx, x - 0.1, y + 0.55, 0.05, '#fff'); circle(ctx, x + 0.12, y + 0.5, 0.04, '#fff');
          }
          break;
        case 'pine':
          rect(ctx, x - 0.12 * s, y, 0.24 * s, 0.8 * s, '#5d4037');
          for (let i = 0; i < 3; i++) poly(ctx, [[x - (1.1 - i * 0.25) * s, y + (0.6 + i * 0.9) * s], [x + (1.1 - i * 0.25) * s, y + (0.6 + i * 0.9) * s], [x, y + (2.0 + i * 0.9) * s]], i % 2 ? '#2e5e3e' : '#2a5236');
          poly(ctx, [[x - 0.45 * s, y + 2.7 * s], [x + 0.45 * s, y + 2.7 * s], [x, y + 3.5 * s]], '#fff');
          break;
        case 'cactus':
          line(ctx, [[x, y], [x, y + 2.2 * s]], '#4f8a3c', 0.42 * s);
          line(ctx, [[x, y + 1.0 * s], [x - 0.6 * s, y + 1.1 * s], [x - 0.6 * s, y + 1.7 * s]], '#4f8a3c', 0.3 * s);
          line(ctx, [[x, y + 1.3 * s], [x + 0.55 * s, y + 1.4 * s], [x + 0.55 * s, y + 1.9 * s]], '#4f8a3c', 0.3 * s);
          break;
        case 'rock':
          poly(ctx, [[x - 1 * s, y], [x - 0.7 * s, y + 0.9 * s], [x + 0.1 * s, y + 1.3 * s], [x + 0.9 * s, y + 0.6 * s], [x + 1.1 * s, y]], C.stone, shade(C.stone, -0.3), 0.05);
          break;
        case 'crater':
          if (r1 > 0.8) { line(ctx, [[x, y], [x, y + 2]], '#ccc', 0.06); rect(ctx, x, y + 1.4, 0.9, 0.55, ['#e53935', '#1e88e5', '#fdd835'][k % 3]); }
          else poly(ctx, [[x - 0.6 * s, y], [x - 0.3 * s, y + 0.5 * s], [x + 0.4 * s, y + 0.45 * s], [x + 0.6 * s, y]], C.stone);
          break;
        case 'jungle':
          if (r1 < 0.62) { // palmu
            const h = (3 + r2 * 2.2) * s, bx = (r2 - 0.5) * 1.6; line(ctx, [[x, y], [x + bx * 0.35, y + h * 0.5], [x + bx, y + h]], '#7a5c3a', 0.28 * s);
            for (let i = 0; i < 7; i++) { const a = -0.5 + (i / 6) * 4.1, q = 1.7 * s, cx = x + bx + Math.cos(a) * q * 0.55, cy = y + h + Math.sin(a) * q * 0.3 + 0.45 * s; ctx.beginPath(); ctx.moveTo(x + bx, y + h); ctx.quadraticCurveTo(cx, cy, x + bx + Math.cos(a) * q, y + h + Math.sin(a) * q * 0.45 - 0.35 * s); ctx.strokeStyle = i & 1 ? '#3f9a3a' : '#2f7d30'; ctx.lineWidth = 0.26 * s; ctx.stroke(); }
          } else {
            const h = 4 + r1 * 2.4; rect(ctx, x - 0.28 * s, y, 0.56 * s, h, '#5a4330', '#2f2116', 0.04);
            for (const [dx, dy, q, c] of [[0, 0.5, 1.7, '#1f6b2c'], [-1.2, 0, 1.2, '#2a7d35'], [1.2, 0.1, 1.25, '#1b5f27']]) circle(ctx, x + dx * s, y + h + dy, q * s, c);
            for (let i = 0; i < 3; i++) line(ctx, [[x + (i - 1) * 1.1 * s, y + h - 0.6], [x + (i - 1) * 1.15 * s, y + h - 2 - i * 0.5]], '#5f9a3c', 0.06);
          }
          break;
        case 'hut':
          if (r1 > 0.8) { const c = ['#c62828', '#1565c0', '#2e7d32'][Math.abs(k) % 3]; rect(ctx, x - 0.9, y, 1.8, 1.9, c, shade(c, -0.4), 0.05); poly(ctx, [[x - 1.15, y + 1.8], [x + 1.15, y + 1.8], [x, y + 2.7]], '#f7fbff', '#9fb8c8', 0.05); rect(ctx, x - 0.3, y, 0.6, 1.3, '#5d4037'); }
          else if (r1 > 0.62) { for (let i = 0; i < 3; i++) poly(ctx, [[x - (1 - i * 0.25) * s, y + (0.4 + i * 0.9) * s], [x + (1 - i * 0.25) * s, y + (0.4 + i * 0.9) * s], [x, y + (1.8 + i * 0.9) * s]], i % 2 ? '#2e5e3e' : '#3b7350'); }
          else { circle(ctx, x, y + 0.95, 0.3, ['#e53935', '#1e88e5', '#fdd835'][Math.abs(k) % 3]); circle(ctx, x, y + 1.42, 0.17, '#ffcc99'); rect(ctx, x - 0.25, y + 0.2, 0.5, 0.45, '#8d6e63'); line(ctx, [[x + 0.2, y + 1], [x + 0.9, y + 1.25]], '#333', 0.05); line(ctx, [[x + 0.9, y + 1.25], [x + 0.9, y + 0.3]], '#333', 0.02); }
          break;
        case 'candy': {
          const N = ['#ff5fa2', '#7ed957', '#ffb52e', '#38b6ff', '#a66bff'], c = N[Math.floor(r2 * 5)];
          if (r1 < 0.7) { const h = 2.1 * s; line(ctx, [[x, y], [x, y + h]], '#fff', 0.16); circle(ctx, x, y + h + 0.6 * s, 0.8 * s, c, shade(c, -0.25), 0.06); ctx.beginPath(); for (let i = 0; i <= 22; i++) { const a = i * 0.55, q = 0.68 * s * (1 - i / 24); ctx.lineTo(x + Math.cos(a) * q, y + h + 0.6 * s + Math.sin(a) * q); } ctx.strokeStyle = '#fff'; ctx.lineWidth = 0.1; ctx.stroke(); }
          else if (r1 < 0.87) { poly(ctx, [[x, y - 0.2], [x - 0.65 * s, y + 1.6 * s], [x + 0.65 * s, y + 1.6 * s]], '#d79a56', '#9c6a35', 0.05); circle(ctx, x, y + 1.95 * s, 0.75 * s, c); circle(ctx, x, y + 2.8 * s, 0.55 * s, N[(Math.floor(r2 * 5) + 2) % 5]); circle(ctx, x, y + 3.4 * s, 0.16 * s, '#d50000'); }
          else { rect(ctx, x - 0.14, y, 0.28, 1.9 * s, '#fff'); circle(ctx, x, y + 2.4 * s, 1.05 * s, c); circle(ctx, x - 0.8 * s, y + 2 * s, 0.7 * s, shade(c, 0.2)); circle(ctx, x + 0.8 * s, y + 2.1 * s, 0.75 * s, shade(c, 0.1)); }
          break;
        }
        case 'neon':
          if (r1 > 0.78) { const c = ['#ff3d9a', '#29e0ff', '#4dff9d', '#ffd23d'][Math.abs(k) % 4]; rect(ctx, x - 0.06, y, 0.12, 2.2, '#444a5c'); rect(ctx, x - 1, y + 2.1, 2, 0.95, '#12142a', c, 0.12); this.lights.push([x, y + 2.5, 3.2]); }
          else if (r1 > 0.6) { rect(ctx, x - 0.05, y, 0.1, 3, '#6b7285'); for (let i = 0; i < 3; i++) line(ctx, [[x - 0.6 + i * 0.12, y + 2 + i * 0.4], [x + 0.6 - i * 0.12, y + 2 + i * 0.4]], '#8a93a8', 0.06); circle(ctx, x, y + 3.05, 0.1, '#ff5252'); }
          else { rect(ctx, x - 0.7, y, 1.4, 1.5, '#4a5064', '#2a2f40', 0.05); poly(ctx, [[x - 0.8, y + 1.5], [x + 0.8, y + 1.5], [x, y + 2.1]], '#3a4054'); }
          break;
        case 'reed':
          for (let i = 0; i < 4; i++) {
            const xx = x + (i - 1.5) * 0.25, h = (1.2 + hash32(k * 4 + i, 3) * 1.2) * s;
            line(ctx, [[xx, y], [xx + 0.1, y + h]], '#6b7a3a', 0.06);
            line(ctx, [[xx + 0.08, y + h - 0.45], [xx + 0.1, y + h - 0.05]], '#5d3a1a', 0.16);
          }
          break;
        case 'crystal':
          for (let i = 0; i < 3; i++) poly(ctx, [[x + (i - 1) * 0.5 * s - 0.25 * s, y], [x + (i - 1) * 0.45 * s, y + (1.2 + (i % 2) * 0.9) * s], [x + (i - 1) * 0.5 * s + 0.25 * s, y]], i % 2 ? '#bfeaff' : '#8fd3f5', '#5aa9d6', 0.04);
          break;
        case 'lamp': {
          if (k % 2) break;
          rect(ctx, x - 0.07, y, 0.14, 4.6, '#8a9199', '#40464d', 0.03);
          line(ctx, [[x, y + 4.5], [x + 0.9, y + 4.7]], '#8a9199', 0.1);
          rect(ctx, x + 0.65, y + 4.45, 0.55, 0.18, '#40464d');
          circle(ctx, x + 0.92, y + 4.42, 0.12, '#fff7c2');
          this.lights.push([x + 0.92, y + 4.0, 4]);
          break;
        }
        case 'lantern': {
          if (!T.hasCeil) break;
          const cy = T.ceil(x);
          line(ctx, [[x, cy], [x, cy - 0.9]], '#222', 0.04);
          rect(ctx, x - 0.15, cy - 1.25, 0.3, 0.38, '#ffcc66', '#3a2a10', 0.05);
          this.lights.push([x, cy - 1.05, 4.5]);
          break;
        }
      }
    }
  }

  terrain(T, stage, x0, x1) {
    const ctx = this.ctx, C = stage.colors, dx = T.dx;
    const bottom = this.cam.y - this.H / this.cam.s;
    const i0 = Math.floor((x0 - T.x0) / dx), i1 = Math.ceil((x1 - T.x0) / dx);
    const surface = (off = 0) => {
      ctx.beginPath();
      for (let i = i0; i <= i1; i++) { const x = T.x0 + i * dx; if (i === i0) ctx.moveTo(x, T.hi(i) + off); else ctx.lineTo(x, T.hi(i) + off); }
    };
    if (stage.coaster) {
      // tukirakenteet
      for (let k = Math.floor(x0 / 3); k <= x1 / 3; k++) {
        const x = k * 3, y = T.height(x);
        line(ctx, [[x, y - 0.4], [x, bottom - 5]], '#e0e0e0', 0.16);
        if (k % 2 === 0) line(ctx, [[x, y - 0.6], [x + 3, T.height(x + 3) - 3.5]], '#cfcfcf', 0.08);
      }
      ctx.lineJoin = 'round';
      surface(-0.35); ctx.strokeStyle = '#4a2a6a'; ctx.lineWidth = 0.35; ctx.stroke();
      for (let x = Math.ceil(x0 / 0.8) * 0.8; x < x1; x += 0.8) { const y = T.height(x); line(ctx, [[x, y - 0.05], [x, y - 0.5]], '#5d4037', 0.12); }
      surface(-0.08); ctx.strokeStyle = C.topDark; ctx.lineWidth = 0.24; ctx.stroke();
      ctx.strokeStyle = C.top; ctx.lineWidth = 0.14; ctx.stroke();
      return;
    }
    for (const pit of T.pitsIn(x0, x1)) {
      if (pit.b < x0 || pit.a > x1 || stage.pits.kind) continue;
      const gl = ctx.createLinearGradient(0, pit.level, 0, pit.level + 4);
      gl.addColorStop(0, 'rgba(255,140,0,0.5)'); gl.addColorStop(1, 'rgba(255,140,0,0)');
      ctx.fillStyle = gl; ctx.fillRect(pit.a - 1, pit.level, pit.b - pit.a + 2, 4);
    }
    ctx.beginPath();
    ctx.moveTo(T.x0 + i0 * dx, bottom - 50);
    for (let i = i0; i <= i1; i++) ctx.lineTo(T.x0 + i * dx, T.hi(i));
    ctx.lineTo(T.x0 + i1 * dx, bottom - 50);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, this.cam.y + 4, 0, this.cam.y - this.H / this.cam.s);
    g.addColorStop(0, C.ground); g.addColorStop(1, C.groundDark);
    ctx.fillStyle = g; ctx.fill();
    // kivet maassa
    if (stage.roofs) { // talojen ikkunat
      for (let x = Math.floor(x0 / 1.6) * 1.6; x < x1; x += 1.6) for (let j = 0; j < 9; j++) {
        if (T.pitAt(x) && x > T.pitAt(x).a - 1.4 || T.pitAt(x + 1.1)?.a < x + 1.4) continue;
        const r = hash32(Math.round(x * 10) * 13 + j, T.seed + 5), y = Math.min(T.raw0(x), T.raw0(x + 0.9)) - 1.9 - j * 1.7;
        ctx.fillStyle = r < 0.45 ? '#ffd98a' : '#161a28'; ctx.fillRect(x + 0.2, y, 0.85, 0.95);
      }
    } else for (let k = Math.floor(x0); k <= x1; k++) {
      const r = hash32(k, T.seed + 5);
      if (r < 0.55) continue;
      const depth = 0.8 + hash32(k, T.seed + 6) * 5;
      const x = k + hash32(k, T.seed + 7);
      ctx.fillStyle = r > 0.85 ? shade(C.stone, -0.25) : C.stone;
      ctx.beginPath(); ctx.ellipse(x, T.height(x) - depth, 0.18 + r * 0.25, 0.12 + r * 0.12, 0, 0, 7); ctx.fill();
    }
    // laava
    for (const pit of T.pitsIn(x0, x1)) {
      if (pit.b < x0 || pit.a > x1 || stage.pits.kind === 'gap') continue;
      if (pit.bridge) { this.bridges.push(pit); continue; }
      let floor = Infinity;
      for (let x = pit.a; x <= pit.b; x += 0.5) floor = Math.min(floor, T.height(x));
      if (stage.pits.kind) { this.water(pit, floor); continue; }
      const lg = ctx.createLinearGradient(0, pit.level, 0, floor);
      lg.addColorStop(0, '#ffeb3b'); lg.addColorStop(0.25, '#ff9800'); lg.addColorStop(1, '#d32f2f');
      ctx.fillStyle = lg; ctx.fillRect(pit.a, floor - 0.6, pit.b - pit.a, pit.level - floor + 0.6);
      const t = performance.now() / 1000;
      for (let i = 0; i < 4; i++) {
        const bx = pit.a + ((i * 1.7 + t * 0.6) % (pit.b - pit.a));
        circle(ctx, bx, pit.level - 0.1 + ((t * 0.8 + i) % 1) * 0.25, 0.08 + 0.05 * Math.sin(t * 3 + i), '#ffe082');
      }
    }
    // pintakerros
    ctx.lineJoin = 'round';
    surface(); ctx.strokeStyle = C.topDark; ctx.lineWidth = 0.8; ctx.stroke();
    ctx.strokeStyle = C.top; ctx.lineWidth = 0.42; ctx.stroke();
    for (const p of this.bridges) this.ropeBridge(T, p, C);
    if (stage.weak) for (let x = Math.floor(x0 / 0.5) * 0.5; x < x1; x += 0.5) { // heikko jää
      const w = T.weakAt(x + 0.25);
      if (!w) continue;
      line(ctx, [[x, T.height(x) - 0.12], [x + 0.5, T.height(x + 0.5) - 0.12]], '#3f86ad', 0.5);
      if (hash32(Math.round(x * 2), T.seed + 43) < 0.5) line(ctx, [[x, T.height(x)], [x + 0.2, T.height(x) - 0.3], [x + 0.45, T.height(x + 0.45) - 0.05]], '#ffffff', 0.05);
      if (x <= w.a + 0.01 && x + 0.5 > w.a) { const q = w.a - 3, y = T.height(q); rect(ctx, q - 0.05, y, 0.1, 1.4, '#6d4c41'); poly(ctx, [[q - 0.65, y + 1.3], [q + 0.65, y + 1.3], [q, y + 2.4]], '#ffeb3b', '#d32f2f', 0.12); rect(ctx, q - 0.05, y + 1.6, 0.1, 0.42, '#111'); rect(ctx, q - 0.05, y + 1.42, 0.1, 0.1, '#111'); }
    }
    if (stage.road) {
      surface(-0.14); ctx.save(); ctx.setLineDash([1.6, 1.4]);
      ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 0.07; ctx.stroke(); ctx.restore();
    }
    // katto
    if (T.hasCeil) {
      const top = this.cam.y + this.H / this.cam.s;
      ctx.beginPath();
      ctx.moveTo(T.x0 + i0 * dx, top + 50);
      for (let i = i0; i <= i1; i++) ctx.lineTo(T.x0 + i * dx, T.ci(i));
      ctx.lineTo(T.x0 + i1 * dx, top + 50);
      ctx.closePath();
      ctx.fillStyle = C.ceil; ctx.fill();
      ctx.beginPath();
      for (let i = i0; i <= i1; i++) { const x = T.x0 + i * dx; if (i === i0) ctx.moveTo(x, T.ci(i)); else ctx.lineTo(x, T.ci(i)); }
      ctx.strokeStyle = shade(C.ceil, -0.4); ctx.lineWidth = 0.35; ctx.stroke();
      for (let k = Math.floor(x0 / 2.3); k <= x1 / 2.3; k++) {
        const r = hash32(k, T.seed + 61);
        if (r < 0.5) continue;
        const x = k * 2.3 + r, cy = T.ceil(x) + 0.1, h = 0.4 + r * 0.9;
        poly(ctx, [[x - 0.25, cy], [x + 0.25, cy], [x + 0.03, cy - h]], shade(C.ceil, 0.12));
      }
    }
  }

  // Esteet: kivet, jää, rungot, kannot, kraatterit (+ meteoriitit), suonsilmät ja sillat
  obstacles(T, stage, x0, x1, world) {
    if (!stage.obst) return;
    const ctx = this.ctx, C = stage.colors, now = performance.now() / 1000;
    for (const o of T.obstsIn(x0 - 6, x1 + 6)) {
      const L = o.c - o.w / 2, R = o.c + o.w / 2;
      const gy = x => T.raw0(x); // maanpinta ilman estettä
      switch (o.type) {
        case 'rock': case 'ice': {
          const pts = [], n = 9;
          for (let i = 0; i <= n; i++) {
            const t = i / n, x = L - 0.08 + (o.w + 0.16) * t;
            const j = (hash32(i, (o.v * 1e6) | 0) - 0.5) * 0.12 * o.h * (o.type === 'ice' ? 2 : 1);
            pts.push([x, T.height(x) + 0.06 + (i && i < n ? j : -0.05)]);
          }
          const base = o.type === 'ice' ? '#a9dcf2' : (C.rock || shade(C.stone, 0.08));
          pts.push([R + 0.08, gy(R) - 0.2], [L - 0.08, gy(L) - 0.2]);
          poly(ctx, pts, base, shade(base, -0.45), 0.07);
          // valo ja varjo
          poly(ctx, pts.slice(1, 5).concat([[o.c - o.w * 0.1, gy(o.c) + o.h * 0.35]]), shade(base, 0.25));
          if (o.type === 'ice') line(ctx, [[o.c - o.w * 0.2, gy(o.c) + o.h * 0.2], [o.c + o.w * 0.05, gy(o.c) + o.h * 0.75]], 'rgba(255,255,255,0.8)', 0.06);
          else circle(ctx, o.c + o.w * 0.18, gy(o.c) + o.h * 0.45, o.h * 0.08, shade(base, -0.25));
          break;
        }
        case 'log': {
          const r = o.w / 2, cy = gy(o.c) + o.h - r + 0.02;
          circle(ctx, o.c, cy, r, '#8d5a32', '#3e2410', 0.07);
          circle(ctx, o.c, cy, r * 0.68, '#c89a64');
          ctx.strokeStyle = '#8d6038'; ctx.lineWidth = 0.035;
          for (const k of [0.5, 0.3]) { ctx.beginPath(); ctx.arc(o.c, cy, r * k, 0, 7); ctx.stroke(); }
          if (o.v > 0.5) { line(ctx, [[o.c + r * 0.6, cy + r * 0.6], [o.c + r * 1.1, cy + r * 1.3]], '#6d4528', 0.07); circle(ctx, o.c + r * 1.15, cy + r * 1.4, 0.16, '#3f8a34'); }
          break;
        }
        case 'vent': {
          const y0 = Math.min(gy(L), gy(R)) - 0.1, top = T.height(o.c);
          rect(ctx, L + 0.1, y0, o.w - 0.2, top - y0, '#8f99ad', '#4a5064', 0.05); for (let i = 0; i < 3; i++) line(ctx, [[L + 0.25, y0 + 0.2 + i * 0.13], [R - 0.25, y0 + 0.2 + i * 0.13]], '#3a4154', 0.05); rect(ctx, L + 0.1, top - 0.1, o.w - 0.2, 0.1, '#ffb300');
          break;
        }
        case 'jelly': {
          const c = ['#ff4f8b', '#7ed957', '#ffb52e', '#38b6ff', '#a66bff'][Math.floor(o.v * 5)], pts = [[L, gy(L) - 0.3]], wob = Math.sin(now * 5 + o.c) * 0.04;
          for (let i = 0; i <= 12; i++) { const x = L + (o.w * i) / 12; pts.push([x, T.height(x) + 0.05 + wob * Math.sin((i / 12) * Math.PI)]); }
          pts.push([R, gy(R) - 0.3]); ctx.globalAlpha = 0.88; poly(ctx, pts, c, shade(c, -0.3), 0.08); ctx.globalAlpha = 1;
          line(ctx, [[o.c - o.w * 0.26, T.height(o.c - o.w * 0.26) - 0.12], [o.c - o.w * 0.08, T.height(o.c - o.w * 0.08) - 0.12]], 'rgba(255,255,255,0.75)', 0.1);
          break;
        }
        case 'stump': {
          const w = o.w * 0.78, y0 = gy(o.c) - 0.1, top = T.height(o.c);
          poly(ctx, [[o.c - w / 2 - 0.15, y0], [o.c - w / 2, top - 0.05], [o.c + w / 2, top - 0.05], [o.c + w / 2 + 0.15, y0]], '#7a4e2a', '#3a2412', 0.06);
          ctx.beginPath(); ctx.ellipse(o.c, top - 0.04, w / 2, 0.1, 0, 0, 7); ctx.fillStyle = '#d2a56e'; ctx.fill();
          ctx.strokeStyle = '#3a2412'; ctx.lineWidth = 0.04; ctx.stroke();
          if (o.v > 0.4) { line(ctx, [[o.c + w * 0.2, top], [o.c + w * 0.35, top + 0.55]], '#5d4037', 0.06); circle(ctx, o.c + w * 0.37, top + 0.62, 0.2, '#43a047'); }
          break;
        }
        case 'crater': {
          const hit = world.craterHits?.get(o.c);
          if (o.meteor && hit != null) {
            const age = (world.time || 0) - hit, glow = Math.max(0, 1 - age / 6);
            const fy = T.height(o.c);
            circle(ctx, o.c, fy + 0.45, 0.6, '#3b2d2a', '#1a1210', 0.06);
            circle(ctx, o.c - 0.15, fy + 0.6, 0.18, '#5a4640');
            if (glow > 0) { circle(ctx, o.c, fy + 0.45, 0.45, `rgba(255,120,30,${0.7 * glow})`); if (Math.random() < glow * 0.5) this.emit(o.c + (Math.random() - 0.5), fy + 0.9, (Math.random() - 0.5) * 0.4, 0.8, '#777', 0.18, 1.2); }
          }
          break;
        }
        case 'bog': {
          const lv = Math.min(gy(o.a), gy(o.b)) - 0.1;
          if (!o.bridge) {
          ctx.beginPath(); ctx.moveTo(o.a - 0.3, lv);
          for (let x = o.a - 0.3; x <= o.b + 0.3; x += 0.25) ctx.lineTo(x, Math.min(lv, T.height(x) + 0.02));
          ctx.lineTo(o.b + 0.3, lv); ctx.closePath();
          ctx.fillStyle = 'rgba(52,62,30,0.92)'; ctx.fill();
          for (let i = 0; i < 3; i++) { const bx = o.a + 0.8 + ((i * 2.1 + now * 0.35) % Math.max(1, o.w - 1.6)); line(ctx, [[bx, lv - 0.02], [bx + 0.5, lv - 0.02]], 'rgba(170,190,120,0.5)', 0.04); }
          for (const ex of [o.a - 0.2, o.b + 0.2]) for (let i = 0; i < 3; i++) { const xx = ex + (i - 1) * 0.18, hh = 0.7 + hash32(i, (ex * 10) | 0) * 0.6; line(ctx, [[xx, lv - 0.1], [xx + 0.05, lv + hh]], '#6b7a3a', 0.05); }
          }
          if (o.bridge) { // pitkospuut: lankut suon pinnassa
            const xa = o.a - 0.6, xb = o.b + 0.6, pts = [];
            for (let x = xa; x <= xb + 0.01; x += 0.25) pts.push([x, T.height(x) - 0.12]);
            for (let x = xb; x >= xa - 0.01; x -= 0.25) pts.push([x, T.height(x) - 0.75]);
            poly(ctx, pts, 'rgba(52,62,30,0.95)');
            for (let i = 0; i < 4; i++) { const bx = xa + 0.6 + ((i * 1.9 + now * 0.3) % Math.max(1, o.w)); line(ctx, [[bx, T.height(bx) - 0.2], [bx + 0.45, T.height(bx) - 0.2]], 'rgba(170,190,120,0.5)', 0.04); }
            ctx.beginPath(); ctx.moveTo(xa, T.height(xa) - 0.06); ctx.lineTo(xb, T.height(xb) - 0.06);
            ctx.strokeStyle = '#3a2412'; ctx.lineWidth = 0.26; ctx.stroke();
            ctx.strokeStyle = '#b07d48'; ctx.lineWidth = 0.17; ctx.stroke();
            for (let x = xa + 0.9; x < xb - 0.5; x += 1.9) line(ctx, [[x, T.height(x) - 0.2], [x + 0.06, T.height(x) - 0.75]], '#5b3d27', 0.1);
            for (const ex of [xa, xb]) for (let i = 0; i < 3; i++) { const xx = ex + (i - 1) * 0.2; line(ctx, [[xx, T.height(xx) - 0.2], [xx + 0.06, T.height(xx) + 0.6 + i * 0.25]], '#6b7a3a', 0.05); }
          }
          break;
        }
      }
    }
    // putoavat meteoriitit
    for (const m of world.meteors || []) {
      const t = Math.min(1, m.t / m.T), x = m.sx + (m.tx - m.sx) * t, y = m.sy + (m.ty - m.sy) * t;
      const dx = m.tx - m.sx, dy = m.ty - m.sy, l = Math.hypot(dx, dy);
      const g = ctx.createLinearGradient(x, y, x - dx / l * 6, y - dy / l * 6);
      g.addColorStop(0, 'rgba(255,200,80,0.9)'); g.addColorStop(1, 'rgba(255,80,20,0)');
      ctx.strokeStyle = g; ctx.lineWidth = 0.9; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - dx / l * 6, y - dy / l * 6); ctx.stroke();
      circle(ctx, x, y, 0.55, '#4a3530', '#ff9a40', 0.12);
    }
  }

  // Yö/kaivos: pimeys ja valot (ajovalot, lyhdyt)
  night(world, level) {
    const { W, H, cam } = this;
    if (!this.dk) this.dk = document.createElement('canvas');
    const q = 0.5, dk = this.dk;
    if (dk.width !== Math.round(W * q) || dk.height !== Math.round(H * q)) { dk.width = Math.round(W * q); dk.height = Math.round(H * q); }
    const d = dk.getContext('2d');
    d.setTransform(1, 0, 0, 1, 0, 0);
    d.globalCompositeOperation = 'source-over';
    d.clearRect(0, 0, dk.width, dk.height);
    d.fillStyle = `rgba(2,4,14,${level})`;
    d.fillRect(0, 0, dk.width, dk.height);
    d.globalCompositeOperation = 'destination-out';
    const S = cam.s * q;
    const sp = (x, y) => [(W / 2 + (x - cam.x) * cam.s) * q, (H / 2 - (y - cam.y) * cam.s) * q];
    const glow = (x, y, r, a = 1) => {
      const [sx, sy] = sp(x, y);
      const g = d.createRadialGradient(sx, sy, 0, sx, sy, r * S);
      g.addColorStop(0, `rgba(0,0,0,${a})`); g.addColorStop(1, 'rgba(0,0,0,0)');
      d.fillStyle = g; d.beginPath(); d.arc(sx, sy, r * S, 0, Math.PI * 2); d.fill();
    };
    const headlight = (vid, st, strength) => {
      const def = VEHICLES[vid];
      if (!def) return;
      let fx = -Infinity; for (const [x] of def.hull) fx = Math.max(fx, x);
      const c = Math.cos(st.a), s = Math.sin(st.a);
      const ox = st.x + fx * c - 0.1 * s, oy = st.y + fx * s + 0.1 * c;
      glow(st.x, st.y + 0.5, 3.2 * strength, 0.95);
      const L = 16 * strength, spread = 0.38;
      const [sx, sy] = sp(ox, oy);
      const g = d.createRadialGradient(sx, sy, 0, sx, sy, L * S);
      g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.7, 'rgba(0,0,0,0.6)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      d.fillStyle = g; d.beginPath(); d.moveTo(sx, sy);
      const p1 = sp(ox + L * Math.cos(st.a + spread), oy + L * Math.sin(st.a + spread));
      const p2 = sp(ox + L * Math.cos(st.a - spread - 0.12), oy + L * Math.sin(st.a - spread - 0.12));
      d.lineTo(p1[0], p1[1]); d.lineTo(p2[0], p2[1]); d.closePath(); d.fill();
    };
    if (world.me) headlight(world.me.vid, world.me.state, 1);
    for (const g of world.ghosts) if (g.state) headlight(g.vid, g.state, 0.7);
    for (const [x, y, r] of this.lights) glow(x, y, r, 0.9);
    if (world.P) for (const c of world.P.fuel) if (!c.taken && Math.abs(c.x - cam.x) < 40) glow(c.x, c.y, 1.4, 0.8);
    this.screenTf();
    this.ctx.drawImage(dk, 0, 0, W, H);
  }

  signs(T, x0, x1, labels) {
    const ctx = this.ctx;
    for (let d = Math.max(100, Math.ceil(x0 / 100) * 100); d <= x1; d += 100) {
      const y = T.height(d);
      rect(ctx, d - 0.06, y - 0.3, 0.12, 2.3, '#795548');
      rect(ctx, d - 0.8, y + 1.5, 1.6, 0.75, '#fafafa', '#795548', 0.06);
      labels.push([d, y + 1.87, `${d} m`, '#333', 0.42]);
    }
  }

  finish(T, L) {
    const ctx = this.ctx, y = T.height(L);
    rect(ctx, L - 0.1, y - 0.2, 0.2, 6.5, '#eee', '#555', 0.04);
    for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) rect(ctx, L + 0.1 + i * 0.4, y + 4.9 + j * 0.4, 0.4, 0.4, (i + j) % 2 ? '#111' : '#fff');
  }

  trackItems(it, x0, x1, time) {
    const ctx = this.ctx;
    for (const o of it.oils) if (o.x > x0 - 2 && o.x < x1 + 2) { ctx.beginPath(); ctx.ellipse(o.x, o.y + 0.05, 1.3, 0.16, 0, 0, 7); ctx.fillStyle = '#101014'; ctx.fill(); ctx.beginPath(); ctx.ellipse(o.x - 0.2, o.y + 0.08, 0.6, 0.06, 0, 0, 7); ctx.fillStyle = '#5b4a8a'; ctx.fill(); }
    for (const b of it.boxes) if (!b.taken && b.x > x0 - 1 && b.x < x1 + 1) {
      ctx.save(); ctx.translate(b.x, b.y + Math.sin(time * 2.5 + b.x) * 0.1); ctx.rotate(Math.sin(time * 2 + b.x) * 0.15);
      rect(ctx, -0.5, -0.5, 1, 1, '#7e57c2', '#ffca28', 0.12);
      ctx.scale(1, -1); ctx.fillStyle = '#ffeb3b'; ctx.font = 'bold 0.8px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('?', 0, 0.04);
      ctx.restore();
    }
    for (const b of it.balls) circle(ctx, b.x, b.y, 0.42, '#ffffff', '#b3e5fc', 0.08);
  }
  shield(g, time) { if (g.state.fl & 1) circle(this.ctx, g.state.x, g.state.y + 0.25, (VEHICLES[g.vid]?.w || 3) * 0.5 + 0.75, `rgba(143,227,255,${0.22 + 0.07 * Math.sin(time * 7)})`, '#8fe3ff', 0.06); }
  pickups(P, x0, x1, time) {
    const ctx = this.ctx;
    for (const f of P.fuel) {
      if (f.taken || f.x < x0 - 2 || f.x > x1 + 2) continue;
      const bob = Math.sin(time * 3 + f.x) * 0.08;
      ctx.save(); ctx.translate(f.x, f.y + bob);
      poly(ctx, [[-0.32, -0.4], [0.32, -0.4], [0.32, 0.3], [0.15, 0.45], [-0.32, 0.45]], '#e53935', '#8e0000', 0.05);
      rect(ctx, -0.2, 0.45, 0.22, 0.12, '#8e0000');
      ctx.beginPath(); ctx.moveTo(0, 0.22); ctx.quadraticCurveTo(0.17, -0.05, 0, -0.18); ctx.quadraticCurveTo(-0.17, -0.05, 0, 0.22);
      ctx.fillStyle = '#ffd54f'; ctx.fill();
      ctx.restore();
    }
    const cols = { 5: ['#ffd54f', '#c49000'], 10: ['#ffb74d', '#bf6c00'], 20: ['#4dd0e1', '#00838f'], 40: ['#f06292', '#ad1457'] };
    for (const c of P.coins) {
      if (c.taken || c.x < x0 - 1 || c.x > x1 + 1) continue;
      const sx = Math.max(0.2, Math.abs(Math.cos(time * 2.5 + c.x * 0.7)));
      const r = c.v >= 40 ? 0.42 : c.v >= 20 ? 0.39 : c.v >= 10 ? 0.36 : 0.33;
      const [a, b] = cols[c.v];
      ctx.save(); ctx.translate(c.x, c.y); ctx.scale(sx, 1);
      circle(ctx, 0, 0, r, a, b, 0.07);
      circle(ctx, 0, 0, r * 0.55, null, b, 0.04);
      ctx.restore();
    }
  }

  drawParticles(dt) {
    const ctx = this.ctx;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) { this.particles.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy -= 2 * dt;
      ctx.globalAlpha = Math.max(0, p.life / p.max) * 0.8;
      circle(ctx, p.x, p.y, p.size * (1.6 - p.life / p.max), p.col);
    }
    ctx.globalAlpha = 1;
  }

  labels(list) {
    const ctx = this.ctx;
    this.screenTf();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const [x, y, text, col, size, outline] of list) {
      const [sx, sy] = this.toScreen(x, y);
      ctx.font = `bold ${Math.max(10, size * this.cam.s)}px system-ui, sans-serif`;
      if (outline) { ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.strokeText(text, sx, sy); }
      ctx.fillStyle = col; ctx.fillText(text, sx, sy);
    }
  }

  // world = { T, P, stage, mode, raceLen, me: {vid,col,state}|null, ghosts: [{vid,col,name,state}], time }
  draw(world, dt) {
    const { ctx, W, H, cam } = this;
    const { T, P, stage } = world;
    this.background(stage, world.time);
    this.worldTf();
    const x0 = cam.x - W / 2 / cam.s - 2, x1 = cam.x + W / 2 / cam.s + 2;
    const labels = [];
    this.lights = []; this.bridges = [];
    this.deco(T, stage, x0, x1);
    this.terrain(T, stage, x0, x1);
    this.obstacles(T, stage, x0, x1, world);
    if (world.haz) drawHazards(ctx, world.haz, false, world.time);
    this.signs(T, x0, x1, labels);
    if (world.mode === 'race' && world.raceLen < x1 + 10) this.finish(T, world.raceLen);
    if (P) this.pickups(P, x0, x1, world.time);
    if (world.items) this.trackItems(world.items, x0, x1, world.time);
    for (const g of world.ghosts) {
      if (!g.state) continue;
      drawVehicle(ctx, g.vid, g.col, g.state, 0.55, g.look); this.shield(g, world.time);
      labels.push([g.state.x, g.state.y + 2.2, g.name, g.tag || '#fff', 0.42, true]);
    }
    if (world.me) { drawVehicle(ctx, world.me.vid, world.me.col, world.me.state, 1, world.me.look); this.shield(world.me, world.time); }
    if (world.haz) drawHazards(ctx, world.haz, true, world.time);
    this.drawParticles(dt);
    for (const q of world.holes || []) { const y = T.height(q.x); ctx.beginPath(); ctx.ellipse(q.x, y - 0.1, 2.3, 0.5, 0, 0, 7); ctx.fillStyle = '#0f3f5e'; ctx.fill(); ctx.strokeStyle = '#f4fbff'; ctx.lineWidth = 0.12; ctx.stroke(); }
    if (stage.night) this.night(world, stage.night);
    const wx = T.weatherAt((world.me?.state || cam).x);
    if (wx) { this.screenTf(); weather2(ctx, W, H, wx, world.time, cam.x, cam.s); }
    if (world.flash > 0) { this.screenTf(); ctx.fillStyle = `rgba(235,242,255,${world.flash * 0.45})`; ctx.fillRect(0, 0, W, H); }
    this.labels(labels);
  }
}
