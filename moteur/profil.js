// Vérification du profil avant tout plan (fiches P4, N9, V1, P1).
import { pour } from './regles.js';
export const JOURS = ['dim', 'lun', 'mar', 'mer', 'jeu', 'ven', 'sam'];
export const jour = (iso) => { const t = Date.parse(`${iso}T00:00:00Z`); if (Number.isNaN(t)) throw new Error(`Date invalide : ${iso}`); return Math.round(t / 864e5); };
export const iso = (j) => new Date(j * 864e5).toISOString().slice(0, 10);
const nombre = (x, a, b, nom) => { if (!(Number.isFinite(x) && x >= a && x <= b)) throw new Error(`${nom} : valeur attendue entre ${a} et ${b}.`); };

export function examiner(p) {
  if (!['M', '70.3'].includes(p.distance)) throw new Error('Distance attendue : M ou 70.3.');
  nombre(p.age, 18, 99, 'Âge (le référentiel ne couvre que les adultes)');
  nombre(p.poids, 35, 200, 'Poids en kg');
  nombre(p.heuresMax, 3, 30, 'Heures maximales par semaine');
  nombre(p.historique?.heuresSemaine, 1, 30, 'Heures par semaine sur les 6 dernières semaines');
  nombre(p.historique?.courseKmSemaine, 0, 200, 'Kilomètres de course par semaine');
  nombre(p.historique?.plusLongueCourseKm, 0, 100, 'Plus longue course des 30 derniers jours');
  if (typeof p.sante?.symptomes !== 'boolean' || typeof p.sante?.maladie !== 'boolean') throw new Error('Questionnaire de santé obligatoire : symptomes et maladie (true ou false).');
  for (const j of JOURS) nombre(p.disponibilites?.[j], 0, 600, `Minutes disponibles le ${j}`);
  const alertes = [], R = pour(p.distance), s = p.sante;
  let intensite = true;
  if ((s.symptomes || s.maladie) && !s.avisMedical) { intensite = false; alertes.push({ fiche: 'P4', texte: "Symptôme ou maladie déclaré sans avis médical : plan sans intensité. Consulte un médecin avant d'aller plus loin." }); }
  if (s.signesDeficit) { intensite = false; alertes.push({ fiche: 'N9', texte: 'Signes possibles de déficit énergétique : intensité suspendue, consulte un médecin.' }); }
  if (p.sexe === 'H' && p.age >= 60 && !s.avisMedical) alertes.push({ fiche: 'P4', texte: 'Homme de 60 ans ou plus : un avis médical est conseillé avant de commencer.' });
  const dispo = JOURS.reduce((a, j) => a + p.disponibilites[j], 0) / 60, plafond = Math.min(p.heuresMax, dispo);
  if (JOURS.filter((j) => p.disponibilites[j] >= 30).length < 4) throw new Error('Il faut au moins 4 jours avec 30 minutes disponibles pour placer deux séances par sport.');
  if (plafond < 3) throw new Error('Moins de 3 h disponibles par semaine : trop peu pour deux séances utiles par sport.');
  if (plafond < R.volumeUtile[0]) alertes.push({ fiche: 'V1', texte: `Moins de ${String(R.volumeUtile[0]).replace('.', ',')} h disponibles par semaine : viser de finir plutôt qu'un chrono.` });
  return { alertes, intensite, plafond };
}
