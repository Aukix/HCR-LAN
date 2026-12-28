// Mäkimestari LAN – varsinainen palvelin. Käynnistys: node server.js  (portti: PORT-ympäristömuuttuja, oletus 8080)
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import {
  VEHICLES, STAGES, UPGRADES, MAX_LVL, COLORS, MODES, VIEWS, UPGRADE_RULES, RACE_LENGTHS, TROPHY_REWARDS, upgradeCost, ACCESSORIES, START_COINS, WIN_MIN,
} from './public/shared/data.js';
import { makeQR, qrToText } from './public/shared/qr.js';
import { BOX_RULES } from './public/shared/items.js';
import { TUNE, tuneItem, cleanLook } from './public/shared/tune.js';
import { CUP_LENGTHS, CUP_REWARDS, TEAMS, TEAM_BONUS, TEAM_RULES, drawStages, givePoints, teamScores, cupOrder } from './public/shared/cup.js';
import { getCert } from './cert.js';
import { autoUpdate } from './update.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, 'public');
const DATA_DIR = path.join(ROOT, 'data');
const PROFILE_FILE = path.join(DATA_DIR, 'profiles.json');
const PORT = Number(process.env.PORT) || 8080;

// ---------- profiilit ----------
const own = (o, k) => (typeof k === 'string' || typeof k === 'number') && Object.hasOwn(o, k); // ei perittyjä avaimia ("constructor")
let profiles = Object.create(null);
if (fs.existsSync(PROFILE_FILE)) {
  try { Object.assign(profiles, JSON.parse(fs.readFileSync(PROFILE_FILE, 'utf8'))); } catch (e) {
    // rikkinäistä tiedostoa ei kirjoiteta yli: se jää talteen viereen
    const bak = `${PROFILE_FILE}.viallinen-${Date.now()}`;
    try { fs.copyFileSync(PROFILE_FILE, bak); } catch {}
    console.error(`Profiilitiedosto on viallinen (${e.message}). Kopio: ${bak}`);
  }
}
let saveTimer = null;
function writeProfiles() {
  clearTimeout(saveTimer); saveTimer = null;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(PROFILE_FILE + '.tmp', JSON.stringify(profiles, null, 1));
    fs.renameSync(PROFILE_FILE + '.tmp', PROFILE_FILE);
  } catch (e) { console.error('Profiilien tallennus epäonnistui:', e.message); }
}
function saveProfiles() { saveTimer ||= setTimeout(writeProfiles, 300); }
// ikkunan sulkeminen tai Ctrl+C heti kierroksen jälkeen ei hukkaa kolikoita
const quit = code => { if (saveTimer) writeProfiles(); process.exit(code); };
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => quit(0));
if (process.env.MM_CHILD) process.on('disconnect', () => quit(0)); // käynnistin suljettiin
// Ennätykset nollataan kerran, kun RECORDS kasvaa (2 = radat vaikeutuivat versiossa 3.1). Vanhat jäävät talteen omaan tiedostoonsa.
const RECORDS = 2;
{
  const old = Object.values(profiles).filter(p => p && p.records !== RECORDS), had = old.filter(p => Object.keys({ ...p.best, ...p.best3d }).length);
  if (had.length) {
    const file = path.join(DATA_DIR, `vanhat-ennatykset-${RECORDS - 1}.json`);
    try { if (!fs.existsSync(file)) fs.writeFileSync(file, JSON.stringify(had.map(p => ({ name: p.name, best: p.best, best3d: p.best3d })), null, 1)); } catch (e) { console.error('Vanhojen ennätysten kopiointi epäonnistui:', e.message); }
    console.log(`Ennätykset nollattu (${had.length} pelaajaa). Vanhat ovat tiedostossa data/${path.basename(file)}`);
  }
  for (const p of old) { p.best = {}; p.best3d = {}; p.records = RECORDS; }
  if (old.length) saveProfiles();
}
function getProfile(name) {
  const key = name.toLowerCase();
  if (!profiles[key]) profiles[key] = { name, coins: START_COINS, startGift: true, owned: ['maasturi'], selected: 'maasturi', upg: {}, best: {}, records: RECORDS, color: null };
  const p = profiles[key];
  if (!p.startGift) { p.startGift = 'uusi'; p.coins += START_COINS; } // ennen aloitusrahaa luodut profiilit saavat sen kerran
  p.wins ||= 0;
  p.trophyRewards ||= [];
  p.best3d ||= {};  // 3D-tilan ennätykset erikseen (rata on eri kuin sivukuvassa)
  p.items ||= {};   // lisävarusteet: kulutustavarat (kpl)
  p.gear ||= [];    // lisävarusteet: pysyvät
  p.tuned = Array.isArray(p.tuned) ? p.tuned : []; // tuunaus: ostetut ('maali:kulta') ja käytössä olevat
  p.look = cleanLook(p.look, p.tuned);
  p.owned = p.owned.filter(v => own(VEHICLES, v));
  if (!p.owned.includes('maasturi')) p.owned.unshift('maasturi');
  if (!VEHICLES[p.selected] || !p.owned.includes(p.selected)) p.selected = 'maasturi';
  return p;
}

