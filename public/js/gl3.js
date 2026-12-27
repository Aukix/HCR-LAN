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
export function mul(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
}
export const T4 = (x, y, z) => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
export const S4 = (x, y = x, z = x) => new Float32Array([x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1]);
// yaw: eteenpäin (x) kääntyy oikealle (z), pitch: keula ylös, roll: kallistus oikealle
export const yaw = h => { const c = Math.cos(h), s = Math.sin(h); return new Float32Array([c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0, 0, 0, 0, 1]); };
export const pitch = a => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); };
export const roll = a => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]); };
export const chain = (...m) => m.reduce(mul);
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
  at(x = 0, y = 0, z = 0, h = 0, s = 1, p = 0, r = 0) { this.m = chain(T4(x, y, z), yaw(h), pitch(p), roll(r), S4(s)); return this; }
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
  8: [7, 5, 7, 5, 7], 9: [7, 5, 7, 1, 7], M: [5, 7, 7, 5, 5], A: [2, 5, 7, 5, 5], I: [7, 2, 2, 2, 7], L: [4, 4, 4, 4, 7], T: [7, 2, 2, 2, 2], H: [5, 5, 7, 5, 5], Ä: [5, 2, 5, 7, 5], Ö: [5, 0, 7, 5, 7],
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

// ---------- varjostimet ----------
const LIGHT = `
uniform vec3 uSun, uSunCol, uAmbS, uAmbG, uFog; uniform vec2 uFogR; uniform float uAlpha, uT;
#ifdef NIGHT
uniform vec4 uHL[3]; uniform vec3 uHD[3]; uniform vec4 uPL[4];
#endif
vec3 lightAt(vec3 N, vec3 P){
  vec3 L = mix(uAmbG, uAmbS, N.y*.5+.5) + uSunCol*max(dot(N,uSun),0.);
#ifdef NIGHT
  for(int i=0;i<3;i++){ vec3 q=P-uHL[i].xyz; float l=length(q)+.001; vec3 d=q/l;
    L += vec3(1.,.95,.8)*uHL[i].w*smoothstep(.80,.985,dot(d,uHD[i]))*(max(dot(N,-d),0.)*.7+.45)*1.5/(1.+l*l*.0014)*smoothstep(95.,45.,l); }
  for(int i=0;i<4;i++){ vec3 q=uPL[i].xyz-P; float l=length(q)+.001; float a=max(0.,1.-l/max(uPL[i].w,.001)); L += vec3(1.,.74,.42)*a*a*(.35+.85*max(dot(N,q/l),0.))*1.5; }
#endif
  return L;
}
vec3 fogged(vec3 c, float d){ float f=smoothstep(uFogR.x,uFogR.y,d); return mix(c,uFog,f); }`;

const OBJ_VS = `attribute vec3 aP; attribute vec4 aN, aC; uniform mat4 uVP, uM; varying vec3 vP, vN; varying vec4 vC; varying float vM;
void main(){ vec4 w=uM*vec4(aP,1.); vP=w.xyz; vN=(uM*vec4(aN.xyz,0.)).xyz; vC=aC; vM=aN.w; gl_Position=uVP*w; }`;
const OBJ_FS = `precision highp float; varying vec3 vP, vN; varying vec4 vC; varying float vM; uniform vec3 uCam; ${LIGHT}
void main(){
  float d=length(vP); vec3 N=normalize(vN); if(dot(N,vP)>0.) N=-N;
  vec3 c=vC.rgb, W=vP+uCam; // W = paikka maailmassa (laavan ja veden liike)
  if(vM>.75) c*=1.;
  else if(vM>.25){ float w=sin(W.x*1.3+uT*1.1)*sin(W.z*1.1-uT*.9)+.6*sin((W.x+W.z)*2.7+uT*2.); c=mix(vec3(.85,.16,.03),vec3(1.,.82,.2),smoothstep(-1.,1.3,w)); }
  else { vec3 L=lightAt(N,vP); if(vM<-.25) L+=vec3(.35)*pow(max(0.,sin(W.x*1.7+uT)*sin(W.z*1.9-uT*.8)),6.); c*=L; }
  gl_FragColor=vec4(fogged(c,d),vC.a*uAlpha);
}`;

