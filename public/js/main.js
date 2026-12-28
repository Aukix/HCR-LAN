// Mäkimestari LAN – asiakas: käyttöliittymä, verkko ja pelisilmukka.
import {
  WEATHER,
  STAGES, VEHICLES, VEHICLE_ORDER, UPGRADES, MAX_LVL, COLORS, MODES, MODE_INFO, VIEWS, UPGRADE_RULES, RACE_LENGTHS,
  FUEL_SECONDS, FLIP_BASE, COMBO_TIME, COMBO_MAX, TROPHY_REWARDS, upgradeCost, applyUpgrades,
  ACCESSORIES, NITRO_TIME, NITRO_ACC, applyGear, ROOF_TIME, ROOF_HITS, COIN_MUL, upgradeInfo,
} from '../shared/data.js';
import { Terrain, Pickups, Car } from './world.js';
import { Terrain3, Pickups3, initLateral, resetLateral, stepLateral, gridZ, carBox, contact, addSpeed, nudge, advance } from './track3d.js';
import { Renderer, drawPreview, drawVehicle } from './render.js';
import { restPose } from './art.js';
import { View3D } from './view3d.js';
import { dims } from './models3d.js';
import { Sound } from './audio.js';
import { makeQR } from '../shared/qr.js';
import { CUP_LENGTHS, TEAM_RULES, TEAMS } from '../shared/cup.js';
import { BOX_RULES } from '../shared/items.js';
import { itemPlay } from './itemplay.js';
import { Hazards } from './hazards.js';
import { TUNE, NO_LOOK, tuneItem } from '../shared/tune.js';

const $ = s => document.querySelector(s);
const R = new Renderer($('#game'));
const V3 = new View3D($('#game3d'), { mobile: 'ontouchstart' in window || navigator.maxTouchPoints > 0, aa: !/"gfx":"low"/.test(localStorage.getItem('mm_opts') || '') }); // 3D-näkymä; V3.ok = false, jos laite ei tue WebGL:ää
const fx = (...a) => (S.game?.v3 ? V3 : R).emit(...a); // hiukkaset käytössä olevaan näkymään
const snd = new Sound();
const TAU = Math.PI * 2;
const fmt = n => Math.floor(n).toLocaleString('fi-FI');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const S = {
  ws: null, id: null, profile: null, lobby: null, screen: 'join', game: null,
  ghostBuf: new Map(), parts: new Map(), lastStart: null, garageSel: null,
  wantColor: localStorage.getItem('mm_color') || null, demo: null, feed: [], flipTips: Number(localStorage.getItem('mm_fliptips')) || 0,
};
const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
if (isTouch) { V3.lift = 1.3; V3.touch = true; if (V3.ok) V3.resize(); } // puhelimessa auto ylemmäs, polkimien välistä näkyviin
document.body.classList.toggle('touch', isTouch);