// ---------- staattiset tiedostot ----------
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
};
function onRequest(req, res) {
  let url;
  try { url = decodeURIComponent((req.url || '/').split('?')[0]); } catch { url = '\0'; }
  if (url.includes('\0')) { res.writeHead(400); return res.end(); } // virheellinen osoite ei saa kaataa palvelinta
  if (url === '/') url = '/index.html';
  // Ylläpito (vain palvelinkoneelta): /api/admin/coins?name=Aulis&add=5000
  if (url === '/api/admin/coins') {
    const q = new URL(req.url, 'http://x').searchParams;
    const key = String(q.get('name') || '').toLowerCase(), add = Math.trunc(Number(q.get('add')) || 0);
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-cache' });
    if (!isLocal(req.socket.remoteAddress)) return res.end(JSON.stringify({ error: 'vain palvelinkoneelta' }));
    const pr = profiles[key];
    if (!pr || !add) return res.end(JSON.stringify({ error: 'profiilia ei löydy tai summa puuttuu' }));
    pr.coins = Math.max(0, pr.coins + add);
    saveProfiles();
    for (const pl of players.values()) if (pl.profile === pr) { sendProfile(pl); pl.ws.send({ t: 'feed', text: `🎁 Sait ${add} kolikkoa!` }); }
    console.log(`* ${pr.name}: ${add > 0 ? '+' : ''}${add} kolikkoa (nyt ${pr.coins})`);
    return res.end(JSON.stringify({ name: pr.name, coins: pr.coins }));
  }
  if (url === '/api/version') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' });
    return res.end(JSON.stringify({ ver: version() }));
  }
  if (url === '/api/addr') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' });
    return res.end(JSON.stringify({ addresses: lanAddresses(), secure: !!secure }));
  }
  const file = path.normalize(path.join(PUBLIC, url));
  if (!file.startsWith(PUBLIC + path.sep)) { res.writeHead(403); return res.end(); }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404); return res.end('Ei löydy'); }
    const head = { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache', ETag: `"${st.size.toString(36)}-${Math.round(st.mtimeMs).toString(36)}"` };
    if (req.headers['if-none-match'] === head.ETag) { res.writeHead(304, head); return res.end(); } // puhelin lataa vain muuttuneet
    fs.readFile(file, (e, data) => {
      if (e) { res.writeHead(500); return res.end(); }
      res.writeHead(200, head); res.end(data);
    });
  });
}
const server = http.createServer(onRequest);

// ---------- minimaalinen WebSocket ----------
class WsConn {
  constructor(socket) {
    this.sock = socket; this.seen = Date.now(); this.ip = socket.remoteAddress; this.buf = Buffer.alloc(0); this.frags = []; this.fragOp = 0; this.open = true;
    this.onmessage = () => {}; this.onclose = () => {};
    socket.on('data', d => { this.seen = Date.now(); this.buf = Buffer.concat([this.buf, d]); try { this.parse(); } catch { this.close(); } });
    socket.on('close', () => this.closed());
    socket.on('end', () => this.closed());
    socket.on('error', () => this.closed());
  }
  closed() { if (!this.open) return; this.open = false; this.onclose(); }
  parse() {
    for (;;) {
      const b = this.buf;
      if (b.length < 2) return;
      const fin = b[0] & 0x80, op = b[0] & 0x0f, masked = b[1] & 0x80;
      let len = b[1] & 0x7f, off = 2;
      if (len === 126) { if (b.length < 4) return; len = b.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (b.length < 10) return; len = Number(b.readBigUInt64BE(2)); off = 10; }
      if (len > 1 << 20) throw new Error('liian iso');
      const maskOff = off; if (masked) off += 4;
      if (b.length < off + len) return;
      const payload = Buffer.from(b.subarray(off, off + len));
      if (masked) for (let i = 0; i < len; i++) payload[i] ^= b[maskOff + (i & 3)];
      this.buf = b.subarray(off + len);
      if (op === 0x8) { this.sendRaw(0x88, Buffer.alloc(0)); this.sock.end(); this.closed(); return; }
      if (op === 0x9) { this.sendRaw(0x8a, payload); continue; }
      if (op === 0xa) continue;
      if (op !== 0) { this.fragOp = op; this.frags = []; }
      this.frags.push(payload);
      if (fin) {
        const msg = Buffer.concat(this.frags); this.frags = [];
        if (this.fragOp === 1) try { this.onmessage(msg.toString('utf8')); } catch (e) { console.error('Virhe viestin käsittelyssä:', e); }
      }
    }
  }
  sendRaw(b0, p) {
    if (!this.open || this.sock.destroyed) return;
    let h;
    if (p.length < 126) h = Buffer.from([b0, p.length]);
    else if (p.length < 65536) { h = Buffer.alloc(4); h[0] = b0; h[1] = 126; h.writeUInt16BE(p.length, 2); }
    else { h = Buffer.alloc(10); h[0] = b0; h[1] = 127; h.writeBigUInt64BE(BigInt(p.length), 2); }
    this.sock.write(Buffer.concat([h, p]));
  }
  send(obj) { this.sendRaw(0x81, Buffer.from(JSON.stringify(obj))); }
  close() { try { this.sock.destroy(); } catch {} this.closed(); }
}

const onUpgrade = (req, socket) => {
  socket.on('error', () => {});
  const key = req.headers['sec-websocket-key'];
  if (!key || String(req.headers.upgrade).toLowerCase() !== 'websocket') return socket.destroy();
  const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');
  socket.setNoDelay(true);
  onConnect(new WsConn(socket), isLocal(req.socket.remoteAddress));
};
server.on('upgrade', onUpgrade);

// Onko yhteys tältä samalta koneelta (palvelinkone = aina isäntä)
function isLocal(addr) {
  const a = String(addr || '').replace(/^::ffff:/, '');
  if (a === '::1' || a.startsWith('127.')) return true;
  for (const list of Object.values(os.networkInterfaces())) for (const i of list || []) if (i.address === a) return true;
  return false;
}

// Pelaaja nimeltä "Isäntä" on aina pelin isäntä ja oletuksena katsoja.
// Ylläpito-oikeudet (kolikoiden anto) vain kun Isäntä pelaa palvelinkoneelta – kaverit eivät voi ottaa nimeä ja jakaa rahaa.
const MASTER = 'isäntä';
const isMaster = p => !!p.name && p.name.toLowerCase() === MASTER;
const hostRank = p => (isMaster(p) ? 2 : 0) + (p.local ? 1 : 0);
const isAdmin = p => isMaster(p) && p.local;

