// Automaattinen päivitys: hakee pelin uusimman version GitHubin main-haarasta.
// Uusi versio tarkistetaan ja testikäynnistetään ensin sivussa, ja se otetaan käyttöön vasta, kun kierros ei ole käynnissä.
// Kansioon data ei kosketa. Pois päältä: luo tyhjä tiedosto data/ei-paivityksia.txt
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFile, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DATA = path.join(ROOT, 'data'), STAGE = path.join(DATA, 'paivitys'), BACKUP = path.join(DATA, 'edellinen'), STATE = path.join(DATA, 'versio.json');
const REPO = 'Aukix/HCR-LAN', BRANCH = 'main';
const API = process.env.MM_UPDATE_API || 'https://api.github.com', DL = process.env.MM_UPDATE_DL || 'https://codeload.github.com';
const EVERY = Number(process.env.MM_UPDATE_MS) || 2 * 60e3;
// Vain nämä tiedostot kuuluvat peliin; muuta ei kirjoiteta. start.bat jätetään rauhaan, koska Windows lukee sitä ajon aikana.
const allowed = f => /^(server|game-server|update|cert)\.js$|^package\.json$|^LUEMINUT\.md$|^public\/[\w./-]+$/.test(f) && !f.split('/').includes('..');
const needed = ['server.js', 'game-server.js', 'package.json', 'public/index.html', 'public/js/main.js', 'public/shared/data.js'];
// Palvelin lataa nämä muistiin käynnistyessään: jos jokin muuttuu, palvelin on käynnistettävä uudelleen
const restarts = f => !f.startsWith('public/') ? f.endsWith('.js') : f.startsWith('public/shared/');

const readState = () => { try { return JSON.parse(fs.readFileSync(STATE, 'utf8')); } catch { return {}; } };
const writeState = s => { fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(STATE, JSON.stringify(s)); };
const same = (a, b) => { try { return fs.readFileSync(a).equals(fs.readFileSync(b)); } catch { return false; } };
// Windowsissa juuri suljettu prosessi voi hetken pitää kansiota varattuna: siivouksen epäonnistuminen ei haittaa
const clean = dir => { try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 }); } catch {} };
const run = (cmd, args) => new Promise((ok, no) => execFile(cmd, args, { cwd: ROOT, windowsHide: true, timeout: 60000 }, (e, out) => (e ? no(e) : ok(String(out).trim()))));

// ---------- tar.gz → { tiedosto: sisältö } ----------
export function untar(gz) {
  const b = zlib.gunzipSync(gz, { maxOutputLength: 100e6 }), out = new Map();
  const str = (o, n) => { const s = b.subarray(o, o + n), z = s.indexOf(0); return s.subarray(0, z < 0 ? n : z).toString('utf8'); };
  for (let o = 0; o + 512 <= b.length && b[o];) {
    const size = parseInt(str(o + 124, 12), 8) || 0, type = String.fromCharCode(b[o + 156] || 48), pre = str(o + 345, 155), name = (pre ? pre + '/' : '') + str(o, 100);
    if (o + 512 + size > b.length) throw new Error('paketti katkesi kesken');
    if (type === '0') out.set(name.split('/').slice(1).join('/'), Buffer.from(b.subarray(o + 512, o + 512 + size))); // ensimmäinen osa on paketin kansio
    o += 512 + Math.ceil(size / 512) * 512;
  }
  return out;
}

