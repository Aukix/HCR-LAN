// Pieni WebGL-moottori 3D-tilalle: matriisit, varjostimet ja geometrian rakentaja. Ei ulkoisia kirjastoja.

// ---------- värit ----------
const cache = new Map();
export function rgb(c) {
  if (typeof c !== 'string') return c;
  let v = cache.get(c);
  if (!v) { const n = parseInt(c.slice(1), 16); cache.set(c, (v = [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255])); }
  return v;
}
export const tint = (c, a) => rgb(c).map(v => (a < 0 ? v * (1 + a) : v + (1 - v) * a)); // tummenna (−) / vaalenna (+)
export const mix = (a, b, t) => { a = rgb(a); b = rgb(b); return [0, 1, 2].map(i => a[i] + (b[i] - a[i]) * t); };

// ---------- matriisit (sarakkeittain, 4×4) ----------
// Tulokset tulevat kierrätettävästä renkaasta: ei roskienkeruuta kesken ajon. Talteen jäävä matriisi pitää kopioida.
const RING = Array.from({ length: 1024 }, () => new Float32Array(16));
let ri = 0;
const m4 = () => RING[(ri = (ri + 1) & 1023)];
function set(a, b, c, d, e, f, g, h, i, j, k, l, m, n, o, p) {
  const q = m4();
  q[0] = a; q[1] = b; q[2] = c; q[3] = d; q[4] = e; q[5] = f; q[6] = g; q[7] = h; q[8] = i; q[9] = j; q[10] = k; q[11] = l; q[12] = m; q[13] = n; q[14] = o; q[15] = p;
  return q;
}
export function mul(a, b) {
  const o = m4();
  for (let c = 0; c < 16; c += 4) {
    const x = b[c], y = b[c + 1], z = b[c + 2], w = b[c + 3];
    o[c] = a[0] * x + a[4] * y + a[8] * z + a[12] * w; o[c + 1] = a[1] * x + a[5] * y + a[9] * z + a[13] * w;
    o[c + 2] = a[2] * x + a[6] * y + a[10] * z + a[14] * w; o[c + 3] = a[3] * x + a[7] * y + a[11] * z + a[15] * w;
  }
  return o;
}
export const T4 = (x, y, z) => set(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1);
export const S4 = (x, y = x, z = x) => set(x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1);
// yaw: eteenpäin (x) kääntyy oikealle (z), pitch: keula ylös, roll: kallistus oikealle
export const yaw = h => { const c = Math.cos(h), s = Math.sin(h); return set(c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0, 0, 0, 0, 1); };
export const pitch = a => { const c = Math.cos(a), s = Math.sin(a); return set(c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1); };
export const roll = a => { const c = Math.cos(a), s = Math.sin(a); return set(1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1); };
export function chain(a, ...m) { for (const b of m) a = mul(a, b); return a; }
export function perspective(fovy, asp, n, f) {
  const t = 1 / Math.tan(fovy / 2);
  return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, (2 * f * n) / (n - f), 0]);
}