// ---------- peli ----------
const players = new Map(); // id -> pelaaja
let nextId = 1;
const room = {
  phase: 'lobby', // lobby | running | results
  hostId: null,
  settings: { stage: 'niitty', view: '3d', mode: 'distance', raceLen: 1000, upgrades: 'own', cup: 0, teams: 0, boxes: 0 },
  oils: new Map(), itemId: 0, // esineet radalla: öljyläiköt { from, name }
  cup: null, // käynnissä oleva cup: { n, i, base, stages, tab: Map(profiili → rivi), team, over }
  seed: 1, round: 0, startedAt: 0, results: null, parts: [],
};

// Kotiverkon osoitteet, todennäköisin ensin (192.168.x > 10.x > 172.16–31.x > muut)
function lanAddresses() {
  const rank = ip => ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1
    : /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ? 2 : ip.startsWith('169.254.') ? 9 : 5;
  const ips = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) for (const a of list || []) {
    if (a.family !== 'IPv4' && a.family !== 4) continue;
    if (a.internal) continue;
    const virt = /vethernet|virtualbox|vmware|hyper-v|wsl|docker|tailscale|zerotier|vpn/i.test(name) ? 3 : 0;
    ips.push({ ip: a.address, r: rank(a.address) + virt });
  }
  ips.sort((a, b) => a.r - b.r);
  return ips.map(a => `http://${a.ip}:${PORT}`);
}

// Pelitiedostojen versio = uusimman tiedoston muokkausaika (puhelimet huomaavat päivityksen)
let verCache = { t: 0, v: '' };
function version() {
  if (Date.now() - verCache.t < 3000) return verCache.v;
  let max = 0;
  const walk = d => { for (const f of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, f.name);
    if (f.isDirectory()) walk(p); else max = Math.max(max, fs.statSync(p).mtimeMs);
  } };
  try { walk(PUBLIC); } catch {}
  verCache = { t: Date.now(), v: String(Math.round(max)) };
  return verCache.v;
}

function lobbyState() {
  return {
    t: 'lobby', phase: room.phase, hostId: room.hostId, settings: room.settings, round: room.round,
    players: [...players.values()].filter(p => p.name).map(p => ({
      id: p.id, name: p.name, color: p.color, vehicle: vehOf(p), wins: p.profile.wins || 0, spectator: !!p.spectator, coins: p.profile.coins, inRace: room.parts.includes(p.id) && !p.done,
      team: p.team ?? null, cups: p.profile.cups || 0,
    })),
    results: room.phase === 'results' ? room.results : null,
    cup: cupView(),
    addresses: lanAddresses(),
    ver: version(),
  };
}
function broadcast(obj, except) { for (const p of players.values()) if (p.name && p !== except) p.ws.send(obj); }
function sendProfile(p) { p.ws.send({ t: 'profile', profile: p.profile, free: p.freeVeh || null, admin: isAdmin(p) }); }
function feed(text) { broadcast({ t: 'feed', text }); }

function pickColor(wanted) {
  const used = new Set([...players.values()].map(p => p.color));
  if (wanted && COLORS.includes(wanted) && !used.has(wanted)) return wanted;
  return COLORS.find(c => !used.has(c)) || COLORS[Math.floor(Math.random() * COLORS.length)];
}

// Täydet tehot -kierroksella saa ajaa millä tahansa ajoneuvolla (myös ostamattomalla)
const vehOf = p => room.settings.upgrades === 'max' && p.freeVeh ? p.freeVeh : p.profile.selected;

function upgradesFor(p) {
  const r = room.settings.upgrades;
  const v = vehOf(p);
  if (r === 'none') return {};
  if (r === 'max') return Object.fromEntries(UPGRADES.map(u => [u.id, MAX_LVL]));
  return { ...(p.profile.upg[v] || {}) };
}

// ---------- cup ja joukkueet ----------
function cupView() {
  const c = room.cup;
  if (!c) return null;
  return { i: c.i, n: c.n, over: c.over, next: c.over ? null : c.stages[c.i], stages: c.stages, table: cupOrder(c.tab.values()), team: c.team };
}
function endCup(text) {
  if (!room.cup) return;
  if (text && !room.cup.over) feed(text);
  room.settings.stage = room.cup.base; // aulaan jää isännän valitsema kenttä
  room.cup = null;
}
// Joukkueettomat pienempään joukkueeseen
function balanceTeams(shuffle = false) {
  const all = [...players.values()].filter(p => p.name && !p.spectator);
  if (shuffle) { for (const p of all) p.team = null; all.sort(() => Math.random() - 0.5); }
  for (const p of all) if (p.team !== 0 && p.team !== 1) { const n = [0, 1].map(t => all.filter(q => q.team === t).length); p.team = n[0] <= n[1] ? 0 : 1; }
}
function startRound() {
  const s = room.settings;
  if (room.cup?.over || !s.cup) endCup();
  if (s.cup && !room.cup) room.cup = { n: s.cup, i: 0, base: s.stage, stages: drawStages(s.stage, Object.keys(STAGES), s.cup), tab: new Map(), team: [0, 0], over: false };
  if (room.cup) s.stage = room.cup.stages[room.cup.i];
  if (s.teams) balanceTeams();
  room.round++; room.oils.clear();
  room.seed = (Math.random() * 2 ** 31) >>> 0;
  room.phase = 'running';
  room.startedAt = Date.now() + 3000;
  room.results = null;
  room.parts = [...players.values()].filter(p => p.name && !p.spectator).map(p => p.id);
  room.started = room.parts.length;
  const parts = [];
  for (const id of room.parts) {
    const p = players.get(id);
    Object.assign(p, { done: false, dist: 0, time: null, reason: null, coinsRound: 0, state: null, stAt: 0, raceVeh: vehOf(p), raceTeam: s.teams ? p.team : null });
    const r = room.settings.upgrades;
    const gear = r === 'none' ? [] : r === 'max' ? ACCESSORIES.filter(a => a.kind === 'gear').map(a => a.id) : [...p.profile.gear];
    parts.push({ id, name: p.name, color: p.color, vehicle: vehOf(p), upg: upgradesFor(p), gear, items: r !== 'none', team: p.raceTeam, look: p.profile.look });
  }
  broadcast({ t: 'start', seed: room.seed, settings: room.settings, countdown: 3, parts, round: room.round, cup: room.cup && { i: room.cup.i + 1, n: room.cup.n } });
  broadcast(lobbyState());
}

