// Faisabilité de l'objectif (fiches V1, V3, P3) : un verdict simple et ses raisons, jamais un chrono garanti.
import { pour, DISTANCES } from './regles.js';
import { jour } from './profil.js';
import { bilan } from './adaptation.js';

const vir = (x) => String(Math.round(x * 10) / 10).replace('.', ',');
const RANG = { bon: 0, juste: 1, difficile: 2 };

/** Retourne { verdict: bon | juste | difficile, titre, raisons: [{ niveau, titre, texte, fiche }], estimation }. */
export function faisabilite(e, auj) {
  const p = e.profil, R = pour(p.distance), raisons = [], ajoute = (niveau, titre, texte, fiche) => raisons.push({ niveau, titre, texte, fiche });
  const debut = e.seances.reduce((m, x) => (x.date < m ? x.date : m), p.dateCourse);
  const semaines = Math.round((jour(p.dateCourse) - jour(debut)) / 7), [smin, smax] = R.preparationSemaines;
  ajoute(semaines >= smin ? 'bon' : semaines >= 0.75 * smin ? 'juste' : 'difficile', 'Temps de préparation',
    `${semaines} semaines de plan. Il en faut habituellement ${smin} à ${smax} pour un ${p.distance}.`, 'V1');

  // Volume : moyenne des semaines du plan hors affûtage
  const sem = {}; for (const x of e.seances) if (x.statut !== 'annulee' && x.phase !== 'affutage') { const l = jour(x.date) - ((jour(x.date) + 3) % 7); sem[l] = (sem[l] ?? 0) + (x.statut === 'faite' ? x.minutesFaites ?? x.minutes : x.minutes); }
  const v = Object.values(sem), moy = v.length ? v.reduce((a, b) => a + b, 0) / v.length / 60 : 0, haut = v.length ? Math.max(...v) / 60 : 0, [vmin, vmax] = R.volumeUtile;
  ajoute(haut >= vmin ? 'bon' : haut >= 0.8 * vmin ? 'juste' : 'difficile', 'Volume d\'entraînement',
    `${vir(moy)} h par semaine en moyenne, jusqu'à ${vir(haut)} h. Les triathlètes amateurs qui finissent bien un ${p.distance} font souvent ${vir(vmin)} à ${vir(vmax)} h.`, 'V1');

  // Course à pied la plus longue prévue avant la course
  const D = DISTANCES[p.distance].course / 1000, longue = Math.max(0, ...e.seances.filter((x) => x.sport === 'course' && x.statut !== 'annulee' && x.date < p.dateCourse).map((x) => x.kmReel ?? x.km ?? 0)), mini = p.distance === 'M' ? 10 : 17;
  ajoute(longue >= mini ? 'bon' : longue >= 0.8 * mini ? 'juste' : 'difficile', 'Course à pied la plus longue',
    `${vir(longue)} km prévus avant le jour J, pour ${vir(D)} km en course. Au moins ${mini} km aident à finir sans exploser.`, 'V3');

  // Régularité réelle
  const b = bilan(e, auj);
  if (b.seances >= 4) ajoute(b.part >= 0.85 ? 'bon' : b.part >= 0.65 ? 'juste' : 'difficile', 'Régularité',
    `${Math.round(b.part * 100)} % du temps prévu fait sur les deux dernières semaines.`, 'M7');

  // Santé
  if (p.sante?.symptomes || p.sante?.maladie) ajoute(p.sante.avisMedical ? 'juste' : 'difficile', 'Santé', p.sante.avisMedical ? 'Tu as signalé un souci de santé, avec l\'accord d\'un médecin. Reste attentif aux signaux.' : 'Tu as signalé un souci de santé : demande l\'avis d\'un médecin avant les séances intenses.', 'P4');

  // Temps visé
  const est = e.course?.estimation;
  if (p.objectifMinutes) {
    if (!est) ajoute('juste', 'Temps visé', 'Fais les trois tests du plan pour savoir si ton temps visé est réaliste.', 'P3');
    else { const ec = est.objectif.ecart / 100, f = R.fourchetteDebut; ajoute(ec <= 0 ? 'bon' : ec <= 2 * f ? 'juste' : 'difficile', 'Temps visé', `Tu vises ${est.objectif.vise}, ton niveau actuel donne ${est.centre}. ${est.objectif.avis}`, 'P3'); }
  }
  const verdict = raisons.reduce((m, r) => (RANG[r.niveau] > RANG[m] ? r.niveau : m), 'bon');
  const quoi = p.objectifMinutes ? `ton objectif de ${Math.floor(p.objectifMinutes / 60)} h ${String(p.objectifMinutes % 60).padStart(2, '0')}` : `finir ton ${p.distance}`;
  const titre = { bon: `Objectif atteignable : ${quoi}`, juste: `Objectif possible, avec des points à surveiller`, difficile: `Objectif difficile en l'état` }[verdict];
  return { verdict, titre, raisons: raisons.sort((a, c) => RANG[c.niveau] - RANG[a.niveau]), estimation: est, semaines, moyenne: moy };
}
