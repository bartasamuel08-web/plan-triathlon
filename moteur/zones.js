// Seuils par sport à partir des tests (fiches Z1 à Z5). Sans test : valeur nulle, guidage au ressenti.
export function seuils(tests = {}) {
  const s = { velo: null, course: null, natation: null };
  if (tests.velo?.p20) s.velo = 0.95 * tests.velo.p20; // watts
  if (tests.natation) {
    const { t400, t200 } = tests.natation; // secondes
    if (!(t400 > 2 * t200 && t400 < 2.4 * t200)) throw new Error('Test de natation incohérent : le 400 m doit prendre entre 2 et 2,4 fois le temps du 200 m.');
    s.natation = 200 / (t400 - t200); // m/s
  }
  if (tests.course) {
    const e = tests.course.efforts; // [{ m, s }], 2 efforts ou plus de 3 à 20 min
    if (!(e?.length >= 2) || e.some((x) => x.s < 150 || x.s > 1260)) throw new Error('Test de course : il faut au moins deux efforts maximaux de 3 à 20 minutes.');
    const n = e.length, mt = e.reduce((a, x) => a + x.s, 0) / n, md = e.reduce((a, x) => a + x.m, 0) / n;
    const v = e.reduce((a, x) => a + (x.s - mt) * (x.m - md), 0) / e.reduce((a, x) => a + (x.s - mt) ** 2, 0);
    const reserve = md - v * mt;
    if (!(v > 1.2 && v < 7) || !(reserve > 0 && reserve < 600)) throw new Error('Test de course incohérent : refaire les efforts ou vérifier les distances.');
    s.course = v; // m/s
  }
  // Valeurs reprises d'une plateforme ou prouvées par une activité : elles remplacent le test plus ancien
  for (const [k, v] of Object.entries(tests.direct ?? {})) { const [a, b] = { velo: [50, 550], course: [1.2, 7], natation: [0.4, 2.2] }[k] ?? [1, 0]; if (v >= a && v <= b) s[k] = v; }
  return s;
}

/** Vitesse supposée pour estimer les distances quand le test manque. Jamais affichée comme cible. */
export const vitesseEstimee = (sport, s, facile) =>
  s[sport] ?? (sport === 'course' ? (facile ?? 2.5) / 0.76 : sport === 'natation' ? 0.8 : 0);

export const allure = (v, metres) => {
  const t = Math.round(metres / v);
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
};
