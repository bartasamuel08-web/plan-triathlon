// Plan du jour J et estimation de temps (fiches C1, C2, C3, N1, N3, N6, P3).
import { pour, DISTANCES } from './regles.js';
import { allure } from './zones.js';

// Hypothèses physiques d'un parcours plat, sans vent, en position sur prolongateurs.
export const HYPOTHESES = { cda: 0.32, crr: 0.005, densiteAir: 1.2, rendement: 0.975, materielKg: 10, transitionsS: { M: 300, '70.3': 420 }, fractionCourseSeule: { M: 0.94, '70.3': 0.88 } };

export function vitesseVelo(watts, poids) {
  const h = HYPOTHESES, m = poids + h.materielKg;
  let a = 0, b = 25;
  for (let i = 0; i < 50; i++) { const v = (a + b) / 2; (0.5 * h.densiteAir * h.cda * v ** 3 + h.crr * m * 9.81 * v) / h.rendement > watts ? (b = v) : (a = v); }
  return a;
}

const heure = (s) => { const m = Math.round(s / 60); return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };
const moy = ([a, b]) => (a + b) / 2;

export function planCourse(p, s) {
  const R = pour(p.distance), D = DISTANCES[p.distance], d = p.distance, o = { cibles: {}, nutrition: {}, estimation: null };
  let tN, tV, tC;
  if (s.natation) { const c = 100 / s.natation; o.cibles.natation = `${allure(100 / (c + R.natationCourse[0]), 100)} à ${allure(100 / (c + R.natationCourse[1]), 100)} / 100 m`; tN = D.natation / 100 * (c + moy(R.natationCourse)); }
  if (s.velo) { const w = R.intensiteVelo.map((x) => Math.round(x * s.velo)); o.cibles.velo = `${w[0]} à ${w[1]} W, ${Math.round(R.plafondCote * s.velo)} W au maximum en côte`; tV = D.velo / vitesseVelo(moy(w), p.poids); }
  if (s.course) {
    const seul = s.course * HYPOTHESES.fractionCourseSeule[d], v = R.ralentissementCourse.map((x) => seul / (1 + x));
    o.cibles.course = `${allure(v[0], 1000)} à ${allure(v[1], 1000)} / km, premier kilomètre un peu plus lent`; tC = D.course / moy(v);
  }
  const g = (x) => Math.round(x * p.poids / 10) * 10;
  o.nutrition = { glucides: `${R.glucidesCourse.join(' à ')} g/h, selon ce qui a été toléré à l'entraînement`, recharge: `${g(R.recharge[0])} à ${g(R.recharge[1])} g de glucides la veille`,
    cafeine: `Facultatif : environ ${Math.round(R.cafeine * p.poids / 10) * 10} mg, déjà testés, sauf contre-indication`, hydratation: 'Boire à la soif, sans jamais se forcer' };
  if (tN && tV && tC) {
    const t = tN + tV + tC + HYPOTHESES.transitionsS[d], f = R.fourchetteDebut;
    o.estimation = { secondes: Math.round(t), bas: heure(t * (1 - f)), centre: heure(t), haut: heure(t * (1 + f)), detail: { natation: heure(tN), velo: heure(tV), course: heure(tC) },
      note: "Forme actuelle, parcours plat et sans vent. Les progrès à venir et le relief ne sont pas comptés." };
    if (p.objectifMinutes) {
      const e = 1 - p.objectifMinutes * 60 / t;
      o.estimation.objectif = { vise: heure(p.objectifMinutes * 60), ecart: Math.round(e * 1000) / 10,
        avis: e <= 0 ? e <= -f ? 'Dans tes capacités estimées, même dans le scénario lent.' : "Réaliste : l'estimation centrale est déjà sous l'objectif, mais pas le scénario lent." : e <= f ? "Plausible : l'écart est dans la marge d'erreur de l'estimation." : e <= 2 * f ? 'Ambitieux : il faut un progrès net, à vérifier à chaque test.' : "Hors de portée à ce stade selon l'estimation : prévoir un objectif intermédiaire." };
    }
  }
  return o;
}
