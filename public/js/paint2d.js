// Tuunattu auto sivukuvassa ja autotallissa: maalin ja kuvion piirto korin rajojen sisään sekä hatut.
import { patternCols } from '../shared/tune.js';

// Kutsutaan, kun piirtoalue on jo rajattu koriin. b = { x0, y0, x1, y1, w, h }
export function paintBody(ctx, b, col, fx, pattern) {
  const grad = (stops, x0 = b.x0, y0 = b.y0, x1 = b.x0 + b.w, y1 = b.y0) => { const g = ctx.createLinearGradient(x0, y0, x1, y1); stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c)); ctx.fillStyle = g; ctx.fillRect(b.x0 - 1, b.y0 - 1, b.w + 2, b.h + 2); };
  if (fx === 'rainbow') { ctx.globalAlpha *= 0.85; grad(['#ff4d4d', '#ffb13d', '#fff04d', '#4dff7c', '#4dc3ff', '#8c5bff', '#ff4dd8']); ctx.globalAlpha /= 0.85; }
  if (fx === 'metal') grad(['rgba(0,0,0,0.35)', 'rgba(255,255,255,0.75)', 'rgba(0,0,0,0.12)', 'rgba(255,255,255,0.6)', 'rgba(0,0,0,0.25)', 'rgba(255,255,255,0.85)'], b.x0, b.y0, b.x0, b.y0 + b.h);
  if (fx === 'lava') { grad(['#3a0d08', '#ff7a00', '#d8360a', '#ffe14d', '#7a1606', '#ff9800'], b.x0, b.y0, b.x0 + b.w, b.y0 + b.h); }
  if (fx === 'galaxy') { grad(['#120a33', '#5a2bb0', '#e04bc5', '#241056', '#4a35c9'], b.x0, b.y0, b.x0 + b.w, b.y0 + b.h * 1.5); ctx.fillStyle = '#fff'; for (let i = 0; i < 26; i++) ctx.fillRect(b.x0 + ((i * 0.618) % 1) * b.w, b.y0 + ((i * 0.377) % 1) * b.h, 0.03, 0.03); }
  if (!pattern || pattern === 'none') return;
  const [c1, c2] = patternCols(pattern, col), ym = b.y0 + b.h / 2, x1 = b.x0 + b.w;
  ctx.fillStyle = c1;
  switch (pattern) {
    case 'raidat': ctx.fillRect(b.x0, ym - 0.12, b.w, 0.09); ctx.fillRect(b.x0, ym + 0.03, b.w, 0.09); break;
    case 'pilkut': for (let r = 0, y = b.y0 + 0.08; y < b.y0 + b.h + 0.2; y += 0.27, r++) for (let x = b.x0 + (r & 1) * 0.2; x < x1 + 0.2; x += 0.4) { ctx.beginPath(); ctx.arc(x, y, 0.1, 0, 7); ctx.fill(); } break;
    case 'shakki': for (let r = 0, y = b.y0; y < b.y0 + b.h; y += 0.2, r++) for (let x = b.x0 + (r & 1) * 0.2; x < x1; x += 0.4) ctx.fillRect(x, y, 0.2, 0.2); break;
    case 'salama': ctx.beginPath(); for (let i = 0, x = b.x0; x <= x1 + 0.4; x += 0.32, i++) ctx.lineTo(x, ym + (i & 1 ? 0.13 : -0.13)); ctx.strokeStyle = c1; ctx.lineWidth = 0.13; ctx.lineJoin = 'miter'; ctx.stroke(); break;
    case 'seepra': for (let x = b.x0 - 0.3; x < x1; x += 0.34) { ctx.beginPath(); ctx.moveTo(x, b.y0); ctx.quadraticCurveTo(x + 0.3, ym, x + 0.1, b.y0 + b.h); ctx.lineTo(x + 0.24, b.y0 + b.h); ctx.quadraticCurveTo(x + 0.42, ym, x + 0.16, b.y0); ctx.fill(); } break;
    case 'maasto': for (let i = 0; i < b.w * 9; i++) { ctx.fillStyle = i % 3 ? c1 : c2; ctx.beginPath(); ctx.ellipse(b.x0 + ((i * 0.618) % 1) * b.w, b.y0 + ((i * 0.383 + 0.1) % 1) * b.h, 0.2, 0.09, i * 1.3, 0, 7); ctx.fill(); } break;
    case 'liekit': for (const [c, q] of [[c1, 0.62], [c2, 0.36]]) { ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(x1, b.y0 - 0.1); const n = 4; for (let i = 0; i < n; i++) { const y = b.y0 + (b.h * i) / n, d = b.h / n; ctx.lineTo(x1 - b.w * q * (i & 1 ? 0.75 : 1), y + d * 0.55); ctx.lineTo(x1 - b.w * q * 0.42, y + d); } ctx.lineTo(x1, b.y0 + b.h + 0.1); ctx.fill(); } break;
  }
}
export function drawHat(ctx, id, q) {
  if (!q || id === 'none') return;
  const P = (c, ...p) => { ctx.beginPath(); p.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.fillStyle = c; ctx.fill(); ctx.stroke(); }, C = (c, x, y, r, ry = r) => { ctx.beginPath(); ctx.ellipse(x, y, r, ry, 0, 0, 7); ctx.fillStyle = c; ctx.fill(); ctx.stroke(); }, D = (c, r) => { ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI); ctx.closePath(); ctx.fillStyle = c; ctx.fill(); ctx.stroke(); };
  ctx.save(); ctx.translate(q.x, q.y); ctx.scale(q.s, q.s); ctx.strokeStyle = '#1c1c1c'; ctx.lineWidth = 0.022; ctx.lineJoin = 'round';
  switch (id) {
    case 'tonttu': P('#d32f2f', [0.21, 0.06], [-0.21, 0.06], [-0.13, 0.32], [-0.33, 0.26], [-0.1, 0.47], [0.08, 0.36]); C('#fff', -0.33, 0.26, 0.07); P('#fff', [-0.24, 0], [0.24, 0], [0.24, 0.09], [-0.24, 0.09]); break;
    case 'party': P('#e040fb', [-0.17, 0], [0.17, 0], [0, 0.48]); ctx.fillStyle = '#ffeb3b'; ctx.fillRect(-0.12, 0.1, 0.24, 0.07); ctx.fillStyle = '#00bcd4'; ctx.fillRect(-0.07, 0.24, 0.14, 0.06); C('#fff', 0, 0.5, 0.06); break;
    case 'olki': C('#e3c26b', 0, 0.03, 0.42, 0.05); P('#edd188', [-0.2, 0.05], [0.2, 0.05], [0.16, 0.22], [-0.16, 0.22]); ctx.fillStyle = '#c62828'; ctx.fillRect(-0.19, 0.06, 0.38, 0.045); break;
    case 'silinteri': P('#23232a', [-0.19, 0.03], [0.19, 0.03], [0.21, 0.4], [-0.21, 0.4]); ctx.fillStyle = '#b71c1c'; ctx.fillRect(-0.19, 0.06, 0.38, 0.07); P('#1b1b1f', [-0.31, 0], [0.31, 0], [0.31, 0.045], [-0.31, 0.045]); break;
    case 'propelli': D('#1e88e5', 0.22); ctx.beginPath(); ctx.ellipse(0, 0, 0.09, 0.22, 0, 0, Math.PI); ctx.fillStyle = '#fdd835'; ctx.fill(); P('#e53935', [0.16, 0], [0.38, 0], [0.38, 0.04], [0.18, 0.05]); P('#eee', [-0.015, 0.2], [0.015, 0.2], [0.015, 0.33], [-0.015, 0.33]); C('#e53935', -0.13, 0.34, 0.13, 0.03); C('#e53935', 0.13, 0.34, 0.13, 0.03); C('#fdd835', 0, 0.34, 0.04); break;
    case 'pupu': for (const x of [-0.1, 0.09]) { C('#fff', x, 0.3, 0.075, 0.27); C('#f48fb1', x + 0.01, 0.3, 0.035, 0.19); } break;
    case 'viikinki': for (const s of [-1, 1]) P('#fff3d6', [s * 0.18, 0.04], [s * 0.36, 0.1], [s * 0.4, 0.36], [s * 0.28, 0.2], [s * 0.17, 0.14]); D('#9aa3ad', 0.24); P('#c9a227', [-0.25, -0.02], [0.25, -0.02], [0.25, 0.05], [-0.25, 0.05]); break;
    case 'kruunu': P('#ffc928', [-0.21, 0], [0.21, 0], [0.25, 0.3], [0.12, 0.16], [0, 0.33], [-0.12, 0.16], [-0.25, 0.3]); C('#e53935', 0, 0.09, 0.035); C('#29b6f6', -0.12, 0.08, 0.028); C('#43a047', 0.12, 0.08, 0.028); break;
  }
  ctx.restore();
}