// ---------- geometria ----------
// Materiaalikoodit (normaalin w): 0 tavallinen, 1 hehkuva, 0.5 laava, -0.5 vesi
export const EMIT = 127, LAVA = 64, WATER = -64;
const TAU = Math.PI * 2;
export class Geo {
  constructor() { this.v = []; this.m = null; }
  // Siirto + kierto seuraaville muodoille
  at(x = 0, y = 0, z = 0, h = 0, s = 1, p = 0, r = 0) { this.m = chain(T4(x, y, z), yaw(h), pitch(p), roll(r), S4(s)).slice(); return this; }
  mat(m) { this.m = m; return this; }
  p(a) {
    const m = this.m;
    return m ? [m[0] * a[0] + m[4] * a[1] + m[8] * a[2] + m[12], m[1] * a[0] + m[5] * a[1] + m[9] * a[2] + m[13], m[2] * a[0] + m[6] * a[1] + m[10] * a[2] + m[14]] : a;
  }
  tri(a, b, c, col, mt = 0, al = 1) {
    a = this.p(a); b = this.p(b); c = this.p(c); col = rgb(col);
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-9) return;
    nx /= l; ny /= l; nz /= l;
    for (const q of [a, b, c]) this.v.push(q[0], q[1], q[2], nx, ny, nz, mt, col[0], col[1], col[2], al);
  }
  quad(a, b, c, d, col, mt = 0, al = 1) { this.tri(a, b, c, col, mt, al); this.tri(a, c, d, col, mt, al); }
  box(x0, x1, y0, y1, z0, z1, col, mt = 0) {
    const P = (i, j, k) => [i ? x1 : x0, j ? y1 : y0, k ? z1 : z0];
    this.quad(P(0, 0, 0), P(1, 0, 0), P(1, 1, 0), P(0, 1, 0), col, mt); this.quad(P(0, 0, 1), P(1, 0, 1), P(1, 1, 1), P(0, 1, 1), col, mt);
    this.quad(P(0, 0, 0), P(0, 1, 0), P(0, 1, 1), P(0, 0, 1), col, mt); this.quad(P(1, 0, 0), P(1, 1, 0), P(1, 1, 1), P(1, 0, 1), col, mt);
    this.quad(P(0, 0, 0), P(1, 0, 0), P(1, 0, 1), P(0, 0, 1), col, mt); this.quad(P(0, 1, 0), P(1, 1, 0), P(1, 1, 1), P(0, 1, 1), col, mt);
  }
  // Sivuprofiili (x, y[, puolileveys]) venytettynä sivusuunnassa. z = keskikohta.
  ext(pts, w, col, { z = 0, side = col, mt = 0 } = {}) {
    const n = pts.length, W = i => pts[i][2] ?? w;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, a = pts[i], b = pts[j];
      this.quad([a[0], a[1], z - W(i)], [b[0], b[1], z - W(j)], [b[0], b[1], z + W(j)], [a[0], a[1], z + W(i)], col, mt);
    }
    for (const [i, j, k] of triangulate(pts)) for (const s of [-1, 1])
      this.tri([pts[i][0], pts[i][1], z + s * W(i)], [pts[j][0], pts[j][1], z + s * W(j)], [pts[k][0], pts[k][1], z + s * W(k)], side, mt);
  }
  // Lieriö / kartio akselin suuntaan ('x' | 'y' | 'z'), alkaa pisteestä ja jatkuu pituuden len
  cyl(ax, x, y, z, r, len, col, seg = 10, r2 = r, { caps = true, capCol = col, mt = 0 } = {}) {
    const P = (a, rr, t) => { const c = Math.cos(a) * rr, s = Math.sin(a) * rr; return ax === 'x' ? [x + t, y + c, z + s] : ax === 'y' ? [x + c, y + t, z + s] : [x + c, y + s, z + t]; };
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * TAU, b = ((i + 1) / seg) * TAU;
      this.quad(P(a, r, 0), P(b, r, 0), P(b, r2, len), P(a, r2, len), col, mt);
      if (caps) { this.tri(P(0, 0, 0), P(a, r, 0), P(b, r, 0), capCol, mt); if (r2 > 1e-3) this.tri(P(0, 0, len), P(a, r2, len), P(b, r2, len), capCol, mt); }
    }
  }
  tube(pts, r, col, seg = 5) {
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1], d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1;
      d[0] /= l; d[1] /= l; d[2] /= l;
      const up = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
      let u = [d[1] * up[2] - d[2] * up[1], d[2] * up[0] - d[0] * up[2], d[0] * up[1] - d[1] * up[0]];
      const ul = Math.hypot(...u); u = u.map(q => q / ul);
      const w = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
      const P = (o, t) => { const c = Math.cos(t) * r, s = Math.sin(t) * r; return [o[0] + u[0] * c + w[0] * s, o[1] + u[1] * c + w[1] * s, o[2] + u[2] * c + w[2] * s]; };
      for (let k = 0; k < seg; k++) { const t0 = (k / seg) * TAU, t1 = ((k + 1) / seg) * TAU; this.quad(P(a, t0), P(a, t1), P(b, t1), P(b, t0), col); }
    }
  }
  // Pallo; jit = rosoisuus (kivet, lehvästö), sx/sy/sz = venytys
  sph(x, y, z, r, col, { seg = 8, sx = 1, sy = 1, sz = 1, jit = 0, seed = 0, mt = 0, half = false } = {}) {
    const rows = Math.max(3, seg >> 1), R = (i, j) => {
      const k = Math.sin((i * 12.9898 + (j % seg) * 78.233 + seed * 37.719)) * 43758.5453;
      return r * (1 + (i > 0 && i < rows ? (k - Math.floor(k) - 0.5) * jit : 0));
    };
    const P = (i, j) => { const f = (half ? 0.5 : 1) * Math.PI * (i / rows), t = (j / seg) * TAU + (i & 1 ? 0.3 : 0), q = R(i, j); return [x + Math.sin(f) * Math.cos(t) * q * sx, y + Math.cos(f) * q * sy, z + Math.sin(f) * Math.sin(t) * q * sz]; };
    for (let i = 0; i < rows; i++) for (let j = 0; j < seg; j++) { this.tri(P(i, j), P(i + 1, j), P(i + 1, j + 1), col, mt); this.tri(P(i, j), P(i + 1, j + 1), P(i, j + 1), col, mt); }
  }
  // Pikselikirjaimet taululle: keskipiste, korkeus ja katselusuunta −x (kuljettajaa kohti)
  text(str, x, y, z, h, col, mt = 0) {
    const px = h / 5, w = str.length * 4 * px - px;
    [...str].forEach((ch, n) => {
      const g = FONT[ch];
      if (g) g.forEach((row, j) => { for (let i = 0; i < 3; i++) if (row & (4 >> i)) {
        const z0 = z - w / 2 + (n * 4 + i) * px, y1 = y + h / 2 - j * px;
        this.quad([x, y1, z0], [x, y1, z0 + px], [x, y1 - px, z0 + px], [x, y1 - px, z0], col, mt);
      } });
    });
  }
  get empty() { return !this.v.length; }
}
const FONT = {
  0: [7, 5, 5, 5, 7], 1: [2, 6, 2, 2, 7], 2: [7, 1, 7, 4, 7], 3: [7, 1, 7, 1, 7], 4: [5, 5, 7, 1, 1], 5: [7, 4, 7, 1, 7], 6: [7, 4, 7, 5, 7], 7: [7, 1, 2, 2, 2],
  '?': [7, 1, 3, 0, 2], R: [6, 5, 6, 5, 5], V: [5, 5, 5, 5, 2], K: [5, 5, 6, 5, 5], X: [5, 5, 2, 5, 5], O: [7, 5, 5, 5, 7], E: [7, 4, 7, 4, 7], '!': [2, 2, 2, 0, 2], 8: [7, 5, 7, 5, 7], 9: [7, 5, 7, 1, 7], M: [5, 7, 7, 5, 5], A: [2, 5, 7, 5, 5], I: [7, 2, 2, 2, 7], L: [4, 4, 4, 4, 7], T: [7, 2, 2, 2, 2], H: [5, 5, 7, 5, 5], Ä: [5, 2, 5, 7, 5], Ö: [5, 0, 7, 5, 7],
};
function triangulate(p) {
  const n = p.length, idx = [...Array(n).keys()], out = [];
  let A = 0;
  for (let i = 0; i < n; i++) { const a = p[i], b = p[(i + 1) % n]; A += a[0] * b[1] - b[0] * a[1]; }
  if (A < 0) idx.reverse();
  const cr = (a, b, c) => (p[b][0] - p[a][0]) * (p[c][1] - p[a][1]) - (p[b][1] - p[a][1]) * (p[c][0] - p[a][0]);
  for (let g = 0; idx.length > 3 && g < 200; g++) {
    let cut = false;
    for (let i = 0; i < idx.length; i++) {
      const a = idx[(i + idx.length - 1) % idx.length], b = idx[i], c = idx[(i + 1) % idx.length];
      if (cr(a, b, c) <= 1e-9) continue;
      if (idx.some(q => q !== a && q !== b && q !== c && cr(a, b, q) >= 0 && cr(b, c, q) >= 0 && cr(c, a, q) >= 0)) continue;
      out.push([a, b, c]); idx.splice(i, 1); cut = true; break;
    }
    if (!cut) break;
  }
  if (idx.length === 3) out.push([...idx]);
  return out;
}