// Oma ennätys talteen (vain Pisin matka)
function saveBest(p) {
  const st = room.settings.stage, is3d = room.settings.view === '3d', best = is3d ? p.profile.best3d : p.profile.best;
  if (room.settings.mode !== 'distance' || p.dist <= (best[st] || 0)) return;
  best[st] = Math.round(p.dist);
  feed(`${p.name} teki uuden ennätyksen: ${Math.round(p.dist)} m (${STAGES[st].name}${is3d ? ', 3D' : ''})!`);
}
function finishPlayer(p, dist, reason) {
  p.done = true;
  p.dist = Math.max(p.dist, Math.min(1e6, Number(dist) || 0));
  p.reason = reason;
  if (reason === 'finish') p.time = Math.max(0, (Date.now() - room.startedAt) / 1000);
  saveBest(p); saveProfiles();
  const why = { crash: 'kaatui', fuel: 'bensa loppui', finish: `maalissa ${p.time?.toFixed(1)} s`, quit: 'luovutti', last: 'viimeisenä ajossa' }[reason];
  feed(`${p.name} – ${why} (${Math.round(p.dist)} m)`);
  checkLast(); checkRoundEnd();
  broadcast(lobbyState());
}
// Pisin matka: kun kaikki muut ovat ulkona, kierros päättyy – viimeinen ei voi ajaa ja kerätä kolikoita loputtomiin.
// Kuljettajan laite lähettää ensin viimeiset kolikot ja matkan; jos se ei vastaa, palvelin päättää itse.
// Edellisen kierroksen viestejä voi olla vielä matkalla, kun uusi alkaa: ne tunnistetaan kierroksen numerosta
const thisRound = m => m.r == null || m.r === room.round;
function checkLast() {
  if (room.phase !== 'running' || room.settings.mode !== 'distance' || room.started < 2) return; // myös poistuneet ovat ulkona
  const left = room.parts.map(id => players.get(id)).filter(p => p && !p.done);
  if (left.length !== 1) return;
  const p = left[0], round = room.round;
  p.survivor = round; // viimeinen ajossa = voittaja, vaikka joku muu olisi ehtinyt pidemmälle
  if (p.lastCall === round || p.dist < WIN_MIN) return; // saa ajaa vielä palkintorajan yli, jos muut kaatuivat heti alussa
  p.lastCall = round;
  p.ws.send({ t: 'last' });
  setTimeout(() => { if (room.phase === 'running' && room.round === round && !p.done && players.has(p.id)) finishPlayer(p, p.dist, 'last'); }, 5000);
}

function checkRoundEnd(force = false) {
  if (room.phase !== 'running') return;
  const active = room.parts.map(id => players.get(id)).filter(Boolean);
  if (!force && active.some(p => !p.done)) return;
  for (const p of active) if (!p.done) saveBest(p); // isäntä lopetti kesken: ajettu matka lasketaan silti
  const race = room.settings.mode === 'race';
  const list = active.map(p => ({
    id: p.id, name: p.name, color: p.color, vehicle: p.raceVeh || vehOf(p), // millä ajettiin, ei mikä on nyt valittuna
    dist: Math.round(p.dist), time: p.time, reason: p.done ? p.reason : 'kesken', coins: p.coinsRound, bonus: 0, team: p.raceTeam,
  }));
  // Pisin matka: voittaja on viimeisenä ajossa ollut (isännän lopettaessa ajossa olevista pisimmällä oleva), muut matkan mukaan
  const alive = race || room.started < 2 ? [] : active.filter(p => p.survivor === room.round || !p.done).sort((a, b) => (b.survivor === room.round) - (a.survivor === room.round) || b.dist - a.dist);
  const winner = alive[0]?.id;
  if (alive[0]?.survivor === room.round) list.find(r => r.id === winner).reason = 'last';
  list.sort((a, b) => {
    if (a.id === winner || b.id === winner) return a.id === winner ? -1 : 1;
    if (race) {
      const af = a.time != null, bf = b.time != null;
      if (af && bf) return a.time - b.time;
      if (af !== bf) return af ? -1 : 1;
    }
    return b.dist - a.dist;
  });
  // Bonukset ja pokaali vain oikeasti ajaneille (vähintään 100 m tai maalissa)
  const ok = r => r.dist >= WIN_MIN || r.reason === 'finish';
  if (list.length >= 2) {
    const bonus = [300, 150, 75];
    list.forEach((r, i) => {
      r.bonus = ok(r) ? bonus[i] || 0 : 0;
      const p = players.get(r.id);
      if (p && r.bonus) { p.profile.coins += r.bonus; sendProfile(p); }
    });
    const w = ok(list[0]) ? players.get(list[0].id) : null;
    if (w) {
      const pr = w.profile;
      pr.wins = (pr.wins || 0) + 1;
      for (const r of TROPHY_REWARDS) {
        if (pr.wins >= r.wins && !pr.trophyRewards.includes(r.wins)) {
          pr.trophyRewards.push(r.wins);
          pr.coins += r.coins;
          w.award = { wins: r.wins, coins: r.coins };
          feed(`🏆 ${w.name} saavutti ${r.wins} pokaalia ja sai ${r.coins} kolikkoa!`);
        }
      }
      sendProfile(w);
    }
  }
  givePoints(list);
  const teams = room.settings.teams ? teamScores(list) : null;
  if (teams) {
    if (teams.win >= 0) for (const r of list) if (r.team === teams.win && ok(r)) { const p = players.get(r.id); if (p) { p.profile.coins += TEAM_BONUS; r.bonus += TEAM_BONUS; sendProfile(p); } }
    feed(teams.win < 0 ? `Joukkuekisa päättyi tasan ${teams.score[0]}–${teams.score[1]}` : `${TEAMS[teams.win].name} voittivat joukkuekisan ${Math.max(...teams.score)}–${Math.min(...teams.score)}!`);
  }
  if (room.cup) cupRound(list, teams);
  saveProfiles();
  room.results = list;
  room.phase = 'results'; room.endedAt = Date.now();
  room.parts = [];
  broadcast({ t: 'results', results: list, settings: room.settings, teams, cup: cupView() });
  for (const p of players.values()) if (p.award) { p.ws.send({ t: 'award', ...p.award, total: p.profile.wins }); p.award = null; }
  broadcast(lobbyState());
}

