// Bibliothèque de séances. Une séance = blocs { fois, pas: [{ s, zone, bas, haut, texte, m? }] }.
// bas / haut : fraction du seuil 2. s : durée en secondes. m : distance (natation).
const borne = (x, a, b) => Math.min(b, Math.max(a, x));
const bloc = (fois, ...pas) => ({ fois, pas });
const pas = (min, zone, bas, haut, texte) => ({ s: Math.round(min * 60), zone, bas, haut, texte });

export const RPE = { 1: '2 à 4 sur 10, conversation facile', 2: '5 à 6 sur 10, phrases courtes', 3: '7 à 9 sur 10, quelques mots' };
const Z = {
  velo: { facile: [0.58, 0.72], recup: [0.50, 0.60], seuil: [0.92, 0.98], pma: [1.06, 1.14], court: [1.12, 1.22] },
  course: { facile: [0.70, 0.79], recup: [0.60, 0.70], seuil: [0.91, 0.96], pma: [1.02, 1.07] },
};

export const minutes = (se, zone) => se.blocs.reduce((a, b) => a + b.fois * b.pas.reduce((c, p) => c + (zone && p.zone !== zone ? 0 : p.s), 0), 0) / 60;
export const metres = (se, vSeuil) => se.blocs.reduce((a, b) => a + b.fois * b.pas.reduce((c, p) => c + (p.m ?? (p.bas ? p.s * vSeuil * (p.bas + p.haut) / 2 : 0)), 0), 0);

const seance = (sport, nom, but, blocs, fiches, plus = {}) => ({ sport, nom, but, blocs, fiches, ...plus });

/** Endurance à vélo ou à pied. allureCourse : { min, bas, haut, zone } ajoute un bloc spécifique en fin de sortie. */
export function endurance(sport, duree, { longue = false, allureCourse } = {}) {
  const [b, h] = Z[sport].facile, blocs = [];
  const bl = allureCourse ? borne(allureCourse.min, 0, Math.max(Math.min(49, duree - 35), duree - 45)) : 0;
  if (bl >= 10) {
    const n = Math.max(1, Math.round(bl / 20)), rec = n > 1 ? 5 : 0;
    blocs.push(bloc(1, pas(Math.max(15, duree - bl - n * rec - 10), 1, b, h, 'Endurance')));
    blocs.push(bloc(n, pas(bl / n, allureCourse.zone, allureCourse.bas, allureCourse.haut, allureCourse.texte ?? 'Allure course'), ...(rec ? [pas(rec, 1, b, b + 0.06, 'Souple')] : [])));
    blocs.push(bloc(1, pas(10, 1, Z[sport].recup[0], b, 'Retour au calme')));
    return seance(sport, `${sport === 'velo' ? 'Sortie longue' : 'Course longue'}${allureCourse.nom ? `, ${allureCourse.nom}` : ' avec allure course'}`, allureCourse.nom ? "Résister à la fatigue en fin de sortie" : "Tenir l'allure du jour J sur jambes fatiguées", blocs, allureCourse.nom ? ['V5', 'I1'] : ['V5', 'I2', 'C2'], { longue: true });
  }
  blocs.push(bloc(1, pas(duree, 1, b, h, 'Endurance')));
  const nom = longue ? (sport === 'velo' ? 'Sortie longue' : 'Course longue') : (sport === 'velo' ? 'Vélo facile' : 'Course facile');
  return seance(sport, nom, longue ? "Développer l'endurance" : 'Ajouter du volume sans fatigue', blocs, longue ? ['V5', 'I1'] : ['I1'], { longue });
}

