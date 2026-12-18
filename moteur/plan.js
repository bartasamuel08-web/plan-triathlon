import { pour } from './regles.js';
import { seuils, vitesseEstimee } from './zones.js';
import { examiner, jour, iso, JOURS } from './profil.js';
import * as S from './seances.js';
import { planCourse } from './course.js';

const borne = (x, a, b) => Math.min(b, Math.max(a, x));
const SPORTS = ['natation', 'velo', 'course'];

/** Fabrique le plan complet. Même profil en entrée, même plan en sortie. */
export function creerPlan(profil) {
  const { alertes, intensite, plafond } = examiner(profil);
  const R = pour(profil.distance), s = seuils(profil.tests), H = profil.historique;
  const fin = jour(profil.dateCourse), debut = jour(profil.dateDebut), N = Math.floor((fin - debut + 1) / 7);
  if (N < R.affutageSemaines + 3) throw new Error(`Course trop proche : ${N} semaine(s). Il en faut au moins ${R.affutageSemaines + 3}.`);
  if (N < R.preparationSemaines[0]) alertes.push({ fiche: 'V1', texte: `Préparation courte : ${N} semaines, contre ${R.preparationSemaines.join(' à ')} habituellement.` });
  const depart = fin - 7 * N + 1;
  const cycle = profil.age >= 50 ? 3 : R.cycleAllege, aff = R.affutageSemaines;
  const spec = Math.min(R.specifiqueSemaines, Math.floor((N - aff) * 0.45));

  // Courses connues, pour la règle des +10 % (V3)
  const courses = [{ j: debut - 1, m: Math.max(H.plusLongueCourseKm, 2) * 1000 }];
  if (H.plusLongueCourseKm < 2) alertes.push({ fiche: 'V3', texte: 'Presque pas de course à pied récente : départ à environ 2 km, à alterner avec de la marche.' });
  const limite = (j) => 1.10 * Math.max(2000, ...courses.filter((c) => c.j >= j - 30 && c.j < j).map((c) => c.m));

  const vCourse = vitesseEstimee('course', s, profil.allureFacile), vNat = vitesseEstimee('natation', s), vFacile = vCourse * 0.745;
  const parts = partsParSport(R.parts, profil.pointFaible);
  let V = Math.min(H.heuresSemaine, plafond), courseMin = Math.max(30, H.courseKmSemaine * 1000 / vFacile / 60);
  const testable = (x) => x !== 'velo' || !profil.sansCapteur; // sans capteur de puissance, le vélo se guide au ressenti
  // Course longue visée : repartir près de ce qui est déjà acquis, puis monter vers la distance utile
  // Fiche V5 : 1 h 15 à 1 h 30 (M), 1 h 45 à 2 h (70.3) au maximum ; jamais en dessous de ce que l'athlète court déjà
  const longueVisee = Math.max(profil.distance === 'M' ? 12 : 19, Math.min(H.plusLongueCourseKm, profil.distance === 'M' ? 15 : 21));
  let longueKm = Math.min(longueVisee, Math.max(2, H.plusLongueCourseKm * 0.8));
  const charges = [], semaines = [], bilans = [];
  let testsDus = intensite ? SPORTS.filter((x) => !s[x] && testable(x)) : [], nAllege = 0, nCharge = 0, derniereDure = -99;

  for (let i = 0; i < N; i++) {
    const avant = N - aff - i; // 1 = dernière semaine avant l'affûtage
    const phase = avant <= 0 ? 'affutage' : avant <= spec ? 'specifique' : 'general';
    const allegee = phase !== 'affutage' && i > 0 && avant % cycle === 0;
    let heures, Eaff = 0;
    if (phase === 'affutage') { const l = bilans.filter((b) => b.charge).slice(-3); Eaff = l.reduce((a, b) => a + b.t, 0) / l.length * R.affutageFacteurs[-avant]; heures = Eaff / 60; }
    else if (allegee) heures = V * R.facteurAllege;
    else { if (nCharge) { V = Math.min(plafond, V * R.hausseHebdo); courseMin *= R.hausseHebdo; longueKm = Math.min(longueVisee, longueKm * R.hausseHebdo); } heures = V; charges.push(V); nCharge++; }
    if (allegee && intensite) { testsDus = [...new Set([...testsDus, ...(nAllege++ % 2 ? ['course'] : ['velo', 'natation']).filter(testable)])]; }

    const ctx = { i, N, phase, allegee, heures, E: 0, R, s, intensite, parts, courseMin, longueMin: Math.min(R.longueCourseMax, longueKm * 1000 / vFacile / 60), pair: nCharge % 2 === 1, testsDus, profil, vCourse, vNat,
      dernier: depart + 7 * i + 6, j0: depart + 7 * i, course: i === N - 1, limite, courses, derniereDure, dernierAff: -avant, bilans, Eaff, plafond };
    const sem = semaine(ctx), end = sem.filter((x) => x.sport !== 'force'), som = (z) => end.reduce((a, x) => a + S.minutes(x, z), 0);
    bilans.push({ t: som(), 2: som(2), 3: som(3), charge: phase !== 'affutage' && !allegee });
    testsDus = ctx.testsDus; derniereDure = ctx.derniereDure;
    // Repartir du volume de course réellement placé, pour ne pas bondir ensuite (V4)
    if (phase !== 'affutage' && !allegee) courseMin = Math.min(courseMin, 1.05 * sem.filter((x) => x.sport === 'course').reduce((q, x) => q + x.minutes, 0));
    semaines.push({ numero: i + 1, debut: iso(ctx.j0), phase, allegee, seances: sem });
  }
  const derniers = Math.max(...charges);
  if (derniers < R.volumeUtile[0] && plafond >= R.volumeUtile[0]) alertes.push({ fiche: 'V1', texte: `Le volume atteint ${derniers.toFixed(1).replace('.', ',')} h par semaine, sous la plage utile : partir de plus haut serait risqué.` });
  const faites = semaines.filter((w) => w.phase !== 'affutage' && !w.allegee).map((w) => w.seances.reduce((q, x) => q + x.minutes, 0) / 60), hautes = Math.max(...faites);
  const vir = (x) => x.toFixed(1).replace('.', ',').replace(',0', '');
  if (profil.objectifMinutes && plafond < R.volumeUtile[1] - 1.5 && derniers > plafond * 0.9) alertes.push({ fiche: 'V1', texte: `Ton plan plafonne à ${vir(plafond)} h par semaine, la limite que tu as donnée. Pour un objectif de temps, plus d'heures aident souvent : regarde « Plus ou moins d'heures » si tu en as.` });
  if (hautes < 0.88 * derniers) alertes.push({ fiche: 'V1', texte: `Tes journées sont trop courtes pour placer ${vir(derniers)} h : le plan atteint ${vir(hautes)} h. Donne plus de temps à un ou deux jours si tu peux.` });
  const longue = Math.max(...courses.slice(1).map((c) => c.m)) / 1000, mini = profil.distance === 'M' ? 10 : 17;
  if (longue < mini) alertes.push({ fiche: 'V3', texte: `La plus longue course atteint ${longue.toFixed(1).replace('.', ',')} km avant l'épreuve, contre ${mini} km souhaitables${longue < 0.8 * mini ? ' : prévoir des portions de marche ou une course plus tardive' : ''}.` });
  for (const x of SPORTS) if (!s[x] && testable(x)) alertes.push({ fiche: 'Z1', texte: `Pas de test en ${{ natation: 'natation', velo: 'vélo', course: 'course à pied' }[x]} : entraîne-toi au ressenti. Un test est prévu, et tes allures se régleront quand tu saisiras le résultat.` });
  return { version: 1, distance: profil.distance, dateCourse: profil.dateCourse, seuils: s, alertes, semaines, course: planCourse(profil, s) };
}