// Osakilpailun pisteet cup-taulukkoon; viimeisen jälkeen palkinnot
function cupRound(list, teams) {
  const c = room.cup;
  list.forEach((r, i) => {
    const pr = players.get(r.id)?.profile;
    if (!pr) return;
    let e = c.tab.get(pr);
    if (!e) c.tab.set(pr, (e = { pts: 0, wins: 0 }));
    Object.assign(e, { id: r.id, name: r.name, color: r.color, team: r.team, got: r.pts, lastPos: i });
    e.pts += r.pts; if (i === 0 && r.pts) e.wins++;
  });
  for (const [, e] of c.tab) if (!list.some(r => r.id === e.id)) e.got = 0;
  if (teams) teams.score.forEach((s, i) => { c.team[i] += s; });
  c.i++;
  if (c.i < c.n) return;
  c.over = true;
  const tab = cupOrder(c.tab.values());
  if (tab.length >= 2) tab.slice(0, 3).forEach((e, i) => {
    if (!e.pts) return;
    e.reward = CUP_REWARDS[i];
    const pr = [...c.tab].find(([, v]) => v === e)[0];
    pr.coins += e.reward;
    if (i === 0) pr.cups = (pr.cups || 0) + 1;
    for (const p of players.values()) if (p.profile === pr) sendProfile(p);
  });
  feed(`🏅 ${tab[0].name} voitti cupin ${tab[0].pts} pisteellä!`);
}

