// Radalta poimittavat esineet (isäntä valitsee, ovatko käytössä)
export const BOX_RULES = { 0: 'Pois', 1: 'Päällä' };
export const TRACK_ITEMS = {
  turbo: { icon: '🚀', name: 'Turbo' },        // hetken lisävauhti
  shield: { icon: '🛡️', name: 'Kilpi' },       // suojaa öljyltä, lumipallolta ja tönäisyiltä
  oil: { icon: '🛢️', name: 'Öljyläikkä' },     // jää radalle taakse, liukastuttaa seuraavan
  snow: { icon: '❄️', name: 'Lumipallo' },     // lentää edellä ajavaan ja hidastaa
  coins: { icon: '💰', name: 'Kolikkopussi' },
  fuel: { icon: '⛽', name: 'Kanisteri' },
};
export const TURBO_TIME = 1.8, SHIELD_TIME = 10, SLIP_TIME = 1.4, FROST_TIME = 1.7, BALL_TIME = 0.7, OIL_LIFE = 40; // s
// Arvonta: kärjessä saa puolustusta, perässä apua kiinniottoon. pos 0 = ensimmäinen … 1 = viimeinen, alone = ei muita ajossa
const W = {
  alone: { turbo: 40, coins: 35, fuel: 25 },
  lead: { shield: 30, oil: 32, coins: 20, fuel: 10, turbo: 8 },
  tail: { turbo: 38, snow: 36, fuel: 14, shield: 12 },
};
export function rollItem(pos, alone, rnd = Math.random) {
  const w = {};
  if (alone) Object.assign(w, W.alone); else for (const k of Object.keys(TRACK_ITEMS)) w[k] = (W.lead[k] || 0) * (1 - pos) + (W.tail[k] || 0) * pos;
  let r = rnd() * Object.values(w).reduce((a, b) => a + b, 0);
  for (const k in w) { r -= w[k]; if (r < 0) return k; }
  return 'turbo';
}
