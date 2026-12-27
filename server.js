// Mäkimestari LAN – palvelin. Käynnistys: node server.js  (portti: PORT-ympäristömuuttuja, oletus 8080)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import {
  VEHICLES, STAGES, UPGRADES, MAX_LVL, COLORS, MODES, VIEWS, UPGRADE_RULES, RACE_LENGTHS, TROPHY_REWARDS, upgradeCost, ACCESSORIES,
} from './public/shared/data.js';
import { makeQR, qrToText } from './public/shared/qr.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, 'public');
const DATA_DIR = path.join(ROOT, 'data');
const PROFILE_FILE = path.join(DATA_DIR, 'profiles.json');
const PORT = Number(process.env.PORT) || 8080;

// ---------- profiilit ----------
let profiles = {};
try { profiles = JSON.parse(fs.readFileSync(PROFILE_FILE, 'utf8')); } catch { profiles = {}; }
let saveTimer = null;
function saveProfiles() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.writeFileSync(PROFILE_FILE + '.tmp', JSON.stringify(profiles, null, 1));
      fs.renameSync(PROFILE_FILE + '.tmp', PROFILE_FILE);
    } catch (e) { console.error('Profiilien tallennus epäonnistui:', e.message); }
  }, 300);
}
function getProfile(name) {
  const key = name.toLowerCase();
  if (!profiles[key]) profiles[key] = { name, coins: 0, owned: ['maasturi'], selected: 'maasturi', upg: {}, best: {}, color: null };
  const p = profiles[key];
  p.wins ||= 0;
  p.trophyRewards ||= [];
  p.best3d ||= {};  // 3D-tilan ennätykset erikseen (rata on eri kuin sivukuvassa)
  p.items ||= {};   // lisävarusteet: kulutustavarat (kpl)
  p.gear ||= [];    // lisävarusteet: pysyvät
  p.owned = p.owned.filter(v => VEHICLES[v]);
  if (!p.owned.includes('maasturi')) p.owned.unshift('maasturi');
  if (!VEHICLES[p.selected] || !p.owned.includes(p.selected)) p.selected = 'maasturi';
  return p;
}

// ---------- staattiset tiedostot ----------
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
};
const server = http.createServer((req, res) => {
  let url = decodeURIComponent((req.url || '/').split('?')[0]);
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
    return res.end(JSON.stringify({ addresses: lanAddresses() }));
  }
  const file = path.normalize(path.join(PUBLIC, url));
  if (!file.startsWith(PUBLIC + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Ei löydy'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
});

// ---------- minimaalinen WebSocket ----------
class WsConn {
  constructor(socket) {
    this.sock = socket; this.buf = Buffer.alloc(0); this.frags = []; this.fragOp = 0; this.open = true;
    this.onmessage = () => {}; this.onclose = () => {};
    socket.on('data', d => { this.buf = Buffer.concat([this.buf, d]); try { this.parse(); } catch { this.close(); } });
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
        if (this.fragOp === 1) this.onmessage(msg.toString('utf8'));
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

server.on('upgrade', (req, socket) => {
  const key = req.headers['sec-websocket-key'];
  if (!key || String(req.headers.upgrade).toLowerCase() !== 'websocket') return socket.destroy();
  const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');
  socket.setNoDelay(true);
  onConnect(new WsConn(socket), isLocal(req.socket.remoteAddress));
});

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
  settings: { stage: 'niitty', view: '3d', mode: 'distance', raceLen: 1000, upgrades: 'own' },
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
    })),
    results: room.phase === 'results' ? room.results : null,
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

