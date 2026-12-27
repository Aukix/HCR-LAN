// Sään piirto: sade, lumi, hiekka ja strösselit. Fysiikka (pito) on world.js:ssä, paikat Terrain.weatherAt():ssa.
import { WEATHER } from '../shared/data.js';
import { hash32 } from './world.js';

const frac = v => v - Math.floor(v), mod = (v, m) => ((v % m) + m) % m;
const CANDY = [[1, 0.35, 0.6], [1, 0.85, 0.2], [0.35, 0.8, 1], [0.55, 0.9, 0.4], [0.75, 0.5, 1]];
// col, al = väri ja peittävyys; fall/wind = nopeus alas / myötätuuleen (m/s); len, w = pisaran pituus ja paksuus (m)
const DROP = {
  rain: { col: [0.78, 0.86, 0.95], al: 0.6, fall: 17, wind: -2, len: 0.45, w: 0.014, n: 160 },
  storm: { col: [0.78, 0.86, 0.95], al: 0.65, fall: 19, wind: -6, len: 0.55, w: 0.016, n: 180 },
  snow: { col: [1, 1, 1], al: 0.9, fall: 3.2, wind: -5, len: 0.06, w: 0.055, n: 170 },
  sand: { col: [0.93, 0.78, 0.5], al: 0.55, fall: 0.6, wind: -17, len: 0.3, w: 0.018, n: 120 },
  candy: { col: null, al: 0.95, fall: 2.4, wind: -0.6, len: 0.1, w: 0.032, n: 90 },
};
// Pisarat kameran ympärille hiukkaspuskuriin v (54 lukua / pisara). Ne pysyvät maailmassa paikallaan, vaikka kamera liikkuu.
const BX = 26, BY = 13;
export function drops3(v, start, max, w, time, eye, f, share) {
  const D = DROP[w.type];
  if (!D) return start;
  const N = Math.min(Math.round(D.n * w.k * share), max - start);
  // tuuli puhaltaa vastaan kameran katselusuuntaan nähden
  const fl = Math.hypot(f[0], f[2]) || 1, wx = (f[0] / fl) * D.wind, wz = (f[2] / fl) * D.wind, sp = Math.hypot(wx, D.fall, wz);
  const d = [wx / sp, -D.fall / sp, wz / sp];
  let n = start;
  for (let i = 0; i < N; i++) {
    const s = 0.8 + 0.4 * hash32(i, 74), sway = w.type === 'snow' ? Math.sin(time * 1.7 + i) * 0.4 : 0;
    const x = mod(hash32(i, 71) * BX + wx * s * time + sway - eye[0] + f[0] * -BX * 0.36, BX) - BX / 2 + f[0] * BX * 0.36;
    const y = mod(hash32(i, 72) * BY - D.fall * s * time - eye[1], BY) - BY * 0.42;
    const z = mod(hash32(i, 73) * BX + wz * s * time - eye[2] + f[2] * -BX * 0.36, BX) - BX / 2 + f[2] * BX * 0.36;
    const dist = x * f[0] + y * f[1] + z * f[2];
    if (dist < 0.8) continue;
    // leveys kohti kameraa: poikittain sekä liikesuuntaan että katseeseen
    let px = d[1] * z - d[2] * y, py = d[2] * x - d[0] * z, pz = d[0] * y - d[1] * x;
    const pl = Math.hypot(px, py, pz) || 1, W = D.w * (0.7 + dist * 0.05); px = (px / pl) * W; py = (py / pl) * W; pz = (pz / pl) * W;
    const c = D.col || CANDY[i % 5], al = D.al * Math.min(1, (dist - 0.8) / 1.5) * Math.min(1, w.k * 1.6), L = D.len * 0.5;
    let o = n++ * 54;
    for (let k = 0; k < 6; k++) {
      const a = k === 0 || k === 3 || k === 5 ? -1 : 1, b = k < 2 || k === 3 ? -1 : 1;
      v[o] = x + px * a + d[0] * L * b; v[o + 1] = y + py * a + d[1] * L * b; v[o + 2] = z + pz * a + d[2] * L * b;
      v[o + 3] = c[0]; v[o + 4] = c[1]; v[o + 5] = c[2]; v[o + 6] = al; v[o + 7] = a; v[o + 8] = b; o += 9;
    }
  }
  return n;
}
// Sama sivukuvassa: utu koko ruudun päälle ja pisarat ruudun koordinaateissa
export function weather2(ctx, W, H, w, time, camX, scale) {
  const D = DROP[w.type], I = WEATHER[w.type], u = Math.min(W, H) / 400;
  if (I.haze) {
    const g = ctx.createLinearGradient(0, 0, W, 0); // edessä näkyy huonommin kuin takana
    g.addColorStop(0, I.col + '30'); g.addColorStop(0.5, I.col + '40'); g.addColorStop(1, I.col + 'f0');
    ctx.globalAlpha = I.haze * w.k * 0.85; ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  if (I.dark) { ctx.globalAlpha = I.dark * w.k * 0.7; ctx.fillStyle = '#0c1622'; ctx.fillRect(0, 0, W, H); }
  if (D) {
    const vx = D.wind * 22 * u, vy = D.fall * 26 * u, l = Math.hypot(vx, vy), L = Math.max(2, D.len * 34) * u;
    ctx.globalAlpha = D.al * w.k; ctx.lineCap = 'round'; ctx.lineWidth = Math.max(1, D.w * 60 * u);
    const cols = D.col ? [D.col] : CANDY;
    cols.forEach((c, q) => {
      ctx.strokeStyle = `rgb(${c.map(v => Math.round(v * 255)).join()})`;
      ctx.beginPath();
      for (let i = q; i < D.n * w.k; i += cols.length) {
        const s = 0.7 + 0.6 * hash32(i, 74), x = frac(hash32(i, 71) + (vx * s * time - camX * scale * s * 0.8) / (W + 60)) * (W + 60) - 30, y = frac(hash32(i, 72) + (vy * s * time) / (H + 60)) * (H + 60) - 30;
        ctx.moveTo(x, y); ctx.lineTo(x + (vx / l) * L, y + (vy / l) * L);
      }
      ctx.stroke();
    });
  }
  ctx.globalAlpha = 1;
}