function onConnect(ws, local = false) {
  const p = { id: nextId++, ws, local, name: null, color: null, profile: null, done: true, dist: 0, state: null, freeVeh: null };
  players.set(p.id, p);

  ws.onclose = () => {
    players.delete(p.id);
    if (!p.name) return;
    console.log(`- ${p.name} poistui`);
    if (room.hostId === p.id) {
      const named = [...players.values()].filter(q => q.name);
      const next = named.slice().sort((a, b) => hostRank(b) - hostRank(a))[0];
      room.hostId = next ? next.id : null;
      if (next) feed(`👑 ${next.name} on nyt isäntä`);
    }
    if (room.phase === 'running' && room.parts.includes(p.id) && !p.done) { saveBest(p); saveProfiles(); } // ajettu matka jää talteen
    room.parts = room.parts.filter(id => id !== p.id);
    if (room.phase === 'running' && room.parts.length === 0) { room.phase = 'lobby'; }
    if (![...players.values()].some(q => q.name)) endCup(); // kaikki lähtivät
    feed(`${p.name} poistui pelistä`);
    checkLast(); checkRoundEnd();
    broadcast(lobbyState());
  };

  ws.onmessage = raw => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (typeof m !== 'object' || !m) return;
    const isHost = room.hostId === p.id;

    if (m.t === 'hello') {
      if (p.name) return; // on jo mukana
      const name = String(m.name || '').replace(/[<>]/g, '').trim().slice(0, 16);
      if (!name) return ws.send({ t: 'error', text: 'Anna nimi' });
      // sama puhelin palaa katkoksen jälkeen: vanha, hiljentynyt yhteys väistyy
      const old = [...players.values()].find(q => q !== p && q.name && q.name.toLowerCase() === name.toLowerCase());
      if (old && old.ws.ip === ws.ip && Date.now() - old.ws.seen > 7000) old.ws.close();
      if ([...players.values()].some(q => q !== p && q.name && q.name.toLowerCase() === name.toLowerCase())) {
        return ws.send({ t: 'error', text: 'Nimi on jo käytössä tässä pelissä' });
      }
      p.name = name;
      p.profile = getProfile(name);
      p.color = pickColor(m.color || p.profile.color);
      p.profile.color = p.color;
      const curHost = players.get(room.hostId);
      if (isMaster(p)) p.spectator = true;
      if (!curHost || hostRank(p) > hostRank(curHost)) {
        room.hostId = p.id;
        if (curHost) feed(`👑 ${name} on nyt isäntä`);
      }
      saveProfiles();
      console.log(`+ ${name} liittyi`);
      ws.send({ t: 'welcome', id: p.id, profile: p.profile, admin: isAdmin(p), local: p.local });
      if (room.settings.teams) balanceTeams();
      if (room.phase === 'running') {
        ws.send({
          t: 'spectate', seed: room.seed, settings: room.settings,
          parts: room.parts.map(id => players.get(id)).filter(Boolean).map(q => ({ id: q.id, name: q.name, color: q.color, vehicle: q.raceVeh || vehOf(q), team: q.raceTeam, look: q.profile.look })),
        });
      }
      if (p.profile.startGift === 'uusi') { p.profile.startGift = true; ws.send({ t: 'feed', text: `🎁 Aloitusraha: +${START_COINS} kolikkoa!` }); }
      feed(`${name} liittyi peliin`);
      broadcast(lobbyState());
      return;
    }
    if (!p.name) return;

    switch (m.t) {
      case 'rename': {
        const name = String(m.name || '').replace(/[<>]/g, '').trim().slice(0, 16);
        if (!name) { ws.send({ t: 'renameError', text: 'Anna nimi' }); break; }
        const oldKey = p.name.toLowerCase(), newKey = name.toLowerCase();
        if (newKey !== oldKey) {
          if (profiles[newKey]) { ws.send({ t: 'renameError', text: 'Tällä nimellä on jo toinen profiili' }); break; }
          if ([...players.values()].some(q => q !== p && q.name && q.name.toLowerCase() === newKey)) { ws.send({ t: 'renameError', text: 'Nimi on jo käytössä' }); break; }
          profiles[newKey] = p.profile;
          delete profiles[oldKey];
        }
        const old = p.name;
        p.name = name; p.profile.name = name;
        saveProfiles();
        ws.send({ t: 'renamed', name });
        sendProfile(p);
        if (old !== name) feed(`${old} vaihtoi nimekseen ${name}`);
        // nimen vaihto Isännäksi (tai pois) päivittää isännyyden
        const curH = players.get(room.hostId);
        if (curH && curH !== p && hostRank(p) > hostRank(curH)) { room.hostId = p.id; feed(`👑 ${name} on nyt isäntä`); }
        if (isMaster(p)) p.spectator = true;
        broadcast(lobbyState());
        break;
      }
      case 'color':
        if (COLORS.includes(m.color) && ![...players.values()].some(q => q !== p && q.color === m.color)) {
          p.color = m.color; p.profile.color = m.color; saveProfiles(); broadcast(lobbyState());
        }
        break;
      case 'vehicle':
        if (own(VEHICLES, m.v) && p.profile.owned.includes(m.v)) {
          p.profile.selected = m.v; p.freeVeh = null; saveProfiles(); sendProfile(p); broadcast(lobbyState());
        } else if (own(VEHICLES, m.v) && room.settings.upgrades === 'max') {
          p.freeVeh = m.v; sendProfile(p); broadcast(lobbyState());
        }
        break;
      case 'admin': { // Isännän ylläpito: kolikoiden anto/vähennys
        if (!isAdmin(p)) { ws.send({ t: 'feed', text: 'Ylläpito vain Isännälle palvelinkoneelta' }); break; }
        const target = [...players.values()].find(q => q.id === Number(m.id) && q.name);
        const add = Math.trunc(Number(m.add) || 0);
        if (!target || !add || Math.abs(add) > 100000) break;
        target.profile.coins = Math.max(0, target.profile.coins + add);
        saveProfiles(); sendProfile(target);
        target.ws.send({ t: 'feed', text: add > 0 ? `🎁 Isäntä antoi sinulle ${add} kolikkoa!` : `Isäntä vähensi ${-add} kolikkoa` });
        ws.send({ t: 'feed', text: `${target.name}: ${add > 0 ? '+' : ''}${add} kolikkoa (nyt ${target.profile.coins})` });
        console.log(`* Isäntä → ${target.name}: ${add} (nyt ${target.profile.coins})`);
        broadcast(lobbyState());
        break;
      }
      case 'use': { // kulutustavaran käyttö kesken kierroksen (ilokaasu, kypärä)
        const it = ACCESSORIES.find(a => a.id === m.item && a.kind === 'item');
        if (!it || room.phase !== 'running' || !room.parts.includes(p.id) || room.settings.upgrades === 'none') break;
        if ((p.profile.items[it.id] || 0) > 0) { p.profile.items[it.id]--; saveProfiles(); sendProfile(p); }
        break;
      }
      case 'sell': { // myynti puoleen ostohintaan; vakioautoa (maasturi) ei voi myydä
        const pr = p.profile, v = m.v;
        if (!own(VEHICLES, v) || v === 'maasturi' || !pr.owned.includes(v)) break;
        const refund = Math.floor(VEHICLES[v].price / 2);
        pr.owned = pr.owned.filter(x => x !== v);
        delete pr.upg[v];
        if (pr.selected === v) pr.selected = 'maasturi';
        pr.coins += refund;
        saveProfiles(); sendProfile(p); broadcast(lobbyState());
        ws.send({ t: 'feed', text: `Myit ajoneuvon ${VEHICLES[v].name}: +${refund} kolikkoa` });
        console.log(`$ ${p.name} myi ${v} (+${refund})`);
        break;
      }
      case 'buy': {
        const pr = p.profile;
        if (m.kind === 'vehicle' && own(VEHICLES, m.v) && !pr.owned.includes(m.v)) {
          const cost = VEHICLES[m.v].price;
          if (pr.coins >= cost) { pr.coins -= cost; pr.owned.push(m.v); pr.selected = m.v; p.freeVeh = null; }
        } else if (m.kind === 'acc') {
          const a = ACCESSORIES.find(x => x.id === m.id);
          if (!a || pr.coins < a.price) { /* ei rahaa */ }
          else if (a.kind === 'item' && (pr.items[a.id] || 0) < a.max) { pr.coins -= a.price; pr.items[a.id] = (pr.items[a.id] || 0) + 1; }
          else if (a.kind === 'gear' && !pr.gear.includes(a.id)) { pr.coins -= a.price; pr.gear.push(a.id); }
        } else if (m.kind === 'tune') { // ostettu otetaan heti käyttöön
          const i = tuneItem(m.cat, m.id), key = `${m.cat}:${m.id}`;
          if (i?.price && !pr.tuned.includes(key) && pr.coins >= i.price) { pr.coins -= i.price; pr.tuned.push(key); pr.look = { ...pr.look, [m.cat]: i.id }; }
        } else if (m.kind === 'upg' && own(VEHICLES, m.v) && pr.owned.includes(m.v) && UPGRADES.some(u => u.id === m.stat)) {
          const lv = (pr.upg[m.v] ||= {});
          const cur = lv[m.stat] || 0;
          if (cur < MAX_LVL) {
            const cost = upgradeCost(m.v, cur);
            if (pr.coins >= cost) { pr.coins -= cost; lv[m.stat] = cur + 1; }
          }
        }
        saveProfiles(); sendProfile(p); broadcast(lobbyState());
        break;
      }
      case 'look': // tuunauksen vaihto jo ostetuista
        if (own(TUNE, m.cat)) { p.profile.look = cleanLook({ ...p.profile.look, [m.cat]: m.id }, p.profile.tuned); saveProfiles(); sendProfile(p); }
        break;
      case 'honk': { // tuuttaus kuuluu kaikille ajajille
        const now = Date.now();
        if (room.phase !== 'running' || !room.parts.includes(p.id) || p.done || now - (p.honkAt || 0) < 700) break;
        p.honkAt = now;
        for (const q of players.values()) if (q !== p && q.name) q.ws.send({ t: 'honk', id: p.id });
        break;
      }
      case 'settings':
        if (!isHost || room.phase === 'running') break;
        endCup('Cup keskeytettiin');
        if (own(CUP_LENGTHS, m.cup)) room.settings.cup = Number(m.cup);
        if (own(TEAM_RULES, m.teams)) { room.settings.teams = Number(m.teams); if (room.settings.teams) balanceTeams(); }
        if (own(BOX_RULES, m.boxes)) room.settings.boxes = Number(m.boxes);
        if (own(STAGES, m.stage)) room.settings.stage = m.stage;
        if (own(MODES, m.mode)) room.settings.mode = m.mode;
        if (own(VIEWS, m.view)) room.settings.view = m.view;
        if (RACE_LENGTHS.includes(Number(m.raceLen))) room.settings.raceLen = Number(m.raceLen);
        if (own(UPGRADE_RULES, m.upgrades)) room.settings.upgrades = m.upgrades;
        broadcast(lobbyState());
        break;
      case 'start':
        if (!isHost || room.phase === 'running') break;
        if (![...players.values()].some(q => q.name && !q.spectator)) { ws.send({ t: 'feed', text: 'Kukaan ei aja – vähintään yhden pitää olla ajajana' }); break; }
        startRound();
        break;
      case 'team': { // joukkueen vaihto: oma tai (isäntä) kenen tahansa; arpominen vain isännältä
        if (!room.settings.teams) break;
        if (m.shuffle) { if (isHost) balanceTeams(true); } else {
          const q = players.get(Number(m.id ?? p.id));
          if (!q?.name || (q !== p && !isHost)) break;
          q.team = q.team === 0 ? 1 : 0;
        }
        broadcast(lobbyState());
        break;
      }
      case 'spectator':
        p.spectator = !!m.on;
        if (room.settings.teams) balanceTeams();
        broadcast(lobbyState());
        break;
      case 'tolobby':
        if (isHost && room.phase === 'results') { endCup('Cup keskeytettiin'); room.phase = 'lobby'; broadcast(lobbyState()); }
        break;
      case 'end':
        if (isHost && room.phase === 'running') checkRoundEnd(true);
        break;
      case 'st':
        if (room.phase === 'running' && thisRound(m) && room.parts.includes(p.id) && Array.isArray(m.s) && m.s.length < 40 && m.s.every(Number.isFinite)) {
          p.state = m.s; p.stAt = Date.now();
          if (!p.done) {
            const was = p.dist;
            p.dist = Math.max(p.dist, Math.min(1e6, Number(m.d) || 0));
            if (was < WIN_MIN && p.dist >= WIN_MIN) checkLast();
          }
        }
        break;
      case 'bump': { // tönäisy: välitetään sille, johon osuttiin (vain lähekkäin olevien ajajien kesken)
        const q = players.get(Number(m.to));
        if (room.phase !== 'running' || room.settings.view !== '3d' || !q || q === p || p.done || q.done || !room.parts.includes(p.id) || !room.parts.includes(q.id)) break;
        if (!p.state || !q.state || Math.abs(p.state[0] - q.state[0]) > 25) break;
        const now = Date.now(), last = (p.bumps ||= new Map());
        if (now - (last.get(q.id) || 0) < 150) break;
        last.set(q.id, now);
        const lim = (v, a) => Math.max(-a, Math.min(a, Number(v) || 0));
        q.ws.send({ t: 'bump', from: p.id, vx: lim(m.vx, 14), vz: lim(m.vz, 14), psi: lim(m.psi, 0.6) });
        break;
      }
      case 'item': { // esineen käyttö, joka vaikuttaa muihin
        const now = Date.now();
        if (room.phase !== 'running' || !room.settings.boxes || !thisRound(m) || !room.parts.includes(p.id) || p.done || !p.state || now - (p.itemAt || 0) < 500) break;
        if (m.k === 'oil' && Number.isFinite(m.x) && Number.isFinite(m.z) && Math.abs(m.x - p.state[0]) < 30) {
          const id = ++room.itemId;
          p.itemAt = now; room.oils.set(id, { from: p.id, name: p.name });
          broadcast({ t: 'item', k: 'oil', id, from: p.id, x: m.x, z: Math.max(-9, Math.min(9, m.z)) });
        } else if (m.k === 'snow') {
          const q = players.get(Number(m.to));
          if (!q || q === p || q.done || !room.parts.includes(q.id) || (room.settings.teams && q.raceTeam === p.raceTeam)) break;
          p.itemAt = now;
          broadcast({ t: 'item', k: 'snow', from: p.id, to: q.id });
        }
        break;
      }
      case 'oilhit': {
        const o = room.oils.get(Number(m.id));
        if (!o || !thisRound(m)) break;
        room.oils.delete(Number(m.id));
        broadcast({ t: 'oilgone', id: Number(m.id) });
        if (o.from !== p.id) feed(`🛢️ ${p.name} osui öljyyn, jonka ${o.name} jätti!`);
        break;
      }
      case 'ev':
        if (typeof m.text === 'string') feed(`${p.name}: ${m.text.slice(0, 60)}`);
        break;
      case 'coins': { // kerätyt kolikot kesken kierroksen (tallennetaan heti)
        const c = Math.max(0, Math.min(200000, Math.floor(Number(m.c) || 0)));
        // vain käynnissä olevan (tai juuri päättyneen) kierroksen kolikot
        if (c && thisRound(m) && (room.phase === 'running' || Date.now() - (room.endedAt || 0) < 3000)) { p.profile.coins += c; p.coinsRound += c; saveProfiles(); sendProfile(p); }
        break;
      }
      case 'done': {
        if (room.phase !== 'running' || !thisRound(m) || !room.parts.includes(p.id) || p.done) break;
        finishPlayer(p, m.dist, ['crash', 'fuel', 'finish', 'quit'].includes(m.reason) || (m.reason === 'last' && p.lastCall === room.round) ? m.reason : 'quit');
        break;
      }
    }
  };
}