function partsParSport(p, faible) {
  if (!faible) return p;
  const k = 0.06, reste = 1 - p[faible];
  return Object.fromEntries(SPORTS.map((x) => [x, x === faible ? p[x] + k : p[x] * (1 - k / reste)]));
}

function semaine(c) {
  const { R, phase, allegee, intensite, s } = c, aff = phase === 'affutage';
  const restant = Array.from({ length: 7 }, (_, d) => c.profil.disponibilites[JOURS[(c.j0 + d + 4) % 7]]); // jour 0 = jeudi 1er janvier 1970
  if (c.course) { restant[6] = 0; restant[5] = Math.min(restant[5], 30); }

  // 1. Minutes par sport
  let nForce = phase === 'general' ? 2 : phase === 'specifique' ? 1 : c.N - 1 - c.i >= 1 && R.affutageSemaines === 2 ? 1 : 0;
  if (c.heures < 5) nForce = Math.min(nForce, 1);
  if (allegee || c.heures < 3.5) nForce = Math.min(nForce, 1);
  const E = aff ? c.Eaff : Math.max(130, c.heures * 60 - nForce * R.forceMin);
  const red = allegee ? R.facteurAllege : aff ? R.affutageFacteurs[c.dernierAff] : 1;
  const enchaine = phase === 'specifique' && !allegee, lm = aff ? 0 : c.longueMin * red;
  const course = aff ? E * c.parts.course : Math.max(40, Math.min(Math.max(E * c.parts.course, Math.min(0.41 * E, lm + (enchaine ? 80 : allegee ? 25 : 40))), c.courseMin * red, R.longueCourseMax + 130));
  const nat = aff ? E * c.parts.natation : borne(E * c.parts.natation, 50, 180), velo = aff ? E - course - nat : Math.max(50, E - course - nat);

  // 2. Budgets d'intensité (I1, I2)
  const v = phase === 'general' ? R.viseeGeneral : R.viseeSpecifique, z2 = v.z2 * E, z3 = v.z3 * E;
  const race = { zone: 2, bas: Math.max(R.intensiteVelo[0], 0.77), haut: R.intensiteVelo[1] };

  // 3. Séances de la semaine
  const U = [], nC = course < 80 || (!enchaine && course - lm < 50) ? 2 : 3, nV = velo < 150 ? 2 : velo < 420 ? 3 : velo < 600 ? 4 : 5, nN = nat > 140 ? 3 : 2;
  const lv = borne(velo * (nV === 2 ? 0.55 : 0.48), aff ? 15 : 30, R.longueVeloMax), dv = borne(velo * (nV === 2 ? 0.45 : 0.32), aff ? 15 : 30, 100), ev = Math.min(R.longueVeloMax * 0.8, (velo - lv - dv) / Math.max(1, nV - 2));
  const natTest = S.minutes(S.test('natation', c.vNat));
  const enc = enchaine ? borne(course * 0.2, ...R.enchainement) : 0;
  const lc = borne(Math.max(enc ? course * 0.68 - enc : course * (nC === 2 ? 0.55 : 0.42), Math.min(lm, course - enc - (intensite && !allegee ? 35 : 25))), aff ? 15 : 20, R.longueCourseMax), dc = borne(nC === 2 ? course - lc : enc ? Math.min(course * 0.32, course - lc - enc) : course * 0.32, aff ? 15 : 20, 75), ec = enc || course - lc - dc;
  const prend = (x) => !aff && c.testsDus.includes(x);
  // Marge restante en zone 2 ou 3 sur 4 semaines glissantes, mise à jour séance après séance (I1)
  const fait = [], passe = c.bilans.slice(-3), manque = Math.max(0, 3 - passe.length);
  const reste = (z) => {
    const total = passe.reduce((a, b) => a + b.t, 0) + E * (1 + manque), deja = passe.reduce((a, b) => a + b[z], 0) + fait.reduce((a, x) => a + S.minutes(x, z), 0);
    return Math.max(0, (z === 3 ? R.partZ3[1] : R.partZ2[1]) * 0.97 * total - deja - (z === 3 ? 0.4 : 0.5) * manque * (z === 3 ? z3 : z2));
  };
  const z3ou = (d, cible, mini, fab, sinon) => { const m = Math.min(cible, reste(3)); return m >= mini ? fab(m) : sinon(); };
  const dur = intensite && !allegee;
  const A = c.pair; // semaine A : zone 3 à vélo, tempo en course. Semaine B : l'inverse.
  const vSpec = phase === 'specifique' && dur && !A;
  const fv = (d) => {
    if (prend('velo') && d >= 55 && reste(3) >= 20) { c.testsDus = c.testsDus.filter((x) => x !== 'velo'); return S.test('velo'); }
    if (!intensite) return S.endurance('velo', d);
    if (allegee) return z3ou(d, Math.min(12, z3), 8, (m) => S.intervalles('velo', d, m), () => S.endurance('velo', d));
    if (aff) return S.seuil('velo', d, Math.min(z2 * 0.5, reste(2)), [race.bas, race.haut]);
    if (A) return z3ou(d, borne(z3, 8, 30), 8, (m) => S.intervalles('velo', d, m, phase === 'general' && c.i % 4 < 2 ? 'court' : 'long'), () => S.seuil('velo', d, Math.min(z2 * 0.4, reste(2))));
    return vSpec && R.longueVeloMax > 200 ? S.endurance('velo', d) : S.seuil('velo', d, Math.min(borne(z2 * 0.85, 10, 60), reste(2)), vSpec ? [race.bas, race.haut] : undefined);
  };
  const longVelo = (d) => S.endurance('velo', d, { longue: !aff, allureCourse: vSpec && R.longueVeloMax > 200 ? { ...race, min: Math.min(borne(z2 * 0.75, ...R.blocAllureCourse), reste(2)) }
    : intensite && !aff && d >= 55 ? { zone: 2, bas: 0.80, haut: 0.88, min: Math.min(allegee ? 10 : 18, reste(2)), nom: 'fin soutenue', texte: 'Soutenu' } : undefined });
  const fc = (d) => {
    if (!intensite || allegee) return S.endurance('course', d);
    if (aff) return z3ou(d, 6, 6, (m) => S.intervalles('course', d, m), () => S.endurance('course', d)); // garder une touche d'intensité (A1)
    return A ? S.seuil('course', d, Math.min(borne(z2 * 0.6, 8, 40), reste(2)))
      : z3ou(d, borne(z3, 6, 18), 6, (m) => S.intervalles('course', d, m), () => S.seuil('course', d, Math.min(z2 * 0.4, reste(2))));
  };
  const natDure = (d) => {
    if (prend('natation') && natTest <= d + 1 && reste(3) >= S.minutes(S.test('natation', c.vNat), 3)) { c.testsDus = c.testsDus.filter((x) => x !== 'natation'); return S.test('natation', c.vNat); }
    if (!intensite || allegee) return S.natation(d, 'technique', 0, c.vNat);
    const dec = phase === 'specifique' || aff ? R.natationCourse : [0, 2];
    if (A || aff) return reste(2) >= 9 ? S.natation(d, 'css', Math.min(borne(z2 * 0.4, 6, 25), reste(2)), c.vNat, dec) : S.natation(d, 'technique', 0, c.vNat);
    return z3ou(d, borne(z3 * 0.35, 4, 8), 4, (m) => S.natation(d, 'vitesse', m, c.vNat), () => S.natation(d, 'technique', 0, c.vNat));
  };
  const u = (cle, sport, duree, min, fab, plus = {}) => duree >= 1 && U.push({ cle, sport, duree: Math.max(aff ? 15 : min, Math.round(duree / 5) * 5), min: aff ? 15 : min, fab, ...plus });
  u('longueVelo', 'velo', lv, 30, longVelo, { longue: true, dure: vSpec && R.longueVeloMax > 200, suite: enchaine ? Math.round(enc) : 0 });
  u('longueCourse', 'course', lc, 20, (d) => S.endurance('course', d, { longue: !aff }), { longue: true });
  const testCourse = prend('course') && dc >= 20 && !aff;
  u('dureCourse', 'course', testCourse ? Math.max(dc, 50) : dc, 20, fc, { dure: intensite && !allegee || testCourse, testCourse });
  u('dureVelo', 'velo', prend('velo') ? Math.max(dv, 55) : dv, 30, fv, { dure: intensite });
  for (let k = 0; k < nN; k++) u(`nat${k}`, 'natation', k === 0 && prend('natation') ? Math.max(nat / nN, Math.ceil(natTest / 5) * 5) : nat / nN, 30, k === 0 ? natDure : (d) => S.natation(d, 'technique', 0, c.vNat), { dure: k === 0 && dur && (A || aff) });
  if (nC === 3 && !enchaine) u('facileCourse', 'course', ec, 20, (d) => S.endurance('course', d));
  for (let k = 2; k < nV; k++) if (ev >= 25) u(`facileVelo${k}`, 'velo', ev, 30, (d) => S.endurance('velo', d));
  const phaseForce = c.i + (c.profil.historique.semainesForce ?? 0) < R.forcePhaseModeree ? 'moderee' : phase === 'general' ? 'lourde' : 'entretien';
  for (let k = 0; k < nForce; k++) u(`force${k}`, 'force', R.forceMin, 30, (d) => S.force(phaseForce, d), { avantJour: aff ? 4 : 7 });

  // Ramener la somme des durées au volume prévu : raccourcir d'abord, retirer ensuite
  const total = () => U.reduce((a, x) => a + x.duree + (x.suite ?? 0), 0), vise = aff ? E + nForce * R.forceMin : Math.min(c.plafond * 60, Math.max(E + nForce * R.forceMin, c.heures * 60));
  // La course longue est raccourcie en dernier : c'est la séance qui prépare le plus à finir (V5)
  const poids = (q) => q.duree / q.min * (q.cle === 'longueCourse' && !aff ? 0.3 : 1);
  while (total() > vise + 4) {
    const x = U.filter((q) => q.duree - 5 >= q.min && !(q.testCourse && q.duree <= 50) && !(q.cle === 'dureVelo' && prend('velo') && q.duree <= 55) && !(q.cle === 'nat0' && prend('natation') && q.duree <= natTest)).sort((a, b) => poids(b) - poids(a))[0];
    if (x) { x.duree -= 5; continue; }
    const k = U.findLastIndex((q) => q.sport === 'force' || q.cle.startsWith('facile') || q.cle === 'nat2');
    if (k < 0) break;
    U.splice(k, 1);
  }

  // 4. Placement dans la semaine
  const jours = Array.from({ length: 7 }, () => []), place = [];
  for (const x of U) {
    let best = null;
    const cherche = () => { for (let d = 0; d < 7; d++) { const sc = note(x, d, { jours, restant, c }); if (sc !== null && (!best || sc > best.sc)) best = { d, sc }; } };
    cherche();
    if (!best && x.dure) { // pas de place pour une séance dure : la garder en facile
      x.dure = false;
      x.fab = x.sport === 'natation' ? (d) => S.natation(d, 'technique', 0, c.vNat) : (d) => S.endurance(x.sport, d);
      x.testCourse = false;
      cherche();
    }
    if (!best) continue;
    const libre = restant[best.d];
    x.suiteReelle = x.suite && libre >= x.min + x.suite ? x.suite : 0;
    x.reel = Math.min(x.duree, libre - x.suiteReelle);
    restant[best.d] -= x.reel + x.suiteReelle;
    jours[best.d].push(x); place.push({ x, d: best.d });
  }

  // Temps perdu faute de place : le reprendre en endurance facile, vélo et natation d'abord (jamais en course, règles V3 et V4)
  if (!aff) {
    let manque = vise - place.reduce((q, { x }) => q + x.reel + x.suiteReelle, 0);
    const maxi = (x) => (x.sport === 'natation' ? 75 : x.longue ? R.longueVeloMax : 100);
    const fixe = (x) => (x.cle === 'dureVelo' && prend('velo')) || (x.cle === 'nat0' && prend('natation'));
    while (manque >= 5) {
      const l = place.filter(({ x, d }) => ['velo', 'natation'].includes(x.sport) && !fixe(x) && restant[d] >= 5 && x.reel + 5 <= maxi(x)).sort((p, q) => p.x.reel / maxi(p.x) - q.x.reel / maxi(q.x))[0];
      if (l) { l.x.reel += 5; restant[l.d] -= 5; manque -= 5; continue; }
      if (manque < 25 || U.length > 14) break;
      let best = null;
      const n = place.filter(({ x }) => x.sport === 'natation').length, sports = n < 3 ? ['velo', 'natation'] : ['velo'];
      for (let d = 0; d < 7; d++) for (const sport of sports) {
        if (!jours[d].length && jours.filter((q) => !q.length).length <= 1) continue; // garder un jour de repos
        const x = { cle: `plus${U.length}`, sport, duree: 30, min: 30 }, sc = jours[d].some((y) => y.sport === sport) ? null : note(x, d, { jours, restant, c });
        if (sc !== null && (!best || sc > best.sc)) best = { x, d, sc };
      }
      if (!best) break;
      const { x, d } = best;
      x.reel = 30; x.suiteReelle = 0;
      x.fab = x.sport === 'velo' ? (m) => S.endurance('velo', m) : (m) => S.natation(m, 'technique', 0, c.vNat);
      restant[d] -= 30; manque -= 30; jours[d].push(x); place.push({ x, d }); U.push(x);
    }
  }

  // 5. Construction dans l'ordre des dates, pour respecter la règle V3
  const out = [];
  place.sort((a, b) => a.d - b.d || rang(a.x) - rang(b.x));
  const tropDur = (se) => estDure(se, R) && out.filter((o) => o.dure).length >= R.seancesDuresMax;
  for (const { x, d } of place) {
    const j = c.j0 + d;
    const ajoute = (se) => {
      if (se.sport === 'course') { se.km = Math.round(S.metres(se, c.vCourse) / 100) / 10; c.courses.push({ j, m: S.metres(se, c.vCourse) }); }
      if (se.sport === 'natation') se.km = Math.round(S.metres(se, c.vNat) / 100) / 10;
      fait.push(se); se.date = iso(j); se.minutes = Math.round(S.minutes(se)); se.dure = estDure(se, R);
      if (se.sport === 'course' && se.dure) c.derniereDure = j;
      out.push(se);
    };
    if (x.sport !== 'course') {
      let se = x.fab(x.reel);
      if (tropDur(se)) se = x.sport === 'velo' ? S.endurance('velo', x.reel, { longue: x.longue }) : S.natation(x.reel, 'technique', 0, c.vNat);
      ajoute(se);
      if (se.sport === 'velo' && se.minutes >= 90) se.nutrition = nutrition(c);
      if (x.suiteReelle) { const e = sousLimite((q) => S.endurance('course', q), x.suiteReelle, j, c, 10); if (e) { Object.assign(e, { nom: 'Enchaînement course facile', but: 'Apprendre la transition vélo-course', enchaine: true, fiches: ['V6'] }); ajoute(e); } }
    } else {
      if (x.testCourse && x.reel >= 50 && out.filter((o) => o.dure).length < R.seancesDuresMax && reste(3) >= 15 && S.metres(S.test('course'), c.vCourse) <= c.limite(j)) { c.testsDus = c.testsDus.filter((q) => q !== 'course'); ajoute(S.test('course')); continue; }
      const se = sousLimite(x.fab, x.testCourse ? Math.min(x.reel, Math.max(20, dc)) : x.reel, j, c, 15);
      if (se) ajoute(tropDur(se) ? sousLimite((m) => S.endurance('course', m), x.reel, j, c, 15) : se);
    }
  }
  return out;
}

