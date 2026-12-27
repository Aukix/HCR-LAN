// Cup-kisa ja joukkuekisa: pisteet ja taulukot (sama koodi palvelimella ja selaimessa)
export const CUP_LENGTHS = { 0: 'Ei – yksittäinen kierros', 3: '3 osakilpailua', 5: '5 osakilpailua', 7: '7 osakilpailua' };
export const CUP_POINTS = [10, 8, 6, 5, 4, 3, 2, 1];
export const CUP_REWARDS = [1500, 800, 400]; // kolikot kolmelle parhaalle, kun cup ajetaan loppuun (vähintään 2 pelaajaa)
export const TEAM_RULES = { 0: 'Ei – jokainen itselleen', 1: 'Punaiset vastaan siniset' };
export const TEAMS = [{ name: 'Punaiset', col: '#ff6b60', bg: '#c62828' }, { name: 'Siniset', col: '#64b5f6', bg: '#1565c0' }];
export const TEAM_BONUS = 200; // voittajajoukkueen jokaiselle, joka ajoi palkintorajan yli

// Cupin kentät: ensimmäinen on isännän valitsema, loput arvotaan ilman toistoa
export function drawStages(first, all, n, rnd = Math.random) {
  const rest = all.filter(s => s !== first);
  for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
  return [first, ...rest].slice(0, n);
}
// Pisteet sijoituksen mukaan (list = tulokset järjestyksessä). Heti luovuttanut ei saa pisteitä.
export function givePoints(list) {
  list.forEach((r, i) => { r.pts = r.dist >= 20 || r.reason === 'finish' ? CUP_POINTS[i] || 1 : 0; });
  return list;
}
// Joukkueiden pisteet. Eri kokoiset joukkueet ovat tasa-arvoisia: pienemmän tulos skaalataan isomman koon mukaan.
export function teamScores(list) {
  const sum = [0, 0], n = [0, 0];
  for (const r of list) if (r.team === 0 || r.team === 1) { sum[r.team] += r.pts; n[r.team]++; }
  if (!n[0] || !n[1]) return null;
  const max = Math.max(n[0], n[1]), score = sum.map((s, i) => Math.round((s / n[i]) * max));
  return { score, n, win: score[0] === score[1] ? -1 : score[0] > score[1] ? 0 : 1 };
}
export const cupOrder = tab => [...tab].sort((a, b) => b.pts - a.pts || b.wins - a.wins || a.lastPos - b.lastPos);