function startRound() {
  room.round++;
  room.seed = (Math.random() * 2 ** 31) >>> 0;
  room.phase = 'running';
  room.startedAt = Date.now() + 3000;
  room.results = null;
  room.parts = [...players.values()].filter(p => p.name && !p.spectator).map(p => p.id);
  const parts = [];
  for (const id of room.parts) {
    const p = players.get(id);
    Object.assign(p, { done: false, dist: 0, time: null, reason: null, coinsRound: 0, state: null });
    const r = room.settings.upgrades;
    const gear = r === 'none' ? [] : r === 'max' ? ACCESSORIES.filter(a => a.kind === 'gear').map(a => a.id) : [...p.profile.gear];
    parts.push({ id, name: p.name, color: p.color, vehicle: vehOf(p), upg: upgradesFor(p), gear, items: r !== 'none' });
  }
  broadcast({ t: 'start', seed: room.seed, settings: room.settings, countdown: 3, parts, round: room.round });
  broadcast(lobbyState());
}

function checkRoundEnd(force = false) {
  if (room.phase !== 'running') return;
  const active = room.parts.map(id => players.get(id)).filter(Boolean);
  if (!force && active.some(p => !p.done)) return;
  const race = room.settings.mode === 'race';
  const list = active.map(p => ({
    id: p.id, name: p.name, color: p.color, vehicle: vehOf(p),
    dist: Math.round(p.dist), time: p.time, reason: p.done ? p.reason : 'kesken', coins: p.coinsRound, bonus: 0,
  }));
  list.sort((a, b) => {
    if (race) {
      const af = a.time != null, bf = b.time != null;
      if (af && bf) return a.time - b.time;
      if (af !== bf) return af ? -1 : 1;
    }
    return b.dist - a.dist;
  });
  // Bonukset ja pokaali vain oikeasti ajaneille (vähintään 100 m tai maalissa)
  const ok = r => r.dist >= 100 || r.reason === 'finish';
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
  saveProfiles();
  room.results = list;
  room.phase = 'results';
  room.parts = [];
  broadcast({ t: 'results', results: list, settings: room.settings });
  for (const p of players.values()) if (p.award) { p.ws.send({ t: 'award', ...p.award, total: p.profile.wins }); p.award = null; }
  broadcast(lobbyState());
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
    room.parts = room.parts.filter(id => id !== p.id);
    if (room.phase === 'running' && room.parts.length === 0) { room.phase = 'lobby'; }
    feed(`${p.name} poistui pelistä`);
    checkRoundEnd();
    broadcast(lobbyState());
  };

  ws.onmessage = raw => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (typeof m !== 'object' || !m) return;
    const isHost = room.hostId === p.id;

    if (m.t === 'hello') {
      const name = String(m.name || '').replace(/[<>]/g, '').trim().slice(0, 16);
      if (!name) return ws.send({ t: 'error', text: 'Anna nimi' });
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
      ws.send({ t: 'welcome', id: p.id, profile: p.profile, admin: isAdmin(p) });
      if (room.phase === 'running') {
        ws.send({
          t: 'spectate', seed: room.seed, settings: room.settings,
          parts: room.parts.map(id => players.get(id)).filter(Boolean).map(q => ({ id: q.id, name: q.name, color: q.color, vehicle: vehOf(q) })),
        });
      }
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
        if (VEHICLES[m.v] && p.profile.owned.includes(m.v)) {
          p.profile.selected = m.v; p.freeVeh = null; saveProfiles(); sendProfile(p); broadcast(lobbyState());
        } else if (VEHICLES[m.v] && room.settings.upgrades === 'max') {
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
        if (!VEHICLES[v] || v === 'maasturi' || !pr.owned.includes(v)) break;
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
        if (m.kind === 'vehicle' && VEHICLES[m.v] && !pr.owned.includes(m.v)) {
          const cost = VEHICLES[m.v].price;
          if (pr.coins >= cost) { pr.coins -= cost; pr.owned.push(m.v); pr.selected = m.v; p.freeVeh = null; }
        } else if (m.kind === 'acc') {
          const a = ACCESSORIES.find(x => x.id === m.id);
          if (!a || pr.coins < a.price) { /* ei rahaa */ }
          else if (a.kind === 'item' && (pr.items[a.id] || 0) < a.max) { pr.coins -= a.price; pr.items[a.id] = (pr.items[a.id] || 0) + 1; }
          else if (a.kind === 'gear' && !pr.gear.includes(a.id)) { pr.coins -= a.price; pr.gear.push(a.id); }
        } else if (m.kind === 'upg' && VEHICLES[m.v] && pr.owned.includes(m.v) && UPGRADES.some(u => u.id === m.stat)) {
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
      case 'settings':
        if (!isHost || room.phase === 'running') break;
        if (STAGES[m.stage]) room.settings.stage = m.stage;
        if (MODES[m.mode]) room.settings.mode = m.mode;
        if (VIEWS[m.view]) room.settings.view = m.view;
        if (RACE_LENGTHS.includes(Number(m.raceLen))) room.settings.raceLen = Number(m.raceLen);
        if (UPGRADE_RULES[m.upgrades]) room.settings.upgrades = m.upgrades;
        broadcast(lobbyState());
        break;
      case 'start':
        if (!isHost || room.phase === 'running') break;
        if (![...players.values()].some(q => q.name && !q.spectator)) { ws.send({ t: 'feed', text: 'Kukaan ei aja – vähintään yhden pitää olla ajajana' }); break; }
        startRound();
        break;
      case 'spectator':
        p.spectator = !!m.on;
        broadcast(lobbyState());
        break;
      case 'tolobby':
        if (isHost && room.phase === 'results') { room.phase = 'lobby'; broadcast(lobbyState()); }
        break;
      case 'end':
        if (isHost && room.phase === 'running') checkRoundEnd(true);
        break;
      case 'st':
        if (room.phase === 'running' && room.parts.includes(p.id) && Array.isArray(m.s) && m.s.length < 40) {
          p.state = m.s;
          if (!p.done && typeof m.s[0] === 'number') p.dist = Math.max(p.dist, Number(m.d) || 0);
        }
        break;
      case 'ev':
        if (typeof m.text === 'string') feed(`${p.name}: ${m.text.slice(0, 60)}`);
        break;
      case 'coins': { // kerätyt kolikot kesken kierroksen (tallennetaan heti)
        const c = Math.max(0, Math.min(200000, Math.floor(Number(m.c) || 0)));
        if (c) { p.profile.coins += c; p.coinsRound += c; saveProfiles(); sendProfile(p); }
        break;
      }
      case 'done': {
        if (room.phase !== 'running' || !room.parts.includes(p.id) || p.done) break;
        p.done = true;
        p.dist = Math.max(p.dist, Number(m.dist) || 0);
        p.reason = ['crash', 'fuel', 'finish', 'quit'].includes(m.reason) ? m.reason : 'quit';
        if (p.reason === 'finish') p.time = Math.max(0, (Date.now() - room.startedAt) / 1000);
        const st = room.settings.stage, is3d = room.settings.view === '3d', best = is3d ? p.profile.best3d : p.profile.best;
        if (room.settings.mode === 'distance' && p.dist > (best[st] || 0)) {
          best[st] = Math.round(p.dist);
          feed(`${p.name} teki uuden ennätyksen: ${Math.round(p.dist)} m (${STAGES[st].name}${is3d ? ', 3D' : ''})!`);
        }
        saveProfiles();
        const why = { crash: 'kaatui', fuel: 'bensa loppui', finish: `maalissa ${p.time?.toFixed(1)} s`, quit: 'luovutti' }[p.reason];
        feed(`${p.name} – ${why} (${Math.round(p.dist)} m)`);
        checkRoundEnd();
        broadcast(lobbyState());
        break;
      }
    }
  };
}

// Sijaintipäivitykset kaikille 20 kertaa sekunnissa
setInterval(() => {
  if (room.phase !== 'running') return;
  const snap = [];
  for (const id of room.parts) { const p = players.get(id); if (p && p.state) snap.push([id, p.state]); }
  if (snap.length) broadcast({ t: 'snap', p: snap });
}, 50);

server.listen(PORT, '0.0.0.0', () => {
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
server.on('error', e => {
  if (e.code === 'EADDRINUSE') console.error(`Portti ${PORT} on jo käytössä. Onko peli jo käynnissä toisessa ikkunassa?`);
  else console.error(e);
  process.exit(1);
});
