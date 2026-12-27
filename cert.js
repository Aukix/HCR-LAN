// Itse tehty varmenne (https) ilman ulkoisia kirjastoja. Puhelimen kallistusanturi toimii selaimissa vain https-osoitteessa.
// Avain ja varmenne tallentuvat tiedostoon data/cert.json; uusi tehdään, jos koneen osoite muuttuu tai varmenne vanhenee.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

// ---------- DER-koodaus ----------
const tlv = (tag, ...parts) => {
  const b = Buffer.concat(parts), n = b.length;
  const len = n < 128 ? [n] : n < 256 ? [0x81, n] : [0x82, n >> 8, n & 255];
  return Buffer.concat([Buffer.from([tag, ...len]), b]);
};
const seq = (...p) => tlv(0x30, ...p), bytes = (...b) => Buffer.from(b);
const oid = s => {
  const [a, b, ...rest] = s.split('.').map(Number), out = [a * 40 + b];
  for (let v of rest) { const t = [v & 127]; while ((v = Math.floor(v / 128))) t.unshift((v & 127) | 128); out.push(...t); }
  return tlv(6, Buffer.from(out));
};
const time = d => tlv(0x17, Buffer.from(d.toISOString().replace(/[-:T]/g, '').slice(2, 14) + 'Z'));
const ext = (id, value, critical) => seq(oid(id), ...(critical ? [bytes(1, 1, 255)] : []), tlv(4, value));

function create(ips, days = 800) {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const alg = seq(oid('1.2.840.10045.4.3.2')); // ecdsa-with-SHA256
  const name = seq(tlv(0x31, seq(oid('2.5.4.3'), tlv(12, Buffer.from('Makimestari LAN')))));
  const from = new Date(Date.now() - 864e5), until = new Date(Date.now() + days * 864e5);
  const san = seq(tlv(0x82, Buffer.from('localhost')), ...['127.0.0.1', ...ips].map(ip => tlv(0x87, Buffer.from(ip.split('.').map(Number)))));
  const serial = crypto.randomBytes(12); serial[0] = (serial[0] & 0x7f) | 1;
  const tbs = seq(
    tlv(0xa0, bytes(2, 1, 2)), tlv(2, serial), alg, name, seq(time(from), time(until)), name,
    publicKey.export({ type: 'spki', format: 'der' }),
    tlv(0xa3, seq(
      ext('2.5.29.19', seq(), true),                         // ei varmentaja
      ext('2.5.29.15', bytes(3, 2, 7, 0x80), true),          // digitalSignature
      ext('2.5.29.37', seq(oid('1.3.6.1.5.5.7.3.1'))),       // serverAuth
      ext('2.5.29.17', san),
    )),
  );
  const der = seq(tbs, alg, tlv(3, bytes(0), crypto.sign('sha256', tbs, privateKey)));
  const cert = `-----BEGIN CERTIFICATE-----\n${der.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END CERTIFICATE-----\n`;
  return { cert, key: privateKey.export({ type: 'pkcs8', format: 'pem' }), ips, until: until.getTime() };
}

export function getCert(dir, ips) {
  const file = path.join(dir, 'cert.json');
  try {
    const c = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (c.cert && c.key && c.until > Date.now() + 30 * 864e5 && ips.every(ip => c.ips.includes(ip))) return c;
  } catch {}
  const c = create(ips);
  try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file, JSON.stringify(c), { mode: 0o600 }); } catch (e) { console.error('Varmenteen tallennus epäonnistui:', e.message); }
  return c;
}