const rang = (x) => (x.sport === 'force' ? 2 : x.dure ? 0 : 1);
export const estDure = (se, R) => !!se.test || S.minutes(se, 3) >= R.dureMinZ3 || S.minutes(se, 2) >= R.dureMinZ2;

/** Raccourcit une course jusqu'à passer sous 110 % de la plus longue des 30 derniers jours (V3). */
function sousLimite(fab, duree, j, c, mini) {
  const max = c.limite(j);
  for (let d = duree; d >= mini; d -= 1) { const se = fab(d); if (S.metres(se, c.vCourse) <= max) return se; }
  const se = S.endurance('course', Math.max(8, Math.floor(max / (c.vCourse * 0.745) / 60)));
  return S.metres(se, c.vCourse) <= max ? se : null;
}

function nutrition(c) {
  const reste = c.N - 1 - c.i, [bas, haut] = c.R.glucidesCourse, t = c.R.intestinSemaines;
  if (reste > t) return '30 à 60 g de glucides par heure.';
  const g = Math.min(haut, Math.round((bas - 10 + (haut - bas + 10) * (t - reste + 1) / t) / 5) * 5);
  return `Répéter la course : ${g} g de glucides par heure si tu les digères bien${g > 60 ? ', en mélange glucose et fructose' : ''}.`;
}