// ---------------- asetukset ----------------
const OPT_DEF = { music: true, musicVol: 45, sfx: true, sfxVol: 80, vibra: true, hints: true, pedal: 'm', gfx: 'high', assist: '0', cam: 'chase', steer: 'pad', tiltSens: 5 };
// Siirto suojattuun (https) osoitteeseen kallistusohjausta varten: nimi ja asetukset tulevat mukana osoitteessa
if (location.hash.startsWith('#mm=')) try {
  const h = JSON.parse(decodeURIComponent(location.hash.slice(4)));
  history.replaceState(null, '', location.pathname);
  if (h.name) { localStorage.setItem('mm_name', String(h.name).slice(0, 16)); sessionStorage.setItem('mm_autojoin', '1'); }
  if (h.color) localStorage.setItem('mm_color', String(h.color));
  if (h.opts && typeof h.opts === 'object') localStorage.setItem('mm_opts', JSON.stringify(h.opts));
  if (h.spect === '0' || h.spect === '1') localStorage.setItem('mm_spect2', h.spect);
  S.wantColor = localStorage.getItem('mm_color');
} catch {}
let OPT = { ...OPT_DEF };
try {
  const o = JSON.parse(localStorage.getItem('mm_opts') || '{}');
  // ohjausapu on nyt oletuksena pois: aiempi oletus (0.5) nollataan kerran, itse valittu "Vahva" säilyy
  if (!o.assistV2 && o.assist === '0.5') o.assist = '0';
  OPT = { ...OPT_DEF, ...o, assistV2: true };
} catch {}
function applyOpts() {
  localStorage.setItem('mm_opts', JSON.stringify(OPT));
  snd.configure(OPT);
  document.body.classList.remove('pedal-s', 'pedal-m', 'pedal-l');
  document.body.classList.add('pedal-' + OPT.pedal);
  R.setLow(OPT.gfx === 'low');
  V3.setLow(OPT.gfx === 'low');
  V3.mode = OPT.cam;
  applySteer();
}
const vib = ms => { if (OPT.vibra && navigator.vibrate) try { navigator.vibrate(ms); } catch {} };
function openSettings() {
  $('#settings').classList.remove('hidden');
  $('#pause').classList.add('hidden');
  $('#set-name').value = S.profile?.name || $('#name').value;
  $('#rename-msg').textContent = '';
  for (const k of ['music', 'sfx', 'vibra', 'hints']) $('#opt-' + k).checked = !!OPT[k];
  for (const k of ['musicVol', 'sfxVol', 'pedal', 'gfx', 'assist', 'cam', 'steer', 'tiltSens']) $('#opt-' + k).value = OPT[k];
  renderSetColors();
  fillSetQR();
  renderAdmin();
}
// Isännän ylläpito asetuksissa: kolikoiden anto paikalla oleville pelaajille (1–100 000)
function renderAdmin() {
  $('#set-admin').classList.toggle('hidden', !S.admin);
  if (!S.admin) return;
  const sel = $('#adm-player'), prev = sel.value;
  const list = (S.lobby?.players || []).filter(p => p.id !== S.id);
  sel.innerHTML = list.length
    ? list.map(p => `<option value="${p.id}">${esc(p.name)} (${fmt(p.coins || 0)} kolikkoa)</option>`).join('')
    : '<option value="">Ei muita pelaajia paikalla</option>';
  if (list.some(p => String(p.id) === prev)) sel.value = prev;
  $('#adm-give').disabled = !list.length;
}
$('#adm-give').onclick = () => {
  const id = Number($('#adm-player').value), n = Math.trunc(Number($('#adm-amount').value));
  const who = S.lobby?.players.find(p => p.id === id)?.name;
  if (!who) return;
  if (!(n >= 1 && n <= 100000)) { $('#adm-msg').textContent = 'Summan pitää olla 1–100 000'; return; }
  send({ t: 'admin', id, add: n });
  $('#adm-msg').textContent = `✔ Annettu ${fmt(n)} kolikkoa pelaajalle ${who}`;
};
for (const b of document.querySelectorAll('#set-admin [data-q]')) b.onclick = () => { $('#adm-amount').value = b.dataset.q; };
async function fillSetQR() {
  const list = await joinAddrs();
  if (list.length) { paintQR($('#set-qr'), list[0], 240); $('#set-qr-url').textContent = list[0].replace(/^http:\/\//, ''); }
  else { $('#set-qr').width = 0; $('#set-qr-url').textContent = 'Kotiverkon osoitetta ei löytynyt'; }
}
function renderSetColors() {
  colorButtons($('#set-colors'), c => {
    S.wantColor = c; localStorage.setItem('mm_color', c);
    if (S.id) send({ t: 'color', color: c });
    setTimeout(renderSetColors, 150);
    renderJoinColors();
  });
}
for (const k of ['music', 'sfx', 'vibra', 'hints']) $('#opt-' + k).onchange = e => { OPT[k] = e.target.checked; applyOpts(); };
for (const k of ['musicVol', 'sfxVol', 'tiltSens']) $('#opt-' + k).oninput = e => { OPT[k] = Number(e.target.value); applyOpts(); };
for (const k of ['pedal', 'gfx', 'assist', 'cam']) $('#opt-' + k).onchange = e => { OPT[k] = e.target.value; applyOpts(); };
$('#opt-steer').onchange = e => { OPT.steer = e.target.value; TILT.fail = ''; setSteer(0); applyOpts(); if (OPT.steer === 'tilt') enableTilt(); };
$('#tilt-go').onclick = goSecure;
$('#set-close').onclick = () => $('#settings').classList.add('hidden');
$('#btn-rename').onclick = () => {
  const name = $('#set-name').value.trim();
  if (!name) { $('#rename-msg').textContent = 'Kirjoita nimi'; return; }
  if (!S.id) { $('#name').value = name; localStorage.setItem('mm_name', name); $('#rename-msg').textContent = 'Nimi tallennettu.'; return; }
  send({ t: 'rename', name });
};

// ---------------- näkymät ----------------
function show(name) {
  S.screen = name;
  for (const el of document.querySelectorAll('.screen')) el.classList.toggle('active', el.id === 's-' + name);
  $('#hud-ui').classList.toggle('hidden', name !== 'game');
  if (name !== 'game') $('#pause').classList.add('hidden');
  if (name === 'lobby') renderLobby();
  if (name === 'garage') renderGarage();
}

// ---------------- verkko ----------------
function connect() {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  const ws = new WebSocket(`${proto}://${location.host}`);
  S.ws = ws;
  let opened = false;
  ws.onopen = () => { opened = true; send({ t: 'hello', name: $('#name').value.trim(), color: S.wantColor }); };
  ws.onmessage = e => { try { onMsg(JSON.parse(e.data)); } catch (err) { console.error(err); } };
  ws.onclose = () => {
    if (S.ws !== ws) return;
    const was = S.id;
    S.ws = null; S.id = null; S.game = null;
    show('join');
    $('#settings').classList.add('hidden');
    if (was) { S.retry = 40; S.was = true; } // puhelimen lukitus tai WLAN-katkos: liitytään itsestään takaisin
    if (!opened && location.protocol === 'https:') $('#btn-http').classList.remove('hidden'); // osa iPhoneista ei hyväksy itse tehtyä varmennetta pelin yhteydelle
    $('#join-msg').textContent = S.retry > 0 ? 'Yhteys katkesi – yritetään uudelleen…' : 'Palvelimeen ei saatu yhteyttä. Onko peli käynnissä ja puhelin samassa WLANissa?';
    retryJoin();
  };
}
function retryJoin() {
  clearTimeout(S.retryT);
  if (!(S.retry > 0)) return;
  S.retryT = setTimeout(() => { if (S.ws || S.id || S.screen !== 'join') return; S.retry--; connect(); }, 1500);
}
const comeBack = () => { if (!document.hidden && S.was && !S.ws && !S.id) { S.retry = 40; retryJoin(); } };
document.addEventListener('visibilitychange', comeBack);
addEventListener('online', comeBack);
function send(o) { if (S.ws && S.ws.readyState === 1) S.ws.send(JSON.stringify(o)); }
const isHost = () => S.lobby && S.lobby.hostId === S.id;
const bestOf = (P, st) => (st.view === '3d' ? P?.best3d : P?.best)?.[st.stage] || 0; // 3D:llä omat ennätykset
const maxMode = () => S.lobby?.settings?.upgrades === 'max';
const curVeh = () => (maxMode() && S.free) || S.profile.selected;

function onMsg(m) {
  switch (m.t) {
    case 'renamed':
      localStorage.setItem('mm_name', m.name);
      $('#name').value = m.name; $('#set-name').value = m.name;
      $('#rename-msg').textContent = 'Nimi vaihdettu!';
      break;
    case 'renameError':
      $('#rename-msg').textContent = m.text;
      break;
    case 'error':
      $('#join-msg').textContent = m.text;
      if (S.ws) { const w = S.ws; S.ws = null; w.close(); }
      retryJoin(); // vanha yhteys voi vielä varata nimen hetken
      break;
    case 'welcome':
      S.id = m.id; S.profile = m.profile; S.admin = !!m.admin; S.retry = 0; S.was = false;
      $('#btn-http').classList.add('hidden');
      initSpectator(!!m.local);
      $('#join-msg').textContent = '';
      show('lobby');
      break;
    case 'profile':
      S.profile = m.profile;
      updateNitroBtn();
      if ('admin' in m) S.admin = !!m.admin;
      S.free = m.free || null;
      if (S.screen === 'lobby') renderLobby();
      if (S.screen === 'garage') renderGarage();
      break;
    case 'lobby':
      S.lobby = m;
      for (const id of [...S.ghostBuf.keys()]) if (!m.players.some(p => p.id === id)) S.ghostBuf.delete(id); // poistuneen auto ei jää radalle
      if (m.ver && S.ver0 && m.ver !== S.ver0) {
        // uusi versio: aulassa/valikoissa ladataan sivu heti ja liitytään takaisin samalla nimellä; ajon aikana vain ilmoitus
        if (S.screen === 'lobby' || S.screen === 'garage') { sessionStorage.setItem('mm_autojoin', '1'); location.reload(); return; }
        $('#update').classList.remove('hidden');
      }
      if (S.screen === 'lobby') renderLobby();
      if (S.screen === 'garage') renderGarage();
      if (!$('#settings').classList.contains('hidden')) renderAdmin();
      if (S.screen === 'results') renderResultsButtons();
      if (S.screen === 'game' && S.game && S.game.spectate && m.phase === 'lobby') show('lobby');
      break;
    case 'feed':
      addFeed(m.text);
      break;
    case 'start':
      S.lastStart = m;
      startGame(m, !m.parts.some(p => p.id === S.id));
      break;
    case 'spectate':
      S.lastStart = m;
      break;
    case 'snap': {
      const now = performance.now();
      for (const [id, s] of m.p) {
        if (id === S.id) continue;
        let b = S.ghostBuf.get(id);
        if (!b) S.ghostBuf.set(id, (b = []));
        const p = S.parts.get(id);
        if (!p) continue;
        // sama tila uudelleen: joko viesti ehti kahteen lähetykseen (ohitetaan) tai laite on hiljaa (auto pysähtyy)
        if (b.raw && b.raw.length === s.length && b.raw[s.length - 1] === s[s.length - 1] && b.raw[0] === s[0] && b.raw[1] === s[1] && b.raw[2] === s[2]) {
          if (b.still || now - b.changed < 300) continue;
          b.still = true;
          b.push({ t: now, s: { ...unpack(p.vehicle, s), vx: 0, vz: 0 } });
        } else { b.raw = s; b.changed = now; b.still = false; b.push({ t: now, s: unpack(p.vehicle, s) }); }
        if (b.length > 12) b.shift();
      }
      break;
    }
    case 'bump': gotBump(m); break;
    case 'honk': gotHonk(m.id); break;
    case 'item': case 'oilgone': IT.message(S.game, m, S.parts); break;
    case 'out': finishRun('quit'); break; // peli oli taustalla liian kauan
    case 'last': // muut ovat ulkona: palvelin päättää kierroksen
      if (S.game?.car && !S.game.done) { toast('🏆 Jäit viimeisenä ajoon – voitit!', '#ffd54f', 1.8, true); S.game.lastT = 1.8; }
      break;
    case 'results':
      showResults(m);
      break;
    case 'award':
      $('#res-award').innerHTML = `🏆 ${m.wins} pokaalia saavutettu! Palkinto: <i class="coin"></i>${fmt(m.coins)} kolikkoa`;
      $('#res-award').classList.remove('hidden');
      snd.flip(5);
      break;
  }
}

function addFeed(text) {
  S.feed.push({ text, t: performance.now() });
  if (S.feed.length > 6) S.feed.shift();
  const box = $('#feed-lobby');
  box.innerHTML = S.feed.map(f => `<div>${esc(f.text)}</div>`).join('');
}

// ---------------- liittyminen ----------------
function colorButtons(el, onPick) {
  el.innerHTML = '';
  const taken = new Set((S.lobby?.players || []).filter(p => p.id !== S.id).map(p => p.color));
  const mine = S.lobby?.players.find(p => p.id === S.id)?.color || S.wantColor;
  for (const c of COLORS) {
    const b = document.createElement('button');
    b.className = 'color' + (c === mine ? ' sel' : '') + (taken.has(c) ? ' taken' : '');
    b.style.background = c;
    b.disabled = taken.has(c);
    b.onclick = () => onPick(c);
    el.appendChild(b);
  }
}
$('#name').value = localStorage.getItem('mm_name') || '';
function renderJoinColors() {
  colorButtons($('#join-colors'), c => { S.wantColor = c; localStorage.setItem('mm_color', c); renderJoinColors(); });
}
renderJoinColors();
function join() {
  const name = $('#name').value.trim();
  if (!name) { $('#join-msg').textContent = 'Kirjoita nimesi'; return; }
  if (S.ws) return; // yhdistetään jo
  S.retry = 0;
  localStorage.setItem('mm_name', name);
  snd.init();
  goFullscreen();
  $('#join-msg').textContent = 'Yhdistetään…';
  connect();
}
$('#btn-join').onclick = join;
if (sessionStorage.getItem('mm_autojoin') && $('#name').value.trim()) { sessionStorage.removeItem('mm_autojoin'); setTimeout(join, 50); }
$('#name').addEventListener('keydown', e => { if (e.key === 'Enter') join(); });

// ---------- koko näyttö ----------
// Android: koko näyttö pyydetään liittyessä. Jos selain poistuu siitä (esim. puhelinta käännettäessä),
// seuraava napautus palauttaa sen automaattisesti. iPhone: ei Fullscreen-rajapintaa → Koti-valikko-ohje.
const isIOS = /iP(hone|od|ad)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = navigator.standalone === true || matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches;
const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
const canFs = !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen);
let wantFs = false;
function lockLandscape() {
  try { const r = screen.orientation?.lock?.('landscape'); r?.catch?.(() => {}); } catch {}
}
function enterFs() {
  wantFs = true;
  if (fsEl()) { lockLandscape(); return; }
  const el = document.documentElement;
  try {
    const p = el.requestFullscreen ? el.requestFullscreen({ navigationUI: 'hide' }) : el.webkitRequestFullscreen?.();
    Promise.resolve(p).then(lockLandscape).catch(() => {});
  } catch {}
}
function goFullscreen() {
  if (!isTouch || isStandalone || !canFs) return;
  enterFs();
}
function exitFs() {
  wantFs = false;
  (document.exitFullscreen || document.webkitExitFullscreen)?.call(document)?.catch?.(() => {});
}
function toggleFs() {
  if (isStandalone) return;
  if (!canFs) { if (isIOS) $('#ioshelp').classList.remove('hidden'); return; }
  if (fsEl()) exitFs(); else enterFs();
}
$('#btn-fs').onclick = toggleFs;
$('#p-fs').onclick = toggleFs;
if (isStandalone) { $('#btn-fs').style.display = 'none'; $('#p-fs').style.display = 'none'; }
if (isIOS && !isStandalone && !canFs) $('#btn-ios-join').classList.remove('hidden');
$('#btn-ios-join').onclick = () => $('#ioshelp').classList.remove('hidden');
$('#ios-close').onclick = () => $('#ioshelp').classList.add('hidden');
// palauta koko näyttö seuraavalla napautuksella, jos se katosi
const refs = () => { if (isTouch && wantFs && canFs && !fsEl()) enterFs(); };
document.addEventListener('touchend', refs, { capture: true, passive: true });
document.addEventListener('click', refs, { capture: true });
for (const ev of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(ev, () => { if (fsEl()) lockLandscape(); });

// ---------------- aula ----------------
function fillSelect(sel, entries, value) {
  sel.innerHTML = entries.map(([v, t]) => `<option value="${v}">${esc(t)}</option>`).join('');
  sel.value = String(value);
}
function renderLobby() {
  const L = S.lobby, P = S.profile;
  if (!L || !P) return;
  const st = L.settings, host = isHost();
  $('#lobby-coins').innerHTML = `<i class="coin"></i>${fmt(P.coins)}`;
  $('#players').innerHTML = L.players.map(p => `
    <li><span class="dot" style="background:${p.color}"></span>
    <b>${esc(p.name)}</b>${st.teams && !p.spectator ? ` <button class="tm t${p.team}" data-team="${p.id}" ${p.id === S.id || host ? '' : 'disabled'} title="Vaihda joukkuetta">${TEAMS[p.team]?.name || '–'}</button>` : ''}${p.id === L.hostId ? ' <span title="Isäntä">👑</span>' : ''}${p.id === S.id ? ' <small>(sinä)</small>' : ''}
    <small class="veh">${p.spectator ? '👀 katsoja' : esc(VEHICLES[p.vehicle]?.name || '')}${p.wins ? ` · 🏆${p.wins}` : ''}${p.cups ? ` · 🏅${p.cups}` : ''}${p.inRace ? ' · ajaa' : ''}${S.admin ? ` · <i class="coin"></i>${fmt(p.coins || 0)}` : ''}</small>
    ${S.admin ? `<span class="adm"><button data-give="${p.id}" title="Anna kolikoita">🪙＋</button><button data-take="${p.id}" title="Vähennä kolikoita">－</button></span>` : ''}</li>`).join('');
  for (const b of document.querySelectorAll('#players [data-team]')) b.onclick = () => send({ t: 'team', id: Number(b.dataset.team) });
  $('#btn-shuffle').classList.toggle('hidden', !st.teams || !host || L.phase === 'running');
  if (S.admin) {
    for (const b of document.querySelectorAll('#players [data-give],#players [data-take]')) b.onclick = () => {
      const give = !!b.dataset.give, id = Number(b.dataset.give || b.dataset.take);
      const who = L.players.find(q => q.id === id)?.name || '';
      const n = Math.trunc(Number(prompt(`${give ? 'Anna' : 'Vähennä'} kolikoita pelaajalle ${who}:`, give ? '1000' : '500')) || 0);
      if (n > 0) send({ t: 'admin', id, add: give ? n : -n });
    };
  }
  const wins = P.wins || 0, next = TROPHY_REWARDS.find(r => r.wins > wins);
  $('#trophies').innerHTML = `Sinun pokaalisi: <b>🏆 ${wins}</b>` + (next
    ? `<br>Seuraava palkinto ${next.wins} pokaalista: <i class="coin"></i>${fmt(next.coins)} (vielä ${next.wins - wins} voittoa)`
    : '<br>Kaikki pokaalipalkinnot saavutettu!');
  $('#addr').innerHTML = L.addresses.length
    ? 'Kaverit liittyvät selaimella osoitteessa:<br>' + L.addresses.map(a => `<b>${esc(a)}</b>`).join('<br>')
    : '';
  fillSelect($('#set-stage'), Object.entries(STAGES).map(([k, s]) => [k, s.name]), st.stage);
  fillSelect($('#set-view'), Object.entries(VIEWS), st.view);
  fillSelect($('#set-mode'), Object.entries(MODES), st.mode);
  fillSelect($('#set-len'), RACE_LENGTHS.map(l => [l, `${l} m`]), st.raceLen);
  fillSelect($('#set-upg'), Object.entries(UPGRADE_RULES), st.upgrades);
  fillSelect($('#set-boxes'), Object.entries(BOX_RULES), st.boxes || 0);
  fillSelect($('#set-cup'), Object.entries(CUP_LENGTHS), st.cup || 0);
  fillSelect($('#set-teams'), Object.entries(TEAM_RULES), st.teams || 0);
  for (const s of SETS) $(s).disabled = !host || L.phase === 'running';
  $('#mode-desc').textContent = (st.cup ? `Cup: ${st.cup} kenttää putkeen, ensimmäisenä ${STAGES[st.stage].name}, loput arvotaan. Pisteet sijoituksista. ` : '') + (MODE_INFO[st.mode] || '');
  $('#lbl-len').style.display = st.mode === 'race' ? '' : 'none';
  $('#stage-desc').textContent = STAGES[st.stage].desc + (STAGES[st.stage].coinMul ? ` Kolikot x${STAGES[st.stage].coinMul}.` : '');
  const best = bestOf(P, st);
  $('#best').textContent = best ? `Oma ennätys (${STAGES[st.stage].name}${st.view === '3d' ? ', 3D' : ''}): ${fmt(best)} m` : '';
  const v = curVeh();
  $('#my-car-name').innerHTML = `<b>${esc(VEHICLES[v].name)}</b> <small>${maxMode() ? '⚡ täydet tehot' : upgSummary(v)}</small>`;
  const me = L.players.find(p => p.id === S.id);
  requestAnimationFrame(() => drawPreview($('#my-car'), v, me?.color || '#e53935', S.profile?.look));
  colorButtons($('#lobby-colors'), c => { S.wantColor = c; localStorage.setItem('mm_color', c); send({ t: 'color', color: c }); });
  $('#opt-spect').checked = !!me?.spectator;
  $('#btn-start').textContent = me?.spectator ? `▶ Aloita ${st.cup ? 'cup' : 'kierros'} (katsot)` : `▶ Aloita ${st.cup ? 'cup' : 'kierros'}`;
  const running = L.phase === 'running';
  $('#btn-start').style.display = host && !running ? '' : 'none';
  $('#btn-watch').style.display = running && S.lastStart ? '' : 'none';
  $('#wait-msg').textContent = running ? 'Kierros on käynnissä – pääset mukaan seuraavaan.' : host ? (L.players.length < 2 ? 'Voit ajaa yksin tai odottaa kavereita.' : '') : 'Odotetaan että isäntä aloittaa…';
}
function upgSummary(v) {
  const u = S.profile.upg?.[v] || {};
  return UPGRADES.map(x => `${x.name[0]}${u[x.id] || 0}`).join(' ');
}
const sendSettings = () => send({ t: 'settings', stage: $('#set-stage').value, view: $('#set-view').value, mode: $('#set-mode').value, raceLen: Number($('#set-len').value), upgrades: $('#set-upg').value, cup: Number($('#set-cup').value), teams: Number($('#set-teams').value), boxes: Number($('#set-boxes').value) });
const SETS = ['#set-stage', '#set-view', '#set-mode', '#set-len', '#set-upg', '#set-boxes', '#set-cup', '#set-teams'];
for (const s of SETS) $(s).onchange = sendSettings;
$('#btn-shuffle').onclick = () => send({ t: 'team', shuffle: true });
$('#btn-start').onclick = () => { snd.init(); send({ t: 'start' }); };
$('#btn-watch').onclick = () => { if (S.lastStart) startGame(S.lastStart, true); };
$('#btn-garage').onclick = () => { S.garageSel = curVeh(); show('garage'); };

// ---------------- autotalli ----------------
function renderGarage() {
  const P = S.profile;
  if (!P) return;
  const col = S.lobby?.players.find(p => p.id === S.id)?.color || '#e53935';
  const free = maxMode(), using = curVeh();
  const sel = S.garageSel || using;
  $('#garage-coins').innerHTML = `<i class="coin"></i>${fmt(P.coins)}`;
  const grid = $('#vehicles');
  grid.innerHTML = '';
  for (const vid of VEHICLE_ORDER) {
    const v = VEHICLES[vid], owned = P.owned.includes(vid);
    const card = document.createElement('button');
    const avail = owned || free;
    card.className = 'vcard' + (vid === sel ? ' sel' : '') + (avail ? '' : ' locked') + (vid === using ? ' using' : '');
    card.innerHTML = `<canvas></canvas><b>${esc(v.name)}</b><small>${vid === using ? '✔ Käytössä' : owned ? 'Omistat' : free ? '⚡ Vapaa' : `<i class="coin"></i>${fmt(v.price)}`}</small>`;
    card.onclick = () => { S.garageSel = vid; renderGarage(); };
    grid.appendChild(card);
    requestAnimationFrame(() => drawPreview(card.querySelector('canvas'), vid, avail ? col : '#9e9e9e', avail ? P.look : null));
  }
  const v = VEHICLES[sel], owned = P.owned.includes(sel);
  $('#g-name').textContent = v.name;
  $('#g-desc').textContent = v.desc + (v.roof ? ` 🛡 Umpihytti: katolleen päätyminen ei ole kolari, mutta ${ROOF_HITS}. kerralla katto hajoaa.` : '');
  requestAnimationFrame(() => drawPreview($('#g-car'), sel, col, tryLook()));
  const act = $('#g-action');
  if (sel === using) {
    act.innerHTML = '<p class="hint">✔ Tämä ajoneuvo on valittuna</p>' + (free ? '<p class="hint">⚡ Täydet tehot -kierros: kaikki ajoneuvot vapaasti käytössä täysillä päivityksillä.</p>' : '');
  } else if (free) {
    act.innerHTML = `<button class="big">${owned ? 'Valitse tämä' : '⚡ Aja tällä (täydet tehot)'}</button>`
      + (owned ? '' : `<p class="hint">Ei omistuksessa – käytössä vain täydet tehot -kierroksilla. Hinta <i class="coin"></i>${fmt(v.price)}</p>`);
    act.querySelector('button').onclick = () => send({ t: 'vehicle', v: sel });
  } else if (!owned) {
    act.innerHTML = `<button class="big" ${P.coins < v.price ? 'disabled' : ''}>Osta <i class="coin"></i>${fmt(v.price)}</button>`;
    act.querySelector('button').onclick = () => send({ t: 'buy', kind: 'vehicle', v: sel });
  } else if (P.selected !== sel) {
    act.innerHTML = '<button class="big">Valitse tämä</button>';
    act.querySelector('button').onclick = () => send({ t: 'vehicle', v: sel });
  }
  // myynti (ei vakioautoa): kaksivaiheinen vahvistus
  if (owned && sel !== 'maasturi') {
    const refund = Math.floor(v.price / 2), sb = document.createElement('button');
    sb.className = 'sell';
    sb.innerHTML = `Myy <i class="coin"></i>${fmt(refund)}`;
    sb.onclick = () => {
      if (sb.dataset.confirm) { send({ t: 'sell', v: sel }); S.garageSel = 'maasturi'; return; }
      sb.dataset.confirm = '1';
      sb.innerHTML = `Vahvista myynti? +<i class="coin"></i>${fmt(refund)}`;
      sb.classList.add('confirm');
      setTimeout(() => { if (sb.isConnected) { delete sb.dataset.confirm; sb.classList.remove('confirm'); sb.innerHTML = `Myy <i class="coin"></i>${fmt(refund)}`; } }, 4000);
    };
    act.appendChild(sb);
    const note = document.createElement('p');
    note.className = 'hint';
    note.textContent = 'Myydessä saat puolet ostohinnasta. Päivitykset menetetään.';
    act.appendChild(note);
  }
  const lv = free ? Object.fromEntries(UPGRADES.map(u => [u.id, MAX_LVL])) : P.upg?.[sel] || {};
  const rule = S.lobby?.settings.upgrades;
  $('#upgrades').innerHTML = (rule === 'none' ? '<p class="hint warn">⚠ Isäntä on valinnut "Ei päivityksiä": viritykset eivät nyt vaikuta ajoon.</p>' : '') + UPGRADES.map(u => {
    const l = lv[u.id] || 0, cost = upgradeCost(sel, l);
    const pips = Array.from({ length: MAX_LVL }, (_, i) => `<i class="${i < l ? 'on' : ''}"></i>`).join('');
    const btn = !owned || free ? (free ? '<span class="max">⚡</span>' : '') : l >= MAX_LVL ? '<span class="max">MAX</span>'
      : `<button data-u="${u.id}" ${P.coins < cost ? 'disabled' : ''}><i class="coin"></i>${fmt(cost)}</button>`;
    const info = `<small class="now">${upgradeInfo(sel, u.id, l)}</small>${l < MAX_LVL ? `<small class="next">➜ ${upgradeInfo(sel, u.id, l + 1)}</small>` : ''}`;
    return `<div class="urow"><div><b>${u.name}</b><small>${u.desc}</small>${info}<div class="pips">${pips}</div></div>${btn}</div>`;
  }).join('');
  for (const b of document.querySelectorAll('#upgrades button')) b.onclick = () => send({ t: 'buy', kind: 'upg', v: sel, stat: b.dataset.u });
  renderAccessories();
  renderTune();
}
// ---------- tuunaus ----------
// Ostamatonta voi kokeilla ensin (S.tune = { cat, id }): se näkyy isossa kuvassa tai kuuluu, ja vasta Osta-nappi maksaa
const tryLook = () => { const { key, ...l } = { ...NO_LOOK, ...S.profile?.look }; if (S.tune) l[S.tune.cat] = S.tune.id; return l; };
function swatch(cat, i) {
  if (i.icon) return `<span class="sw">${i.icon}</span>`;
  const G = { metal: c => `linear-gradient(160deg,#fff,${c} 35%,#444 60%,#fff)`, lava: () => 'linear-gradient(120deg,#3a0d08,#ff7a00,#d8360a,#ffe14d)', galaxy: () => 'linear-gradient(120deg,#120a33,#5a2bb0,#e04bc5)', rainbow: () => 'linear-gradient(90deg,#f44,#fb3,#ff4,#4f7,#4cf,#85f)', neon: c => `radial-gradient(#fff,${c} 60%)` };
  if (cat === 'paint') return `<span class="sw" style="background:${i.col ? G[i.fx]?.(i.col) || i.col : S.lobby?.players.find(p => p.id === S.id)?.color || '#e53935'}"></span>`;
  if (cat === 'pattern' && i.price) return `<span class="sw">${{ raidat: '🏁', pilkut: '⚪', shakki: '♟️', salama: '⚡', seepra: '🦓', maasto: '🌲', liekit: '🔥' }[i.id]}</span>`;
  return '<span class="sw">🚫</span>';
}
function renderTune() {
  const P = S.profile, on = !!S.tuneTab, T = S.tune, box = $('#tune'), top = box.parentElement.scrollTop;
  $('#tab-upg').classList.toggle('on', !on); $('#tab-tune').classList.toggle('on', on);
  box.classList.toggle('hidden', !on); $('#upg-wrap').classList.toggle('hidden', on);
  if (!on) return;
  if (T && P.tuned?.includes(`${T.cat}:${T.id}`)) S.tune = null; // osto meni läpi
  const t = S.tune && tuneItem(S.tune.cat, S.tune.id);
  box.innerHTML = `<p class="hint">Ulkonäkö ja äänet koskevat kaikkia ajoneuvojasi ja näkyvät muillekin. Kokeile ensin – maksat vasta, kun ostat.</p>`
    + (t ? `<div id="try-bar"><canvas id="try-car"></canvas><b>Kokeilet: ${esc(t.name)}</b><button class="big" id="try-buy" ${P.coins < t.price ? 'disabled' : ''}>Osta <i class="coin"></i>${fmt(t.price)}</button><button id="try-no">Peru</button></div>` : '')
    + Object.entries(TUNE).map(([cat, c]) => `<h4>${c.icon} ${c.name}</h4><div class="chips">${c.items.map(i => {
      const own = !i.price || P.tuned?.includes(`${cat}:${i.id}`), use = P.look?.[cat] === i.id;
      return `<button class="chip${own ? ' own' : ''}${use ? ' on' : ''}${S.tune?.cat === cat && S.tune.id === i.id ? ' try' : ''}" data-cat="${cat}" data-id="${i.id}">${swatch(cat, i)}<span>${esc(i.name)}</span><small>${use ? '✔ Käytössä' : own ? 'Omistat' : `<i class="coin"></i>${fmt(i.price)}`}</small></button>`;
    }).join('')}</div>`).join('');
  box.parentElement.scrollTop = top;
  for (const b of box.querySelectorAll('.chip')) b.onclick = () => {
    const { cat, id } = b.dataset, i = tuneItem(cat, id);
    if (cat === 'horn') { snd.init(); snd.horn(id); } if (cat === 'engine') snd.demo(id);
    if (!i.price || P.tuned?.includes(`${cat}:${id}`)) { S.tune = null; send({ t: 'look', cat, id }); } else S.tune = { cat, id };
    renderGarage();
  };
  if (t) { requestAnimationFrame(() => $('#try-car') && drawPreview($('#try-car'), S.garageSel || curVeh(), S.lobby?.players.find(p => p.id === S.id)?.color || '#e53935', tryLook()));
    $('#try-buy').onclick = () => send({ t: 'buy', kind: 'tune', cat: S.tune.cat, id: S.tune.id }); $('#try-no').onclick = () => { S.tune = null; renderGarage(); }; }
}
$('#tab-upg').onclick = () => { S.tuneTab = false; S.tune = null; renderGarage(); };
$('#tab-tune').onclick = () => { S.tuneTab = true; renderGarage(); };
function renderAccessories() {
  const P = S.profile, items = P.items || {}, gear = P.gear || [];
  $('#accessories').innerHTML = ACCESSORIES.map(a => {
    const have = a.kind === 'item' ? (items[a.id] || 0) : gear.includes(a.id);
    const status = a.kind === 'item' ? `<span class="cnt">×${have}</span>` : have ? '<span class="max">✔ Omistat</span>' : '';
    const btn = a.kind === 'gear' && have ? '' : `<button data-acc="${a.id}" ${P.coins < a.price || (a.kind === 'item' && have >= a.max) ? 'disabled' : ''}><i class="coin"></i>${fmt(a.price)}</button>`;
    return `<div class="urow acc"><div><b>${a.icon} ${a.name}</b> ${status}<small>${a.desc}</small></div>${btn}</div>`;
  }).join('');
  for (const b of document.querySelectorAll('#accessories [data-acc]')) b.onclick = () => send({ t: 'buy', kind: 'acc', id: b.dataset.acc });
}
$('#btn-back').onclick = () => show('lobby');

// ---------------- tulokset ----------------
function showResults(m) {
  const g = S.game;
  if (g?.car && !g.done) { flushCoins(); g.done = true; g.nitroT = 0; document.body.classList.remove('driving'); } // isäntä lopetti kesken: ajo loppuu tähän
  const race = m.settings.mode === 'race', cup = m.cup, pts = !!(cup || m.teams);
  $('#res-title').textContent = `${cup ? `🏅 Cup ${cup.i}/${cup.n}` : 'Tulokset'} – ${STAGES[m.settings.stage].name}, ${MODES[m.settings.mode]}${race ? ` ${m.settings.raceLen} m` : ''}`;
  const why = { crash: 'kaatui', fuel: 'bensa loppui', finish: 'maalissa', quit: 'luovutti', last: 'viimeinen ajossa', kesken: 'kesken' };
  $('#res-table').innerHTML = `<tr><th>#</th><th>Pelaaja</th><th>Ajoneuvo</th><th>${race ? 'Aika' : 'Matka'}</th><th></th>${pts ? '<th>Pisteet</th>' : ''}<th>Kolikot</th></tr>` +
    m.results.map((r, i) => `<tr class="${r.id === S.id ? 'me' : ''}"><td>${['🥇', '🥈', '🥉'][i] || i + 1}</td>
      <td><span class="dot" style="background:${r.color}"></span><span ${m.teams ? `style="color:${TEAMS[r.team]?.col}"` : ''}>${esc(r.name)}</span></td><td>${esc(VEHICLES[r.vehicle]?.name || '')}</td>
      <td><b>${race && r.time != null ? r.time.toFixed(2) + ' s' : fmt(r.dist) + ' m'}</b></td><td><small>${why[r.reason] || ''}</small></td>${pts ? `<td><b>${r.pts}</b></td>` : ''}
      <td><i class="coin"></i>${fmt(r.coins)}${r.bonus ? ` <small>+${r.bonus} bonus</small>` : ''}</td></tr>`).join('');
  $('#res-award').classList.add('hidden');
  const tb = $('#res-team');
  tb.classList.toggle('hidden', !m.teams);
  if (m.teams) tb.innerHTML = TEAMS.map((t, i) => `<span class="${m.teams.win === i ? 'won' : ''}" style="background:${t.bg}">${m.teams.win === i ? '🏆 ' : ''}${t.name} <b>${m.teams.score[i]}</b></span>`).join('') + (cup ? `<small>Cupissa yhteensä ${cup.team[0]}–${cup.team[1]}</small>` : m.teams.win < 0 ? '<small>Tasapeli!</small>' : '');
  // cupin kokonaistilanne ja lopuksi palkintokoroke
  const box = $('#res-cup'), pod = $('#res-podium');
  box.classList.toggle('hidden', !cup); pod.classList.toggle('hidden', !cup?.over);
  if (cup) box.innerHTML = `<h3>${cup.over ? 'Cupin lopputulos' : `Cupin tilanne · seuraavaksi ${esc(STAGES[cup.next].name)}`}</h3><table>${cup.table.map((r, i) => `<tr class="${r.id === S.id ? 'me' : ''}"><td>${i + 1}.</td><td><span class="dot" style="background:${r.color}"></span>${esc(r.name)}</td><td><small>+${r.got}</small></td><td><b>${r.pts} p</b></td><td>${r.reward ? `<i class="coin"></i>+${fmt(r.reward)}` : ''}</td></tr>`).join('')}</table>`;
  if (cup?.over) {
    pod.innerHTML = [1, 0, 2].map(i => cup.table[i] ? `<div class="p${i + 1}"><b>${['🥇', '🥈', '🥉'][i]}</b><span>${esc(cup.table[i].name)}</span><i style="background:${cup.table[i].color}">${cup.table[i].pts}</i></div>` : '').join('');
    snd.flip(5);
  }
  show('results');
  renderResultsButtons();
}
function renderResultsButtons() {
  const host = isHost();
  const cup = S.lobby?.cup;
  $('#btn-again').textContent = !cup ? '↻ Aja uudestaan' : cup.over ? '↻ Uusi cup' : `▶ Seuraava: ${STAGES[cup.next]?.name} (${cup.i + 1}/${cup.n})`;
  $('#btn-tolobby').textContent = cup && !cup.over ? 'Lopeta cup' : 'Aulaan';
  $('#btn-again').style.display = host ? '' : 'none';
  $('#btn-tolobby').style.display = host ? '' : 'none';
  $('#btn-garage2').style.display = '';
  $('#res-wait').textContent = host ? '' : 'Odotetaan isäntää…';
  if (S.lobby && S.lobby.phase === 'lobby' && S.screen === 'results') show('lobby');
}
$('#btn-again').onclick = () => send({ t: 'start' });
$('#btn-tolobby').onclick = () => send({ t: 'tolobby' });
$('#btn-garage2').onclick = () => { S.garageSel = curVeh(); show('garage'); };

// ---------------- ohjaus ----------------
const input = { gas: false, brake: false, steer: 0, kGas: false, kBrake: false, tGas: false, tBrake: false, kLeft: false, kRight: false, tSteer: 0 };
function syncInput() {
  input.gas = input.kGas || input.tGas; input.brake = input.kBrake || input.tBrake;
  input.steer = Math.max(-1, Math.min(1, (input.kRight ? 1 : 0) - (input.kLeft ? 1 : 0) + Math.sign(input.tSteer) * Math.abs(input.tSteer) ** 1.35)); // kosketus: keskellä tarkempi
}
const NOFUEL_TIME = 10; // sekuntia aikaa löytää kanisteri bensan loputtua
const GAS_KEYS = ['ArrowRight', 'KeyD', 'ArrowUp', 'KeyW'], BRAKE_KEYS = ['ArrowLeft', 'KeyA', 'ArrowDown', 'KeyS'];
// 3D-tilassa sivunuolet ohjaavat: ↑/W kaasu, ↓/S jarru, ←→/AD ohjaus
const KEYS3 = { ArrowUp: 'kGas', KeyW: 'kGas', ArrowDown: 'kBrake', KeyS: 'kBrake', ArrowLeft: 'kLeft', KeyA: 'kLeft', ArrowRight: 'kRight', KeyD: 'kRight' };
// Palvelinkone (läppäri) on oletuksena katsoja – valinta muistetaan, ja sen voi vaihtaa aulassa
// (palvelin kertoo, tuleeko yhteys siltä itseltään – puhelimen osoiterivistä sitä ei voi päätellä)
const SPECT = 'mm_spect2'; // vanha avain saattoi tallentua puhelimiin väärin
function initSpectator(local) {
  let pref = localStorage.getItem(SPECT);
  if (pref === null && local) { pref = '1'; localStorage.setItem(SPECT, '1'); }
  const master = (S.profile?.name || '').toLowerCase() === 'isäntä'; // Isäntä on aina katsoja (palvelin asettaa)
  if (pref === '1' || (pref === '0' && !master)) send({ t: 'spectator', on: pref === '1' });
}
$('#opt-spect').onchange = e => {
  localStorage.setItem(SPECT, e.target.checked ? '1' : '0');
  send({ t: 'spectator', on: e.target.checked });
};
// katsoja: napautus / nuolinäppäin vaihtaa seurattavaa pelaajaa; oletuksena pisimmällä oleva, joka on vielä ajossa
const leadFirst = (a, b) => a.state.done - b.state.done || b.state.d - a.state.d;
function cycleWatch(dir = 1) {
  const g = S.game;
  if (!g || g.car) return;
  const list = ghostStates().sort(leadFirst);
  if (!list.length) return;
  let i = list.findIndex(gh => gh.id === g.watchId);
  if (i < 0) i = Math.max(0, list.findIndex(gh => gh.name === g.watchName)); // nyt ruudulla oleva
  g.watchId = list[((i + dir) % list.length + list.length) % list.length].id;
  g.lastLead = null;
}
$('#game').addEventListener('pointerup', () => { if (S.screen === 'game') cycleWatch(1); });
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') return;
  if (S.game && !S.game.car && S.screen === 'game' && (e.code === 'ArrowRight' || e.code === 'ArrowLeft')) { cycleWatch(e.code === 'ArrowRight' ? 1 : -1); e.preventDefault(); return; }
  if (S.game?.t3 && S.screen === 'game') {
    if (KEYS3[e.code]) { input[KEYS3[e.code]] = true; e.preventDefault(); }
    if (e.code === 'KeyC' && !e.repeat) toggleCam();
  } else {
    if (GAS_KEYS.includes(e.code)) { input.kGas = true; e.preventDefault(); }
    if (BRAKE_KEYS.includes(e.code)) { input.kBrake = true; e.preventDefault(); }
  }
  if (e.code === 'Escape' && S.screen === 'game') togglePause();
  if (e.code === 'KeyH' && S.screen === 'game' && !e.repeat) honk();
  if (e.code === 'KeyE' && S.screen === 'game' && !e.repeat) IT.use(S.game, S.gh || []);
  if ((e.code === 'KeyN' || e.code === 'Space') && S.screen === 'game') { fireNitro(); e.preventDefault(); }
  if (e.code === 'KeyM') { const on = !(OPT.sfx || OPT.music); OPT.sfx = OPT.music = on; applyOpts(); }
  syncInput();
});
addEventListener('keyup', e => {
  if (S.game?.t3) { if (KEYS3[e.code]) input[KEYS3[e.code]] = false; }
  else {
    if (GAS_KEYS.includes(e.code)) input.kGas = false;
    if (BRAKE_KEYS.includes(e.code)) input.kBrake = false;
  }
  syncInput();
});
addEventListener('blur', () => releaseAll());
// Polkimet. Kosketuksessa tila lasketaan joka tapahtumalla uudelleen siitä, missä sormet OIKEASTI ovat
// (e.touches) – näin poljin ei voi jäädä pohjaan, vaikka selain hukkaisi sormen nostamisen.
const PEDALS = [[$('#pedal-gas'), 'tGas'], [$('#pedal-brake'), 'tBrake']];
function setPedal(key, on) {
  if (input[key] === on) return;
  input[key] = on;
  PEDALS.find(p => p[1] === key)[0].classList.toggle('down', on);
  if (on) snd.init();
  syncInput();
}
const PAD = $('#steer-pad'), KNOB = $('#steer-knob');
function setSteer(v) {
  if (input.tSteer === v) return;
  input.tSteer = v;
  if (steerMode() === 'pad') KNOB.style.transform = `translateX(${v * PAD.clientWidth * 0.34}px)`;
  syncInput();
}
// ---------- ohjaustavat: nuolet, ratti tai puhelimen kallistus ----------
const WHEEL = $('#steer-wheel'), RIM = $('#steer-rim'), WHEEL_MAX = 100; // astetta ääriasentoon
const wt = { id: null, last: 0, acc: 0 };
function turnRim(deg, free) { RIM.style.transition = free ? 'transform .18s ease-out' : 'none'; RIM.style.transform = `rotate(${deg}deg)`; }
// Rattia pyöritetään sormella: kierto lasketaan sormen kulmasta ratin keskipisteen ympäri, irrotus suoristaa
function touchWheel(e) {
  const r = WHEEL.getBoundingClientRect(), cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2;
  if (!r.width) return false;
  let t = null;
  for (const q of e.touches) if (q.identifier === wt.id) t = q;
  if (!t) {
    if (wt.id !== null) { wt.id = null; wt.acc = 0; turnRim(0, true); setSteer(0); }
    for (const q of e.touches) if (Math.hypot(q.clientX - cx, q.clientY - cy) < r.width * 0.68 && !hitPedal(q.clientX, q.clientY)) { t = q; break; }
    if (!t) return false;
    wt.id = t.identifier; wt.acc = 0; wt.last = Math.atan2(t.clientY - cy, t.clientX - cx);
    return true;
  }
  const dx = t.clientX - cx, dy = t.clientY - cy;
  if (Math.hypot(dx, dy) > r.width * 0.09) { // aivan keskellä kulma heittelisi
    const a = Math.atan2(dy, dx);
    let d = a - wt.last; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU;
    wt.last = a; wt.acc = Math.max(-WHEEL_MAX, Math.min(WHEEL_MAX, wt.acc + d * 180 / Math.PI));
  }
  turnRim(wt.acc, false);
  setSteer(Math.sign(wt.acc) * Math.max(0, Math.abs(wt.acc) - 3) / (WHEEL_MAX - 3));
  return true;
}
// Kallistus: puhelinta käännetään kuin rattia. Lasketaan painovoiman suunnasta, joten toimii pystyssä ja kenossa.
// Selaimet antavat asentotiedon vain suojatussa (https) osoitteessa.
const TILT = { on: false, seen: 0, fail: '', v: 0, busy: false };
const steerMode = () => (OPT.steer === 'tilt' && !TILT.on ? 'pad' : OPT.steer); // kunnes kallistus toimii, käytössä nuolet
function applySteer() {
  const m = steerMode();
  for (const k of ['pad', 'wheel', 'tilt']) document.body.classList.toggle('st-' + k, k === m);
  $('#tilt-box').classList.toggle('hidden', OPT.steer !== 'tilt');
  $('#tilt-msg').textContent = TILT.on ? '✔ Kallistus toimii: käännä puhelinta kuin rattia.' : TILT.fail || 'Napauta ruutua, niin kallistus otetaan käyttöön.';
  $('#tilt-go').classList.toggle('hidden', TILT.on || !TILT.fail || window.isSecureContext);
}
function onTilt(e) {
  if (e.beta == null || e.gamma == null) return;
  TILT.seen = performance.now();
  if (!TILT.on) { TILT.on = true; TILT.fail = ''; setSteer(0); applySteer(); }
  const b = e.beta * Math.PI / 180, c = e.gamma * Math.PI / 180, o = (screen.orientation?.angle ?? window.orientation ?? 0) * Math.PI / 180;
  const up = -Math.cos(b) * Math.sin(c) * Math.cos(o) - Math.sin(b) * Math.sin(o); // ylöspäin-suunnan osuus ruudun oikealle
  const deg = -Math.asin(Math.max(-1, Math.min(1, up))) * 180 / Math.PI, full = 40 - OPT.tiltSens * 3.2;
  const v = Math.sign(deg) * Math.min(1, Math.max(0, Math.abs(deg) - 1.5) / (full - 1.5));
  TILT.v += (v - TILT.v) * 0.4;
  if (OPT.steer === 'tilt') setSteer(S.game?.t3 && S.screen === 'game' ? Math.round(TILT.v * 100) / 100 : 0);
}
async function enableTilt() {
  if (TILT.on || TILT.busy) return;
  TILT.busy = true;
  try {
    const D = window.DeviceOrientationEvent;
    if (!D) TILT.fail = window.isSecureContext ? 'Tässä laitteessa ei ole kallistusanturia – käytössä nuolet.' : 'Selain sallii kallistuksen vain suojatussa osoitteessa. Siirry siihen alta: selain varoittaa varmenteesta, koska se on tehty tällä koneella. Valitse Lisäasetukset → Jatka (iPhone: Lisää tietoja → Avaa sivusto).';
    else {
      const denied = D.requestPermission && (await D.requestPermission()) !== 'granted'; // iPhone ja uudet Chromet kysyvät luvan
      removeEventListener('deviceorientation', onTilt); addEventListener('deviceorientation', onTilt);
      await new Promise(r => setTimeout(r, 1200));
      if (!TILT.on) TILT.fail = denied ? 'Lupaa liiketietoihin ei annettu – käytössä nuolet. Salli liiketunnistimet selaimen sivuston asetuksista ja lataa sivu uudelleen.' : window.isSecureContext ? 'Laite ei anna kallistustietoa – käytössä nuolet.' : 'Selain sallii kallistuksen vain suojatussa osoitteessa. Siirry siihen alta: selain varoittaa varmenteesta, koska se on tehty tällä koneella. Valitse Lisäasetukset → Jatka (iPhone: Lisää tietoja → Avaa sivusto).';
    }
  } catch { /* lupa vaatii napautuksen: yritetään seuraavalla */ } finally { TILT.busy = false; applySteer(); }
}
document.addEventListener('click', () => { if (OPT.steer === 'tilt' && !TILT.on && !TILT.fail) enableTilt(); }, { capture: true });
$('#btn-http').onclick = () => goTo('http');
function goSecure() { goTo('https'); }
function goTo(proto) {
  const d = { name: S.profile?.name || $('#name').value.trim(), color: S.wantColor, opts: OPT, spect: localStorage.getItem(SPECT) };
  location.href = `${proto}://${location.host}/#mm=${encodeURIComponent(JSON.stringify(d))}`;
}
function toggleCam() {
  OPT.cam = OPT.cam === 'fp' ? 'chase' : 'fp';
  applyOpts();
  toast(OPT.cam === 'fp' ? '🎥 Ohjaamosta' : '🎥 Takaa', '#fff', 0.9);
}
$('#btn-cam').onclick = toggleCam;
function hitPedal(x, y) {
  for (const [el, key] of PEDALS) {
    const r = el.getBoundingClientRect(), m = 14;
    if (r.width && x >= r.left - m && x <= r.right + m && y >= r.top - m && y <= r.bottom + m) return key;
  }
  return null;
}
function touchPedals(e) {
  if (document.querySelector('.overlay:not(.hidden)')) { for (const [, key] of PEDALS) setPedal(key, false); return; } // valikko auki: napautukset kuuluvat sille
  const held = new Set();
  for (const t of e.touches) { const k = hitPedal(t.clientX, t.clientY); if (k) held.add(k); }
  for (const [, key] of PEDALS) setPedal(key, held.has(key));
  // ohjausalue (3D): sormen paikka alueen keskikohdasta = ratin asento
  let steer = 0, onPad = false;
  const pr = PAD.getBoundingClientRect();
  if (pr.width) for (const t of e.touches) {
    const x = t.clientX, y = t.clientY;
    if (x < pr.left - 20 || x > pr.right + 40 || y < pr.top - 40 || y > pr.bottom + 30) continue;
    const v = (x - (pr.left + pr.right) / 2) / (pr.width * 0.36);
    steer = Math.sign(v) * Math.min(1, Math.max(0, Math.abs(v) - 0.08)); onPad = true;
  }
  if (steerMode() === 'pad') setSteer(steer);
  else if (steerMode() === 'wheel') onPad = touchWheel(e);
  if (onPad && e.type !== 'touchend' && e.cancelable) for (const t of e.changedTouches) if (PAD.contains(t.target) || WHEEL.contains(t.target)) { e.preventDefault(); break; }
  if ((e.type === 'touchstart' || e.type === 'touchmove') && held.size && e.cancelable) {
    for (const t of e.changedTouches) if (hitPedal(t.clientX, t.clientY)) { e.preventDefault(); break; }
  }
}
for (const ev of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) document.addEventListener(ev, touchPedals, { passive: false });
// hiiri (tietokone)
for (const [el, key] of PEDALS) {
  el.addEventListener('pointerdown', e => { if (e.pointerType === 'touch') return; e.preventDefault(); el.setPointerCapture?.(e.pointerId); setPedal(key, true); });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(ev, e => { if (e.pointerType !== 'touch') setPedal(key, false); });
  el.addEventListener('contextmenu', e => e.preventDefault());
}
const releaseAll = () => { input.kGas = input.kBrake = input.kLeft = input.kRight = false; wt.id = null; wt.acc = 0; turnRim(0, true); setSteer(0); for (const [, key] of PEDALS) setPedal(key, false); syncInput(); };
document.addEventListener('visibilitychange', () => { if (document.hidden) releaseAll(); });

