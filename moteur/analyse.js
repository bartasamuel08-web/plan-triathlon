// Analyse d'une activité réelle : ce qui a été fait, comparé à ce qui était prévu.
// activite = { id, date, sport, minutes, km?, fc?, watts?, rpe?, tours?: [{ m, s }], flux?: { t, w, fc, v } }
import { REGLES } from './regles.js';
import { minutes } from './seances.js';

export const ANALYSE = { // valeurs d'usage, à faire relire
  lissageS: 15, tolerance: 0.97, tenu: 0.8, manque: 0.6, partIntenseMax: 0.2, court: 0.8, long: 1.25, derive: 8, hausseMax: { velo: 0.05, course: 0.03, natation: 0.04 },
};
const SEUIL1 = { velo: REGLES.seuil1Velo.M, course: REGLES.seuil1Course.M };
const moy = (l) => l.reduce((a, b) => a + b, 0) / l.length;

/** Série à 1 point par seconde. Les pauses de plus de 10 s sont retirées. */
function parSeconde(t, y) {
  const o = [];
  for (let i = 0; i < t.length && o.length < 40000; i++) { const d = i + 1 < t.length ? Math.round(t[i + 1] - t[i]) : 1, n = d > 10 ? 1 : Math.max(0, d); for (let k = 0; k < n; k++) o.push(y[i]); }
  return o;
}
function lisser(y, n) { const o = new Array(y.length); let s = 0; for (let i = 0; i < y.length; i++) { s += y[i]; if (i >= n) s -= y[i - n]; o[i] = s / Math.min(i + 1, n); } return o; }
/** Meilleure moyenne sur une durée donnée. */
export function meilleure(y, n) { if (y.length < n) return null; let s = 0, b = 0; for (let i = 0; i < y.length; i++) { s += y[i]; if (i >= n) s -= y[i - n]; if (i >= n - 1 && s > b) b = s; } return b / n; }