/** Note un jour pour une séance. null : impossible. Plus haut : mieux. */
function note(x, d, { jours, restant, c }) {
  const la = jours[d];
  if (restant[d] < x.min || la.length >= 2) return null;
  if (x.avantJour !== undefined && d >= x.avantJour) return null;
  if (c.course && x.dure && d > 3) return null;
  const j = c.j0 + d, vois = [...(jours[d - 1] ?? []), ...(jours[d + 1] ?? [])];
  if (x.dure && x.sport === 'course' && j - c.derniereDure < c.R.ecartCoursesDuresJours) return null;
  // Une sortie longue raccourcie faute de temps perd son intérêt : la placer d'abord un jour où elle tient
  let n = -(x.longue ? 6 : 1) * Math.max(0, x.duree + (x.suite ?? 0) - restant[d]) - 15 * la.length;
  if (la.some((y) => y.sport === x.sport)) { if (x.sport === 'force' || x.longue) return null; n -= 80; }
  if (x.sport === 'course' && la.some((y) => y.suite)) n -= 60;
  if (x.dure) n -= 25 * vois.filter((y) => y.dure).length + 40 * la.filter((y) => y.dure).length;
  if (c.course) n -= x.duree * Math.max(0, d - 2) * 0.5; // semaine de course : le plus long d'abord
  if (x.longue) n += Math.min(20, (restant[d] - x.duree) / 10) - 10 * vois.filter((y) => y.longue).length + d * 0.5;
  if (x.sport === 'course') n -= 20 * vois.filter((y) => y.sport === 'course').length;
  if (x.sport === 'natation') n -= 12 * vois.filter((y) => y.sport === 'natation').length;
  if (x.sport === 'force') { n += la.some((y) => y.dure) ? 12 : 0; n -= 15 * (jours[d + 1] ?? []).filter((y) => y.sport === 'course' && (y.dure || y.longue)).length + 12 * vois.filter((y) => y.sport === 'force').length; }
  if (!la.length && jours.filter((q, k) => !q.length && k !== d).length < 1) n -= 30; // garder un jour de repos
  return n;
}
