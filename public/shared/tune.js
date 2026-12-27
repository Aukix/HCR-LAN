// Tuunaus: ulkonäkö ja äänet kolikoilla. Ei vaikuta ajo-ominaisuuksiin; koskee kaikkia omia ajoneuvoja.
export const TUNE = {
  paint: { name: 'Maalit', icon: '🎨', items: [
    { id: 'std', name: 'Oma väri', price: 0 },
    { id: 'musta', name: 'Mattamusta', price: 800, col: '#2a2d33' },
    { id: 'valko', name: 'Helmenvalkoinen', price: 800, col: '#f4f0e6' },
    { id: 'pinkki', name: 'Neonpinkki', price: 1500, col: '#ff2d95', fx: 'neon' },
    { id: 'vihrea', name: 'Neonvihreä', price: 1500, col: '#3dff5c', fx: 'neon' },
    { id: 'laava', name: 'Laava', price: 3000, col: '#d8360a', fx: 'lava' },
    { id: 'kromi', name: 'Kromi', price: 3000, col: '#c3ccd6', fx: 'metal' },
    { id: 'galaksi', name: 'Galaksi', price: 3500, col: '#43248a', fx: 'galaxy' },
    { id: 'kulta', name: 'Kulta', price: 4000, col: '#eeb02c', fx: 'metal' },
    { id: 'sateenkaari', name: 'Sateenkaari', price: 5000, col: '#ff5a5a', fx: 'rainbow' },
  ] },
  pattern: { name: 'Kuviot', icon: '🏁', items: [
    { id: 'none', name: 'Ei kuviota', price: 0 },
    { id: 'raidat', name: 'Kisaraidat', price: 600 },
    { id: 'pilkut', name: 'Pilkut', price: 900 },
    { id: 'shakki', name: 'Shakki', price: 900 },
    { id: 'salama', name: 'Salama', price: 1200 },
    { id: 'seepra', name: 'Seepra', price: 1200 },
    { id: 'maasto', name: 'Maastokuvio', price: 1500 },
    { id: 'liekit', name: 'Liekit', price: 1500 },
  ] },
  hat: { name: 'Hatut', icon: '🎩', items: [
    { id: 'none', name: 'Ei hattua', price: 0 },
    { id: 'tonttu', name: 'Tonttulakki', price: 500, icon: '🎅' },
    { id: 'party', name: 'Juhlahattu', price: 500, icon: '🎉' },
    { id: 'olki', name: 'Olkihattu', price: 900, icon: '👒' },
    { id: 'silinteri', name: 'Silinteri', price: 1000, icon: '🎩' },
    { id: 'propelli', name: 'Propellihattu', price: 1200, icon: '🚁' },
    { id: 'pupu', name: 'Pupunkorvat', price: 1200, icon: '🐰' },
    { id: 'viikinki', name: 'Viikinkikypärä', price: 1500, icon: '🪓' },
    { id: 'kruunu', name: 'Kruunu', price: 4000, icon: '👑' },
  ] },
  horn: { name: 'Tuuttaukset', icon: '📯', items: [
    { id: 'std', name: 'Tuut', price: 0, icon: '🚗' },
    { id: 'ankka', name: 'Ankka', price: 400, icon: '🦆' },
    { id: 'lehma', name: 'Lehmä', price: 600, icon: '🐄' },
    { id: 'laiva', name: 'Laiva', price: 800, icon: '🚢' },
    { id: 'robotti', name: 'Robotti', price: 800, icon: '🤖' },
    { id: 'sireeni', name: 'Sireeni', price: 1000, icon: '🚨' },
    { id: 'fanfaari', name: 'Fanfaari', price: 1500, icon: '🎺' },
  ] },
  engine: { name: 'Moottoriäänet', icon: '🔊', items: [
    { id: 'std', name: 'Vakio', price: 0, icon: '🚙' },
    { id: 'mopo', name: 'Mopo', price: 500, icon: '🛵' },
    { id: 'sahko', name: 'Sähkö', price: 1000, icon: '⚡' },
    { id: 'heppa', name: 'Hevonen', price: 1200, icon: '🐴' },
    { id: 'kissa', name: 'Kehräävä kissa', price: 1200, icon: '🐱' },
    { id: 'v8', name: 'V8-jyrinä', price: 1500, icon: '🏎️' },
    { id: 'ufo', name: 'Avaruusalus', price: 2000, icon: '🛸' },
  ] },
  trail: { name: 'Vanat', icon: '✨', items: [
    { id: 'none', name: 'Ei vanaa', price: 0 },
    { id: 'kuplat', name: 'Saippuakuplat', price: 600, icon: '🫧', cols: ['#e1f5fe', '#b3e5fc', '#f8bbd0'] },
    { id: 'konfetti', name: 'Konfetti', price: 900, icon: '🎊', cols: ['#ff5252', '#ffeb3b', '#40c4ff', '#69f0ae', '#e040fb'] },
    { id: 'liekki', name: 'Liekit', price: 1500, icon: '🔥', cols: ['#ff9800', '#ffeb3b', '#ff5722'] },
    { id: 'tahdet', name: 'Tähtipöly', price: 1500, icon: '⭐', cols: ['#fff59d', '#ffffff', '#ffd54f'] },
    { id: 'sateenkaari', name: 'Sateenkaari', price: 3000, icon: '🌈', cols: null },
  ] },
};
export const NO_LOOK = Object.fromEntries(Object.entries(TUNE).map(([k, c]) => [k, c.items[0].id]));
export const tuneItem = (cat, id) => (Object.hasOwn(TUNE, cat) ? TUNE[cat].items.find(i => i.id === id) || null : null);
// Profiilin ulkoasu kuntoon: tuntemattomat ja ostamattomat pois
export function cleanLook(look, owned) {
  return Object.fromEntries(Object.keys(TUNE).map(cat => { const i = tuneItem(cat, look?.[cat]); return [cat, i && (!i.price || owned.includes(`${cat}:${i.id}`)) ? i.id : NO_LOOK[cat]]; }));
}
// Avain, jolla samannäköiset autot tunnistetaan (3D-mallien välimuisti). '' = tavallinen auto
export const lookKey = l => (!l ? '' : l.key ?? (l.key = l.paint === 'std' && l.pattern === 'none' && l.hat === 'none' ? '' : `${l.paint}/${l.pattern}/${l.hat}`));
// Kuvion värit: vaaleaan autoon tummat raidat
export const patternCols = (id, col) => {
  const n = parseInt(col.slice(1), 16), light = ((n >> 16) & 255) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11 > 165;
  return { raidat: [light ? '#1d2126' : '#ffffff'], pilkut: [light ? '#e53935' : '#ffffff'], shakki: [light ? '#16181c' : '#f5f5f5'], salama: [light ? '#7b1fa2' : '#ffeb3b'], seepra: [light ? '#141414' : '#ffffff'], maasto: ['#4b5a33', '#23301c'], liekit: ['#ff8f00', '#ffeb3b'] }[id] || [];
};
// Hatun paikka: kuljettajan pää tai umpihytin katto
export function hatSpot(def) {
  const h = def.crash[0], r = def.roof?.[0];
  return h ? { x: h[0] - 0.02, y: h[1] + h[2] * 0.62, s: h[2] / 0.23 } : r ? { x: r[0], y: r[1] + r[2] - 0.03, s: 1.45 } : null;
}
