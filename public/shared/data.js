// Jaettu data: käytetään sekä selaimessa että palvelimella.

// Painovoiman kerroin ilmassa: isompi = matalammat ja lyhyemmät hypyt. Maassa painovoima on kentän oma, joten mäet nousevat
// kuten ennen. Kenttä voi ohittaa tämän omalla airG-arvollaan (Kuu: 1 = aitoa leijuntaa).
import { LATER } from './hazards.js';
export const AIR_GRAVITY = 2;

// Sää vaihtuu pätkittäin, kun on ajettu riittävän pitkälle (WEATHER_FROM). Kaikilla sama, koska se riippuu paikasta radalla.
// grip = pitokerroin, haze = näkyvyyden heikkeneminen (0…1), col = utuisen ilman väri, dark = hämäryys
export const WEATHER_FROM = 450, WEATHER_SEG = 380;
export const WEATHER = {
  rain: { name: 'Sade', icon: '🌧️', text: 'Alkaa sataa – rata on liukas!', grip: 0.76, haze: 0.45, col: '#8b9aa6', dark: 0.25 },
  storm: { name: 'Ukkonen', icon: '⛈️', text: 'Ukkosmyrsky – pito katoaa!', grip: 0.7, haze: 0.6, col: '#56616e', dark: 0.45 },
  fog: { name: 'Sumu', icon: '🌫️', text: 'Sumua edessä – hidasta!', grip: 1, haze: 1, col: '#cdd5da', dark: 0.05 },
  snow: { name: 'Lumimyrsky', icon: '🌨️', text: 'Lumimyrsky – liukasta ja huono näkyvyys!', grip: 0.66, haze: 0.8, col: '#e8f0f5', dark: 0.05 },
  sand: { name: 'Hiekkamyrsky', icon: '🌪️', text: 'Hiekkamyrsky – näkyvyys katoaa!', grip: 0.86, haze: 0.9, col: '#d3a868', dark: 0.12 },
  candy: { name: 'Strösselisade', icon: '🍬', text: 'Strösselisade!', grip: 1, haze: 0, col: '#ffd1ec', dark: 0 },
};