const GND_VS = `attribute vec3 aP; attribute vec4 aN, aC; attribute vec2 aU; uniform mat4 uVP, uM; varying vec3 vP, vN; varying vec4 vC; varying vec2 vU;
void main(){ vec4 w=uM*vec4(aP,1.); vP=w.xyz; vN=aN.xyz; vC=aC; vU=aU; gl_Position=uVP*w; }`;
// aC.rgb = sävy (0.5 = neutraali), aC.a = varoitusraidat (hyppyrit, kuoppien reunat)
const GND_FS = `precision highp float; varying vec3 vP, vN; varying vec4 vC; varying vec2 vU; uniform vec3 uRoad, uTop, uDirt; uniform vec2 uRd; ${LIGHT}
float h2(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1.,0.)),f.x),mix(h2(i+vec2(0.,1.)),h2(i+vec2(1.,1.)),f.x),f.y); }
void main(){
  float d=length(vP), az=abs(vU.y), R=uRd.x, k=uRd.y; vec3 N=normalize(vN);
  float n1=vn(vU*vec2(.9,1.3)), n2=vn(vU*4.7), far=smoothstep(35.,130.,d), n=mix(n1*.55+n2*.45,.5,far*.7);
  vec3 top=uTop*(.84+.32*n)*(.92+.16*vn(vU*.13)), road=uRoad*(.88+.24*n);
  if(k<.5){ // maa, hiekka, lumi: ajourat
    float rut=smoothstep(.55,.15,abs(abs(az-2.55)-.8)); road*=1.-.17*rut*(.6+.6*n1);
    road=mix(road,top,.35*smoothstep(.5,.0,az)*n1);
  } else if(k<1.5){ // asfaltti
    float w=.03+d*.0035; road=uRoad*(.95+.1*n2*(1.-far));
    float e=smoothstep(.1+w,.1,abs(az-R+.45)), c=smoothstep(.09+w,.09,az)*step(fract(vU.x/7.),.5);
    road=mix(road,vec3(.93),max(e,c)*(1.-.5*far));
  } else if(k<2.5){ // jää
    float s=vn(vU*vec2(.25,3.)); road=uRoad*(.86+.3*s*n1)+vec3(.12)*smoothstep(.72,.8,vn(vU*vec2(.8,.8)+7.));
  } else { // lankut
    float p=fract(vU.x/.9); road=uRoad*(.8+.35*h2(vec2(floor(vU.x/.9),3.)))*mix(1.-.55*smoothstep(.1,.02,min(p,1.-p)),.86,far);
  }
  float edge=az+(n-.5)*(k>.5?.0:1.3), t=smoothstep(R-.25,R+.3,edge);
  vec3 c=mix(road,top,k>2.5?0.:t);
  c=mix(c,uDirt*(.75+.5*n),smoothstep(.74,.5,N.y)*step(R-.6,az)*(k>2.5?0.:1.));
  c*=vC.rgb*2.;
  if(vC.a>.3 && az<R+.2){ float s=fract((vU.x+az)/2.4); c=mix(c,s<.5?vec3(1.,.72,.05):vec3(.12),.8*(1.-.4*far)); }
  gl_FragColor=vec4(fogged(c*lightAt(N,vP),d),1.);
}`;

const SKY_VS = `attribute vec2 aP; uniform vec3 uF, uR, uU; varying vec3 vR; void main(){ vR=uF+uR*aP.x+uU*aP.y; gl_Position=vec4(aP,.9999,1.); }`;
const SKY_FS = `precision highp float; varying vec3 vR; uniform vec3 uS0, uS1, uFar, uMid, uLow, uDisc, uDiscCol; uniform float uT, uStars, uCloud, uDiscR;
float h2(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1.,0.)),f.x),mix(h2(i+vec2(0.,1.)),h2(i+vec2(1.,1.)),f.x),f.y); }
void main(){
  vec3 d=normalize(vR); float el=asin(clamp(d.y,-1.,1.)), a=atan(d.z,d.x);
  vec3 c=mix(uS1,uS0,smoothstep(.02,.75,el));
  if(uStars>.5 && el>0.){ vec2 q=vec2(a*46.*max(.25,cos(el)),el*46.); vec2 i=floor(q); float r=h2(i); vec2 o=vec2(h2(i+3.),h2(i+7.))*.7+.15;
    c+=vec3(1.)*step(.8,r)*smoothstep(.10,.03,length(fract(q)-o))*(.4+.6*h2(i+11.)); }
  if(uDiscR>0.){ float g=acos(clamp(dot(d,uDisc),-1.,1.)); c=mix(c,uDiscCol,.35*smoothstep(uDiscR*3.5,uDiscR,g)); c=mix(c,uDiscCol,smoothstep(uDiscR,uDiscR*.93,g)); }
  if(uCloud>.5 && el>.03){ vec2 p=d.xz/(d.y+.12)*1.1+uT*.008; float f=vn(p)*.6+vn(p*2.3)*.28+vn(p*5.1)*.12; c=mix(c,vec3(1.),smoothstep(.52,.72,f)*.8*smoothstep(.03,.22,el)); }
  float h1=.105+.045*(sin(a*6.+3.)+.5*sin(a*17.+6.)+.25*sin(a*41.)), h3=.04+.03*(sin(a*9.+7.)+.5*sin(a*23.+1.)+.25*sin(a*53.));
  c=mix(c,mix(uFar,uS1,.4),smoothstep(h1+.004,h1-.002,el));
  c=mix(c,mix(uMid,uS1,.4),smoothstep(h3+.004,h3-.002,el));
  c=mix(c,mix(uLow,uS1,.45),smoothstep(.0,-.5,el));
  gl_FragColor=vec4(c,1.);
}`;

const PRT_VS = `attribute vec3 aP; attribute vec4 aC; attribute vec2 aU; uniform mat4 uVP; varying vec4 vC; varying vec2 vU; void main(){ vC=aC; vU=aU; gl_Position=uVP*vec4(aP,1.); }`;
const PRT_FS = `precision mediump float; varying vec4 vC; varying vec2 vU; void main(){ float r=dot(vU,vU); if(r>1.) discard; gl_FragColor=vec4(vC.rgb,vC.a*(1.-r*.6)); }`;