/** Intervalles au-dessus du seuil 2. cible : minutes voulues en zone 3. */
export function intervalles(sport, duree, cible, format = 'long') {
  const z = Z[sport], ech = duree < 40 ? 12 : 15, calme = duree < 40 ? 5 : 8, place = duree - ech - calme;
  if (sport === 'velo' && format === 'court' && cible >= 9 && place >= 24) {
    const series = 3, reps = borne(Math.floor(cible / series / 0.5), 6, Math.min(13, Math.floor((place / series - 3) / 0.75)));
    if (reps >= 6) {
      const blocs = [bloc(1, pas(ech, 1, z.recup[1], z.facile[1], 'Échauffement'))];
      for (let i = 0; i < series; i++) blocs.push(bloc(reps, pas(0.5, 3, ...z.court, 'Vite'), pas(0.25, 1, ...z.recup, 'Souple')), bloc(1, pas(3, 1, ...z.recup, 'Récupération')));
      return finir(sport, `${series} séries de ${reps} × 30 s / 15 s`, 'Développer la VO2max', blocs, duree, ['I4']);
    }
  }
  const L = sport === 'velo' ? (cible >= 20 ? 5 : 4) : 3, R = sport === 'velo' ? 3 : 2;
  const n = Math.min(borne(Math.floor(cible / L + 0.2), 2, sport === 'velo' ? 7 : 6), Math.floor(place / (L + R)));
  if (n < 2) return endurance(sport, duree);
  return finir(sport, `${n} × ${L} min`, 'Développer la VO2max et la puissance aérobie',
    [bloc(1, pas(ech, 1, z.recup[1], z.facile[1], 'Échauffement')), bloc(n, pas(L, 3, ...z.pma, 'Effort'), pas(R, 1, ...z.recup, 'Récupération'))], duree, ['I4']);
}

/** Blocs proches du seuil 2, ou à l'allure donnée. */
export function seuil(sport, duree, cible, intensite) {
  const z = Z[sport], court = duree < 45, ech = court ? 10 : 15, calme = court ? 5 : 8, place = duree - ech - calme, R = court ? 2 : 3;
  const dispo = Math.min(cible, place * 0.8);
  if (dispo < 8) return endurance(sport, duree);
  const n = borne(Math.round(dispo / 10), 1, 5), L = Math.max(4, Math.floor(Math.min(dispo / n, place / n - R)));
  return finir(sport, `${n} × ${L} min ${intensite ? 'allure course' : 'au seuil'}`, intensite ? "Apprendre l'allure du jour J" : "Élever l'allure tenable longtemps",
    [bloc(1, pas(ech, 1, z.recup[1], z.facile[1], 'Échauffement')), bloc(n, pas(L, 2, ...(intensite ?? z.seuil), intensite ? 'Allure course' : 'Seuil'), pas(R, 1, ...z.recup, 'Récupération'))], duree, intensite ? ['I2', 'C2'] : ['I4', 'I1']);
}

function finir(sport, nom, but, blocs, duree, fiches) {
  const z = Z[sport], se = seance(sport, nom, but, blocs, fiches);
  blocs.push(bloc(1, pas(Math.max(5, duree - minutes(se)), 1, z.recup[1], z.facile[0] + 0.06, 'Retour au calme en endurance')));
  return se;
}

