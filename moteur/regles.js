// Valeurs calculables du référentiel. r(valeur M, valeur 70.3, fiche, origine).
// origine : etude | extrapolation | usage (même sens que dans referentiel/fiches.json).
const r = (M, L, fiche, origine) => ({ M, '70.3': L, fiche, origine });

export const REGLES = {
  // Zones, en fraction du seuil 2 (vélo : puissance, course : vitesse)
  coefP20: r(0.95, 0.95, 'Z2', 'etude'),
  seuil1Course: r(0.82, 0.82, 'Z4', 'extrapolation'),
  seuil1Velo: r(0.76, 0.76, 'Z1', 'extrapolation'),
  cssFacile: r([6, 10], [6, 10], 'Z3', 'usage'),
  semainesEntreTests: r(8, 8, 'Z1', 'usage'),

  // Répartition du temps en zones sur 4 semaines
  partZ1: r([0.75, 0.85], [0.78, 0.88], 'I1', 'extrapolation'),
  partZ2: r([0.10, 0.18], [0.10, 0.18], 'I1', 'extrapolation'),
  partZ3: r([0.05, 0.10], [0.02, 0.06], 'I1', 'extrapolation'),
  // Visées du générateur, à l'intérieur des plages ci-dessus
  viseeGeneral: r({ z2: 0.135, z3: 0.065 }, { z2: 0.135, z3: 0.042 }, 'I2', 'extrapolation'),
  viseeSpecifique: r({ z2: 0.125, z3: 0.078 }, { z2: 0.15, z3: 0.032 }, 'I2', 'extrapolation'),
  seancesDuresMax: r(3, 3, 'I3', 'usage'),
  coursesDuresMax: r(2, 1, 'I3', 'usage'),
  ecartCoursesDuresJours: r(2, 2, 'I3', 'usage'),
  dureMinZ3: r(10, 10, 'I3', 'usage'),
  dureMinZ2: r(20, 20, 'I3', 'usage'),

  // Volume
  volumeUtile: r([5, 9], [6.5, 11.5], 'V1', 'extrapolation'),
  preparationSemaines: r([12, 16], [20, 24], 'V1', 'extrapolation'),
  parts: r({ natation: 0.22, velo: 0.44, course: 0.34 }, { natation: 0.18, velo: 0.54, course: 0.28 }, 'V2', 'extrapolation'),
  seancesMinParSport: r(2, 2, 'V2', 'usage'),
  ratioSortieLongue: r(1.10, 1.10, 'V3', 'etude'),
  hausseHebdo: r(1.07, 1.07, 'V4', 'usage'),
  alerteCourse2Semaines: r(1.30, 1.30, 'V4', 'etude'),
  longueVeloMax: r(150, 240, 'V5', 'usage'),
  longueCourseMax: r(90, 120, 'V5', 'usage'),
  blocAllureCourse: r([20, 40], [30, 75], 'V5', 'usage'),
  enchainement: r([10, 20], [15, 40], 'V6', 'usage'),
  cycleAllege: r(4, 4, 'V7', 'usage'),
  facteurAllege: r(0.65, 0.65, 'V7', 'usage'),
  specifiqueSemaines: r(7, 9, 'V8', 'usage'),

  // Force et affûtage
  forceMin: r(40, 40, 'F1', 'usage'),
  forceArretJours: r(7, 7, 'F1', 'extrapolation'),
  forcePhaseModeree: r(12, 12, 'F1', 'etude'),
  affutageSemaines: r(1, 2, 'A1', 'extrapolation'),
  affutageFacteurs: r([0.48], [0.58, 0.42], 'A1', 'extrapolation'),
  affutageBaisse: r([0.41, 0.60], [0.41, 0.60], 'A1', 'etude'),

  // Nutrition et course
  glucidesCourse: r([40, 60], [60, 90], 'N1', 'extrapolation'),
  intestinSemaines: r(4, 8, 'N2', 'usage'),
  recharge: r([6, 8], [8, 10], 'N3', 'extrapolation'),
  cafeine: r(3, 3, 'N6', 'etude'),
  intensiteVelo: r([0.85, 0.92], [0.75, 0.83], 'C2', 'usage'),
  plafondCote: r(1.05, 0.95, 'C2', 'usage'),
  natationCourse: r([0, 3], [3, 6], 'C1', 'extrapolation'),
  ralentissementCourse: r([0.03, 0.06], [0.06, 0.12], 'C3', 'usage'),
  fourchetteDebut: r(0.06, 0.08, 'P3', 'extrapolation'),
};

export const DISTANCES = {
  M: { natation: 1500, velo: 40000, course: 10000 },
  '70.3': { natation: 1900, velo: 90000, course: 21097.5 },
};

/** Règles de la distance choisie, sous forme de valeurs simples. */
export const pour = (d) => Object.fromEntries(Object.entries(REGLES).map(([k, v]) => [k, v[d]]));