// Huoneen asetukset säilyvät päivityksen vaatiman uudelleenkäynnistyksen yli
const ROOM_FILE = path.join(DATA_DIR, 'huone.json');
try {
  const s = JSON.parse(fs.readFileSync(ROOM_FILE, 'utf8')), r = room.settings;
  fs.rmSync(ROOM_FILE);
  if (own(STAGES, s.stage)) r.stage = s.stage; if (own(VIEWS, s.view)) r.view = s.view; if (own(MODES, s.mode)) r.mode = s.mode;
  if (RACE_LENGTHS.includes(s.raceLen)) r.raceLen = s.raceLen; if (own(UPGRADE_RULES, s.upgrades)) r.upgrades = s.upgrades;
  if (own(CUP_LENGTHS, s.cup)) r.cup = Number(s.cup); if (own(TEAM_RULES, s.teams)) r.teams = Number(s.teams);
  if (own(BOX_RULES, s.boxes)) r.boxes = Number(s.boxes);
} catch {}
autoUpdate({
  // tulokset ehtii katsoa, eikä päivitys katkaise cupia (paitsi jos se on unohtunut kesken)
  idle: () => room.phase !== 'running' && Date.now() - (room.endedAt || 0) > (room.cup && !room.cup.over ? 15 * 60e3 : 12000),
  say: feed,
  applied: restart => {
    feed('🔄 Peli päivittyi uuteen versioon');
    verCache.t = 0;
    if (!restart || !process.env.MM_CHILD) return broadcast(lobbyState()); // puhelimet lataavat uudet tiedostot itse
    try { fs.writeFileSync(ROOM_FILE, JSON.stringify(room.settings)); } catch {}
    console.log('  Käynnistetään uuden version palvelin…');
    setTimeout(() => quit(75), 400);
  },
});
// Tiedostot vaihtuivat (päivitys tai käsin kopiointi): aulassa olevat saavat tiedon heti
let lastVer = version();
setInterval(() => { const v = version(); if (v !== lastVer) { lastVer = v; broadcast(lobbyState()); } }, 5000);