/** Natation en mètres. type : technique | css | vitesse. v : vitesse critique (réelle ou supposée), en m/s. */
export function natation(duree, type, cible, v, decalage) {
  const c = 100 / v, f = (s) => c / (c + s); // décalage en s/100 m vers fraction de CSS
  const nage = (m, zone, d1, d2, texte) => ({ m, zone, bas: f(d2), haut: f(d1), texte, s: Math.round(m / 100 * (c + (d1 + d2) / 2)) });
  const repos = (s) => ({ s, zone: 1, texte: 'Repos' });
  const blocs = [bloc(1, nage(200, 1, 10, 14, 'Échauffement')), bloc(4, nage(50, 1, 8, 14, 'Éducatif'), repos(15))];
  const se = seance('natation', '', '', blocs, []);
  const reste = () => duree - minutes(se);
  let noms = 'Technique et endurance', but = 'Nager plus efficacement', fiches = ['I1', 'Z3'];
  if (type === 'css') {
    const un = nage(200, 2, ...decalage, 'Soutenu'), n = borne(Math.round(cible * 60 / un.s), 2, Math.max(2, Math.floor((reste() * 60 - 180) / (un.s + 20))));
    if (reste() * 60 > n * (un.s + 20)) { blocs.push(bloc(n, un, repos(20))); noms = `${n} × 200 m à allure soutenue`; but = 'Élever la vitesse tenable longtemps'; fiches = ['Z3', 'C1']; }
  } else if (type === 'vitesse') {
    const un = nage(50, 3, -5, -2, 'Vite'), n = borne(Math.floor(cible * 60 / un.s), 4, 12);
    if (reste() * 60 > n * (un.s + 30)) { blocs.push(bloc(n, un, repos(30))); noms = `${n} × 50 m vite et endurance`; but = 'Garder de la vitesse et une bonne technique'; fiches = ['Z3', 'I1']; }
  }
  const fin = nage(100, 1, 10, 16, 'Retour au calme'), e = nage(200, 1, ...[6, 10], 'Endurance');
  const k = Math.floor((reste() * 60 - fin.s) / (e.s + 15));
  if (k > 0) blocs.push(bloc(k, e, repos(15)));
  blocs.push(bloc(1, fin));
  return Object.assign(se, { nom: noms, but, fiches });
}

export function test(sport, v) {
  if (sport === 'velo') return seance('velo', 'Test 20 min', 'Mesurer le seuil 2', [bloc(1, pas(20, 1, 0.55, 0.7, 'Échauffement')), bloc(1, pas(20, 3, 0.98, 1.08, 'Test : maximum régulier')), bloc(1, pas(15, 1, 0.5, 0.6, 'Retour au calme'))], ['Z2'], { test: true });
  if (sport === 'course') return seance('course', 'Test 3 min + 12 min', 'Mesurer la vitesse critique', [bloc(1, pas(15, 1, 0.65, 0.78, 'Échauffement')), bloc(1, pas(3, 3, 1.1, 1.25, 'Test : maximum'), pas(12, 1, 0.5, 0.65, 'Marche et trot')), bloc(1, pas(12, 3, 1.0, 1.08, 'Test : maximum régulier')), bloc(1, pas(8, 1, 0.6, 0.7, 'Retour au calme'))], ['Z4'], { test: true });
  const c = 100 / v, n = (m, zone, k, texte) => ({ m, zone, bas: k, haut: k + 0.05, texte, s: Math.round(m * c / 100 / k) });
  return seance('natation', 'Test 400 m + 200 m', 'Mesurer la vitesse critique', [bloc(1, n(400, 1, 0.86, 'Échauffement')), bloc(1, n(400, 3, 1.02, 'Test : maximum'), n(200, 1, 0.8, 'Très souple')), bloc(1, n(200, 3, 1.07, 'Test : maximum')), bloc(1, n(200, 1, 0.82, 'Retour au calme'))], ['Z3'], { test: true });
}

export function force(phase, duree) {
  const t = { moderee: 'Squat, soulevé de terre, fente, tirage, gainage : 3 × 8 à 12 répétitions, en gardant 2 à 3 répétitions en réserve.',
    lourde: 'Squat, soulevé de terre, montée sur mollets, tirage : 3 × 4 à 6 répétitions lourdes, technique parfaite, 3 min de repos.',
    entretien: 'Squat, soulevé de terre, tirage : 2 × 4 à 6 répétitions lourdes, loin de l\'échec.' }[phase];
  return seance('force', `Musculation ${phase === 'moderee' ? 'modérée' : phase === 'lourde' ? 'lourde' : "d'entretien"}`, "Améliorer l'économie à vélo et en course", [bloc(1, { s: duree * 60, zone: 0, texte: t })], ['F1', 'F3']);
}