export const STAGES = {
  niitty: {
    name: 'Niitty', desc: 'Vihreitä kumpuja – hyvä aloituskenttä.',
    gravity: 9.81, grip: 1.0, trend: 0.0,
    obst: { rock: 0.28 },
    octaves: [
      { wl: 70, a: 5.5, g: 0.004, max: 20 },
      { wl: 26, a: 2.2, g: 0.0025, max: 7 },
      { wl: 8, a: 0.25, g: 0.0008, max: 0.9 },
    ],
    colors: { sky: ['#4fa9f0', '#cdeeff'], far: '#9cc9a6', mid: '#74b07a', ground: '#7a4e26', groundDark: '#4e2f16', top: '#5cc23f', topDark: '#3c8f2a', stone: '#9a6a3b', dust: '#a57c4c' },
    deco: 'tree', zoom: 1, sun: true, weather: ['rain', 'fog'],
  },
  aavikko: {
    name: 'Aavikko', desc: 'Isoja dyynejä ja liukasta hiekkaa.',
    gravity: 9.81, grip: 0.8, trend: 0.0,
    obst: { rock: 0.3 },
    octaves: [
      { wl: 95, a: 5, g: 0.004, max: 24, ridge: true },
      { wl: 32, a: 1.5, g: 0.002, max: 6 },
      { wl: 9, a: 0.2, g: 0.0005, max: 0.6 },
    ],
    colors: { sky: ['#f0a54f', '#ffeec4'], far: '#e9b77a', mid: '#dca25d', ground: '#d9a35c', groundDark: '#a8712f', top: '#f3cd82', topDark: '#cf9d4e', stone: '#b5823f', dust: '#e8c48a' },
    deco: 'cactus', zoom: 1, sun: true, weather: ['sand'],
  },
  tunturi: {
    name: 'Tunturi', desc: 'Lunta ja jäätä – pito on huono!',
    gravity: 9.81, grip: 0.5, trend: 0.0,
    obst: { rock: 0.32 },
    octaves: [
      { wl: 65, a: 4.5, g: 0.004, max: 18 },
      { wl: 22, a: 1.8, g: 0.003, max: 6 },
      { wl: 7, a: 0.25, g: 0.0006, max: 0.8 },
    ],
    colors: { sky: ['#7fa7c9', '#e8f4fc'], far: '#bfd3e3', mid: '#a3bdd0', ground: '#6b7f91', groundDark: '#435260', top: '#ffffff', topDark: '#c9dff0', stone: '#8396a8', dust: '#ffffff' },
    deco: 'pine', zoom: 1, sun: false, weather: ['snow'],
  },
  vuoristo: {
    name: 'Vuoristo', desc: 'Jyrkkiä nousuja kohti huippua. Vakioauto ei jaksa kaikista: viritä moottoria ja renkaita.',
    coinMul: 1.5,
    gravity: 9.81, grip: 1.05, trend: 0.05,
    late: 0.55, // jo valmiiksi jyrkkä: vaikeutuu loivemmin
    obst: { rock: 0.38 },
    octaves: [
      { wl: 55, a: 6, g: 0.006, max: 26 },
      { wl: 18, a: 2, g: 0.003, max: 6 },
      { wl: 6, a: 0.3, g: 0.001, max: 0.9 },
    ],
    colors: { sky: ['#6c8fb8', '#dce8f2'], far: '#8796aa', mid: '#6d7f93', ground: '#6d6258', groundDark: '#433b34', top: '#7fa350', topDark: '#5b7a35', stone: '#8a7d70', dust: '#9a8c7c' },
    deco: 'rock', zoom: 1, sun: true, weather: ['fog', 'snow', 'rain'],
  },
  kuu: {
    name: 'Kuu', desc: 'Matala painovoima – lennä pitkälle!',
    gravity: 3.0, airG: 1, grip: 0.9, trend: 0.0,
    obst: { rock: 0.22, crater: 0.22 },
    octaves: [
      { wl: 90, a: 7, g: 0.005, max: 30 },
      { wl: 24, a: 2.5, g: 0.003, max: 8, ridge: true },
      { wl: 7, a: 0.3, g: 0, max: 0.3 },
    ],
    colors: { sky: ['#03040b', '#1c2244'], far: '#3a3f55', mid: '#4b5066', ground: '#8c8f99', groundDark: '#55585f', top: '#cfd1d8', topDark: '#9a9da6', stone: '#6f727b', dust: '#d0d2d8' },
    deco: 'crater', zoom: 0.8, stars: true,
  },

  valtatie: {
    name: 'Valtatie', desc: 'Sileää asfalttia, hyvä pito ja isoja hyppyreitä.',
    gravity: 9.81, grip: 1.2, trend: 0.0,
    octaves: [{ wl: 120, a: 3, g: 0.003, max: 10 }, { wl: 40, a: 1, g: 0.002, max: 3 }],
    ramps: { start: 120, every: 150, len: 16, h: 3.2 },
    colors: { sky: ['#5aa7e8', '#d8efff'], far: '#a7b8c8', mid: '#8ca39a', ground: '#7d6b55', groundDark: '#40352a', top: '#3d3f44', topDark: '#22252a', stone: '#8a8a8a', dust: '#9a9a9a' },
    deco: 'lamp', road: true, zoom: 0.95, sun: true, weather: ['rain', 'fog'],
  },
  kaivos: {
    name: 'Kaivos', desc: 'Maanalainen kaivos – varo kattoa, ettei pää kolahda!',
    coinMul: 1.4,
    gravity: 9.81, grip: 1.0, trend: 0.0,
    obst: { rock: 0.34 },
    octaves: [{ wl: 45, a: 3.5, g: 0.004, max: 12 }, { wl: 14, a: 1, g: 0.002, max: 3 }, { wl: 5, a: 0.2, g: 0, max: 0.3 }],
    ceiling: { gap: 7.5, vary: 2.2 },
    colors: { sky: ['#140d08', '#2e2118'], far: '#2a1d14', mid: '#3a2a1e', ground: '#5c4330', groundDark: '#2a1e15', top: '#7a5b40', topDark: '#4f3a28', stone: '#8a6a4a', dust: '#8a6a4a', ceil: '#3b2b1f' },
    deco: 'lantern', night: 0.72, zoom: 1,
  },
  suo: {
    name: 'Suo', desc: 'Upottavia suonsilmiä, pitkospuita ja kaatuneita puita – pidä vauhti yllä!',
    coinMul: 1.3,
    gravity: 9.81, grip: 0.8, drag: 1.3, trend: 0.0,
    obst: { bog: 0.5, log: 0.15, bridge: 0.4 },
    octaves: [{ wl: 95, a: 2.5, g: 0.003, max: 8 }, { wl: 28, a: 0.8, g: 0.0015, max: 2.6 }, { wl: 6, a: 0.25, g: 0.001, max: 0.6 }],
    colors: { sky: ['#8aa1a0', '#dde6db'], far: '#7f9a86', mid: '#62806a', ground: '#4f3d2a', groundDark: '#2a2016', top: '#5d4b2e', topDark: '#3b3020', stone: '#6e5a40', dust: '#5a4a30' },
    deco: 'reed', zoom: 1, weather: ['fog', 'rain'],
  },
  mars: {
    name: 'Mars', desc: 'Punainen planeetta: kevyt painovoima, kraattereita ja putoavia meteoriitteja!',
    gravity: 3.71, grip: 0.85, trend: 0.0,
    obst: { rock: 0.22, crater: 0.3, meteor: 0.75 },
    octaves: [{ wl: 85, a: 6, g: 0.005, max: 26, ridge: true }, { wl: 28, a: 2, g: 0.003, max: 7 }, { wl: 8, a: 0.3, g: 0.0005, max: 0.6 }],
    colors: { sky: ['#c96a3c', '#f4c7a2'], far: '#b85d36', mid: '#9c4a2a', ground: '#a4512c', groundDark: '#5a2914', top: '#d0703e', topDark: '#a4512c', stone: '#7a3a1e', dust: '#e09a6a' },
    deco: 'rock', zoom: 0.9, sun: true, weather: ['sand'],
  },
  tulivuori: {
    name: 'Tulivuori', desc: 'Laavakuoppia – hyppää yli tai palat! Kaukana kuopat levenevät: viritä autoa.',
    coinMul: 1.5,
    gravity: 9.81, grip: 1.0, trend: 0.0,
    obst: { rock: 0.22 },
    octaves: [{ wl: 60, a: 4, g: 0.004, max: 14 }, { wl: 20, a: 1.5, g: 0.002, max: 4 }],
    pits: { start: 110, every: 115, kick: 10, kickH: 1.8, depth: 5, w0: 3.6, wInc: 0.0028, wMax: 10.5 },
    colors: { sky: ['#2a0808', '#d1542a'], far: '#4a1f1a', mid: '#2e1a17', ground: '#3a2a26', groundDark: '#140d0c', top: '#5a4038', topDark: '#2a1d1a', stone: '#6a4a40', dust: '#777777' },
    deco: 'rock', zoom: 0.95,
  },
  vuoristorata: {
    name: 'Vuoristorata', desc: 'Kiskoilla valtavissa aalloissa – vauhtia ja lentoja!',
    gravity: 9.81, grip: 1.1, trend: 0.0,
    octaves: [{ wl: 38, a: 5, g: 0.006, max: 13 }, { wl: 110, a: 4, g: 0.003, max: 10 }],
    colors: { sky: ['#7fc8ff', '#fde3ff'], far: '#c3a7e8', mid: '#a38fd6', ground: '#6b4fa0', groundDark: '#3d2d5e', top: '#e53935', topDark: '#7a1010', stone: '#999999', dust: '#dddddd' },
    deco: 'none', coaster: true, zoom: 0.9, sun: true,
  },
  yoajo: {
    name: 'Yöajo', desc: 'Pilkkopimeää – vain ajovalot näyttävät tien.',
    gravity: 9.81, grip: 1.0, trend: 0.0,
    obst: { rock: 0.25 },
    octaves: [{ wl: 70, a: 5, g: 0.004, max: 18 }, { wl: 24, a: 2, g: 0.0025, max: 6 }, { wl: 8, a: 0.25, g: 0.0008, max: 0.9 }],
    colors: { sky: ['#03050f', '#141d3d'], far: '#121a33', mid: '#18243f', ground: '#3b2a1a', groundDark: '#140e08', top: '#2f6b2a', topDark: '#1d4a1a', stone: '#4a3a2a', dust: '#666666' },
    deco: 'tree', night: 0.88, stars: true, moon: true, zoom: 1, weather: ['rain', 'fog'],
  },
  jaatikko: {
    name: 'Jäätikkö', desc: 'Peilijäätä ja jäälohkareita – pito on lähes olematon!',
    coinMul: 1.5,
    gravity: 9.81, grip: 0.32, trend: 0.0,
    obst: { ice: 0.32 },
    octaves: [{ wl: 60, a: 6, g: 0.005, max: 20 }, { wl: 22, a: 2, g: 0.003, max: 6 }],
    colors: { sky: ['#9fd3f0', '#f0fbff'], far: '#cde8f5', mid: '#afd6ea', ground: '#7fb3d0', groundDark: '#2f5f7f', top: '#e8f8ff', topDark: '#9fd0ea', stone: '#b8e0f2', dust: '#ffffff' },
    deco: 'crystal', zoom: 1, sun: true, weather: ['snow'],
  },
  metsa: {
    name: 'Metsä', desc: 'Metsäpolku täynnä kaatuneita puita, kantoja ja kiviä.',
    coinMul: 1.2,
    gravity: 9.81, grip: 1.0, trend: 0.0,
    obst: { log: 0.26, stump: 0.3, rock: 0.14 },
    octaves: [{ wl: 55, a: 4, g: 0.004, max: 16 }, { wl: 15, a: 1.2, g: 0.002, max: 3.5 }, { wl: 3, a: 0.18, g: 0.0003, max: 0.45 }],
    colors: { sky: ['#7cb8d8', '#d6efe0'], far: '#4f8a5a', mid: '#3a7046', ground: '#5b3b22', groundDark: '#24170c', top: '#4a8a2a', topDark: '#2e6a1c', stone: '#7a5a3a', dust: '#7a5a3a' },
    deco: 'forest', zoom: 1, sun: true, weather: ['rain', 'fog'],
  },
  viidakko: {
    name: 'Viidakko', desc: 'Riippusiltoja jokien yli: osu sillalle tai hyppää! Lianoja, mutaa ja kaatuneita puita.',
    coinMul: 1.3,
    gravity: 9.81, grip: 0.9, drag: 0.35, trend: 0.0,
    obst: { log: 0.2, rock: 0.14, bog: 0.16, bridge: 0 },
    octaves: [{ wl: 62, a: 4.2, g: 0.004, max: 15 }, { wl: 21, a: 1.5, g: 0.0022, max: 4.5 }, { wl: 6, a: 0.2, g: 0.0004, max: 0.5 }],
    // bridge: kuinka moni joki on leveä ja siltaa pitkin ylitettävä; muut hypätään
    pits: { kind: 'water', start: 120, every: 125, kick: 9, kickH: 1.5, depth: 4, w0: 3.4, wInc: 0.0024, wMax: 9.5, bridge: 0.55, bw0: 9, bw1: 15, sag: 0.9 },
    colors: { sky: ['#5fae8f', '#dff3d0'], far: '#5f9a6a', mid: '#3f7a48', ground: '#5a3f24', groundDark: '#22160c', top: '#3f9a35', topDark: '#256b22', stone: '#7a7d62', dust: '#7a5a3a' },
    deco: 'jungle', zoom: 1, sun: true, weather: ['rain', 'storm'],
  },
  kaupunki: {
    name: 'Kaupunki yöllä', desc: 'Hypi katolta katolle neonvalojen keskellä. Älä putoa väliin!',
    coinMul: 1.5,
    gravity: 9.81, grip: 1.1, trend: 0.0,
    obst: { vent: 0.3 },
    octaves: [{ wl: 48, a: 0.9, g: 0.0012, max: 2.2 }],
    roofs: { up: 0.9, down: 2.2 }, // naapurikattojen korkeusero enintään ylös / alas
    pits: { kind: 'gap', start: 95, every: 92, kick: 9, kickH: 1.5, depth: 14, w0: 3.6, wInc: 0.0026, wMax: 10 },
    colors: { sky: ['#070a1e', '#3a1f52'], far: '#1a1838', mid: '#141230', ground: '#262a3a', groundDark: '#0c0e18', top: '#5a6072', topDark: '#ff3d9a', stone: '#4a5064', dust: '#8a8fa3' },
    deco: 'neon', night: 0.5, stars: true, moon: true, zoom: 0.95, weather: ['rain', 'storm'],
  },
  jarvi: {
    name: 'Järven jää', desc: 'Heikko jää pettää alta, jos jäät siihen – pidä vauhti yllä ja hyppää railojen yli!',
    coinMul: 1.4,
    gravity: 9.81, grip: 0.42, trend: 0.0,
    obst: { ice: 0.26 },
    octaves: [{ wl: 80, a: 1.6, g: 0.002, max: 4.5 }, { wl: 26, a: 0.7, g: 0.0012, max: 2 }],
    pits: { kind: 'water', start: 210, every: 170, kick: 11, kickH: 1.7, depth: 3.5, w0: 3, wInc: 0.0018, wMax: 8 },
    weak: { start: 110, every: 95, len: 17, vary: 12 }, // heikon jään kohdat (m)
    colors: { sky: ['#8fb9d6', '#f3fafe'], far: '#c5d9e6', mid: '#a8c4d6', ground: '#8cc3dc', groundDark: '#1f4f6e', top: '#eaf7fd', topDark: '#a9d3e8', stone: '#b8d6e4', dust: '#ffffff' },
    deco: 'hut', zoom: 1, sun: true, weather: ['snow', 'fog'],
  },
  karkkimaa: {
    name: 'Karkkimaa', desc: 'Hyytelömäet pomppauttavat ilmaan! Helppo ja hauska kenttä pienimmillekin.',
    gravity: 8, airG: 1.35, grip: 1.1, trend: 0.0, late: 0.5, pace: 0.5,
    obst: { jelly: 0.5 },
    octaves: [{ wl: 72, a: 4, g: 0.003, max: 13 }, { wl: 25, a: 1.4, g: 0.0016, max: 4 }],
    colors: { sky: ['#8ed0ff', '#ffe3f3'], far: '#ffb8dc', mid: '#f58fc4', ground: '#7a4a30', groundDark: '#3f2416', top: '#ff9fd2', topDark: '#d9589f', stone: '#fff0b8', dust: '#ffe0f0' },
    deco: 'candy', zoom: 1, sun: true, weather: ['candy'],
  },
};