// ---------- pakkaus puskureiksi (toimii myös taustasäikeessä) ----------
// Geo → paikka 3f, normaali+materiaali 4b, väri 4ub = 20 tavua
export function packGeo(geo) {
  const v = geo.v, n = v.length / 11, buf = new ArrayBuffer(n * 20), f = new Float32Array(buf), b = new Int8Array(buf), u = new Uint8ClampedArray(buf);
  for (let i = 0; i < n; i++) {
    const s = i * 11, o = i * 20;
    f[i * 5] = v[s]; f[i * 5 + 1] = v[s + 1]; f[i * 5 + 2] = v[s + 2];
    b[o + 12] = v[s + 3] * 127; b[o + 13] = v[s + 4] * 127; b[o + 14] = v[s + 5] * 127; b[o + 15] = v[s + 6];
    u[o + 16] = v[s + 7] * 255; u[o + 17] = v[s + 8] * 255; u[o + 18] = v[s + 9] * 255; u[o + 19] = v[s + 10] * 255;
  }
  return buf;
}
// Maanpinta: samat + uv (matka, sivusiirto) = 28 tavua
export function packGround(verts) {
  const n = verts.length / 12, buf = new ArrayBuffer(n * 28), f = new Float32Array(buf), b = new Int8Array(buf), u = new Uint8ClampedArray(buf);
  for (let i = 0; i < n; i++) {
    const s = i * 12, o = i * 28;
    for (let k = 0; k < 3; k++) { f[i * 7 + k] = verts[s + k]; b[o + 12 + k] = verts[s + 3 + k] * 127; }
    for (let k = 0; k < 4; k++) u[o + 16 + k] = verts[s + 6 + k] * 255;
    f[i * 7 + 5] = verts[s + 10]; f[i * 7 + 6] = verts[s + 11];
  }
  return buf;
}