function togglePause() {
  const p = $('#pause');
  p.classList.toggle('hidden');
  $('#p-end').style.display = isHost() ? '' : 'none';
  $('#p-quit').style.display = S.game && S.game.car && !S.game.done ? '' : 'none';
  $('#p-lobby').style.display = S.game && (S.game.spectate || S.game.done) ? '' : 'none';
}
$('#btn-pause').onclick = togglePause;
$('#p-resume').onclick = togglePause;
$('#p-quit').onclick = () => { togglePause(); if (S.game && !S.game.done) finishRun('quit'); };
$('#p-end').onclick = () => { togglePause(); send({ t: 'end' }); };
$('#p-settings').onclick = openSettings;
$('#btn-settings').onclick = openSettings;

// ---------- QR-kutsu ----------
function paintQR(cv, url, target = 600) {
  const qr = makeQR(url), quiet = 4, n = qr.size + quiet * 2;
  const px = Math.max(2, Math.floor(target / n));
  cv.width = cv.height = n * px;
  const c = cv.getContext('2d');
  c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height);
  c.fillStyle = '#000';
  for (let y = 0; y < qr.size; y++) for (let x = 0; x < qr.size; x++) {
    if (qr.get(x, y)) c.fillRect((x + quiet) * px, (y + quiet) * px, px, px);
  }
}
function drawQR(url) {
  paintQR($('#qr-canvas'), url);
  $('#qr-url').textContent = url.replace(/^http:\/\//, '');
  for (const b of document.querySelectorAll('#qr-alts button')) b.classList.toggle('on', b.dataset.url === url);
}
async function joinAddrs() {
  let list = [];
  try { list = (await (await fetch('/api/addr', { cache: 'no-store' })).json()).addresses || []; } catch {}
  const here = location.origin.replace(/^https:/, 'http:'); // kavereille aina tavallinen osoite (ei varmennevaroitusta)
  if (!/^(localhost|127\.|\[::1\])/.test(location.hostname)) list = [here, ...list.filter(a => a !== here)];
  return list;
}
async function openQR() {
  const list = await joinAddrs();
  const alts = $('#qr-alts');
  if (!list.length) {
    $('#qr-url').textContent = 'Kotiverkon osoitetta ei löytynyt. Onko kone yhdistetty WLANiin tai verkkokaapeliin?';
    $('#qr-canvas').width = 0; alts.innerHTML = '';
  } else {
    alts.innerHTML = list.length > 1
      ? list.map(a => `<button data-url="${esc(a)}">${esc(a.replace(/^http:\/\//, ''))}</button>`).join('')
      : '';
    for (const b of alts.querySelectorAll('button')) b.onclick = () => drawQR(b.dataset.url);
    drawQR(list[0]);
  }
  $('#qr').classList.remove('hidden');
}
$('#btn-qr').onclick = openQR;
$('#btn-qr-join').onclick = openQR;
$('#set-qr').onclick = openQR;
$('#set-qr-big').onclick = openQR;
$('#qr-close').onclick = () => $('#qr').classList.add('hidden');
$('#p-lobby').onclick = () => { togglePause(); S.game = null; show('lobby'); };

// ---------------- peli ----------------
function startGame(m, spectate) {
  releaseAll();
  const st = m.settings;
  const t3 = st.view === '3d'; // rata on kaikilla sama; v3 = piirretäänkö se 3D:nä tällä laitteella
  const T = t3 ? new Terrain3(st.stage, m.seed) : new Terrain(st.stage, m.seed);
  const P = t3 ? new Pickups3(T, m.seed) : new Pickups(T, m.seed);
  S.parts = new Map(m.parts.map(p => [p.id, p]));
  S.ghostBuf = new Map();
  const me = m.parts.find(p => p.id === S.id);
  let car = null, params = null;
  if (!spectate && me) {
    const def = VEHICLES[me.vehicle];
    params = applyGear(applyUpgrades(def, me.upg), me.gear || [], STAGES[st.stage]);
    car = new Car(def, params, T, 0);
    if (t3) initLateral(car, dims(me.vehicle), gridZ(m.parts.indexOf(me), m.parts.length, T.road));
  }
  S.game = {
    round: m.round, t3, v3: t3 && V3.ok, pairs: new Map(), box: car && t3 ? carBox(me.vehicle, car.def, dims(me.vehicle)) : null,
    T, P, stage: STAGES[st.stage], settings: st, car, spectate: !car,
    vid: me?.vehicle, col: me?.color,
    countdown: spectate ? 0 : (m.countdown || 3), lastBeep: 4, time: 0,
    fuel: 1, fuelRate: car ? params.fuelUse / FUEL_SECONDS : 0,
    coinsRun: 0, coinsPending: 0, coinSendT: 1, maxX: 0, done: false, endT: 0, endReason: null,
    airT: 0, airRot: 0, combo: 1, comboT: 0, toasts: [], respawnT: 0, noFuelT: 0, sendT: 0, crashedOnce: false,
    meteors: [], meteorDone: new Set(), craterHits: new Map(),
    gear: me?.gear || [], itemsOk: !!me?.items, holes: [], haz: null, roofHits: 0, torn: false, nitroT: 0, reviveX: null,
    best: bestOf(S.profile, st),
  };
  S.game.team = me?.team ?? null;
  S.game.haz = new Hazards(S.game.T);
  if (S.game.car) S.game.box ||= carBox(S.game.vid, VEHICLES[S.game.vid], dims(S.game.vid));
  IT.start(S.game, !!st.boxes);
  requestAnimationFrame(placeItem);
  V3.particles = [];
  if (S.game.v3) V3.prepare(m.parts.map(p => ({ vid: p.vehicle, col: p.color, look: p.look })));
  R.setMax(isTouch ? (S.game.v3 ? 1.5 : 1.6) : 2); // puhelimen 3x-näytöllä täysi tarkkuus vain hidastaisi
  document.body.classList.toggle('m3d', t3);
  document.body.classList.toggle('driving', !!car);
  $('#btn-cam').classList.toggle('hidden', !S.game.v3); $('#btn-horn').classList.toggle('d2', !S.game.v3);
  S.game.look = me?.look || null; snd.engKind = me?.look?.engine || 'std'; clearInterval(snd.demoT);
  if (t3 && !V3.ok) addFeed('Laitteesi ei tue 3D-grafiikkaa – näytetään sivukuva');
  if (car) { R.cam.x = car.x + 4; R.cam.y = car.y + 1; }
  R.cam.s = R.baseScale(S.game.stage);
  R.particles = [];
  show('game');
  if (!spectate) toast(m.cup ? `🏅 Cup ${m.cup.i}/${m.cup.n}: ${S.game.stage.name}` : 'Valmiina…', m.cup ? '#ffd54f' : '#fff', m.cup ? 2.4 : 1);
  if (!spectate && me && st.teams && TEAMS[me.team]) toast(`Ajat joukkueessa ${TEAMS[me.team].name}`, TEAMS[me.team].col, 2.4);
  updateNitroBtn();
}

function toast(text, col = '#fff', life = 1.8, big = false) {
  const g = S.game;
  if (!g) return;
  g.toasts.push({ text, col, life, max: life, big });
  if (g.toasts.length > 5) g.toasts.shift();
}

function finishRun(reason) {
  const g = S.game;
  if (!g || g.done) return;
  g.done = true; g.endReason = reason;
  document.body.classList.remove('driving');
  flushCoins();
  send({ t: 'done', dist: g.maxX, reason, r: g.round });
  sendState();
  const txt = { crash: g.lava ? FELL[g.stage.pits?.kind || (g.stage.weak ? 'water' : 'lava')][0] : g.stuck ? 'Jäit katollesi!' : 'Kaaduit!', fuel: 'Bensa loppui!', finish: 'MAALISSA!', quit: 'Luovutit', last: 'Voitit!' }[reason];
  toast(txt, reason === 'finish' || reason === 'last' ? '#ffd54f' : '#ff7043', 3, true);
  if (reason === 'crash') snd.crash();
}
function flushCoins() {
  const g = S.game;
  if (g && g.coinsPending > 0) { send({ t: 'coins', c: g.coinsPending, r: g.round }); g.coinsPending = 0; }
}
function sendState() {
  const g = S.game;
  if (!g || !g.car) return;
  const s = g.car.pack();
  s.push(Math.round(g.maxX), g.done ? 1 : g.safeT > 0 ? 2 : 0);
  for (const v of [g.car.z || 0, g.car.psi || 0, g.car.roll || 0, g.car.vx, g.car.vz || 0]) s.push(Math.round(v * 1000) / 1000);
  s.push(IT.flags(g) | (g.torn ? 8 : 0));
  send({ t: 'st', s, d: g.maxX, r: g.round });
}
function addCoins(n) { const g = S.game; g.coinsRun += n; g.coinsPending += n; }
// ---------- tuuttaus ja vanat ----------
function honk() {
  const g = S.game, now = performance.now();
  if (!g?.car || g.done || now - (g.honkT || -1e4) < 750) return;
  g.honkT = now; snd.horn(g.look?.horn); send({ t: 'honk' });
}
$('#btn-horn').addEventListener('pointerdown', e => { e.preventDefault(); honk(); });
function gotHonk(id) {
  const g = S.game, p = S.parts.get(id), gh = (S.gh || []).find(q => q.id === id);
  if (!g || !p || S.screen !== 'game') return;
  const d = gh ? Math.abs(gh.state.x - (g.car?.x ?? gh.state.x)) : 0;
  snd.horn(p.look?.horn, Math.max(0.12, 1 - d / 120) * 0.8);
  p.honk = performance.now();
}
function trail(look, s, vx, z) {
  const t = look && look.trail !== 'none' && tuneItem('trail', look.trail);
  if (!t || Math.abs(vx) < 4 || Math.random() > 0.55) return;
  const c = Math.cos(s.a), n = Math.sin(s.a), hue = t.cols ? null : (performance.now() / 900) % 1;
  const col = t.cols ? t.cols[Math.floor(Math.random() * t.cols.length)] : ['#ff4d4d', '#ffb13d', '#fff04d', '#4dff7c', '#4dc3ff', '#8c5bff'][Math.floor(hue * 6)];
  fx(s.x - 1.5 * c, s.y - 1.5 * n + 0.1, vx * 0.12, look.trail === 'liekki' ? 1.2 : 0.8 + Math.random() * 1.4, col, 0.13 + Math.random() * 0.09, look.trail === 'liekki' ? 0.45 : 1, z + (Math.random() - 0.5) * 0.7);
}
const HAZ = { toast, snd, vib, fx, bump: v => { if (S.game.v3) V3.bump(v); } };
const FELL = { lava: ['Paloit laavaan!', 'Laavaan!'], water: ['Upposit!', 'Molskis!'], gap: ['Putosit katolta!', 'Putosit!'] };
function splash(car) { for (let i = 0; i < 34; i++) fx(car.x + (Math.random() - 0.5) * 3, car.y + 0.2, car.vx * 0.2 + (Math.random() - 0.5) * 5, 3 + Math.random() * 5, i % 3 ? '#e1f5fe' : '#81d4fa', 0.14 + Math.random() * 0.1, 0.9); }
const sunk = g => (g.sinkT ? Math.min(2.4, g.sinkT * 1.7) : 0); // kuinka syvällä uppoava auto on
// ---------- sää ----------
function weather(g, x, dt) {
  const w = g.T.weatherAt(x), type = w && w.k > 0.12 ? w.type : null;
  if (type !== g.wx) { g.wx = type; if (type && !g.done) { const I = WEATHER[type]; toast(`${I.icon} ${I.text}`, '#e1f5fe', 2.4); } }
  // ukkonen: yksittäinen kirkastus ja jyrähdys 6–14 s välein
  g.flash = Math.max(0, (g.flash || 0) - dt * 2.5);
  if (type === 'storm') { g.boltT = (g.boltT ?? 3) - dt; if (g.boltT <= 0) { g.boltT = 6 + Math.random() * 8; g.flash = 0.8; setTimeout(() => snd.thunder(), 350); } }
}
// ---------- esineet radalla ----------
const IT = itemPlay({ me: () => S.id, send, toast, snd, vib, fx, addCoins, btn: $('#btn-item') });
$('#btn-item').addEventListener('pointerdown', e => { e.preventDefault(); IT.use(S.game, S.gh || []); });
// Esinenappi jarrupolkimen yläpuolelle (tietokoneella vasempaan alakulmaan)
function placeItem() {
  const b = $('#btn-item'), r = $('#pedal-brake').getBoundingClientRect();
  b.style.left = r.width ? `${(r.left + r.right) / 2 - 32}px` : ''; b.style.bottom = r.width ? `${innerHeight - r.top + 14}px` : '';
}
addEventListener('resize', () => requestAnimationFrame(placeItem));

// ---------- lisävarusteiden käyttö ----------
const haveItem = id => !!S.game?.itemsOk && (S.profile?.items?.[id] || 0) > 0;
function useItem(id) {
  if (!haveItem(id)) return false;
  S.profile.items[id]--; // palvelin vähentää myös omasta kirjanpidostaan
  send({ t: 'use', item: id });
  updateNitroBtn();
  return true;
}
function fireNitro() {
  const g = S.game;
  if (!g || !g.car || g.done || g.car.crashed || g.countdown > 0 || g.respawnT > 0 || g.nitroT > 0) return;
  if (!useItem('nitro')) return;
  g.nitroT = NITRO_TIME;
  snd.noise(0.6, 0.35); vib(60);
  toast('🔥 ILOKAASU!', '#4fc3f7', 1.0);
  updateNitroBtn();
}
function updateNitroBtn() {
  const g = S.game, n = S.profile?.items?.nitro || 0;
  const show = !!(g && g.car && !g.done && g.itemsOk && (n > 0 || g.nitroT > 0));
  $('#btn-nitro').classList.toggle('hidden', !show);
  $('#btn-nitro').classList.toggle('on', !!(g && g.nitroT > 0));
  $('#nitro-n').textContent = `×${n}`;
}
$('#btn-nitro').addEventListener('pointerdown', e => { e.preventDefault(); fireNitro(); });

function respawn() {
  const g = S.game, car = g.car;
  g.roofT = 0; g.stuck = false;
  if (g.reviveX != null) { // turvakypärä: jatketaan samasta kohdasta, bensa säilyy
    car.place(g.reviveX); g.reviveX = null; if (g.t3) { resetLateral(car, car.z * 0.6); g.pairs.clear(); g.safeT = 1.6; V3.cut(); } g.combo = 1; g.airT = 0; g.airRot = 0;
    return;
  }
  let cp = Math.max(0, Math.floor((car.x - 5) / 100) * 100), skip = false;
  // Kisassa liian vaikea este ei saa jäädä loputtomaksi: kolmannen epäonnistumisen jälkeen jatketaan seuraavalta pisteeltä
  if (g.failCp !== cp) { g.failCp = cp; g.fails = 0; }
  g.fails += g.fuel <= 0 ? 2 : 1; // mäkeen jääminen vie koko tankin, joten se lasketaan kahdeksi
  if (g.fails >= 3 && cp + 120 < g.settings.raceLen) { cp += 100; skip = true; g.failCp = null; }
  let x = cp + 3;
  if (skip) while (g.T.safeX(x) < x && x < cp + 90) x += 2; // aina esteen taakse, ei sen eteen
  car.place(g.T.safeX(x));
  if (g.t3) { resetLateral(car); g.pairs.clear(); g.safeT = 1.6; V3.cut(); }
  g.fuel = 1; g.combo = 1; g.airT = 0; g.airRot = 0; g.noFuelT = 0;
  toast(skip ? 'Este ohitettu – viritetty auto pääsisi yli!' : 'Takaisin tarkistuspisteelle', skip ? '#ffd54f' : '#fff', skip ? 2.2 : 1.2);
}

// ---------- autojen törmäykset (3D) ----------
function bumpFx(g, v, x, z, vx) {
  snd.bump(Math.min(1, v / 9)); vib(Math.min(90, 15 + v * 9)); V3.bump(Math.min(0.8, v / 13));
  if (g.v3) for (let i = 0; i < 4 + v; i++) V3.emit(x + (Math.random() - 0.5), g.car.y + Math.random() * 0.4, vx + (Math.random() - 0.5) * 9, 1 + Math.random() * 4, i & 1 ? '#ffd54f' : '#ffffff', 0.06, 0.35, z + (Math.random() - 0.5));
}
function collide(g, ghosts, dt) {
  for (const gh of ghosts) {
    if (gh.state.done || Math.abs(gh.state.x - g.car.x) > 20) continue;
    let mem = g.pairs.get(gh.id);
    if (!mem) g.pairs.set(gh.id, (mem = {}));
    // kilpi: auto on törmäyksissä kuin moninkertaisesti painavampi
    const heavy = (b, on) => (on ? { ...b, m: b.m * 8 } : b);
    const h = contact(g.car, heavy(g.box, g.it.shield > 0), gh.state, heavy(carBox(gh.vid, VEHICLES[gh.vid], dims(gh.vid)), gh.state.fl & 1), mem, dt), r = v => Math.round(v * 100) / 100;
    if (!h) continue;
    send({ t: 'bump', to: gh.id, vx: r(h.vx), vz: r(h.vz), psi: r(h.psi) });
    bumpFx(g, h.v, h.x, h.z, g.car.vx);
  }
}
function gotBump(m) { // toinen osui minuun: sama isku, ellei oma laite jo huomannut sitä
  const g = S.game;
  if (!g?.t3 || !g.car || g.done || g.respawnT > 0 || g.safeT > 0 || g.it.shield > 0) return;
  let mem = g.pairs.get(m.from);
  if (!mem) g.pairs.set(m.from, (mem = {}));
  if (mem.cool > 0) return;
  mem.cool = 0.3;
  addSpeed(g.car, m.vx, m.vz); nudge(g.car, m.psi);
  bumpFx(g, Math.abs(m.vx) + Math.abs(m.vz), g.car.x - Math.sign(m.vx) * 1.2, g.car.z - Math.sign(m.vz) * 0.9, g.car.vx);
}

function updateGame(dt, ghosts = []) {
  const g = S.game, car = g.car;
  g.time += dt;
  for (const t of g.toasts) t.life -= dt;
  g.toasts = g.toasts.filter(t => t.life > 0);
  if (!car) return;
  if (g.countdown > 0) {
    g.countdown -= dt;
    const c = Math.ceil(g.countdown);
    if (c !== g.lastBeep) { g.lastBeep = c; snd.beep(c <= 0); if (c <= 0) { toast('AJA!', '#7CFC00', 1, true); if (g.vid === 'juna') snd.whistle(); } }
  }
  if (g.lastT > 0 && !g.done) { g.lastT -= dt; if (g.lastT <= 0) finishRun('last'); }
  const racing = g.countdown <= 0 && !g.done;
  const race = g.settings.mode === 'race';
  if (g.respawnT > 0) { g.respawnT -= dt; if (g.respawnT <= 0) respawn(); }
  const canDrive = racing && g.respawnT <= 0 && !car.crashed;
  const gas = canDrive && input.gas && g.fuel > 0 ? 1 : 0;
  const brake = canDrive && input.brake ? 1 : 0;
  const wasCrashed = car.crashed, wasAir = !car.groundedAny, vyBefore = car.vy;
  const air = canDrive ? (input.gas ? 1 : input.brake ? -1 : 0) : 0;
  // ilokaasu: työntövoima auton suuntaan
  const slow = IT.update(g, dt, ghosts, canDrive), nitro = g.nitroT > 0;
  if ((nitro || g.it.turbo > 0) && canDrive) {
    if (nitro) g.nitroT -= dt;
    const F = car.trailers.reduce((s, t) => s + t.m, car.m) * NITRO_ACC, c = Math.cos(car.a), s = Math.sin(car.a);
    car.push[0] = c * F; car.push[1] = s * F;
    const bx = car.x - c * 1.6, by = car.y - s * 1.6 + 0.1;
    for (let i = 0; i < 3; i++) fx(bx, by, -c * (6 + Math.random() * 4) + (Math.random() - 0.5) * 2, -s * 6 + (Math.random() - 0.5) * 2, ['#4fc3f7', '#e1f5fe', '#ffab40'][i], 0.16, 0.35);
    if (nitro && g.nitroT <= 0) updateNitroBtn();
  } else { if (g.nitroT > 0 && !canDrive) g.nitroT = 0; car.push[0] = car.push[1] = 0; }
  car.step(dt, gas * slow, brake, air);
  if (g.t3) {
    stepLateral(car, dt, canDrive ? input.steer : 0, Number(OPT.assist));
    g.safeT = Math.max(0, (g.safeT || 0) - dt);
    if (racing && g.respawnT <= 0 && g.safeT <= 0) collide(g, ghosts, dt);
    V3.emitZ = car.z;
    if (car.wallHit > 1.5 && !(g.wallT > 0)) { g.wallT = 0.35; snd.land(Math.min(1, car.wallHit / 8)); vib(40); V3.bump(car.wallHit / 9); }
    g.wallT = Math.max(0, (g.wallT || 0) - dt);
    snd.skid(car.skid > 0.15 && car.grounded && !g.done ? car.skid : 0, g.stage.road ? 1 : 0);
  }
  if (wasAir && car.groundedAny && vyBefore < -5 && !car.crashed) { snd.land(Math.min(1, -vyBefore / 14)); V3.bump(-vyBefore / 16); }
  if (g.lastGas && !gas && g.lastRpm > 0.55) snd.blowoff();
  g.lastGas = gas;
  if (!wasCrashed && car.crashed) { snd.crash(); vib(200); }

  if (racing) {
    g.fuel = Math.max(0, g.fuel - g.fuelRate * dt);
    g.maxX = Math.max(g.maxX, car.x);
    g.P.gen(car.x + 90);
    // keräily
    const mag = g.gear.includes('magnet');
    for (const c of g.P.coins) {
      if (c.taken || Math.abs(c.x - car.x) > (mag ? 6 : 3)) continue;
      if (mag) { const d = Math.hypot(c.x - car.x, c.y - car.y, g.t3 ? c.z - car.z : 0); if (d < 5.5) { const k = Math.min(1, dt * 9); c.x += (car.x - c.x) * k; c.y += (car.y - c.y) * k; if (g.t3) c.z += (car.z - c.z) * k; } }
      if (g.t3 && Math.abs(c.z - car.z) > car.hw + 0.55) continue;
      let hit = Math.hypot(c.x - car.x, c.y - car.y) < 1.4;
      for (const w of car.wh) if (Math.hypot(c.x - w.x, c.y - w.y) < w.r + 0.4) hit = true;
      if (hit) { c.taken = true; addCoins(Math.round(c.v * COIN_MUL * (g.stage.coinMul || 1))); snd.coin(); }
    }
    for (const f of g.P.fuel) {
      if (f.taken || Math.abs(f.x - car.x) > 3 || (g.t3 && Math.abs(f.z - car.z) > car.hw + 0.9)) continue;
      let hit = Math.hypot(f.x - car.x, f.y - car.y) < 1.8;
      for (const w of car.wh) if (Math.hypot(f.x - w.x, f.y - w.y) < w.r + 0.7) hit = true;
      if (hit) { f.taken = true; g.fuel = 1; snd.fuel(); toast('Tankki täynnä!', '#ff8a80', 1.3); }
    }
    // meteoriitit (Mars): putoavat kraatteriin, kun auto lähestyy; lähellä osuva isku heittää autoa
    if (g.stage.obst?.meteor) {
      for (const o of g.T.obstsIn(car.x + 10, car.x + 36)) {
        if (o.type !== 'crater' || !o.meteor || g.meteorDone.has(o.c) || car.x < o.c - 34) continue;
        g.meteorDone.add(o.c);
        const ty = (g.t3 ? g.T.h0(o.c) - o.h : g.T.height(o.c)) + 0.3;
        g.meteors.push({ tx: o.c, tz: o.z || 0, ty, sx: o.c + 16 + Math.random() * 8, sy: ty + 34, t: 0, T: 1.35 });
        toast('☄️ Meteoriitti!', '#ffab40', 1.2);
      }
      for (const m of g.meteors) {
        m.t += dt;
        if (Math.random() < 0.8) fx(m.sx + (m.tx - m.sx) * (m.t / m.T), m.sy + (m.ty - m.sy) * (m.t / m.T), (Math.random() - 0.5) * 2, 1, Math.random() < 0.5 ? '#ffb74d' : '#ff7043', 0.2, 0.5, m.tz);
        if (m.t >= m.T && !m.hit) {
          m.hit = true;
          g.craterHits.set(m.tx, g.time);
          for (let i = 0; i < 40; i++) fx(m.tx, m.ty, (Math.random() - 0.5) * 14, 3 + Math.random() * 9, ['#ff9800', '#ffeb3b', '#6d4c41', '#8d6e63'][i % 4], 0.22, 1.1, m.tz + (Math.random() - 0.5) * 5);
          snd.crash(); vib(120);
          V3.bump(0.9);
          const d = Math.hypot(car.x - m.tx, car.y - m.ty, g.t3 ? car.z - m.tz : 0);
          if (d < 7 && !car.crashed) { // paineaalto
            const f = (1 - d / 7), dir = Math.sign(car.x - m.tx) || 1;
            const kx = dir * 7 * f, ky = 8 * f;
            car.vx += kx; car.vy += ky; car.w += -dir * 2.2 * f;
            for (const w of car.wh) { w.vx += kx; w.vy += ky; }
            if (g.t3) car.vz += (Math.sign(car.z - m.tz) || 1) * 5 * f;
          }
        }
      }
      g.meteors = g.meteors.filter(m => m.t < m.T + 0.1);
    }
    // katollaan (vain umpihytti): aikaa kääntää auto takaisin pyörilleen
    if (car.roofed && !car.crashed) {
      if (!(g.roofT > 0)) {
        snd.bump(0.8); vib(60); V3.bump(0.5); g.combo = 1;
        // sama pyöriminen lasketaan yhdeksi: uusi kerta vasta, kun auto on ollut välillä kunnolla pyörillään
        const fresh = g.roofReady !== false;
        g.roofReady = false;
        if (fresh) g.roofHits++;
        if (!fresh) { /* jo laskettu */ } else if (g.roofHits === ROOF_HITS) { // katto antaa periksi
          g.torn = true; snd.crash(); vib(250); V3.bump(1);
          for (let i = 0; i < 34; i++) fx(car.x + (Math.random() - 0.5) * 2.2, car.y + Math.random() * 0.8, car.vx * 0.5 + (Math.random() - 0.5) * 8, 1 + Math.random() * 6, i % 3 ? g.col : '#cfe8f5', 0.1 + Math.random() * 0.14, 1.1);
          toast('💥 Katto hajosi!', '#ff7043', 2.4, true); toast('Suojaa pää – seuraava kerta on kolari', '#ffcc80', 3);
        } else if (g.roofHits < ROOF_HITS) {
          toast(`🛡️ Katto kesti – vielä ${ROOF_HITS - g.roofHits === 1 ? 'yksi kerta ja se hajoaa' : `${ROOF_HITS - g.roofHits} kertaa`}`, '#ffcc80', 2);
          if (g.v3) V3.prepare([{ vid: g.vid, col: g.col, look: g.look, torn: true }]); // hajonnut malli valmiiksi, ettei kuva nykäise
        }
      }
      g.roofT = (g.roofT || 0) + dt;
      g.airT = g.airRot = 0; // katon kautta pyöriminen ei ole voltti
      if (g.roofT > ROOF_TIME) { car.crashed = true; g.stuck = true; snd.crash(); }
    } else g.roofT = Math.max(0, (g.roofT || 0) - dt * 2);
    g.upT = car.groundedAny && Math.cos(car.a) > 0.6 ? (g.upT || 0) + dt : 0;
    if (g.upT > 0.6) g.roofReady = true;
    if (g.torn && car.cab && !(g.roofT > 0) && car.groundedAny && Math.cos(car.a) > 0.6) car.breakRoof(); // pyörillään taas: hytti ei enää suojaa
    // ilmalennot, voltit ja kerroin
    if (car.roofed) { /* käsitelty yllä */ } else if (!car.groundedAny && !car.crashed) {
      g.airT += dt; g.airRot += car.w * dt;
      // vinkki voltista (enintään 3 kertaa laitetta kohti, kunnes ensimmäinen voltti onnistuu)
      if (g.airT > 0.6 && gas && !car.fresh && !g.tipped && OPT.hints && S.flipTips < 3) {
        g.tipped = true; localStorage.setItem('mm_fliptips', ++S.flipTips);
        toast(isTouch ? 'Voltti: päästä KAASU ja paina uudelleen – JARRU laskee keulan' : 'Voltti: päästä kaasu ja paina uudelleen – jarru laskee keulan', '#80d8ff', 2.2);
      }
    } else {
      if (g.airT > 0.3 && !car.crashed) {
        const flips = Math.floor((Math.abs(g.airRot) + 0.7) / TAU);
        if (flips > 0) {
          if (S.flipTips < 3) localStorage.setItem('mm_fliptips', S.flipTips = 3); // osaa jo
          let gain = 0;
          for (let i = 0; i < flips; i++) { gain += FLIP_BASE * g.combo; g.combo = Math.min(COMBO_MAX, g.combo + 1); }
          addCoins(gain);
          const kind = g.airRot > 0 ? 'takavoltti' : 'etuvoltti';
          const name = flips === 1 ? kind[0].toUpperCase() + kind.slice(1) : `${flips}× ${kind}`;
          toast(`${name}! +${gain}`, '#ffd54f', 2, flips > 1);
          snd.flip(flips);
          if (flips >= 3 || g.combo >= 6) send({ t: 'ev', text: `${name}! Kerroin x${g.combo}` });
          g.comboT = COMBO_TIME;
        }
        if (g.airT > (car.airG > 1 ? 1.1 : 1.5)) {
          const bonus = Math.round(g.airT * 10) * 2;
          addCoins(bonus);
          toast(`Ilmalento ${g.airT.toFixed(1)} s +${bonus}`, '#80d8ff', 1.6);
        }
      }
      g.airT = 0; g.airRot = 0;
      if (g.combo > 1) { g.comboT -= dt; if (g.comboT <= 0) { g.combo = 1; toast('Kerroin nollautui', '#bbb', 1); } }
    }
    // laava
    if (canDrive && !car.crashed && !(g.safeT > 0)) g.haz.update(g, car, g.box, g.it.shield > 0, HAZ);
    // heikko jää: hidas auto painaa sen rikki (seisten ~1,7 s, yli 8 m/s ei koskaan)
    const wi = g.stage.weak && canDrive && car.groundedAny ? g.T.weakAt(car.x) : null;
    if (wi) {
      const was = g.ice || 0;
      g.ice = was + (Math.max(0, 1 - car.speed / 8) / 1.7) * dt;
      if (was < 0.3 && g.ice >= 0.3) { toast('Jää rakoilee – kaasua!', '#80d8ff', 1.3, true); snd.crack(); vib(60); }
      if (was < 0.7 && g.ice >= 0.7) { snd.crack(); vib(90); }
      if (g.ice >= 1 && !car.crashed) { car.crashed = true; g.lava = true; g.ice = 0; g.sinkT = 0.01; g.holes.push({ x: car.x, z: car.z || 0 }); snd.splash(); vib(300); splash(car); }
    } else if (g.ice) g.ice = Math.max(0, g.ice - dt * 2);
    if (g.sinkT) { g.sinkT = car.crashed ? g.sinkT + dt : 0; }
    // pitkä auto voi jäädä kuilun reunojen väliin kiinni: parin sekunnin päästä se luiskahtaa pohjalle
    const wp = g.stage.pits && canDrive ? g.T.pitAt(car.x) : null;
    g.wedgeT = wp && !wp.bridge && car.x > wp.a - 1 && car.speed < 0.7 ? (g.wedgeT || 0) + dt : 0;
    if (!car.crashed && (car.inLava() || g.wedgeT > 2.5)) {
      const kind = g.stage.pits.kind || (g.wedgeT > 2.5 ? 'lava' : null);
      g.wedgeT = 0;
      if (kind) { car.crashed = true; g.lava = true; if (kind === 'water') { snd.splash(); splash(car); g.sinkT = 0.01; } else snd.crash(); vib(300); }
    }
    if (!car.crashed && car.inLava()) {
      car.crashed = true; g.lava = true;
      snd.crash(); vib(300);
      for (let i = 0; i < 25; i++) fx(car.x + (Math.random() - 0.5) * 2, car.y, (Math.random() - 0.5) * 4, 2 + Math.random() * 4, Math.random() < 0.5 ? '#ff9800' : '#ffeb3b', 0.15, 1);
    }
    // loppuehdot
    if (car.crashed && g.respawnT <= 0 && !g.lava && haveItem('helmet')) { // turvakypärä pelastaa
      useItem('helmet');
      g.reviveX = g.T.safeX(Math.max(2, car.x - 1.5));
      g.respawnT = 0.9;
      toast('🪖 Kypärä pelasti!', '#4fc3f7', 1.4, true);
    }
    if (car.crashed && g.respawnT > 0 && g.reviveX != null) { /* odotetaan nousua */ }
    else if (car.crashed) {
      g.combo = 1;
      if (race) { if (g.respawnT <= 0) { g.respawnT = 1.5; toast(g.lava ? FELL[g.stage.pits?.kind || (g.stage.weak ? 'water' : 'lava')][1] : g.stuck ? 'Jäit katollesi!' : 'Kaaduit!', '#ff7043', 1.4, true); g.lava = false; } }
      else { g.endT += dt; if (g.endT > 1.4) finishRun('crash'); }
    } else if (g.fuel <= 0) {
      // bensa loppui: auto rullaa niin kauan kuin liikkuu – kanisterin osuminen pelastaa
      // bensa loppui: NOFUEL_TIME sekuntia aikaa osua kanisteriin (tai peli loppuu jos auto pysähtyy)
      if (g.noFuelT === 0) toast('Bensa loppui!', '#ffb300', 1.5);
      g.noFuelT += dt;
      g.stopT = car.speed < 0.6 && car.grounded ? (g.stopT || 0) + dt : 0;
      if (g.stopT > 3 || g.noFuelT > NOFUEL_TIME) {
        if (race) { if (g.respawnT <= 0) { g.respawnT = 1.0; toast('Bensa loppui!', '#ff7043', 1.4, true); } }
        else finishRun('fuel');
      }
    }
    else { g.noFuelT = 0; g.stopT = 0; }
    if (race && car.x >= g.settings.raceLen) finishRun('finish');
    g.coinSendT -= dt;
    if (g.coinSendT <= 0) { g.coinSendT = 1; flushCoins(); }
  }
  g.sendT -= dt;
  if (g.sendT <= 0 && g.countdown < 2.5) { g.sendT = 0.05; sendState(); }

  // pöly
  for (const w of car.wh) {
    if (w.contact && (w.slip > 2.5 || car.skid > 0.3 || (car.speed > 6 && Math.random() < 0.25)) && Math.random() < 0.6) {
      fx(w.x - w.cn.nx * w.r, w.y - w.cn.ny * w.r + 0.05, -car.vx * 0.15 - Math.random(), 0.5 + Math.random() * 1.5, g.stage.colors.dust, 0.1 + Math.random() * 0.12, 0.7, g.t3 ? car.z + (Math.random() < 0.5 ? -1 : 1) * car.tw : 0);
    }
  }
  // rakettiliekki
  if (car.p.thrust && gas) {
    const c = Math.cos(car.a), sn = Math.sin(car.a);
    for (let i = 0; i < 2; i++) {
      const v = 4 + Math.random() * 3;
      fx(car.x - 2.2 * c - 0.52 * sn, car.y - 2.2 * sn + 0.52 * c, car.vx - c * v, car.vy - sn * v + (Math.random() - 0.5), Math.random() < 0.5 ? '#ff9800' : '#ffeb3b', 0.14, 0.35);
    }
  }
  // ääni
  const dw = car.wh.find(w => w.drive) || car.wh[0];
  const rpm = Math.min(1.3, Math.abs(dw.om * dw.r) / car.p.maxSpeed);
  snd.engine(!g.done && !car.crashed, rpm, gas || brake ? 1 : 0);
  snd.turbo(!g.done && !car.crashed && g.vid !== 'juna' ? rpm : 0, gas);
  g.lastRpm = rpm;
  // höyryjuna: savu, puhkutus ja pilli
  if (g.vid === 'juna' && !car.crashed) {
    const c = Math.cos(car.a), sn = Math.sin(car.a);
    if (Math.random() < (gas ? 0.6 : 0.15)) fx(car.x + 1.0 * c - 1.6 * sn, car.y + 1.0 * sn + 1.6 * c, car.vx * 0.5 - 0.5, 3 + Math.random() * 1.5, Math.random() < 0.5 ? '#eeeeee' : '#bdbdbd', 0.22 + Math.random() * 0.15, 1.4);
    g.chuff = (g.chuff || 0) + Math.abs(dw.om) * dt;
    if (g.chuff > Math.PI / 2) { g.chuff = 0; if (Math.abs(dw.om) > 0.5) snd.chuff(gas ? 1 : 0.4); }
    const mark = Math.floor(g.maxX / 250);
    if (mark > (g.whistleMark || 0)) { g.whistleMark = mark; snd.whistle(); }
  }
}

function unpack(vid, s) {
  const def = VEHICLES[vid];
  const n = def?.wheels.length || 2;
  const wheels = [];
  for (let i = 0; i < n; i++) wheels.push({ x: s[3 + i * 3], y: s[4 + i * 3], rot: s[5 + i * 3] });
  let k = 3 + n * 3;
  const trailers = (def?.trailers || []).map(td => {
    const t = { x: s[k], y: s[k + 1], a: s[k + 2], wheels: [] };
    k += 3;
    for (let i = 0; i < td.wheels.length; i++, k += 3) t.wheels.push({ x: s[k], y: s[k + 1], rot: s[k + 2] });
    return t;
  });
  return { x: s[0], y: s[1], a: s[2], wheels, trailers, d: s[k] || 0, done: s[k + 1] === 1, safe: s[k + 1] === 2, z: s[k + 2] || 0, psi: s[k + 3] || 0, roll: s[k + 4] || 0, vx: s[k + 5] || 0, vz: s[k + 6] || 0, fl: s[k + 7] || 0 };
}
const lerpBody = (A, B, t) => ({
  x: A.x + (B.x - A.x) * t, y: A.y + (B.y - A.y) * t, a: A.a + (B.a - A.a) * t,
  wheels: A.wheels.map((w, k) => ({ x: w.x + (B.wheels[k].x - w.x) * t, y: w.y + (B.wheels[k].y - w.y) * t, rot: lerpAng(w.rot, B.wheels[k].rot, t) })),
});
const lerpAng = (a, b, t) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return a + d * t; };
function ghostStates() {
  const out = [], now = performance.now(), rt = now - 110, g = S.game;
  for (const [id, p] of S.parts) {
    if (id === S.id) continue;
    const b = S.ghostBuf.get(id);
    if (!b || !b.length) continue;
    let i = Math.max(0, b.length - 2);
    while (i > 0 && b[i].t > rt) i--;
    const P = b[i], Q = b[i + 1] || P, A = P.s, B = Q.s, span = Math.max(1, Q.t - P.t), t = Math.max(0, Math.min(1, (rt - P.t) / span)), mix = q => A[q] + (B[q] - A[q]) * t;
    const s = { ...lerpBody(A, B, t), d: B.d, done: B.done, safe: B.safe, fl: B.fl, z: mix('z'), psi: mix('psi'), roll: mix('roll'), vx: mix('vx'), vz: mix('vz'), trailers: A.trailers.map((tr, k) => lerpBody(tr, B.trailers[k], t)) };
    if (g?.t3 && !s.done) { // 3D: näytä auto siinä missä se on nyt, ei siinä missä se oli viesti lähtiessään
      const f = Q === P ? 0 : 1000 / span;
      s.vy = (B.y - A.y) * f; s.va = (B.a - A.a) * f;
      if (Math.abs(B.x - A.x) < 8) advance(g.T, s, Math.min(0.3, (now - (P.t + (Q.t - P.t) * t)) / 1000 + 0.035), carBox(p.vehicle, VEHICLES[p.vehicle], dims(p.vehicle)).rest);
    }
    out.push({ id, vid: p.vehicle, col: p.color, name: p.name, team: p.team, look: p.look, tag: TEAMS[p.team]?.col, state: s });
  }
  return out;
}