// Ilmalennon palkkio kolikoina (0 = liian lyhyt). Raja on kentän mukaan: suolla hypyt ovat lyhyitä, kevyessä painovoimassa pitkiä.
const AIR_MIN = { suo: 0.4, karkkimaa: 0.9, mars: 0.9, kuu: 1.5 }, AIR_MIN_STD = 0.5;
export function airBonus(stageId, t) {
  const min = AIR_MIN[stageId] ?? AIR_MIN_STD;
  return t < min ? 0 : Math.round(t * 10) * (min > 1 ? 2 : 3);
}

// Matkan varrella mukaan tulevat uudet esteet (shared/hazards.js)
for (const k in STAGES) { STAGES[k].later = LATER[k] || null; if (LATER[k]) STAGES[k].obst ||= {}; }

// Ajoneuvot. Koordinaatit metreinä, auton massakeskipiste origossa, keula +x-suuntaan, y ylös.
// wheels: ax/ay = jousituksen kiinnityspiste, r = säde, drive = vetävä, grip = pyöräkohtainen pitokerroin
// crash: ympyrät [x,y,r], joiden osuminen maahan = kolari (avoin auto: kuljettajan pää).
// roof: umpihytin katto ympyröinä [x,y,r]: suojaa kuljettajaa, katolleen päätyminen ei ole kolari. stageGrip: kenttäkohtainen pitobonus.
export const VEHICLES = {
  maasturi: {
    name: 'Maasturi', price: 0, desc: 'Luotettava nelivetoinen perusmaasturi.',
    mass: 220, w: 2.7, h: 0.8, wheelMass: 22,
    wheels: [{ ax: -0.98, ay: -0.28, r: 0.44, drive: true }, { ax: 1.0, ay: -0.28, r: 0.44, drive: true }],
    susLen: 0.34, travel: 0.24, k: 26000, zeta: 0.5,
    torque: 330, maxSpeed: 21, reverse: 0.75, reaction: 0.9, airAcc: 6, airMax: 3.4, grip: 1.0, fuelUse: 1.0,
    hull: [[-1.35, -0.3], [1.38, -0.3], [1.3, 0.15], [-1.35, 0.35]],
    crash: [[-0.22, 1.02, 0.24]],
  },
  mx: {
    name: 'MX-pyörä', price: 3000, desc: 'Kevyt crossipyörä. Voltit käyvät helposti!',
    mass: 110, w: 1.9, h: 0.9, wheelMass: 12,
    wheels: [{ ax: -0.78, ay: -0.22, r: 0.38, drive: true }, { ax: 0.82, ay: -0.22, r: 0.38, drive: false }],
    susLen: 0.32, travel: 0.26, k: 14000, zeta: 0.5,
    torque: 260, maxSpeed: 25, reverse: 0.6, reaction: 1.0, airAcc: 9, airMax: 5, grip: 1.0, fuelUse: 0.8,
    hull: [[-0.85, -0.15], [0.85, -0.15], [0.6, 0.35], [-0.75, 0.3]],
    crash: [[0.05, 1.12, 0.22]],
  },
  traktori: {
    name: 'Traktori', price: 4000, desc: 'Hidas mutta vääntää ylös mistä vain.',
    mass: 380, w: 2.8, h: 1.4, wheelMass: 40,
    wheels: [{ ax: -0.75, ay: -0.25, r: 0.7, drive: true }, { ax: 1.05, ay: -0.55, r: 0.4, drive: false }],
    susLen: 0.3, travel: 0.2, k: 40000, zeta: 0.55,
    torque: 1000, maxSpeed: 14, reverse: 0.8, reaction: 0.55, airAcc: 3.5, airMax: 2.2, grip: 1.25, fuelUse: 0.9,
    hull: [[-1.3, -0.2], [1.5, -0.35], [1.5, 0.4], [0.3, 0.5], [-0.35, 1.45], [-1.3, 1.45]],
    crash: [], roof: [[-1.15, 1.25, 0.25], [-0.1, 1.25, 0.25]],
  },
  kirppu: {
    name: 'Hiekkakirppu', price: 5000, desc: 'Pitkäjousinen kevyt buggy hyppyihin.',
    mass: 190, w: 2.9, h: 0.9, wheelMass: 20,
    wheels: [{ ax: -1.05, ay: -0.2, r: 0.46, drive: true }, { ax: 1.1, ay: -0.2, r: 0.42, drive: false }],
    susLen: 0.42, travel: 0.36, k: 16000, zeta: 0.55,
    torque: 420, maxSpeed: 26, reverse: 0.7, reaction: 0.85, airAcc: 6.5, airMax: 3.8, grip: 1.0, fuelUse: 1.0,
    hull: [[-1.4, -0.2], [1.45, -0.15], [1.2, 0.3], [-1.3, 0.35], [-0.75, 1.15], [0.2, 1.15]],
    crash: [[-0.3, 0.95, 0.24]],
  },
  monkija: {
    name: 'Mönkijä', price: 7000, desc: 'Pieni ja ketterä nelivetomönkijä.',
    mass: 160, w: 2.0, h: 0.9, wheelMass: 18,
    wheels: [{ ax: -0.72, ay: -0.25, r: 0.4, drive: true }, { ax: 0.75, ay: -0.25, r: 0.4, drive: true }],
    susLen: 0.32, travel: 0.25, k: 18000, zeta: 0.55,
    torque: 260, maxSpeed: 23, reverse: 0.7, reaction: 0.85, airAcc: 7.5, airMax: 4.2, grip: 1.1, fuelUse: 0.85,
    hull: [[-1.0, -0.2], [1.0, -0.2], [0.95, 0.3], [-1.0, 0.3]],
    crash: [[-0.05, 1.15, 0.22]],
  },
  bussi: {
    name: 'Linja-auto', price: 9000, desc: 'Pitkä ja raskas – ylittää kuopat helposti.',
    mass: 700, w: 5.4, h: 1.8, wheelMass: 45,
    wheels: [{ ax: -1.85, ay: -0.45, r: 0.5, drive: true }, { ax: 1.85, ay: -0.45, r: 0.5, drive: true }],
    susLen: 0.32, travel: 0.22, k: 80000, zeta: 0.55,
    torque: 900, maxSpeed: 18, reverse: 0.7, reaction: 0.4, airAcc: 2.5, airMax: 1.6, grip: 1.0, fuelUse: 1.4,
    hull: [[-2.7, -0.45], [2.7, -0.45], [2.75, 1.4], [2.5, 1.65], [-2.7, 1.65]],
    crash: [], roof: [[-2.3, 1.4, 0.28], [-0.8, 1.4, 0.28], [0.8, 1.4, 0.28], [2.2, 1.38, 0.28]],
  },
  ralli: {
    name: 'Ralliauto', price: 12000, desc: 'Nopea ja pitävä nelivetoralliauto.',
    mass: 250, w: 3.2, h: 0.9, wheelMass: 20,
    wheels: [{ ax: -1.1, ay: -0.22, r: 0.38, drive: true }, { ax: 1.12, ay: -0.22, r: 0.38, drive: true }],
    susLen: 0.3, travel: 0.2, k: 30000, zeta: 0.6,
    torque: 360, maxSpeed: 30, reverse: 0.7, reaction: 0.7, airAcc: 5, airMax: 3, grip: 1.12, fuelUse: 1.1,
    hull: [[-1.6, -0.25], [1.65, -0.25], [1.6, 0.15], [0.6, 0.35], [-1.6, 0.4]],
    crash: [], roof: [[-0.7, 0.57, 0.26], [0.25, 0.55, 0.26]],
  },
  kelkka: {
    name: 'Moottorikelkka', price: 14000, desc: 'Kuningas lumella, kömpelö muualla.',
    mass: 200, w: 2.7, h: 0.8, wheelMass: 10,
    wheels: [
      { ax: -1.15, ay: -0.3, r: 0.22, drive: true }, { ax: -0.72, ay: -0.3, r: 0.22, drive: true },
      { ax: -0.3, ay: -0.3, r: 0.22, drive: true }, { ax: 1.1, ay: -0.38, r: 0.14, drive: false, grip: 0.1 },
    ],
    track: [0, 1, 2],
    susLen: 0.3, travel: 0.22, k: 9000, zeta: 0.55,
    torque: 150, maxSpeed: 24, reverse: 0.6, reaction: 0.8, airAcc: 6, airMax: 3.5, grip: 0.75, fuelUse: 0.95,
    stageGrip: { tunturi: 2.0 },
    hull: [[-1.35, -0.25], [1.3, -0.3], [1.1, 0.25], [-1.35, 0.3]],
    crash: [[-0.2, 1.05, 0.24]],
  },
  urheilu: {
    name: 'Urheiluauto', price: 15000, desc: 'Älyttömän nopea, mutta matala.',
    mass: 260, w: 3.4, h: 0.7, wheelMass: 20,
    wheels: [{ ax: -1.2, ay: -0.18, r: 0.36, drive: true }, { ax: 1.22, ay: -0.18, r: 0.36, drive: true }],
    susLen: 0.24, travel: 0.13, k: 38000, zeta: 0.6,
    torque: 420, maxSpeed: 37, reverse: 0.7, reaction: 0.6, airAcc: 4.5, airMax: 2.8, grip: 1.15, fuelUse: 1.2,
    hull: [[-1.7, -0.2], [1.75, -0.2], [1.7, 0.05], [0.3, 0.38], [-1.7, 0.3]],
    crash: [], roof: [[-0.65, 0.37, 0.22], [-0.1, 0.35, 0.22]],
  },
  kuuauto: {
    name: 'Kuuauto', price: 18000, desc: 'Kuusipyöräinen mönkijä kuun pinnalle.',
    mass: 240, w: 3.0, h: 1.0, wheelMass: 16,
    wheels: [{ ax: -1.2, ay: -0.3, r: 0.4, drive: true }, { ax: 0, ay: -0.3, r: 0.4, drive: true }, { ax: 1.2, ay: -0.3, r: 0.4, drive: true }],
    susLen: 0.38, travel: 0.3, k: 14000, zeta: 0.5,
    torque: 220, maxSpeed: 24, reverse: 0.75, reaction: 0.7, airAcc: 7, airMax: 3.5, grip: 1.0, fuelUse: 0.9,
    stageGrip: { kuu: 1.5 },
    hull: [[-1.55, -0.25], [1.55, -0.25], [1.4, 0.35], [-1.5, 0.35]],
    crash: [[0.1, 1.1, 0.26]],
  },
  monsteri: {
    name: 'Monsteriauto', price: 20000, desc: 'Valtavat renkaat jyräävät kaiken yli.',
    mass: 400, w: 3.4, h: 1.2, wheelMass: 55,
    wheels: [{ ax: -1.3, ay: -0.45, r: 0.78, drive: true }, { ax: 1.3, ay: -0.45, r: 0.78, drive: true }],
    susLen: 0.55, travel: 0.42, k: 30000, zeta: 0.45,
    torque: 900, maxSpeed: 23, reverse: 0.7, reaction: 0.75, airAcc: 4.5, airMax: 2.6, grip: 1.0, fuelUse: 1.35,
    hull: [[-1.7, -0.3], [1.7, -0.3], [1.7, 0.35], [1.0, 0.45], [0.8, 1.1], [-0.4, 1.12], [-1.7, 0.45]],
    crash: [], roof: [[-0.25, 0.87, 0.26], [0.6, 0.86, 0.26]],
  },
  panssari: {
    name: 'Panssarivaunu', price: 25000, desc: 'Teloilla kaikkialle. Raskas ja hidas.',
    mass: 700, w: 4.0, h: 1.3, wheelMass: 25,
    wheels: [-1.4, -0.7, 0, 0.7, 1.4].map(ax => ({ ax, ay: -0.45, r: 0.32, drive: true })),
    track: [0, 1, 2, 3, 4],
    susLen: 0.22, travel: 0.15, k: 30000, zeta: 0.6,
    torque: 280, maxSpeed: 15, reverse: 0.8, reaction: 0.4, airAcc: 2.5, airMax: 1.6, grip: 1.3, fuelUse: 1.3,
    hull: [[-2.0, -0.35], [2.0, -0.35], [2.05, 0.4], [-2.0, 0.45], [-0.9, 0.95], [0.7, 0.95]],
    crash: [[-0.1, 1.15, 0.3]],
  },
  retkeily: {
    name: 'Retkeilyauto', price: 8000, desc: 'Tilava retkiauto – kiikkerä mutta hauska.',
    mass: 520, w: 4.2, h: 1.9, wheelMass: 35,
    wheels: [{ ax: -1.45, ay: -0.4, r: 0.45, drive: true }, { ax: 1.45, ay: -0.4, r: 0.45, drive: true }],
    susLen: 0.32, travel: 0.22, k: 50000, zeta: 0.5,
    torque: 600, maxSpeed: 20, reverse: 0.7, reaction: 0.5, airAcc: 3, airMax: 2, grip: 1.0, fuelUse: 1.1,
    hull: [[-2.1, -0.4], [2.1, -0.4], [2.15, 0.6], [1.6, 1.55], [-2.1, 1.55]],
    crash: [], roof: [[-1.7, 1.27, 0.28], [-0.2, 1.27, 0.28], [1.3, 1.22, 0.28]],
  },
  chopper: {
    name: 'Chopper', price: 9500, desc: 'Pitkä ja matala moottoripyörä tyylillä.',
    mass: 170, w: 2.6, h: 1.0, wheelMass: 16,
    wheels: [{ ax: -1.05, ay: -0.25, r: 0.42, drive: true }, { ax: 1.35, ay: -0.25, r: 0.38, drive: false }],
    susLen: 0.3, travel: 0.18, k: 16000, zeta: 0.5,
    torque: 340, maxSpeed: 28, reverse: 0.5, reaction: 0.9, airAcc: 6, airMax: 3.5, grip: 1.0, fuelUse: 0.9,
    hull: [[-1.1, -0.15], [1.0, -0.15], [0.8, 0.35], [-1.0, 0.35]],
    crash: [[-0.35, 1.12, 0.22]],
  },
  hotrod: {
    name: 'Hot rod', price: 11000, desc: 'Takavetoinen hot rod. Paljon vääntöä!',
    mass: 260, w: 3.2, h: 1.0, wheelMass: 22,
    wheels: [{ ax: -1.15, ay: -0.18, r: 0.5, drive: true }, { ax: 1.2, ay: -0.3, r: 0.36, drive: false }],
    susLen: 0.3, travel: 0.2, k: 24000, zeta: 0.5,
    torque: 620, maxSpeed: 30, reverse: 0.6, reaction: 1.0, airAcc: 5, airMax: 3, grip: 1.05, fuelUse: 1.15,
    hull: [[-1.6, -0.25], [1.6, -0.3], [1.55, 0.15], [0.2, 0.35], [-1.6, 0.35]],
    crash: [[-0.45, 0.95, 0.24]],
  },
  poliisi: {
    name: 'Poliisiauto', price: 12500, desc: 'Nopea takavetoinen sedan vilkkuvaloilla.',
    mass: 300, w: 3.6, h: 1.1, wheelMass: 22,
    wheels: [{ ax: -1.2, ay: -0.25, r: 0.4, drive: true }, { ax: 1.25, ay: -0.25, r: 0.4, drive: false }],
    susLen: 0.3, travel: 0.18, k: 32000, zeta: 0.55,
    torque: 520, maxSpeed: 32, reverse: 0.7, reaction: 0.7, airAcc: 4.5, airMax: 2.8, grip: 1.05, fuelUse: 1.1,
    hull: [[-1.8, -0.3], [1.85, -0.3], [1.85, 0.15], [0.85, 0.32], [0.45, 0.85], [-0.9, 0.85], [-1.5, 0.4], [-1.8, 0.35]],
    crash: [], roof: [[-0.65, 0.6, 0.26], [0.25, 0.59, 0.26]],
  },
  paloauto: {
    name: 'Paloauto', price: 13000, desc: 'Pitkä ja raskas – tikkaat mukana.',
    mass: 750, w: 5.6, h: 1.9, wheelMass: 50,
    wheels: [{ ax: -1.9, ay: -0.45, r: 0.55, drive: true }, { ax: 2.0, ay: -0.45, r: 0.55, drive: true }],
    susLen: 0.32, travel: 0.22, k: 85000, zeta: 0.55,
    torque: 1000, maxSpeed: 19, reverse: 0.7, reaction: 0.4, airAcc: 2.3, airMax: 1.5, grip: 1.0, fuelUse: 1.4,
    hull: [[-2.8, -0.45], [2.8, -0.45], [2.85, 0.9], [2.2, 1.6], [1.0, 1.6], [1.0, 1.0], [-2.8, 1.0]],
    crash: [], roof: [[1.3, 1.35, 0.28], [2.0, 1.34, 0.28], [-0.7, 1.1, 0.26], [-2.4, 1.1, 0.26]],
  },
  formula: {
    name: 'Formula', price: 22000, desc: 'Kaikkein nopein – mutta maavara on olematon.',
    mass: 200, w: 3.6, h: 0.5, wheelMass: 18,
    wheels: [{ ax: -1.25, ay: -0.12, r: 0.36, drive: true }, { ax: 1.3, ay: -0.12, r: 0.36, drive: false }],
    susLen: 0.2, travel: 0.1, k: 30000, zeta: 0.65,
    torque: 700, maxSpeed: 42, reverse: 0.6, reaction: 0.5, airAcc: 4, airMax: 2.5, grip: 1.25, fuelUse: 1.3,
    hull: [[-1.8, -0.15], [1.85, -0.15], [1.8, 0.05], [-1.8, 0.3]],
    crash: [[-0.25, 0.55, 0.22]],
  },
  rekka: {
    name: 'Rekka', price: 24000, desc: 'Valtava vääntö – jyrää ylös mistä tahansa.',
    mass: 900, w: 4.2, h: 2.2, wheelMass: 60,
    wheels: [{ ax: -1.4, ay: -0.5, r: 0.6, drive: true }, { ax: 1.5, ay: -0.5, r: 0.6, drive: true }],
    susLen: 0.35, travel: 0.25, k: 110000, zeta: 0.55,
    torque: 1500, maxSpeed: 22, reverse: 0.7, reaction: 0.35, airAcc: 2, airMax: 1.3, grip: 1.05, fuelUse: 1.6,
    hull: [[-2.1, -0.5], [2.1, -0.5], [2.15, 0.7], [1.9, 1.9], [0.2, 1.95], [0.2, 0.4], [-2.1, 0.4]],
    crash: [], roof: [[0.55, 1.67, 0.3], [1.6, 1.62, 0.3]],
  },
  raketti: {
    name: 'Rakettiauto', price: 30000, desc: 'Rakettimoottori työntää eteenpäin kaasulla. Vie bensaa!',
    mass: 230, w: 3.0, h: 0.8, wheelMass: 20,
    wheels: [{ ax: -1.05, ay: -0.22, r: 0.4, drive: true }, { ax: 1.1, ay: -0.22, r: 0.4, drive: true }],
    susLen: 0.3, travel: 0.2, k: 26000, zeta: 0.55,
    torque: 280, maxSpeed: 26, thrust: 4.5, reverse: 0.7, reaction: 0.6, airAcc: 5, airMax: 3, grip: 1.0, fuelUse: 1.6,
    hull: [[-1.5, -0.25], [1.6, -0.2], [1.4, 0.25], [-1.5, 0.36]],
    crash: [[-0.3, 0.95, 0.24]],
  },
  juna: {
    name: 'Höyryjuna', price: 16000, desc: 'Pieni höyryveturi ja kaksi matkustajavaunua. Tuuttuut!',
    mass: 300, w: 2.8, h: 1.6, wheelMass: 22,
    wheels: [{ ax: -0.72, ay: -0.3, r: 0.38, drive: true }, { ax: 0.72, ay: -0.3, r: 0.38, drive: true }],
    susLen: 0.25, travel: 0.15, k: 30000, zeta: 0.55,
    torque: 560, maxSpeed: 20, reverse: 0.7, reaction: 0.55, airAcc: 3.5, airMax: 2.2, grip: 1.05, fuelUse: 1.2,
    hull: [[-1.35, -0.32], [1.45, -0.32], [1.45, 0.35], [-1.35, 0.4], [-1.4, 1.5], [-0.25, 1.5], [1.05, 1.55]],
    crash: [], roof: [[-1.2, 1.26, 0.28], [-0.45, 1.26, 0.28], [1.0, 1.32, 0.2]],
    hitch: [-1.5, -0.18],
    trailers: [{
        mass: 110, w: 2.1, h: 1.0, wheelMass: 14,
        wheels: [{ ax: -0.6, ay: -0.3, r: 0.32, drive: false }, { ax: 0.6, ay: -0.3, r: 0.32, drive: false }],
        susLen: 0.22, travel: 0.12, k: 14000, zeta: 0.6,
        hull: [[-1.0, -0.3], [1.0, -0.3], [1.0, 0.45], [-1.0, 0.45]],
        hitchFront: [1.2, -0.18], hitchBack: [-1.2, -0.18],
      }, {
        mass: 110, w: 2.1, h: 1.0, wheelMass: 14,
        wheels: [{ ax: -0.6, ay: -0.3, r: 0.32, drive: false }, { ax: 0.6, ay: -0.3, r: 0.32, drive: false }],
        susLen: 0.22, travel: 0.12, k: 14000, zeta: 0.6,
        hull: [[-1.0, -0.3], [1.0, -0.3], [1.0, 0.45], [-1.0, 0.45]],
        hitchFront: [1.2, -0.18], hitchBack: [-1.2, -0.18],
      }],
  },
};