// ---------- varjostimet ----------
// Valot ja sumu lasketaan kärkipisteissä – pikselityö (puhelimen pullonkaula) jää mahdollisimman pieneksi.
const LIGHT = `
uniform vec3 uSun, uSunCol, uAmbS, uAmbG, uFog; uniform vec2 uFogR;
#ifdef NIGHT
uniform vec4 uHL[3]; uniform vec3 uHD[3]; uniform vec4 uPL[4];
#endif
vec3 lightAt(vec3 N, vec3 P){
  vec3 L = mix(uAmbG, uAmbS, N.y*.5+.5) + uSunCol*max(dot(N,uSun),0.);
#ifdef NIGHT
  for(int i=0;i<3;i++){ vec3 q=P-uHL[i].xyz; float l=length(q)+.001; vec3 d=q/l;
    L += vec3(1.,.95,.8)*uHL[i].w*smoothstep(.78,.985,dot(d,uHD[i]))*(max(dot(N,-d),0.)*.7+.45)*1.5/(1.+l*l*.0014)*smoothstep(95.,45.,l); }
  for(int i=0;i<4;i++){ vec3 q=uPL[i].xyz-P; float l=length(q)+.001; float a=max(0.,1.-l/max(uPL[i].w,.001)); L += vec3(1.,.74,.42)*a*a*(.35+.85*max(dot(N,q/l),0.))*1.5; }
#endif
  return L;
}
float fogAt(float d){ return smoothstep(uFogR.x,uFogR.y,d); }`;

// Kappaleet: tasavarjostettu, joten valo on sama koko kolmiolla → pikselivarjostin vain tulostaa värin
const OBJ_VS = `attribute vec3 aP; attribute vec4 aN, aC; uniform mat4 uVP, uM; varying vec4 vC; ${LIGHT}
void main(){ vec4 w=uM*vec4(aP,1.); vec3 N=normalize((uM*vec4(aN.xyz,0.)).xyz); if(dot(N,w.xyz)>0.) N=-N;
  vec3 c=aC.rgb; if(aN.w<.75) c*=lightAt(N,w.xyz);
  vC=vec4(mix(c,uFog,fogAt(length(w.xyz))),aC.a); gl_Position=uVP*w; }`;
const OBJ_FS = `precision mediump float; varying vec4 vC; uniform float uAlpha; void main(){ gl_FragColor=vec4(vC.rgb,vC.a*uAlpha); }`;