function updateCamera(dt, target, stage) {
  const cam = R.cam;
  const sp = target ? Math.hypot(target.vx || 0, target.vy || 0) : 0;
  const ts = R.baseScale(stage) / (1 + sp / 45);
  cam.s += (ts - cam.s) * Math.min(1, dt * 1.5);
  if (!target) return;
  const tx = target.x + Math.max(-6, Math.min(9, (target.vx || 0) * 0.35)) + (R.W * 0.08) / cam.s;
  const ty = target.y + 1 + Math.max(-3, Math.min(3, (target.vy || 0) * 0.12));
  cam.x += (tx - cam.x) * Math.min(1, dt * 4);
  cam.y += (ty - cam.y) * Math.min(1, dt * 3);
}

// ---------------- HUD ----------------
function hud(g, ghosts) {
  const ctx = R.ctx, W = R.W, H = R.H;
  R.screenTf();
  S.hudDirty = true;
  if (g.v3) ctx.clearRect(0, 0, W, H); // 3D-kuva on omalla kankaallaan tämän alla
  const sc = Math.max(0.75, Math.min(1.3, Math.min(W, H * 1.8) / 900));
  const pad = 12 * sc;
  ctx.textBaseline = 'middle';
  const txt = (t, x, y, size, col = '#fff', align = 'left') => {
    ctx.font = `800 ${size * sc}px system-ui, sans-serif`; ctx.textAlign = align;
    if ((g.v3 || isTouch) && size < 36) { // tumma reuna siirretyillä teksteillä: monta kertaa nopeampi kuin strokeText
      const o = Math.max(1, size * sc * 0.07);
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillText(t, x - o, y - o); ctx.fillText(t, x + o, y - o); ctx.fillText(t, x - o, y + o); ctx.fillText(t, x + o, y + o * 1.4);
    } else { ctx.lineWidth = 4 * sc; ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.lineJoin = 'round'; ctx.strokeText(t, x, y); }
    ctx.fillStyle = col; ctx.fillText(t, x, y);
  };
  const coin = (x, y, r) => { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fillStyle = '#ffd54f'; ctx.fill(); ctx.lineWidth = r * 0.25; ctx.strokeStyle = '#c49000'; ctx.stroke(); };

  if (g.v3) hud3(g, ghosts, sc, pad, txt);
  if (g.car) {
    // polttoaine
    const fx = pad, fy = pad, fw = 170 * sc, fh = 18 * sc;
    ctx.fillStyle = '#d32f2f'; ctx.fillRect(fx, fy, 14 * sc, fh);
    ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(fx + 20 * sc, fy, fw, fh);
    const low = g.fuel < 0.22;
    const blink = low && Math.floor(g.time * 4) % 2 === 0;
    ctx.fillStyle = blink ? '#ff1744' : g.fuel < 0.4 ? '#ffb300' : '#66bb6a';
    ctx.fillRect(fx + 22 * sc, fy + 2 * sc, (fw - 4 * sc) * g.fuel, fh - 4 * sc);
    if (low && !g.done) txt('BENSA VÄHISSÄ', fx + 20 * sc + fw / 2, fy + fh + 12 * sc, 12, '#ff8a80', 'center');
    if (g.fuel <= 0 && !g.done && !g.car.crashed && g.respawnT <= 0) {
      const left = Math.max(0, NOFUEL_TIME - g.noFuelT), pulse = 1 + 0.12 * Math.max(0, Math.sin(g.time * 10));
      txt(`⛽ ${Math.ceil(left)}`, W / 2, H * 0.42, 46 * pulse, left < 4 ? '#ff1744' : '#ffb300', 'center');
      txt('Ehdi bensakanisterille!', W / 2, H * 0.42 + 34 * sc, 15, '#fff', 'center');
    }
    if (g.car.roofed && g.roofT > 0.4 && !g.done && !g.car.crashed && g.respawnT <= 0) {
      const left = Math.max(0, ROOF_TIME - g.roofT);
      txt(`🙃 ${Math.ceil(left)}`, W / 2, H * 0.36, 40, left < 2.5 ? '#ff5252' : '#ffb300', 'center');
      txt(g.torn ? 'Käännä auto pyörilleen – katto ei enää suojaa' : 'Hytti kesti! Kaasu tai jarru kääntää auton pyörilleen', W / 2, H * 0.36 + 32 * sc, 15, '#fff', 'center');
    }
    // kolikot
    coin(fx + 9 * sc, fy + fh + 30 * sc, 9 * sc);
    txt(fmt(g.coinsRun), fx + 24 * sc, fy + fh + 30 * sc, 20, '#ffd54f');
    // katon kunto (vain umpihytilliset, ensimmäisen kaatumisen jälkeen)
    if (g.roofHits > 0 && !g.done) txt(g.torn ? '💥 ei kattoa' : `🛡️ ${ROOF_HITS - g.roofHits}/${ROOF_HITS}`, fx + (40 + 12 * fmt(g.coinsRun).length) * sc, fy + fh + 30 * sc, 14, g.torn ? '#ff8a65' : '#ffe082');
    // matka
    const race = g.settings.mode === 'race';
    txt(`${g.wx ? `${WEATHER[g.wx].icon} ` : ''}${fmt(g.maxX)} m${race ? ` / ${g.settings.raceLen} m` : ''}`, W / 2, pad + 16 * sc, 30, '#fff', 'center');
    if (!race && g.best) txt(`Ennätys ${fmt(g.best)} m`, W / 2, pad + 42 * sc, 13, g.maxX > g.best ? '#7CFC00' : '#ddd', 'center');
    // kerroin
    if (g.combo > 1) {
      const y = pad + 72 * sc;
      txt(`KERROIN x${g.combo}`, W / 2, y, 24, '#ffab40', 'center');
      ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.fillRect(W / 2 - 60 * sc, y + 16 * sc, 120 * sc, 5 * sc);
      ctx.fillStyle = '#ffab40'; ctx.fillRect(W / 2 - 60 * sc, y + 16 * sc, 120 * sc * Math.max(0, g.comboT / COMBO_TIME), 5 * sc);
    }
  } else {
    txt('👀 Katsomassa', W / 2, pad + 16 * sc, 20, '#fff', 'center');
  }
  // sijoitukset
  const rows = ghosts.map(gh => ({ name: gh.name, col: gh.col, tag: gh.tag, d: gh.state.d, done: gh.state.done }));
  if (g.car) rows.push({ name: 'Sinä', col: g.col, d: g.maxX, done: g.done, me: true });
  rows.sort((a, b) => (g.settings.mode === 'distance' ? a.done - b.done : 0) || b.d - a.d); // ajossa olevat ensin, kuten tuloksissa
  if (rows.length > 1 || !g.car) {
    let y = pad + 56 * sc;
    rows.slice(0, 8).forEach((r, i) => {
      ctx.fillStyle = r.col; ctx.beginPath(); ctx.arc(W - pad - 150 * sc, y, 6 * sc, 0, TAU); ctx.fill();
      txt(`${i + 1}. ${r.name}`, W - pad - 140 * sc, y, 14, r.me ? '#ffd54f' : r.done ? '#aaa' : r.tag || '#fff');
      txt(`${fmt(r.d)} m`, W - pad, y, 14, r.done ? '#aaa' : '#fff', 'right');
      y += 20 * sc;
    });
  }
  // kisan edistymispalkki
  if (g.settings.mode === 'race') {
    const bw = Math.min(W * 0.4, 420), bx = W / 2 - bw / 2, by = H - pad - 10 * sc;
    ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.fillRect(bx, by - 3, bw, 6);
    for (const r of rows) {
      const x = bx + bw * Math.min(1, r.d / g.settings.raceLen);
      ctx.fillStyle = r.col; ctx.beginPath(); ctx.arc(x, by, (r.me ? 8 : 6) * sc, 0, TAU); ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.stroke();
    }
    txt('🏁', bx + bw + 14 * sc, by, 16, '#fff', 'center');
  }
  // lähtölaskenta
  if (g.countdown > 0) {
    const c = Math.ceil(g.countdown);
    if (c <= 3) txt(String(c), W / 2, H * 0.4, 110 - (g.countdown % 1) * 20, '#fff', 'center');
  }
  // ilmoitukset
  let ty = H * 0.3;
  for (const t of g.toasts) {
    ctx.globalAlpha = Math.min(1, t.life / 0.4);
    txt(t.text, W / 2, ty - (1 - t.life / t.max) * 20, t.big ? 44 : 24, t.col, 'center');
    ty += (t.big ? 50 : 30) * sc;
  }
  ctx.globalAlpha = 1;
  // syöte
  const now = performance.now();
  let fy2 = H - pad;
  ctx.globalAlpha = 0.9;
  if (g.v3 && g.car) { // 3D: syöte vasempaan yläkulmaan, ettei se peitä autoa
    let y = pad + (isTouch ? 130 : 78) * sc;
    for (const f of S.feed) {
      const age = (now - f.t) / 1000;
      if (age > 6) continue;
      ctx.globalAlpha = Math.min(1, 6 - age);
      txt(f.text, pad, y, 12, '#eee');
      y += 17 * sc;
    }
  } else for (const f of S.feed.slice().reverse()) {
    const age = (now - f.t) / 1000;
    if (age > 6) continue;
    ctx.globalAlpha = Math.min(1, (6 - age) / 1);
    txt(f.text, W / 2, fy2 - (g.settings.mode === 'race' ? 26 * sc : 0) - 10 * sc, 13, '#eee', 'center');
    fy2 -= 18 * sc;
  }
  ctx.globalAlpha = 1;
  if (g.done && S.screen === 'game') txt('Odotetaan muita pelaajia…', W / 2, H * 0.62, 18, '#fff', 'center');
  if (!g.car && g.watchName && S.screen === 'game') {
    txt(`👀 Katsot: ${g.watchName}`, W / 2, H - pad - 34 * sc, 16, '#fff', 'center');
    txt(isTouch ? 'Napauta ruutua vaihtaaksesi pelaajaa' : 'Klikkaa tai ← → vaihtaaksesi pelaajaa', W / 2, H - pad - 14 * sc, 12, '#ccc', 'center');
  }
  if (OPT.hints && !isTouch && g.car && g.time < 8) txt((g.t3 ? '↑ kaasu   ↓ jarru   ← → ohjaus   C kamera   Esc tauko' : '→ / D = kaasu    ← / A = jarru / taakse    Esc = tauko') + (g.it.on ? '   E esine' : ''), W / 2, g.t3 ? pad + 66 * sc : H - pad - 40 * sc, 13, '#fff', 'center');
}