export const VEHICLE_ORDER = Object.keys(VEHICLES).sort((a, b) => VEHICLES[a].price - VEHICLES[b].price);

// Volttikerroin: jokainen voltti nostaa kerrointa, kerroin nollautuu jos seuraavaa volttia ei tule ajoissa.
export const FLIP_BASE = 25;        // kolikkoa per voltti kertoimella 1
export const COMBO_TIME = 4.5;      // sekuntia laskeutumisesta seuraavaan volttiin
export const COMBO_MAX = 6;

export const UPGRADES = [
  { id: 'engine', name: 'Moottori', desc: 'Lisää vääntöä ja huippunopeutta' },
  { id: 'susp', name: 'Jousitus', desc: 'Auto ei pompi hypyn jälkeen' },
  { id: 'tires', name: 'Renkaat', desc: 'Parempi pito, muta ei hidasta' },
  { id: 'fuel', name: 'Tankki', desc: 'Bensa riittää pidempään' },
];
export const MAX_LVL = 10;
export const FUEL_SECONDS = 33; // tankin kesto perusautolla ilman päivityksiä

export const COLORS = ['#e53935', '#1e88e5', '#43a047', '#fdd835', '#8e24aa', '#fb8c00', '#00acc1', '#ec407a', '#6d4c41', '#546e7a'];

