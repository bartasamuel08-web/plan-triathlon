// Contrôle indépendant : relit un plan fini et vérifie les règles, sans faire confiance au générateur.
import { pour } from './regles.js';
import { jour, JOURS } from './profil.js';
import { minutes } from './seances.js';

export function controler(plan, profil) {
  const R = pour(plan.distance), erreurs = [], alertes = [];
  const err = (fiche, texte) => erreurs.push({ fiche, texte }), al = (fiche, texte) => alertes.push({ fiche, texte });
  const tout = plan.semaines.flatMap((w) => w.seances), fin = jour(plan.dateCourse), E = (w) => w.seances.filter((x) => x.sport !== 'force');
  const somme = (l, z) => l.reduce((a, x) => a + minutes(x, z), 0);

  // V3 : distance recalculée à partir des kilomètres affichés (arrondis à 100 m)
  const passe = [{ j: jour(profil.dateDebut) - 1, km: Math.max(2, profil.historique.plusLongueCourseKm) }];
  for (const x of tout.filter((q) => q.sport === 'course')) {
    const j = jour(x.date), max = Math.max(2, ...passe.filter((c) => c.j >= j - 30 && c.j < j).map((c) => c.km));
    if (x.km > 1.1 * max + 0.11) err('V3', `${x.date} : ${x.km} km pour une plus longue sortie récente de ${max} km.`);
    passe.push({ j, km: x.km });
  }
  // Disponibilités et dates
  const parJour = {};
  for (const x of tout) (parJour[x.date] ??= []).push(x);
  for (const [d, l] of Object.entries(parJour)) {
    const t = l.reduce((a, x) => a + x.minutes, 0), dispo = profil.disponibilites[JOURS[new Date(`${d}T00:00:00Z`).getUTCDay()]];
    if (t > dispo + 3) err('V1', `${d} : ${t} min prévues pour ${dispo} disponibles.`);
    if (jour(d) >= fin || jour(d) < jour(profil.dateDebut)) err('V1', `${d} : séance hors de la période.`);
  }
  // Séances dures (I3)
  const dures = tout.filter((x) => x.dure && x.sport === 'course').map((x) => jour(x.date)).sort((a, b) => a - b);
  dures.forEach((d, i) => { if (i && d - dures[i - 1] < R.ecartCoursesDuresJours) err('I3', 'Deux courses dures à moins de 48 h.'); });
  let pic = 0;
  plan.semaines.forEach((w, i) => {
    const n = `Semaine ${w.numero}`, D = w.seances.filter((x) => x.dure), vol = somme(w.seances) / 60;
    for (const x of w.seances) {
      const z = { 2: minutes(x, 2), 3: minutes(x, 3) };
      if (!x.dure && (z[3] >= R.dureMinZ3 || z[2] >= R.dureMinZ2)) err('I3', `${n} : séance dure non signalée.`);
      if (x.sport === 'velo' && x.minutes > R.longueVeloMax + 3) err('V5', `${n} : vélo trop long.`);
      if (x.sport === 'course' && x.minutes > R.longueCourseMax + 3) err('V5', `${n} : course trop longue.`);
      if (x.sport === 'force' && fin - jour(x.date) < R.forceArretJours) err('F1', `${n} : musculation trop proche de la course.`);
    }
    if (D.length > R.seancesDuresMax) err('I3', `${n} : ${D.length} séances dures.`);
    if (D.filter((x) => x.sport === 'course').length > R.coursesDuresMax) err('I3', `${n} : trop de courses dures.`);
    if (vol > Math.min(profil.heuresMax, 99) + 0.25) err('V1', `${n} : ${vol.toFixed(1)} h, au-delà du maximum demandé.`);
    for (const sp of ['natation', 'velo', 'course']) if (w.seances.filter((x) => x.sport === sp).length < 2) al('V2', `${n} : moins de deux séances de ${sp}.`);
    // V4 : volume de course face au plus haut des 4 semaines précédentes
    const c = somme(w.seances.filter((x) => x.sport === 'course'));
    if (i >= 2) { const ref = Math.max(...plan.semaines.slice(Math.max(0, i - 4), i - 1).map((q) => somme(q.seances.filter((x) => x.sport === 'course')))); if (c > ref * R.alerteCourse2Semaines + 10) al('V4', `${n} : volume de course en forte hausse.`); }
    if (w.phase !== 'affutage') pic = Math.max(pic, vol);
  });
  // I1 : répartition sur 4 semaines glissantes, hors affûtage
  const w = plan.semaines.filter((x) => x.phase !== 'affutage'), tropFacile = [];
  for (let i = 0; i + 4 <= w.length; i++) {
    const l = w.slice(i, i + 4).flatMap(E), t = somme(l), z2 = somme(l, 2) / t, z3 = somme(l, 3) / t;
    if (z3 > R.partZ3[1] + 0.005) err('I1', `Semaines ${i + 1} à ${i + 4} : ${(z3 * 100).toFixed(1)} % en zone 3.`);
    if (z2 > R.partZ2[1] + 0.005) err('I1', `Semaines ${i + 1} à ${i + 4} : ${(z2 * 100).toFixed(1)} % en zone 2.`);
    if (z2 < R.partZ2[0] - 0.005 || z3 < R.partZ3[0] - 0.005) tropFacile.push(i + 1);
  }
  if (tropFacile.length) al('I1', `Intensité sous la plage visée sur les périodes commençant en semaine ${tropFacile.join(', ')}.`);
  // A1 : baisse de volume en affûtage, fréquence maintenue
  const a = plan.semaines.filter((x) => x.phase === 'affutage'), ref = w.filter((x) => !x.allegee).slice(-3);
  const m = (l, f) => l.reduce((q, x) => q + f(x), 0) / l.length, baisse = 1 - m(a, (x) => somme(E(x))) / m(ref, (x) => somme(E(x)));
  if (baisse < 0.35) err('A1', `Affûtage : volume en baisse de ${Math.round(baisse * 100)} %.`);
  else if (baisse < R.affutageBaisse[0] || baisse > R.affutageBaisse[1]) al('A1', `Affûtage : baisse de ${Math.round(baisse * 100)} %, hors de la plage 41 à 60 %, souvent à cause des jours disponibles.`);
  if (m(a, (x) => E(x).length) < 0.7 * m(ref, (x) => E(x).length)) al('A1', 'Affûtage : moins de séances que conseillé.');
  return { erreurs, alertes, resume: { heuresPic: Math.round(pic * 10) / 10, baisseAffutage: Math.round(baisse * 100) } };
}