// Pieni kuva omasta autosta maastoprofiiliin (piirretään kerran, sen jälkeen vain käännetään)
function carIcon(vid, col, px) {
  const key = `${vid}${col}${px | 0}`;
  if (S.icon?.key === key) return S.icon.c;
  const c = document.createElement('canvas'), q = c.getContext('2d');
  c.width = Math.ceil(px * 8); c.height = Math.ceil(px * 6);
  q.setTransform(px, 0, 0, -px, px * 4, px * 3);
  drawVehicle(q, vid, col, restPose(vid), 1);
  S.icon = { key, c };
  return c;
}
// Nimilaput ovat omia elementtejään: selain liikuttaa niitä ilman uudelleenpiirtoa
const NAMES = new Map();
function nameTags(g, ghosts) {
  const seen = new Set();
  if (g?.v3 && S.screen === 'game') for (const gh of ghosts) {
    const s = gh.state, p = V3.project(s.x, s.y + 1.9, s.z);
    if (!p || p[2] > 160 || gh.name === g.watchName && !g.car) continue;
    let n = NAMES.get(gh.id);
    if (!n) { n = { el: document.createElement('div') }; n.el.className = 'tag'; $('#names').appendChild(n.el); NAMES.set(gh.id, n); }
    const name = performance.now() - (S.parts.get(gh.id)?.honk || -1e4) < 1100 ? `📯 ${gh.name}` : gh.name;
    if (n.name !== name) { n.el.textContent = n.name = name; n.el.style.color = gh.tag || ''; }
    const op = Math.round((s.done ? 0.5 : g.car && s.x < g.car.x + 1 ? 0.45 : 1) * Math.min(1, (170 - p[2]) / 40) * 20) / 20;
    n.el.style.transform = `translate3d(${p[0].toFixed(1)}px,${p[1].toFixed(1)}px,0) translate(-50%,-50%) scale(${Math.max(0.6, Math.min(1.1, 17 / p[2])).toFixed(2)})`;
    if (n.op !== op) n.el.style.opacity = n.op = op;
    seen.add(gh.id);
  }
  for (const [id, n] of NAMES) if (!seen.has(id)) { n.el.remove(); NAMES.delete(id); }
}
// 3D-tilan lisät: nimet autojen päällä, takana tulijat, nopeus, maastoprofiili ja mutkavaroitus
function hud3(g, ghosts, sc, pad, txt) {
  const ctx = R.ctx, W = R.W, H = R.H, car = g.car;
  let behind = 0;
  for (const gh of ghosts) {
    const s = gh.state;
    if (car && s.x < V3.cam.x + 1) { // jäi kameran taakse
      if (car.x - s.x < 60 && behind < 3) txt(`▼ ${gh.name} ${fmt(car.x - s.x)} m`, W / 2 + Math.max(-1, Math.min(1, (s.z - car.z) / 6)) * W * 0.14, H - pad - ((isTouch ? 24 : 100) + 16 * behind++) * sc, 12, gh.col, 'center');
    }
  }
  if (!car) return;
  // maastoprofiili sivulta: mäet, hypyt ja oman auton asento
  const race = g.settings.mode === 'race', tch = isTouch;
  const w = tch ? 176 * sc : Math.min(250 * sc, W * 0.27), h = (tch ? 50 : 62) * sc, x = tch ? pad : W / 2 - w / 2, y = tch ? pad + 64 * sc : H - pad - h - (race ? 22 * sc : 0);
  const x0 = -9, S = w / 58, mid = y + h * 0.56, T = g.T, X = d => x + (d - x0) * S, Y = v => mid - (v - car.y) * S;
  ctx.save();
  ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, 9 * sc) : ctx.rect(x, y, w, h);
  ctx.fillStyle = 'rgba(8,14,22,0.55)'; ctx.fill(); ctx.clip();
  ctx.beginPath(); ctx.moveTo(x, y + h + 4);
  for (let d = x0; d <= x0 + 59; d += 0.5) ctx.lineTo(X(d), Y(T.height(car.x + d)));
  ctx.lineTo(x + w, y + h + 4); ctx.closePath();
  ctx.fillStyle = g.stage.colors.top; ctx.globalAlpha = 0.85; ctx.fill(); ctx.globalAlpha = 1;
  if (g.stage.pits) { ctx.fillStyle = { water: '#4fb3d9', gap: '#0b0d18' }[g.stage.pits.kind] || '#ff7a1a'; for (const p of T.pitsIn(car.x + x0, car.x + x0 + 60)) { const yl = Y(p.level); ctx.fillRect(X(p.a - car.x), yl, (p.b - p.a) * S, y + h - yl); } }
  for (const f of g.P.fuel) if (!f.taken && Math.abs(f.x - car.x - 20) < 32) { ctx.fillStyle = '#ff5a4a'; ctx.fillRect(X(f.x - car.x) - 2.5 * sc, Y(f.y) - 6 * sc, 5 * sc, 7 * sc); }
  const K = S * 2.1, ic = carIcon(g.vid, g.col, K * R.dpr); // auto suurennettuna, jotta asento näkyy
  ctx.translate(X(0), Y(car.y) - 0.55 * K); ctx.rotate(-car.a); ctx.drawImage(ic, -4 * K, -3 * K, 8 * K, 6 * K);
  ctx.restore(); R.screenTf();
  // nopeus vasemmalla ja seuraava mutka oikealla puolella
  const vx = tch ? x + w + 10 * sc : x - 10 * sc, al = tch ? 'left' : 'right';
  txt(`${Math.round(car.speed * 3.6)}`, vx, y + h * 0.42, 27, '#fff', al);
  txt('km/h', vx, y + h * 0.42 + 20 * sc, 11, '#cfd8dc', al);
  const look = Math.max(18, Math.min(60, car.vx * 1.5));
  let k = 0;
  for (let d = look * 0.5; d <= look * 1.3; d += 5) k += T.curv(car.x + d);
  k /= Math.max(1, Math.floor((look * 0.8) / 5) + 1);
  const sev = Math.abs(k) * Math.sqrt(T.curveL), lat = Math.abs(k) * car.vx * car.vx / Math.max(1, car.mu * car.g);
  if (sev > 0.0035) txt(k > 0 ? '↱' : '↰', tch ? W / 2 : x + w + 12 * sc, tch ? pad + 74 * sc : y + h * 0.45, 20 + Math.min(18, sev * 1100), lat > 1 ? '#ff5252' : lat > 0.6 ? '#ffb300' : '#ffffff', tch ? 'center' : 'left');
}