// Laava (hehkuu) ja vesi: ainoat pikselikohtaisesti animoidut
const FLU_VS = `attribute vec3 aP; attribute vec4 aN, aC; uniform mat4 uVP, uM; uniform vec3 uCam; varying vec3 vW; varying vec4 vC; varying float vM; ${LIGHT}
void main(){ vec4 w=uM*vec4(aP,1.); vW=vec3(mod(w.xz+uCam.xz,628.3185),fogAt(length(w.xyz))); vM=aN.w; vC=vec4(aN.w>0.?aC.rgb:aC.rgb*lightAt(vec3(0.,1.,0.),w.xyz),1.); gl_Position=uVP*w; }`;
const FLU_FS = `precision highp float; varying vec3 vW; varying vec4 vC; varying float vM; uniform vec3 uFog; uniform float uT;
void main(){ vec3 c=vC.rgb;
  if(vM>0.){ float w=sin(vW.x*1.3+uT*1.1)*sin(vW.y*1.1-uT*.9)+.6*sin((vW.x+vW.y)*2.7+uT*2.); c=mix(vec3(.85,.16,.03),vec3(1.,.82,.2),smoothstep(-1.,1.3,w)); }
  else c+=c*.9*pow(max(0.,sin(vW.x*1.7+uT)*sin(vW.y*1.9-uT*.8)),6.);
  gl_FragColor=vec4(mix(c,uFog,vW.z),1.); }`;

// Maa. aU.x on matka modulo 80 m – kaikki kuviot toistuvat 80 metrin jaoissa. aC.rgb = sävy (0.5 = neutraali), aC.a = varoitusraidat
const GND_VS = `attribute vec3 aP; attribute vec4 aN, aC; attribute vec2 aU; uniform mat4 uVP, uM; uniform vec2 uRd; varying vec4 vL, vC; varying vec2 vU; varying float vS; ${LIGHT}
void main(){ vec4 w=uM*vec4(aP,1.); vec3 N=normalize(aN.xyz); float d=length(w.xyz);
  vL=vec4(lightAt(N,w.xyz)*aC.rgb*2.,fogAt(d)); vC=vec4(d,aC.a,0.,0.); vU=aU; vS=smoothstep(.74,.5,N.y)*step(uRd.x-.6,abs(aU.y)); gl_Position=uVP*w; }`;
const GND_FS = `precision highp float; varying vec4 vL, vC; varying vec2 vU; varying float vS; uniform vec3 uRoad, uTop, uDirt, uFog; uniform vec2 uRd; uniform sampler2D uTex;
void main(){
  float az=abs(vU.y), R=uRd.x; vec4 a=texture2D(uTex,vU*.0875), b=texture2D(uTex,vU*vec2(.0125,.0137)+.31); float n1=a.r, n2=a.g, n=n1*.55+n2*.45;
  vec3 top=uTop*(.84+.32*n)*(.88+.24*b.r), road=uRoad*(.88+.24*n);
#if KIND==0
  float rut=smoothstep(.55,.15,abs(abs(az-2.55)-.8)); road*=1.-.17*rut*(.6+.6*n1); road=mix(road,top,.35*smoothstep(.5,.0,az)*n1);
#elif KIND==1
  float w=.03+vC.x*.0035, e=smoothstep(.1+w,.1,abs(az-R+.45)), c0=smoothstep(.09+w,.09,az)*step(fract(vU.x*.125),.5);
  road=mix(uRoad*(.95+.1*n2),vec3(.93),max(e,c0)*(1.-.5*smoothstep(35.,130.,vC.x)));
#elif KIND==2
  float s=texture2D(uTex,vU*vec2(.025,.3)).r; road=uRoad*(.86+.3*s*n1)+vec3(.12)*smoothstep(.68,.76,b.g);
#else
  float q=vU.x*1.25, p=fract(q); road=uRoad*(.82+.3*fract(sin(floor(q)*12.99)*43.7))*mix(1.-.55*smoothstep(.1,.02,min(p,1.-p)),.86,smoothstep(35.,130.,vC.x));
#endif
#if KIND==3
  vec3 c=road;
#else
  vec3 c=mix(road,top,smoothstep(R-.25,R+.3,az+(KIND==0?(n-.5)*1.3:0.))); c=mix(c,uDirt*(.75+.5*n),vS);
#endif
  if(vC.y>.3 && az<R+.2) c=mix(c,fract((vU.x+az)*.4)<.5?vec3(1.,.72,.05):vec3(.12),.75);
  gl_FragColor=vec4(mix(c*vL.rgb,uFog,vL.a),1.);
}`;

