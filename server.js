// Mäkimestari LAN – käynnistin: node server.js
// Pitää varsinaisen palvelimen (game-server.js) käynnissä: käynnistää sen uudelleen päivityksen jälkeen ja
// palauttaa edellisen version, jos uusi ei pysy pystyssä.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const RESTART = 75; // palvelimen paluukoodi: "käynnistä minut uudelleen"
let child = null, stopping = false, updated = false;

function start() {
  const began = Date.now();
  child = spawn(process.execPath, [path.join(ROOT, 'game-server.js')], { stdio: ['inherit', 'inherit', 'inherit', 'ipc'], env: { ...process.env, MM_CHILD: '1' } });
  child.on('exit', async code => {
    child = null;
    if (stopping) process.exit(0);
    if (code === RESTART) { updated = true; return start(); }
    if (updated && Date.now() - began < 20000) { // juuri asennettu versio kaatui heti
      updated = false;
      try {
        const { rollback } = await import('./update.js');
        if (rollback()) { console.error('Uusi versio ei käynnistynyt – palautettiin edellinen.'); return start(); }
      } catch (e) { console.error('Edellistä versiota ei voitu palauttaa:', e.message); }
    } else if (code && Date.now() - began > 20000) { console.error('Palvelin pysähtyi virheeseen – käynnistetään uudelleen.'); return setTimeout(start, 1000); }
    process.exit(code ?? 1);
  });
}
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => { stopping = true; if (child) child.kill(sig === 'SIGINT' ? 'SIGINT' : 'SIGTERM'); else process.exit(0); });
start();