// ---------------- pääsilmukka ----------------
let last = performance.now();
// Piirtovirhe ei saa pysäyttää peliä: toistuvassa viassa siirrytään sivukuvaan
let bad3 = 0;
function draw3(world, dt) {
  try { V3.draw(world, dt); bad3 = 0; } catch (e) {
    console.error(e);
    if (++bad3 > 5) { V3.ok = false; if (S.game) S.game.v3 = false; $('#btn-cam').classList.add('hidden'); addFeed('3D-kuvassa oli vika – näytetään sivukuva'); }
  }
}
const clearHud = () => { if (S.hudDirty !== false) { S.hudDirty = false; R.wipe(); } };
const show3d = on => { if (S.shown3d !== on) { S.shown3d = on; $('#game3d').classList.toggle('hidden', !on); } };
// Yksittäinen virhe ei saa pysäyttää peliä: seuraava kehys tilataan aina ensin
function frame(now) {
  requestAnimationFrame(frame);
  try { step(now); } catch (e) { if (!S.lastErr || now - S.lastErr > 2000) { S.lastErr = now; console.error(e); } }
}
function step(now) {
  const raw = now - last, dt = Math.min(0.1, raw / 1000);
  last = now;
  const g = S.game;
  if (g && (S.screen === 'game' || S.screen === 'results')) {
    const ghosts = (S.gh = ghostStates());
    // hitaallakin laitteella aika kulkee oikein: pitkä kehys lasketaan useassa osassa
    for (let n = Math.max(1, Math.ceil(dt / 0.034)), i = 0; i < n && S.game === g; i++) updateGame(dt / n, ghosts);
    if (S.game !== g) return;
    if (g.t3) g.v3 = V3.ok && !(V3.lost && now - V3.lostAt > 3000); // näytönohjain ei palaudu → sivukuva, kunnes palautuu
    if (g.v3 && S.screen === 'game') V3.tick(raw);
    let target = null;
    if (g.car) target = { x: g.car.x, y: g.car.y, vx: g.car.vx, vy: g.car.vy };
    else {
      const lead = ghosts.find(gh => gh.id === g.watchId) || ghosts.slice().sort(leadFirst)[0];
      g.watchName = lead?.name;
      if (lead) {
        const prev = g.lastLead || lead.state;
        target = { x: lead.state.x, y: lead.state.y, vx: (lead.state.x - prev.x) / Math.max(dt, 1e-3), vy: 0 };
        g.lastLead = { x: lead.state.x, y: lead.state.y };
      }
      g.P.gen(R.cam.x + 60);
    }
    const car = g.car;
    show3d(g.v3);
    if (!g.v3) updateCamera(dt, target, g.stage);
    const world = {
      T: g.T, P: g.P, stage: g.stage, mode: g.settings.mode, raceLen: g.settings.raceLen, time: g.time, meteors: g.meteors, craterHits: g.craterHits,
      me: car ? { vid: g.vid, col: g.col, look: g.look, state: { x: car.x, y: car.y - sunk(g), a: car.a, wheels: sunk(g) ? car.wh.map(w => ({ ...w, y: w.y - sunk(g) })) : car.wh, trailers: car.trailers.map(t => ({ x: t.x, y: t.y, a: t.a, wheels: t.wh })), z: car.z || 0, psi: car.psi || 0, roll: car.roll || 0, fl: IT.flags(g) | (g.torn ? 8 : 0) },
        speed: car.speed, steer: car.st || 0, crashed: car.crashed || g.done } : null,
      ghosts, items: g.it.on ? { boxes: g.it.boxes.list, oils: g.it.oils, balls: IT.balls(g, ghosts) } : null,
    };
    if (car && !g.done && !car.crashed) trail(g.look, car, car.vx, car.z || 0);
    for (const gh of ghosts) if (!gh.state.done) trail(gh.look, gh.state, gh.state.vx, gh.state.z);
    const hx = car?.x ?? (ghosts.find(gh => gh.name === g.watchName)?.state.x || 0);
    world.haz = g.stage.later ? g.haz.near(hx - (g.v3 ? 14 : 32), hx + (g.v3 ? 150 : 40)) : null;
    for (const h of world.haz || []) g.haz.place(h, g.time);
    world.holes = g.holes; const wxAt = car || ghosts.find(gh => gh.name === g.watchName)?.state;
    if (wxAt) weather(g, wxAt.x, dt); world.flash = g.flash;
    const fr = g.it.frost > 0 ? '1' : '0';
    if (S.frost !== fr) $('#frost').style.opacity = S.frost = fr;
    if (!car && g.it.on) { IT.update(g, dt, ghosts, false); g.it.boxes.gen((ghosts.find(gh => gh.name === g.watchName)?.state.x || 0) + 260); }
    if (g.v3) {
      if (!car) { // katsoja seuraa valittua pelaajaa
        world.follow = ghosts.find(gh => gh.name === g.watchName) || null;
        if (world.follow) {
          if (g.lastFollow !== world.follow.id) { g.lastFollow = world.follow.id; V3.cut(); }
          g.watchV = (g.watchV || 0) + (Math.min(60, Math.abs(target?.vx || 0)) - (g.watchV || 0)) * Math.min(1, dt * 3);
          world.follow.speed = g.watchV;
          g.P.gen(world.follow.state.x + 200);
        }
        world.fly = 10;
      } else g.P.gen(car.x + 200);
      draw3(world, dt);
    } else { R.draw(world, dt); S.hudDirty = true; }
    nameTags(g, ghosts);
    if (S.screen === 'game') { // 3D: mittaristo 30 kertaa sekunnissa riittää
      g.hudT = (g.hudT || 0) - raw;
      if (!g.v3 || g.hudT <= 0) { g.hudT = Math.max(0, g.hudT + 32); hud(g, ghosts); }
    } else if (g.v3) clearHud();
  } else {
    snd.engine(false, 0, 0);
    // taustanäkymä valikoissa
    const stId = S.lobby?.settings.stage || 'niitty';
    const v3 = V3.ok && OPT.gfx !== 'low' && S.lobby?.settings.view !== '2d';
    if (!S.demo || S.demo.id !== stId || S.demo.v3 !== v3) S.demo = { id: stId, v3, T: v3 ? new Terrain3(stId, 4242) : new Terrain(stId, 4242), t: 0 };
    const d = S.demo;
    d.t += dt;
    show3d(v3);
    nameTags(null, []);
    if (v3) { // valikoiden takana lennetään 3D-rataa pitkin
      clearHud();
      if (isTouch && (S.half = !S.half)) { d.skip = dt; return; } // puhelimessa 30 k/s: säästää akkua ja lämpöä
      draw3({ T: d.T, P: null, stage: STAGES[stId], mode: 'distance', raceLen: 0, time: d.t, me: null, ghosts: [], fly: 20 + d.t * 9 }, dt + (d.skip || 0)); d.skip = 0;
      return;
    }
    const x = 20 + d.t * 4;
    R.cam.s = R.baseScale(STAGES[stId]) * 0.8;
    R.cam.x = x; R.cam.y += ((d.T.height(x) + 5) - R.cam.y) * Math.min(1, dt * 2);
    R.draw({ T: d.T, P: null, stage: STAGES[stId], mode: 'distance', raceLen: 0, time: d.t, me: null, ghosts: [] }, dt); S.hudDirty = true;
  }
}
applyOpts();
requestAnimationFrame(frame);

document.addEventListener('visibilitychange', () => { if (document.hidden) snd.engine(false, 0, 0); });

// ---------- versiotarkistus: vanha sivu puhelimessa → ilmoitus päivityksestä ----------
fetch('/api/version', { cache: 'no-store' }).then(r => r.json()).then(v => { S.ver0 = v.ver; }).catch(() => {});
$('#update').onclick = () => location.reload();