export function analyser(a, x, seuils) {
  const s = seuils[a.sport], r = { minutes: a.minutes, km: a.km, fc: a.fc, watts: a.watts, phrases: [], verdict: 'conforme', zones: null, records: {} };
  const cle = a.sport === 'velo' ? 'w' : 'v', f = a.flux;
  const valide = f && a.sport !== 'natation' && f[cle]?.filter((q) => q > 0).length > 0.5 * f.t.length;
  let y = null;
  if (valide) {
    const max = a.sport === 'velo' ? 1800 : 8; // au-delà : capteur ou GPS faux
    y = parSeconde(f.t, f[cle].map((q) => Math.min(max, q ?? 0)));
    if (a.sport === 'velo') r.records.p20 = meilleure(y, 1200);
    else Object.assign(r.records, { s180: meilleure(y, 180), s720: meilleure(y, 720), s1800: meilleure(y, 1800) });
  }
  if (a.sport === 'natation' && a.tours?.length) {
    const pres = (m) => a.tours.filter((q) => Math.abs(q.m - m) < 3).sort((p, q) => p.s - q.s)[0]?.s;
    r.records.t400 = pres(400); r.records.t200 = pres(200);
  }
  if (y && s) {
    const l = lisser(y, ANALYSE.lissageS), z = { 1: 0, 2: 0, 3: 0 };
    for (const q of l) z[q >= s ? 3 : q >= SEUIL1[a.sport] * s ? 2 : 1]++;
    r.zones = Object.fromEntries(Object.entries(z).map(([k, n]) => [k, Math.round(n / 60)]));
    r.dur = r.zones[3] >= REGLES.dureMinZ3.M || r.zones[2] + r.zones[3] >= REGLES.dureMinZ2.M;
    if (x && !x.test) {
      const pas = x.blocs.flatMap((b) => b.pas.filter((p) => p.zone >= 2 && p.bas).map((p) => ({ s: b.fois * p.s, bas: p.bas })));
      const T = pas.reduce((q, p) => q + p.s, 0);
      if (T >= 180) { const bas = Math.min(...pas.map((p) => p.bas)) * s * ANALYSE.tolerance; r.tenu = Math.round(Math.min(1, l.filter((q) => q >= bas).length / T) * 100) / 100; }
      else r.partIntense = (r.zones[2] + r.zones[3]) / Math.max(1, r.zones[1] + r.zones[2] + r.zones[3]);
    }
    const fc = f.fc && parSeconde(f.t, f.fc.map((q) => q ?? 0));
    if (fc && x && minutes(x) >= 50 && !x.dure && !x.test && y.length >= 3000 && fc.filter((q) => q > 60).length > 0.9 * fc.length) {
      const d = 600, m = Math.floor((y.length + d) / 2), eff = (i, j) => moy(y.slice(i, j)) / moy(fc.slice(i, j));
      r.derive = Math.round((1 - eff(m, y.length) / eff(d, m)) * 1000) / 10;
    }
  }
  if (x) {
    const k = a.minutes / x.minutes;
    if (x.test) { r.verdict = 'test'; r.phrases.push('Test enregistré.'); }
    else if (r.tenu !== undefined && r.tenu < ANALYSE.manque) { r.verdict = 'manque'; r.phrases.push(r.tenu < 0.15 ? 'Efforts nettement plus lents que prévu.' : `Efforts plus lents que prévu : allure tenue sur ${Math.round(r.tenu * 100)} % du temps.`); }
    else if (r.partIntense > ANALYSE.partIntenseMax && r.zones[2] + r.zones[3] >= 8) { r.verdict = 'trop_vite'; r.phrases.push(`Séance facile faite trop vite : ${r.zones[2] + r.zones[3]} min au-dessus de l'allure facile.`); }
    else if (k < ANALYSE.court) { r.verdict = 'court'; r.phrases.push(`Plus court que prévu : ${a.minutes} min au lieu de ${x.minutes}.`); }
    else if (k > ANALYSE.long) { r.verdict = 'long'; r.phrases.push(`Plus long que prévu : ${a.minutes} min au lieu de ${x.minutes}.`); }
    else if (r.tenu >= ANALYSE.tenu) r.phrases.push('Efforts tenus à la bonne allure.');
    else r.phrases.push(r.zones || a.sport === 'natation' || a.sport === 'force' ? 'Séance faite comme prévu.' : 'Durée respectée.');
    if (!r.zones && ['velo', 'course'].includes(a.sport) && !x.test) r.phrases.push(!s ? 'Fais le test prévu pour que l\'allure soit analysée aussi.' : a.sport === 'velo' ? 'Sans mesure de puissance, seule la durée est analysée.' : 'Sans mesure de vitesse, seule la durée est analysée.');
  }
  if (!x) r.phrases.push(`${a.minutes} min en plus du plan, comptées dans ta charge.`);
  if (r.derive > ANALYSE.derive) r.phrases.push(`Ton cœur a dérivé de ${String(r.derive).replace('.', ',')} % en deuxième moitié : chaleur, fatigue ou endurance à construire.`);
  return r;
}

/** Nouveaux seuils prouvés par l'activité. Seule une hausse est possible, et elle est limitée à chaque fois. */
export function nouveauxSeuils(a, x, an, seuils) {
  const R = an.records, s = seuils[a.sport], o = {};
  if (x?.test) {
    if (a.sport === 'velo' && R.p20 > 50) o.tests = { velo: { p20: Math.round(R.p20) } };
    if (a.sport === 'course' && R.s180 && R.s720 && R.s180 > R.s720 * 1.005) o.tests = { course: { efforts: [{ m: Math.round(R.s180 * 180), s: 180 }, { m: Math.round(R.s720 * 720), s: 720 }] } };
    if (a.sport === 'natation' && R.t400 > 2 * R.t200 && R.t400 < 2.4 * R.t200) o.tests = { natation: { t400: Math.round(R.t400), t200: Math.round(R.t200) } };
    return o;
  }
  const prouve = a.sport === 'velo' ? R.p20 && 0.95 * R.p20 : a.sport === 'course' ? R.s1800 : null;
  if (s && prouve > s * 1.01) o.seuil = Math.min(prouve, s * (1 + ANALYSE.hausseMax[a.sport]));
  return o;
}