// Käynnistyykö uusi versio? Kokeillaan omassa kansiossaan ja omassa portissaan.
async function trial(dir) {
  const port = await new Promise((ok, no) => { const s = net.createServer().on('error', no).listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
  const p = spawn(process.execPath, [path.join(dir, 'game-server.js')], { stdio: 'ignore', windowsHide: true, env: { ...process.env, PORT: String(port), MM_NOUPDATE: '1', MM_CHILD: '' } });
  let dead = false;
  const gone = new Promise(ok => { for (const e of ['exit', 'error']) p.on(e, () => { dead = true; ok(); }); });
  try {
    for (let i = 0; i < 60 && !dead; i++) {
      await new Promise(r => setTimeout(r, 250));
      try {
        const v = await fetch(`http://127.0.0.1:${port}/api/version`), h = await fetch(`http://127.0.0.1:${port}/`);
        if (v.ok && h.ok && (await v.json()).ver && (await h.text()).includes('main.js')) return true;
      } catch { /* ei vielä käynnissä */ }
    }
    return false;
  } finally { if (!dead) p.kill('SIGKILL'); await gone; }
}

function install(files) { // files: suhteelliset polut kansiossa STAGE
  clean(BACKUP);
  const added = [];
  for (const f of files) {
    const cur = path.join(ROOT, f), old = path.join(BACKUP, 'tiedostot', f);
    if (fs.existsSync(cur)) { fs.mkdirSync(path.dirname(old), { recursive: true }); fs.copyFileSync(cur, old); } else added.push(f);
  }
  fs.mkdirSync(BACKUP, { recursive: true });
  fs.writeFileSync(path.join(BACKUP, 'lisatyt.json'), JSON.stringify(added));
  for (const f of files) {
    const to = path.join(ROOT, f), tmp = to + '.uusi';
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(path.join(STAGE, f), tmp); fs.renameSync(tmp, to);
  }
}
// Edellisen version palautus (käynnistin kutsuu, jos uusi versio kaatuu heti)
export function rollback() {
  const dir = path.join(BACKUP, 'tiedostot');
  if (!fs.existsSync(path.join(BACKUP, 'lisatyt.json'))) return false;
  const walk = (d, rel = '') => { if (fs.existsSync(d)) for (const e of fs.readdirSync(d, { withFileTypes: true })) { const r = rel + e.name; if (e.isDirectory()) walk(path.join(d, e.name), r + '/'); else fs.copyFileSync(path.join(d, e.name), path.join(ROOT, r)); } };
  walk(dir);
  for (const f of JSON.parse(fs.readFileSync(path.join(BACKUP, 'lisatyt.json'), 'utf8'))) if (allowed(f)) fs.rmSync(path.join(ROOT, f), { force: true });
  clean(BACKUP);
  const s = readState(); writeState({ sha: null, bad: s.sha });
  return true;
}

// idle(): true, kun kierros ei ole käynnissä. applied(restart): kutsutaan asennuksen jälkeen. say(teksti): ilmoitus pelaajille.
export function autoUpdate({ idle, applied, say }) {
  if (process.env.MM_NOUPDATE || typeof fetch !== 'function') return;
  const git = fs.existsSync(path.join(ROOT, '.git'));
  let etag = null, busy = false, pause = 0, told = '';
  const log = t => { if (t !== told) console.log(`  [päivitys] ${told = t}`); };
  const waitIdle = async () => { while (!idle()) await new Promise(r => setTimeout(r, 2000)); };

  async function check() {
    if (busy || Date.now() < pause || fs.existsSync(path.join(DATA, 'ei-paivityksia.txt'))) return;
    busy = true;
    try {
      const st = readState();
      const res = await fetch(`${API}/repos/${REPO}/commits/${BRANCH}`, { headers: { Accept: 'application/vnd.github.sha', 'User-Agent': 'lan-game-updater', ...(etag && { 'If-None-Match': etag }) }, signal: AbortSignal.timeout(20000) });
      if (res.status === 304) return;
      if (res.status === 403 || res.status === 429) { pause = Date.now() + 15 * 60e3; return; } // GitHubin pyyntöraja: tauko
      if (!res.ok) throw new Error(`GitHub vastasi ${res.status}`);
      const sha = (await res.text()).trim(), tag = res.headers.get('etag');
      if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error('outo vastaus');
      if (sha === st.sha || sha === st.bad) { etag = tag; return; }
      await upgrade(sha);
      etag = tag;
    } catch (e) { log(`ei onnistunut (${e.message}) – yritetään myöhemmin uudelleen`); } finally { busy = false; }
  }
  async function upgrade(sha) {
    if (git) { // git-kopio päivitetään git pullilla, ja vain jos kansiossa ei ole omia muutoksia
      if (await run('git', ['rev-parse', 'HEAD']) === sha) return writeState({ ...readState(), sha });
      if (await run('git', ['rev-parse', '--abbrev-ref', 'HEAD']) !== BRANCH || await run('git', ['status', '--porcelain', '--untracked-files=no'])) { log('kansio on kehityskäytössä (oma haara tai muutoksia) – ei päivitetä'); return; }
    }
    const res = await fetch(`${DL}/${REPO}/tar.gz/${sha}`, { headers: { 'User-Agent': 'lan-game-updater' }, signal: AbortSignal.timeout(60000) });
    if (!res.ok) throw new Error(`lataus: ${res.status}`);
    const all = untar(Buffer.from(await res.arrayBuffer()));
    if (needed.some(f => !all.get(f)?.length)) throw new Error('paketista puuttuu tiedostoja');
    clean(STAGE);
    try {
      const files = [];
      for (const [f, data] of all) if (allowed(f)) { const to = path.join(STAGE, f); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, data); files.push(f); }
      const changed = files.filter(f => !same(path.join(STAGE, f), path.join(ROOT, f)));
      if (changed.length) {
        log(`uusi versio ${sha.slice(0, 7)} löytyi, testataan…`);
        if (!await trial(STAGE)) { writeState({ ...readState(), bad: sha }); log(`versio ${sha.slice(0, 7)} ei käynnistynyt testissä – pysytään nykyisessä`); return; }
        if (!idle()) say('🔄 Uusi versio on ladattu. Se otetaan käyttöön kierroksen jälkeen.');
        await waitIdle();
        if (git) { await run('git', ['fetch', '-q', 'origin', BRANCH]); await run('git', ['merge', '-q', '--ff-only', sha]); } else install(changed);
      }
      done(sha, changed);
    } finally { clean(STAGE); }
  }
  function done(sha, files) {
    writeState({ sha });
    if (!files.length) return;
    log(`versio ${sha.slice(0, 7)} asennettu (${files.length} tiedostoa)`);
    applied(files.some(restarts));
  }
  setTimeout(check, Math.min(4000, EVERY)); setInterval(check, EVERY).unref();
}