export function upgradeCost(vid, lvl) {
  const v = VEHICLES[vid];
  const base = 100 + v.price * 0.015;
  return Math.round(base * Math.pow(1.4, lvl) / 10) * 10;
}

// Virityksen vaikutus tasolla l: ensimmäiset tasot tuntuvat eniten (taso 1 = 18 %, 3 = 47 %, 5 = 68 %, 10 = 100 % koko hyödystä)
export const gain = l => (1 - Math.pow(0.86, l || 0)) / (1 - Math.pow(0.86, MAX_LVL));
// Autojen yleinen laiskuus: vääntö ja huippunopeus suhteessa autojen omiin arvoihin (1 = alkuperäinen),
// gain = kuinka paljon täysi moottoriviritys lisää vääntöä
export const LAZY = { torque: 0.9, speed: 0.92, gain: 1.1 };
export function applyUpgrades(def, lv = {}) {
  const e = gain(lv.engine), s = gain(lv.susp), t = gain(lv.tires), f = gain(lv.fuel);
  const susLen = def.susLen * (1 + 0.15 * s);
  return {
    mass: def.mass, wheelMass: def.wheelMass,
    torque: def.torque * LAZY.torque * (1 + LAZY.gain * e),
    maxSpeed: def.maxSpeed * LAZY.speed * (1 + 0.6 * e),
    airAcc: def.airAcc * (1 + 0.2 * e), airMax: def.airMax,
    // jousitus: pidempi joustovara, vahvempi vaimennus; soak = kuinka paljon laskeutumisesta imeytyy (0…1), ks. world.js
    k: def.k * (1 + 0.3 * s), zeta: def.zeta + 0.35 * s, susLen,
    travel: Math.min(susLen * 0.95, def.travel * (1 + 0.6 * s)), soak: s,
    grip: def.grip * (1 + 0.8 * t), mud: 1 / (1 + 1.3 * t), // mud: mudan ja pientareen vastuskerroin
    fuelUse: def.fuelUse / (1 + 2 * f),
    reverse: def.reverse, reaction: def.reaction,
    stageGrip: def.stageGrip || {},
    thrust: def.thrust || 0,
  };
}
// Autotallissa näytettävät luvut: mitä taso antaa
export function upgradeInfo(vid, stat, l) {
  const d = VEHICLES[vid], p = applyUpgrades(d, { [stat]: l }), pc = v => `+${Math.round(v * 100)} %`;
  switch (stat) {
    case 'engine': return `${Math.round(p.maxSpeed * 3.6)} km/h` + (l ? `, vääntö ${pc(p.torque / (d.torque * LAZY.torque) - 1)}` : '');
    case 'susp': return `joustoa ${Math.round(p.travel * 100)} cm` + (l ? `, pomppiminen −${Math.round(p.soak * 85)} %` : '');
    case 'tires': return l ? `pito ${pc(p.grip / d.grip - 1)}, mudan vastus −${Math.round((1 - p.mud) * 100)} %` : 'vakiorenkaat';
    case 'fuel': return `tankki riittää ${Math.round(FUEL_SECONDS / p.fuelUse)} s`;
  }
  return '';
}