// Sijaintipäivitykset kaikille 20 kertaa sekunnissa
setInterval(() => {
  if (room.phase !== 'running') return;
  const snap = [];
  for (const id of room.parts) { const p = players.get(id); if (p && p.state) snap.push([id, p.state]); }
  if (!snap.length) return;
  const msg = Buffer.from(JSON.stringify({ t: 'snap', p: snap }));
  // ruuhkautuneelle puhelimelle ei kasata vanhoja sijainteja jonoon
  for (const p of players.values()) if (p.name && p.ws.sock.writableLength < 32768) p.ws.sendRaw(0x81, msg);
}, 50);
// Elossaolo: WLANista kadonnut tai lukittu puhelin poistetaan 20 s:n hiljaisuuden jälkeen, ettei kierros jää odottamaan sitä
setInterval(() => {
  const now = Date.now();
  for (const p of [...players.values()]) if (now - p.ws.seen > 20000) p.ws.close(); else p.ws.sendRaw(0x89, Buffer.alloc(0));
  // puhelin lukittu tai peli taustalla kesken kierroksen: 25 s ilman ajotietoja = luovutus, muut pääsevät jatkamaan
  if (room.phase === 'running') for (const id of [...room.parts]) {
    const p = players.get(id);
    if (p && !p.done && now - Math.max(p.stAt || 0, room.startedAt) > 25000) { p.ws.send({ t: 'out' }); finishPlayer(p, p.dist, 'quit'); }
  }
}, 5000);

// http ja https samassa portissa: TLS-yhteys alkaa aina tavulla 22. Kaverit käyttävät tavallista osoitetta,
// https on vain kallistusohjausta varten.
let secure = null;
try {
  const { cert, key } = getCert(DATA_DIR, lanAddresses().map(a => new URL(a).hostname));
  secure = https.createServer({ cert, key }, onRequest);
  secure.on('upgrade', onUpgrade); secure.on('tlsClientError', () => {});
} catch (e) { console.error('https ei käytössä:', e.message); }
const mux = net.createServer(sock => {
  sock.on('error', () => {});
  const first = () => {
    const d = sock.read(1);
    if (d === null) { if (!sock.destroyed && !sock.readableEnded) sock.once('readable', first); return; }
    sock.unshift(d);
    if (d[0] !== 22) server.emit('connection', sock); else if (secure) secure.emit('connection', sock); else sock.destroy();
  };
  first();
});
mux.listen(PORT, '0.0.0.0', () => {
  console.log('\n  ===  MÄKIMESTARI LAN  ===\n');
  console.log(`  Tällä koneella:   http://localhost:${PORT}`);
  const addrs = lanAddresses();
  if (addrs.length) {
    console.log('  Puhelimille / kavereille (sama WLAN):'); for (const a of addrs) console.log('     ' + a);
    console.log('\n  Skannaa puhelimen kameralla:\n');
    for (const l of qrToText(makeQR(addrs[0]))) console.log('    ' + l);
  }
  console.log('\n  Sulje palvelin painamalla Ctrl+C.\n');
});
mux.on('error', e => {
  if (e.code === 'EADDRINUSE') console.error(`Portti ${PORT} on jo käytössä. Onko peli jo käynnissä toisessa ikkunassa?`);
  else console.error(e);
  process.exit(1);
});
