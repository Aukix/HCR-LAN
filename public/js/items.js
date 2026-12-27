// Esinelaatikoiden paikat radalla: samat kaikilla (siemenestä). Jokainen pelaaja poimii omansa.
import { hash32 } from './world.js';

export class Boxes {
  constructor(T) { this.T = T; this.list = []; this.next = 85; this.n = 0; }
  gen(upTo) {
    const T = this.T;
    while (this.next < upTo) {
      const r = q => hash32(this.n * 9 + q, T.seed + 5119);
      let x = this.next + r(1) * 40;
      // ei hyppyrin, kuopan eikä esteen päälle
      for (let i = 0; i < 30 && (T.pitAt(x) || T.pitAt(x + 6) || T.pitAt(x - 4) || T.rampAt(x) || T.rampAt(x - 5) || (T.is3d ? T.obstsIn(x, x).some(o => Math.abs(o.c - x) < o.w / 2 + 2) : T.obstAt(x))); i++) x += 3;
      const lanes = T.is3d ? (r(2) < 0.5 ? [-3.2, 0, 3.2] : [-1.8, 1.8]) : [0];
      for (const z of lanes) this.list.push({ x, z, y: (T.is3d ? T.heightAt(x, z) : T.height(x)) + 1.15, taken: false });
      this.n++;
      this.next = x + 95 + r(3) * 45;
    }
  }
}