// Pokaalipalkinnot: kun voittoja on kertynyt tietty määrä, saa kolikoita (kerran per raja)
export const TROPHY_REWARDS = [
  { wins: 5, coins: 1000 },
  { wins: 10, coins: 5000 },
  { wins: 25, coins: 15000 },
  { wins: 50, coins: 30000 },
  { wins: 100, coins: 60000 },
];

// Aloitusraha: uusi pelaaja saa heti, vanha kerran seuraavalla liittymisellä
export const START_COINS = 1000;
export const COIN_MUL = 1.6; // radalta kerättyjen kolikoiden arvokerroin (5/10/20/40 → 8/16/32/64)
// Katto kestää ROOF_HITS kaatumista. Viimeisellä se hajoaa: kuljettajan pää jää esille ja auto on siitä lähtien kuin avoauto.
// head = pään paikka [x, y, z sivulle], cut = korkeus, josta auto on poikki, x0/x1 = hajoava osa (oletus koko auto)
export const ROOF_HITS = 3;
export const BROKEN = {
  traktori: { head: [-0.52, 1.1, 0], cut: 0.72 }, retkeily: { head: [1.12, 1.02, -0.25], cut: 0.72 }, bussi: { head: [2.0, 1.12, -0.3], cut: 0.78 },
  ralli: { head: [-0.18, 0.68, -0.25], cut: 0.4 }, poliisi: { head: [-0.18, 0.7, -0.25], cut: 0.42 }, paloauto: { head: [1.7, 1.28, -0.3], cut: 0.98 },
  urheilu: { head: [-0.28, 0.54, -0.25], cut: 0.3 }, monsteri: { head: [0.15, 0.98, -0.25], cut: 0.62 }, rekka: { head: [1.35, 1.5, -0.3], cut: 1.12 },
  juna: { head: [-0.8, 1.12, 0], cut: 0.72, x0: -1.7, x1: 0.02 },
};
export const ROOF_TIME = 6; // s, jonka hytillinen auto saa olla katollaan ennen kuin se lasketaan kaatuneeksi