// Taivas on geometriaa (kupu, vuoret, tähdet, aurinko): terävä ja lähes ilmainen. Pilvet kahdesta tekstuurihausta.
const SKY_VS = `attribute vec3 aP; attribute vec4 aC; uniform mat4 uVP; varying vec4 vC; void main(){ vC=aC; vec4 p=uVP*vec4(aP,1.); gl_Position=vec4(p.xy,p.w*.99995,p.w); }`;
const SKY_FS = `precision mediump float; varying vec4 vC; uniform vec4 uHaze; void main(){ gl_FragColor=vec4(mix(vC.rgb,uHaze.rgb,uHaze.a),vC.a); }`;
const CLD_VS = `attribute vec3 aP; uniform mat4 uVP; varying vec3 vD; void main(){ vD=aP; vec4 p=uVP*vec4(aP,1.); gl_Position=vec4(p.xy,p.w*.99995,p.w); }`;
const CLD_FS = `precision highp float; varying vec3 vD; uniform sampler2D uTex; uniform float uT;
void main(){ vec3 d=normalize(vD); vec2 p=d.xz/(d.y+.12)*.1375+uT*.001; float f=texture2D(uTex,p).b*.68+texture2D(uTex,p*2.9).r*.32;
  gl_FragColor=vec4(1.,1.,1.,smoothstep(.5,.72,f)*.8*smoothstep(.03,.22,d.y)); }`;

const PRT_VS = `attribute vec3 aP; attribute vec4 aC; attribute vec2 aU; uniform mat4 uVP; varying vec4 vC; varying vec2 vU; void main(){ vC=aC; vU=aU; gl_Position=uVP*vec4(aP,1.); }`;
const PRT_FS = `precision mediump float; varying vec4 vC; varying vec2 vU; void main(){ float r=dot(vU,vU); if(r>1.) discard; gl_FragColor=vec4(vC.rgb,vC.a*(1.-r*.6)); }`;
const SRC = { obj: [OBJ_VS, OBJ_FS], flu: [FLU_VS, FLU_FS], gnd: [GND_VS, GND_FS], sky: [SKY_VS, SKY_FS], cld: [CLD_VS, CLD_FS], prt: [PRT_VS, PRT_FS] };