export class Engine {
  constructor(canvas) {
    const o = { antialias: true, alpha: false, powerPreference: 'high-performance' };
    const gl = (this.gl = canvas.getContext('webgl', o) || canvas.getContext('experimental-webgl', o));
    if (!gl) throw new Error('WebGL puuttuu');
    const prec = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT);
    if (!prec || !prec.precision) throw new Error('WebGL: highp puuttuu');
    this.progs = {};
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    this.fs = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.fs);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    this.dyn = gl.createBuffer();
  }
  prog(name, night) {
    const key = name + (night ? 'N' : '');
    if (this.progs[key]) return this.progs[key];
    const gl = this.gl, src = { obj: [OBJ_VS, OBJ_FS], gnd: [GND_VS, GND_FS], sky: [SKY_VS, SKY_FS], prt: [PRT_VS, PRT_FS] }[name];
    const p = gl.createProgram();
    [gl.VERTEX_SHADER, gl.FRAGMENT_SHADER].forEach((t, i) => {
      const s = gl.createShader(t);
      gl.shaderSource(s, (night ? '#define NIGHT\n' : '') + src[i]); gl.compileShader(s);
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
  // Geo → puskuri: paikka 3f, normaali+materiaali 4b, väri 4ub (20 tavua)
  mesh(geo) {
    const v = geo.v, n = v.length / 11, buf = new ArrayBuffer(n * 20), f = new Float32Array(buf), b = new Int8Array(buf), u = new Uint8Array(buf);
    for (let i = 0; i < n; i++) {
      const s = i * 11, o = i * 20;
      f[i * 5] = v[s]; f[i * 5 + 1] = v[s + 1]; f[i * 5 + 2] = v[s + 2];
      b[o + 12] = v[s + 3] * 127; b[o + 13] = v[s + 4] * 127; b[o + 14] = v[s + 5] * 127; b[o + 15] = v[s + 6];
      for (let k = 0; k < 4; k++) u[o + 16 + k] = Math.max(0, Math.min(255, v[s + 7 + k] * 255));
    }
    const gl = this.gl, vb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, buf, gl.STATIC_DRAW);
    return { vb, n };
  }
  attribs(on) { for (let i = 0; i < 4; i++) if (on & (1 << i)) this.gl.enableVertexAttribArray(i); else this.gl.disableVertexAttribArray(i); }
  draw(m, M) { // obj-ohjelma käytössä
    if (!m || !m.n) return;
    const gl = this.gl;
    gl.uniformMatrix4fv(this.cur.u.uM, false, M);
    gl.bindBuffer(gl.ARRAY_BUFFER, m.vb);
    this.attribs(7);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0); gl.vertexAttribPointer(1, 4, gl.BYTE, true, 20, 12); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 20, 16);
    gl.drawArrays(gl.TRIANGLES, 0, m.n);
  }
  // Maanpinta: indeksoitu, 28 tavua (lisäksi uv = matka, sivusiirto)
  ground(verts, idx) {
    const n = verts.length / 12, buf = new ArrayBuffer(n * 28), f = new Float32Array(buf), b = new Int8Array(buf), u = new Uint8Array(buf);
    for (let i = 0; i < n; i++) {
      const s = i * 12, o = i * 28;
      for (let k = 0; k < 3; k++) { f[i * 7 + k] = verts[s + k]; b[o + 12 + k] = verts[s + 3 + k] * 127; }
      for (let k = 0; k < 4; k++) u[o + 16 + k] = Math.max(0, Math.min(255, verts[s + 6 + k] * 255));
      f[i * 7 + 5] = verts[s + 10]; f[i * 7 + 6] = verts[s + 11];
    }
    const gl = this.gl, vb = gl.createBuffer(), ib = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, buf, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
    return { vb, ib, n: idx.length };
  }
  drawGround(m, M) {
    const gl = this.gl;
    gl.uniformMatrix4fv(this.cur.u.uM, false, M);
    gl.bindBuffer(gl.ARRAY_BUFFER, m.vb); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ib);
    this.attribs(15);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0); gl.vertexAttribPointer(1, 4, gl.BYTE, true, 28, 12);
    gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 28, 16); gl.vertexAttribPointer(3, 2, gl.FLOAT, false, 28, 20);
    gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_SHORT, 0);
  }
  drawSky() {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.fs); this.attribs(1);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  drawParticles(arr) { // [x,y,z, r,g,b,a, u,v] × 6 / hiukkanen
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.dyn); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.DYNAMIC_DRAW); this.attribs(13);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 36, 0); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 36, 12); gl.vertexAttribPointer(3, 2, gl.FLOAT, false, 36, 28);
    gl.drawArrays(gl.TRIANGLES, 0, arr.length / 9);
  }
  free(m) { if (!m) return; this.gl.deleteBuffer(m.vb); if (m.ib) this.gl.deleteBuffer(m.ib); }
}