export const MODES = { distance: 'Pisin matka', race: 'Kisa maaliin' };
export const MODE_INFO = {
  distance: 'Kaverien kanssa viimeisenä ajossa oleva voittaa, muut järjestyvät ajetun matkan mukaan.',
  race: 'Ensimmäinen maalissa voittaa.',
};
export const WIN_MIN = 100; // m, jotka on vähintään ajettava palkintoja varten
// Ajotila: 3D = tiellä on leveys ja mutkat, ohjataan itse; 2D = perinteinen sivukuva
export const VIEWS = { '3d': '3D – takaa kuvattu', '2d': '2D – sivukuva' };
export const UPGRADE_RULES = { own: 'Omat päivitykset', none: 'Ei päivityksiä (tasapeli)', max: 'Kaikki täysillä' };
export const RACE_LENGTHS = [500, 1000, 2000, 3000, 5000];

// ---------- Lisävarusteet (kaikille ajoneuvoille) ----------
// item = kulutustavara (kpl), gear = pysyvä varuste
export const ACCESSORIES = [
  { id: 'nitro', kind: 'item', icon: '🔥', name: 'Ilokaasu', price: 1000, max: 99,
    desc: '2,5 s lisäpotku eteenpäin. Paina ajossa N₂O-nappia (tietokoneella N tai välilyönti).' },
  { id: 'helmet', kind: 'item', icon: '🪖', name: 'Turvakypärä', price: 1500, max: 99,
    desc: 'Pelastaa yhdestä kaatumisesta: auto nousee pystyyn ja ajo jatkuu. Kuluu automaattisesti.' },
  { id: 'spikes', kind: 'gear', icon: '⚙️', name: 'Piikkirenkaat', price: 6000,
    desc: 'Pysyvä: +25 % pito, liukkailla kentillä (jää, lumi, muta) +50 %.' },
  { id: 'tank', kind: 'gear', icon: '⛽', name: 'Lisätankki', price: 5000,
    desc: 'Pysyvä: bensa riittää 25 % pidempään.' },
  { id: 'magnet', kind: 'gear', icon: '🧲', name: 'Kolikkomagneetti', price: 8000,
    desc: 'Pysyvä: vetää lähellä olevat kolikot autoon.' },
];
export const NITRO_TIME = 2.5, NITRO_ACC = 9; // s, m/s²
export function applyGear(params, gear = [], stage) {
  if (gear.includes('spikes')) params.grip *= stage && stage.grip < 0.95 ? 1.5 : 1.25;
  if (gear.includes('tank')) params.fuelUse *= 0.8;
  return params;
}