export class Engine {
  constructor(canvas, { aa = true, mobile = false } = {}) {
    const o = { antialias: aa, alpha: false, stencil: false, powerPreference: 'high-performance' };
    const gl = (this.gl = canvas.getContext('webgl', o) || canvas.getContext('experimental-webgl', o));
    if (!gl) throw new Error('WebGL puuttuu');
    const prec = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT);
    if (!prec || !prec.precision) throw new Error('WebGL: highp puuttuu');
    this.vao = gl.getExtension('OES_vertex_array_object');
    this.progs = {};
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    this.dyn = gl.createBuffer(); this.pbuf = new Float32Array(420 * 54);
    this.noise(mobile);
  }
  // Toistuva kohinatekstuuri (256², mipmapit): r = karkea, g = hieno, b = pilvet
  noise(mobile) {
    const gl = this.gl, N = 256, px = new Uint8Array(N * N * 4), sm = t => t * t * (3 - 2 * t);
    const h = (x, y, s) => { let q = Math.imul(x + s * 131, 374761393) ^ Math.imul(y + s * 57, 668265263); q = Math.imul(q ^ (q >>> 13), 1274126177); return ((q ^ (q >>> 16)) >>> 0) / 4294967296; };
    const vn = (x, y, cells, s) => { const f = cells / N, u = x * f, v = y * f, i = Math.floor(u), j = Math.floor(v), a = sm(u - i), b = sm(v - j), H = (p, q) => h(p % cells, q % cells, s); return (H(i, j) * (1 - a) + H(i + 1, j) * a) * (1 - b) + (H(i, j + 1) * (1 - a) + H(i + 1, j + 1) * a) * b; };
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const o = (y * N + x) * 4;
      px[o] = 255 * (vn(x, y, 10, 1) * 0.65 + vn(x, y, 23, 2) * 0.35); px[o + 1] = 255 * vn(x, y, 56, 3); px[o + 2] = 255 * (vn(x, y, 7, 4) * 0.62 + vn(x, y, 16, 5) * 0.26 + vn(x, y, 37, 6) * 0.12); px[o + 3] = 255;
    }
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); // ainoa tekstuuri: pysyy sidottuna yksikköön 0
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mobile ? gl.LINEAR_MIPMAP_NEAREST : gl.LINEAR_MIPMAP_LINEAR);
    const an = !mobile && gl.getExtension('EXT_texture_filter_anisotropic'); // puhelimessa turhan kallis
    if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(4, gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
  }
  prog(name, night, kind) {
    const key = name + (night ? 'N' : '') + (kind ?? '');
    if (this.progs[key]) return this.progs[key];
    const gl = this.gl, p = gl.createProgram();
    [gl.VERTEX_SHADER, gl.FRAGMENT_SHADER].forEach((t, i) => {
      const s = gl.createShader(t);
      gl.shaderSource(s, (night ? '#define NIGHT\n' : '') + (kind != null ? `#define KIND ${kind}\n` : '') + SRC[name][i]); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(`Varjostin ${key}: ${gl.getShaderInfoLog(s)}`);
      gl.attachShader(p, s);
    });
    ['aP', 'aN', 'aC', 'aU'].forEach((a, i) => gl.bindAttribLocation(p, i, a));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`Varjostin ${key}: ${gl.getProgramInfoLog(p)}`);
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0;
    for (let i = 0; i < n; i++) { const q = gl.getActiveUniform(p, i).name; u[q.replace('[0]', '')] = gl.getUniformLocation(p, q); }
    return (this.progs[key] = { p, u });
  }
  use(P) { this.gl.useProgram(P.p); this.cur = P; return P.u; }
  // ---------- puskurit ----------
  mesh(geo) { // Geo tai valmiiksi pakattu ArrayBuffer
    const buf = geo instanceof ArrayBuffer ? geo : packGeo(geo), gl = this.gl, vb = gl.createBuffer();
    this.bindVao(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, buf, gl.STATIC_DRAW);
    return { vb, n: buf.byteLength / 20 };
  }
  ground(buf, idx, near) { // idx: ensin tarkat indeksit (near kpl), perässä harvat kaukopaloille
    const gl = this.gl, vb = gl.createBuffer(), ib = gl.createBuffer();
    this.bindVao(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, buf, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    return { vb, ib, n: near, far: idx.length - near };
  }
  bindVao(v) { if (this.vao && this.vb0 !== v) { this.vao.bindVertexArrayOES(v); this.vb0 = v; } }
  attribs(on) { const gl = this.gl; for (let i = 0; i < 4; i++) if (on & (1 << i)) gl.enableVertexAttribArray(i); else gl.disableVertexAttribArray(i); }
  bind(m) {
    const gl = this.gl;
    if (m.va) { this.bindVao(m.va); return; }
    if (this.vao) { m.va = this.vao.createVertexArrayOES(); this.bindVao(m.va); }
    const st = m.ib ? 28 : 20;
    gl.bindBuffer(gl.ARRAY_BUFFER, m.vb); if (m.ib) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ib);
    this.attribs(m.ib ? 15 : 7);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, st, 0); gl.vertexAttribPointer(1, 4, gl.BYTE, true, st, 12); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, st, 16);
    if (m.ib) gl.vertexAttribPointer(3, 2, gl.FLOAT, false, st, 20);
  }
  draw(m, M) {
    if (!m || !m.n) return;
    if (M) this.gl.uniformMatrix4fv(this.cur.u.uM, false, M);
    this.bind(m); this.gl.drawArrays(this.gl.TRIANGLES, 0, m.n);
  }
  drawGround(m, M, far) {
    const gl = this.gl;
    gl.uniformMatrix4fv(this.cur.u.uM, false, M); this.bind(m);
    gl.drawElements(gl.TRIANGLES, far ? m.far : m.n, gl.UNSIGNED_SHORT, far ? m.n * 2 : 0);
  }
  drawParticles(n) { // pbuf: [x,y,z, r,g,b,a, u,v] × 6 / hiukkanen
    const gl = this.gl;
    this.bindVao(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.dyn); gl.bufferData(gl.ARRAY_BUFFER, this.pbuf.subarray(0, n * 54), gl.DYNAMIC_DRAW); this.attribs(13);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 36, 0); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 36, 12); gl.vertexAttribPointer(3, 2, gl.FLOAT, false, 36, 28);
    gl.drawArrays(gl.TRIANGLES, 0, n * 6);
  }
  free(m) {
    if (!m) return;
    if (m.va) { if (this.vb0 === m.va) this.bindVao(null); this.vao.deleteVertexArrayOES(m.va); }
    this.gl.deleteBuffer(m.vb); if (m.ib) this.gl.deleteBuffer(m.ib);
  }
}
