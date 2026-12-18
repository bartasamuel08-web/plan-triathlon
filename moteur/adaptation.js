// Adaptation du plan aux événements réels. Fonctions pures : (état, ...) -> { etat, changements, ... }.
// Dates en AAAA-MM-JJ. Statuts d'une séance : prevue | faite | annulee.
// Une séance passée non confirmée est supposée faite ; l'interface demande de la confirmer.
import { pour } from './regles.js';
import { seuils as calculSeuils, vitesseEstimee } from './zones.js';
import { jour, iso, JOURS } from './profil.js';
import { creerPlan, estDure } from './plan.js';
import { planCourse } from './course.js';
import { numeroter, evenement } from './export.js';
import * as S from './seances.js';
import { analyser, nouveauxSeuils } from './analyse.js';

export const MOTEUR = 3; // augmente quand le calcul des plans change
export const ADAPT = { // valeurs d'usage, à faire relire : aucune n'est tirée directement d'une étude
  ecartRPE: 2, baisseSeuil: 0.02, hausseSeuil: 0.015, fenetreSeuilJours: 21, alleger: 0.7, reduire: 0.8, retour: 0.7, humeurBasse: 2, coupureCourte: 4, coupureLongue: 14, joursFacilesApresFievre: 3, joursSansSportDouloureux: 4, horizonEnvoi: 28,
};
const NOMS = { natation: 'natation', velo: 'vélo', course: 'course à pied', force: 'musculation' };
const jourDe = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const copie = (e) => structuredClone(e);
const vitesses = (e) => ({ c: vitesseEstimee('course', e.seuils, e.profil.allureFacile), n: vitesseEstimee('natation', e.seuils) });
const actives = (e) => e.seances.filter((x) => x.statut !== 'annulee');
const avenir = (e, auj) => e.seances.filter((x) => x.statut === 'prevue' && x.date >= auj).sort((a, b) => a.date.localeCompare(b.date));
const semaineDe = (e, date) => Math.floor((jour(date) - jour(e.profil.dateCourse) - 1) / 7); // semaines calées sur la course
const cle = (x) => x.dure || x.longue || x.test;
const dispo = (e, date) => e.profil.disponibilites[JOURS[new Date(`${date}T00:00:00Z`).getUTCDay()]];
const kmFaits = (x) => x.kmReel ?? (x.statut === 'faite' ? (x.km ?? 0) * Math.min(1.3, (x.minutesFaites ?? x.minutes) / x.minutes) : x.km ?? 0);

export function creerEtat(profil) {
  const plan = creerPlan(profil);
  return { version: 1, gen: 1, profil: copie(profil), seuils: plan.seuils, alertes: plan.alertes, course: plan.course, seances: numeroter(plan).map((x) => ({ ...x, statut: 'prevue' })),
    base: { date: iso(jour(profil.dateDebut) - 1), km: profil.historique.plusLongueCourseKm }, humeurs: [], signaux: [], journal: [], pause: null, envoyes: {}, vues: [], moteur: MOTEUR };
}

// ---------- Outils sur une séance ----------
function finaliser(e, se) {
  const v = vitesses(e), R = pour(e.profil.distance);
  se.minutes = Math.round(S.minutes(se)); se.dure = estDure(se, R);
  if (se.sport === 'course') se.km = Math.round(S.metres(se, v.c) / 100) / 10;
  if (se.sport === 'natation') se.km = Math.round(S.metres(se, v.n) / 100) / 10;
  return se;
}
function remplacer(e, x, neuve) {
  for (const k of ['nom', 'but', 'blocs', 'fiches', 'longue', 'test', 'nutrition']) { if (neuve[k] === undefined) delete x[k]; else x[k] = neuve[k]; }
  x.modifiee = true;
  return finaliser(e, x);
}
function enFacile(e, x, min = x.minutes) {
  if (x.sport === 'force') return x;
  const n = x.sport === 'natation' ? S.natation(Math.max(20, min), 'technique', 0, vitesses(e).n) : S.endurance(x.sport, Math.max(15, Math.round(min)), { longue: x.longue && min >= 45 });
  return remplacer(e, x, n);
}
function alleger(e, x, f) {
  if (x.sport === 'force') { x.blocs[0].pas[0].s = Math.max(20 * 60, Math.round(x.blocs[0].pas[0].s * f)); x.modifiee = true; return finaliser(e, x); }
  if (!x.blocs.some((b) => b.pas.some((p) => p.zone >= 2)) || x.test) return enFacile(e, x, x.minutes * f);
  for (const b of x.blocs) {
    if (b.fois > 1) b.fois = Math.max(1, Math.floor(b.fois * f));
    else for (const p of b.pas) if (!p.m) p.s = Math.max(p.zone >= 2 ? 240 : 300, Math.round(p.s * f / 60) * 60);
  }
  x.nom = `${x.nom.replace(/ \(allégé\)$/, '')} (allégé)`; x.modifiee = true; x.allegee = true;
  return finaliser(e, x);
}

// ---------- Règles de sécurité ----------
export function limiteCourse(e, date, sauf) {
  const j = jour(date), l = actives(e).filter((x) => x.sport === 'course' && x.id !== sauf && jour(x.date) < j && jour(x.date) >= j - 30).map(kmFaits);
  if (jour(e.base.date) >= j - 30) l.push(e.base.km);
  return 1.1 * Math.max(2, ...l);
}
function reparer(e, auj) {
  const ch = [], R = pour(e.profil.distance);
  const doux = (x, texte, fiche) => { enFacile(e, x); ch.push({ id: x.id, texte, fiche }); };
  for (const x of avenir(e, auj)) {
    const autres = actives(e).filter((y) => y.id !== x.id && y.dure && (y.date < x.date || (y.date === x.date && y.id < x.id)));
    if (x.dure) {
      if (x.sport === 'course' && autres.some((y) => y.sport === 'course' && jour(x.date) - jour(y.date) < R.ecartCoursesDuresJours)) doux(x, `La course de ${jourDe(x.date)} devient facile : il faut 48 h entre deux courses intenses.`, 'I3');
      else if (autres.filter((y) => semaineDe(e, y.date) === semaineDe(e, x.date)).length >= R.seancesDuresMax) doux(x, `La séance de ${NOMS[x.sport]} de ${jourDe(x.date)} devient facile : trois séances dures par semaine suffisent.`, 'I3');
    }
    if (x.sport === 'course') {
      const max = limiteCourse(e, x.date, x.id);
      if (x.km > max + 0.11) {
        const avant = x.km; let m = Math.floor(x.minutes * max / x.km);
        do { enFacile(e, x, m); m--; } while (x.km > max + 0.05 && m >= 8 && x.minutes > 15);
        if (x.km > max + 0.05) { x.blocs = [{ fois: 1, pas: [{ ...x.blocs[0].pas[0], s: Math.max(300, Math.floor(x.blocs[0].pas[0].s * max / x.km)) }] }]; finaliser(e, x); }
        ch.push({ id: x.id, texte: `La course de ${jourDe(x.date)} passe de ${nb(avant)} à ${nb(x.km)} km, pour ne pas dépasser de plus de 10 % ta plus longue course récente.`, fiche: 'V3' });
      }
    }
  }
  return ch;
}
const nb = (x) => String(x).replace('.', ',');
function fin(e, auj, action, changements, plus = {}) {
  const ch = [...changements, ...reparer(e, auj)];
  e.journal.unshift({ date: auj, action, changements: ch.map((c) => c.texte) }); e.journal.length = Math.min(e.journal.length, 60);
  return { etat: e, changements: ch, ...plus };
}
const trouver = (e, id) => { const x = e.seances.find((q) => q.id === id); if (!x) throw new Error('Séance introuvable.'); return x; };
const suiteDe = (e, x) => (x.sport === 'velo' && x.longue ? e.seances.find((y) => y.enchaine && y.statut === 'prevue' && y.date === x.date) : undefined);

// ---------- Déplacer ----------
/** Verdict pour un jour : bon, possible ou non, avec les raisons en clair. */
export function evaluer(e, id, date, auj, contenu) {
  const x = contenu ?? trouver(e, id), R = pour(e.profil.distance), suite = contenu ? undefined : suiteDe(e, x), j = jour(date), non = [], bof = [];
  const l = actives(e).filter((y) => y.id !== id && y.id !== x.id && y.id !== suite?.id), la = l.filter((y) => y.date === date), avantCourse = jour(e.profil.dateCourse) - j;
  if (date < auj) non.push('Ce jour est passé.');
  if (avantCourse <= 0) non.push("C'est le jour de la course ou après.");
  if (x.sport === 'force' && avantCourse < R.forceArretJours) non.push('Pas de musculation la semaine de la course.');
  if (x.dure && avantCourse <= 2) non.push("Pas d'effort dur dans les deux jours avant la course.");
  if (avantCourse === 1 && x.minutes > 30) non.push('La veille de la course, rien de plus de 30 minutes.');
  if (la.length >= 3 || la.length + (suite ? 1 : 0) >= 3) non.push('Il y a déjà trop de séances ce jour-là.');
  if (x.dure && x.sport === 'course' && l.some((y) => y.sport === 'course' && y.dure && Math.abs(jour(y.date) - j) < R.ecartCoursesDuresJours)) non.push('Trop proche d\'une autre course intense : il faut 48 h.');
  if (x.dure && l.filter((y) => y.dure && semaineDe(e, y.date) === semaineDe(e, date)).length >= R.seancesDuresMax) non.push('Cette semaine a déjà trois séances dures.');
  if (x.sport === 'course' && x.km > limiteCourse(e, date, x.id) + 0.11) non.push('Cette course serait trop longue si tôt.');
  const t = la.reduce((a, y) => a + (y.statut === 'faite' ? 0 : y.minutes), 0) + x.minutes + (suite?.minutes ?? 0), d = dispo(e, date);
  if ((e.absences ?? []).some((q) => date >= q.debut && date <= q.fin)) bof.push('Tu as prévu d\'être absent.');
  if (t > d + 3) bof.push(d ? `Il faudrait ${t} min, tu en as prévu ${d}.` : "Tu n'as pas prévu de temps ce jour-là.");
  if (la.some((y) => y.sport === x.sport)) bof.push(`Il y a déjà une séance de ${NOMS[x.sport]} ce jour-là.`);
  if (x.dure && la.some((y) => y.dure)) bof.push('Deux séances dures le même jour.');
  else if (x.dure && l.some((y) => y.dure && Math.abs(jour(y.date) - j) === 1)) bof.push('À côté d\'une autre séance dure.');
  if (!contenu && semaineDe(e, x.date) !== semaineDe(e, date)) bof.push('Cela charge une autre semaine.');
  return { date, niveau: non.length ? 'non' : bof.length ? 'possible' : 'bon', raisons: non.length ? non : bof };
}
export function joursPossibles(e, id, auj) {
  const x = trouver(e, id), d0 = Math.max(jour(auj), Math.min(jour(x.date) - 3, jour(x.date))), l = [];
  for (let j = Math.max(jour(auj), d0); l.length < 9 && j < jour(e.profil.dateCourse); j++) if (iso(j) !== x.date) l.push(evaluer(e, id, iso(j), auj));
  const note = (v) => v.raisons.length * 10 + (semaineDe(e, v.date) !== semaineDe(e, x.date) ? 5 : 0) + Math.abs(jour(v.date) - jour(x.date));
  const mieux = l.filter((v) => v.niveau !== 'non').sort((a, b) => note(a) - note(b))[0];
  if (mieux) mieux.conseille = true;
  return l;
}
export function deplacer(etat, id, date, auj) {
  const v = evaluer(etat, id, date, auj);
  if (v.niveau === 'non') throw new Error(v.raisons[0]);
  const e = copie(etat), x = trouver(e, id), suite = suiteDe(e, x), ch = [];
  if (x.statut !== 'prevue') throw new Error('Cette séance est déjà terminée.');
  if (x.enchaine) { x.enchaine = false; x.nom = 'Course facile'; ch.push({ id, texte: "Séparée du vélo, la course enchaînée devient une course facile.", fiche: 'V6' }); }
  x.date = date; x.deplacee = true;
  if (suite) { suite.date = date; ch.push({ id: suite.id, texte: 'La course enchaînée suit le vélo.', fiche: 'V6' }); }
  return fin(e, auj, `${x.nom} déplacée à ${jourDe(date)}`, ch);
}

// ---------- Annuler ----------
export function annuler(etat, id, raison, auj) {
  const e = copie(etat), x = trouver(e, id), suite = suiteDe(e, x), ch = [];
  if (x.statut !== 'prevue') throw new Error('Cette séance est déjà terminée.');
  x.statut = 'annulee'; x.raison = raison;
  if (suite) { suite.enchaine = false; suite.nom = 'Course facile'; ch.push({ id: suite.id, texte: 'La course enchaînée devient une simple course facile.', fiche: 'V6' }); }
  if (raison === 'fatigue') ch.push(...signaler(e, auj, 1, 'séance annulée par fatigue'));
  let proposition = null;
  if (cle(x) && raison !== 'fatigue' && raison !== 'douleur') {
    const c = avenir(e, auj).filter((y) => y.sport === x.sport && !cle(y) && !y.enchaine && y.date >= x.date && semaineDe(e, y.date) === semaineDe(e, x.date)).find((y) => evaluer(e, y.id, y.date, auj, { ...x, id: y.id, date: y.date }).niveau === 'bon');
    if (c) proposition = { source: x.id, cible: c.id, texte: `Cette séance compte plus que les autres. La faire ${jourDe(c.date)}, à la place de la séance facile prévue ?` };
  }
  return fin(e, auj, `${x.nom} annulée`, ch, { proposition });
}
export function reprendre(etat, source, cible, auj) {
  const e = copie(etat), x = trouver(e, source), y = trouver(e, cible);
  if (x.statut !== 'annulee' || y.statut !== 'prevue') throw new Error('Cet échange n\'est plus possible.');
  remplacer(e, y, copie(x));
  return fin(e, auj, `${x.nom} reprise ${jourDe(y.date)}`, [{ id: y.id, texte: `${x.nom} prend la place de la séance facile de ${jourDe(y.date)}. Le volume total n'augmente pas.`, fiche: 'M7' }]);
}

// ---------- Ressenti ----------
export function rpeAttendu(x) {
  if (x.test) return 9;
  if (x.sport === 'force') return 6;
  const z3 = S.minutes(x, 3), z2 = S.minutes(x, 2);
  return z3 >= 8 ? 8 : z2 >= 15 || z3 >= 3 ? 6 : x.minutes >= 90 ? 4 : 3;
}
export function valider(etat, id, { rpe, minutes, douleur = false }, auj) {
  const e = copie(etat), x = trouver(e, id), ch = [];
  if (x.date > auj) throw new Error('Cette séance est dans le futur : déplace-la à aujourd\'hui si tu l\'as déjà faite.');
  if (!(rpe >= 1 && rpe <= 10)) throw new Error('Choisis un ressenti.');
  if (!(minutes === undefined || (minutes >= 1 && minutes <= 900))) throw new Error('Durée impossible.');
  x.statut = 'faite'; x.rpe = rpe; delete x.sansRessenti; x.minutesFaites = minutes ?? x.minutesFaites ?? x.minutes; x.charge = x.minutesFaites * rpe;
  if (douleur) ch.push(...menager(e, x.sport, auj));
  const recent = jour(auj) - jour(x.date) <= 2;
  if (recent && x.analyse && cle(x) && !x.test && rpe <= rpeAttendu(x) - 2 && x.analyse.verdict === 'conforme') ch.push({ texte: 'Séance réussie avec de la marge. Si cela se répète, refais un test pour monter tes allures.', fiche: 'Z1' });
  if (recent && (rpe >= rpeAttendu(x) + ADAPT.ecartRPE || (cle(x) && x.minutesFaites < 0.7 * x.minutes))) ch.push(...signaler(e, auj, 1, 'séance plus dure que prévu', `seance-${id}`));
  ch.push(...autoreguler(e, x.sport, auj));
  return fin(e, auj, `${x.nom} faite, effort ${rpe}/10`, ch);
}
/** Humeur du jour, de 1 (très mal) à 5 (très bien). */
export function humeur(etat, note, auj) {
  if (!(note >= 1 && note <= 5)) throw new Error('Choisis une réponse.');
  const e = copie(etat), avant = e.humeurs.filter((h) => h.date < auj && jour(auj) - jour(h.date) <= 28).map((h) => h.note);
  e.humeurs = [...e.humeurs.filter((h) => h.date !== auj), { date: auj, note }];
  e.signaux = e.signaux.filter((s) => s.cle !== `humeur-${auj}`);
  let bas = note <= ADAPT.humeurBasse;
  if (avant.length >= 10) { const m = avant.reduce((a, b) => a + b, 0) / avant.length, sd = Math.sqrt(avant.reduce((a, b) => a + (b - m) ** 2, 0) / avant.length); bas ||= note <= 3 && note < m - 1.5 * Math.max(0.5, sd); }
  return fin(e, auj, `Forme du jour : ${note}/5`, bas ? signaler(e, auj, note === 1 ? 2 : 1, 'forme du jour basse', `humeur-${auj}`) : []);
}
function signaler(e, auj, poids, cause, c = `${cause}-${auj}`) {
  e.signaux = [...e.signaux.filter((s) => s.cle !== c && jour(auj) - jour(s.date) <= 14), { date: auj, poids, cause, cle: c }];
  const ch = [], a = (n) => iso(jour(auj) + n), total = e.signaux.filter((s) => jour(auj) - jour(s.date) <= 2).reduce((q, s) => q + s.poids, 0);
  const joursBas = new Set(e.signaux.filter((s) => jour(auj) - jour(s.date) <= 6).map((s) => s.date)).size;
  const l = avenir(e, auj);
  if (joursBas >= 5) {
    for (const x of l.filter((y) => y.date <= a(6))) { if (x.dure) enFacile(e, x, x.minutes * 0.65); else alleger(e, x, 0.65); }
    e.signaux = [];
    ch.push({ texte: 'Ta fatigue dure : les 7 prochains jours deviennent une semaine de récupération. Si cela ne passe pas en deux semaines, parles-en à un médecin.', fiche: 'M4' });
  } else if (total >= 2) {
    for (const x of l.filter((y) => y.date <= a(2) && !y.repos)) {
      const d = jourDe(x.date);
      if (x.dure) { enFacile(e, x, x.minutes * ADAPT.reduire); ch.push({ id: x.id, texte: `${cap(d)} : la séance dure de ${NOMS[x.sport]} devient facile.`, fiche: 'M1' }); }
      else { alleger(e, x, x.longue ? ADAPT.alleger : ADAPT.reduire); ch.push({ id: x.id, texte: `${cap(d)} : ${NOMS[x.sport]} raccourcie à ${x.minutes} min.`, fiche: 'M1' }); }
      x.repos = true;
    }
  } else {
    const x = l.find((y) => y.date <= a(2) && y.dure && !y.allegee);
    if (x) { if (x.test) enFacile(e, x); else alleger(e, x, ADAPT.alleger); x.allegee = true; ch.push({ id: x.id, texte: `${cap(jourDe(x.date))} : la séance dure de ${NOMS[x.sport]} est allégée (${x.minutes} min).`, fiche: 'M1' }); }
  }
  return ch;
}
const cap = (t) => t[0].toUpperCase() + t.slice(1);
/** Douleur dans un sport : quelques jours sans ce sport, puis reprise facile. */
function menager(e, sport, auj) {
  const n = ADAPT.joursSansSportDouloureux, f = iso(jour(auj) + n), g = iso(jour(auj) + n + 4);
  for (const x of avenir(e, auj).filter((y) => y.sport === sport)) { if (x.date <= f) { x.statut = 'annulee'; x.raison = 'douleur'; } else if (x.date <= g && x.sport !== 'force') enFacile(e, x, x.minutes * ADAPT.alleger); }
  return [{ texte: `Douleur signalée : pas de ${NOMS[sport]} jusqu'à ${jourDe(f)}, puis reprise facile. Si elle persiste ou te fait boiter, consulte un professionnel de santé.`, fiche: 'F4' }];
}

export function douleur(etat, sport, auj) { const e = copie(etat); return fin(e, auj, `Douleur en ${NOMS[sport]}`, menager(e, sport, auj)); }

// ---------- Absences, maladie, coupures ----------
/** Absences annoncées. Les anciens enregistrements ne les gardaient pas : on les déduit des séances retirées. */
function absencesDe(e) {
  if (e.absences) return e.absences;
  const d = e.seances.filter((x) => x.statut === 'annulee' && x.raison === 'absence').map((x) => x.date).sort();
  return d.length ? [{ debut: d[0], fin: d.at(-1) }] : [];
}
export function absence(etat, { debut, fin: f, raison }, auj) {
  if (!(jour(f) >= jour(debut))) throw new Error('La date de fin doit suivre la date de début.');
  if (f >= etat.profil.dateCourse) throw new Error('Cette absence couvre la course : change plutôt la date de ta course.');
  if (debut < auj && raison === 'indisponible') throw new Error('Pour une absence passée, indique simplement les séances non faites.');
  const e = copie(etat), ch = [], dans = e.seances.filter((x) => x.statut === 'prevue' && x.date >= debut && x.date <= f);
  if (raison === 'indisponible') e.absences = [...absencesDe(e).filter((x) => !(x.debut === debut && x.fin === f)), { debut, fin: f }];
  if (raison === 'leger') {
    for (const x of dans) { if (x.sport === 'force') x.statut = 'annulee'; else enFacile(e, x, x.minutes * 0.6); }
    ch.push({ texte: 'Petit rhume : seulement du facile et du court. Arrête tout en cas de fièvre, de courbatures générales ou de gêne dans la poitrine.', fiche: 'M6' });
    return fin(e, auj, 'Petit rhume', ch);
  }
  if (raison === 'fievre') {
    const r = iso(jour(f) + 1), z = iso(jour(f) + 1 + ADAPT.joursFacilesApresFievre);
    for (const x of e.seances.filter((y) => y.statut === 'prevue' && y.date >= debut && y.date <= r)) { x.statut = 'annulee'; x.raison = 'malade'; }
    for (const x of e.seances.filter((y) => y.statut === 'prevue' && y.date > r && y.date <= z)) { if (x.sport === 'force') { x.statut = 'annulee'; x.raison = 'malade'; } else enFacile(e, x, x.minutes * ADAPT.alleger); }
    ch.push({ texte: `Repos complet jusqu'à ${jourDe(r)}, puis trois jours faciles. Attends 24 h sans fièvre avant de reprendre.`, fiche: 'M6' });
  } else {
    let dep = 0, sup = 0;
    for (const x of dans.sort((a, b) => !!cle(b) - !!cle(a))) {
      if (x.statut !== 'prevue' || x.date < debut || x.date > f) continue;
      const suite = suiteDe(e, x), c = [];
      for (let j = jour(x.date) - 6; j <= jour(x.date) + 6; j++) { const d = iso(j); if (d >= auj && (d < debut || d > f) && semaineDe(e, d) === semaineDe(e, x.date)) { const v = evaluer(e, x.id, d, auj); if (v.niveau === 'bon') c.push(d); } }
      if (c.length) { c.sort((a, b) => Math.abs(jour(a) - jour(x.date)) - Math.abs(jour(b) - jour(x.date))); x.date = c[0]; x.deplacee = true; if (suite) suite.date = c[0]; dep++; if (suite) dep++; }
      else { x.statut = 'annulee'; x.raison = 'absence'; sup++; }
    }
    for (const x of e.seances) if (x.enchaine && x.statut === 'prevue' && !e.seances.some((y) => y.sport === 'velo' && y.longue && y.date === x.date && y.statut !== 'annulee')) { x.enchaine = false; x.nom = 'Course facile'; }
    ch.push({ texte: dans.length ? `${dep} séance(s) déplacée(s), ${sup} retirée(s). Rien n'est à rattraper.` : 'Aucune séance n\'était prévue sur cette période.', fiche: 'M7' });
  }
  return apresCoupure(e, debut, f, auj, ch, raison === 'fievre' ? 'Maladie' : 'Absence');
}
function apresCoupure(e, debut, f, auj, ch, action) {
  const avant = Math.max(jour(e.base.date), ...actives(e).filter((x) => x.date < debut).map((x) => jour(x.date))), suiv = Math.min(jour(e.profil.dateCourse), ...actives(e).filter((x) => x.date > f).map((x) => jour(x.date)));
  const n = Math.max(0, Math.min(suiv, jour(f) + 1) - Math.max(avant + 1, jour(debut) - 3));
  if (n > ADAPT.coupureLongue) {
    const r = regenerer(e, {}, iso(Math.max(jour(auj), jour(f) + 1)), 0.65);
    if (r) return fin(r, auj, action, [...ch, { texte: `${n} jours sans entraînement : le reste du plan est recalculé, avec un départ plus bas.`, fiche: 'M7' }]);
  }
  if (n >= ADAPT.coupureCourte) {
    const l = e.seances.filter((x) => x.statut === 'prevue' && x.date > f && x.date >= auj && jour(x.date) <= jour(f) + 7);
    for (const x of l) if (!x.modifiee || x.deplacee) alleger(e, x, ADAPT.retour);
    ch.push({ texte: `${n} jours de coupure : la première semaine de reprise est réduite d'environ 30 %.`, fiche: 'M7' });
  }
  return fin(e, auj, action, ch);
}
/** L'utilisateur confirme n'avoir rien fait depuis une date. */
export function rienFait(etat, depuis, auj) {
  const e = copie(etat), f = iso(jour(auj) - 1);
  for (const x of e.seances) if (x.statut === 'prevue' && x.date >= depuis && x.date < auj) { x.statut = 'annulee'; x.raison = 'non faite'; }
  return apresCoupure(e, depuis, f, auj, [], 'Séances non faites');
}
export function marquerNonFaite(etat, id, auj) {
  const e = copie(etat), x = trouver(e, id); x.statut = 'annulee'; x.raison = 'non faite';
  return fin(e, auj, `${x.nom} non faite`, []);
}
/** Signes graves : tout s'arrête jusqu'à un avis médical. */
export function suspendre(etat, auj) { const e = copie(etat); e.pause = { depuis: auj }; return fin(e, auj, 'Plan suspendu', [{ texte: 'Plan suspendu. Douleur dans la poitrine, malaise, palpitations ou essoufflement anormal : arrête tout effort et consulte. Si les signes sont présents maintenant, appelle les urgences (15 ou 112).', fiche: 'M6' }]); }
export function lever(etat, auj) {
  const e = copie(etat), d = e.pause?.depuis ?? auj; e.pause = null;
  if (d >= auj) return fin(e, auj, 'Reprise du plan', []);
  for (const x of e.seances) if (x.statut === 'prevue' && x.date >= d && x.date < auj) { x.statut = 'annulee'; x.raison = 'malade'; }
  return apresCoupure(e, d, iso(jour(auj) - 1), auj, [{ texte: 'Reprise du plan après avis médical.', fiche: 'M6' }], 'Reprise du plan');
}

// ---------- Changement de situation ----------
function historiqueReel(e, date, facteur = 1) {
  const j = jour(date), h = e.profil.historique, d0 = jour(e.base.date), par = [], km = [];
  for (let k = 1; k <= 6; k++) {
    const a = j - 7 * k, b = a + 7;
    if (a < d0) { if (k === 1 || b <= d0) { par.push(h.heuresSemaine); km.push(h.courseKmSemaine); } continue; }
    const l = actives(e).filter((x) => jour(x.date) >= a && jour(x.date) < b);
    par.push(l.reduce((q, x) => q + (x.minutesFaites ?? x.minutes), 0) / 60); km.push(l.filter((x) => x.sport === 'course').reduce((q, x) => q + kmFaits(x), 0));
  }
  const med = (l) => { const t = [...l].sort((x, y) => x - y); return (t[Math.floor((t.length - 1) / 2)] + t[Math.ceil((t.length - 1) / 2)]) / 2; };
  return { heuresSemaine: Math.min(30, Math.max(1, med(par) * facteur)), courseKmSemaine: Math.min(200, med(km) * facteur), plusLongueCourseKm: Math.min(100, limiteCourse(e, date) / 1.1),
    semainesForce: (h.semainesForce ?? 0) + Math.max(0, Math.floor((j - d0) / 7)) };
}
/** Recalcule tout depuis une date. Renvoie null si la course est trop proche. Le passé est conservé. */
function regenerer(e, modif, date, facteur) {
  const { historique, ...reste } = modif, p = { ...e.profil, ...reste, dateDebut: date };
  p.historique = jour(date) - jour(e.base.date) <= 1 ? { ...e.profil.historique, ...historique } : historiqueReel(e, date, facteur);
  let plan;
  try { plan = creerPlan(p); } catch (x) { if (/trop proche/.test(x.message)) return null; throw x; }
  const d = plan.semaines[0].debut, r = copie(e);
  r.gen++; r.seuils = plan.seuils; r.alertes = plan.alertes; r.course = plan.course;
  r.moteur = MOTEUR;
  r.profil = { ...e.profil, ...reste }; // l'historique de départ reste celui du premier jour
  r.seances = [...r.seances.filter((x) => x.date < d || x.statut !== 'prevue'), ...numeroter(plan, r.gen).map((x) => ({ ...x, statut: 'prevue' }))];
  return r;
}
/** Nouvelles disponibilités, date, distance, objectif ou santé. */
export function changerSituation(etat, modif, auj) {
  let r = regenerer(copie(etat), modif, auj);
  const prevues = absencesDe(etat).filter((x) => x.fin >= auj && x.fin < (r ?? etat).profil.dateCourse);
  if (r) { r.absences = []; for (const x of prevues) { const j = r.journal; r = absence(r, { debut: x.debut < auj ? auj : x.debut, fin: x.fin, raison: 'indisponible' }, auj).etat; r.journal = j; } }
  if (r) {
    const ch = [{ texte: 'Plan recalculé à partir d\'aujourd\'hui, selon ce que tu as vraiment fait.' + (prevues.length ? ' Tes absences prévues sont gardées.' : ''), fiche: 'V1' }];
    for (const x of avenir(r, auj).filter((y) => y.date < (r.seances.filter((z) => z.id.startsWith(`g${r.gen}-`)).map((z) => z.date).sort()[0] ?? auj))) if (x.minutes > dispo(r, x.date) + 3) { x.statut = 'annulee'; x.raison = 'absence'; }
    return fin(r, auj, 'Situation modifiée', ch);
  }
  if (modif.dateCourse && modif.dateCourse !== etat.profil.dateCourse || modif.distance && modif.distance !== etat.profil.distance) throw new Error('La course est trop proche pour recalculer un plan sûr. Choisis une date plus lointaine.');
  // Course proche : garder la structure et réajuster séance par séance
  const e = copie(etat); e.profil = { ...e.profil, ...modif, historique: e.profil.historique }; e.course = planCourse(e.profil, e.seuils);
  const malade = (e.profil.sante.symptomes || e.profil.sante.maladie) && !e.profil.sante.avisMedical || e.profil.sante.signesDeficit;
  let dep = 0, red = 0;
  for (const x of avenir(e, auj)) {
    if (malade && x.sport !== 'force') enFacile(e, x);
    const t = actives(e).filter((y) => y.date === x.date).reduce((a, y) => a + y.minutes, 0), d = dispo(e, x.date);
    if (t <= d + 3) continue;
    const v = [];
    for (let j = jour(x.date) - 6; j <= jour(x.date) + 6; j++) if (iso(j) >= auj && semaineDe(e, iso(j)) === semaineDe(e, x.date) && evaluer(e, x.id, iso(j), auj).niveau === 'bon') v.push(iso(j));
    if (v.length) { const s = suiteDe(e, x); x.date = v[0]; if (s) s.date = v[0]; dep++; } else { const place = d - (t - x.minutes); if (place >= 20 && x.sport !== 'force') { enFacile(e, x, place); red++; } else { x.statut = 'annulee'; x.raison = 'absence'; red++; } }
  }
  return fin(e, auj, 'Situation modifiée', [{ texte: `La course est proche : le plan garde sa structure. ${dep} séance(s) déplacée(s), ${red} réduite(s) ou retirée(s).`, fiche: 'A1' }]);
}
/** Résultats d'un test : les allures de toutes les séances à venir changent. */
export function enregistrerTests(etat, tests, auj) {
  const e = copie(etat); e.profil.tests = { ...e.profil.tests, ...tests };
  if (e.profil.tests.direct) for (const k of Object.keys(tests)) if (k !== 'direct') delete e.profil.tests.direct[k]; if (tests.velo) e.profil.sansCapteur = false;
  e.seuils = calculSeuils(e.profil.tests); e.course = planCourse(e.profil, e.seuils);
  e.alertes = e.alertes.filter((a) => !(a.fiche === 'Z1'));
  for (const x of avenir(e, auj)) finaliser(e, x);
  return fin(e, auj, 'Test enregistré', [{ texte: 'Tes allures sont à jour dans toutes les séances à venir.', fiche: 'Z1' }]);
}

// ---------- Conseils et envoi ----------
export const aConfirmer = (e, auj) => e.seances.filter((x) => x.statut === 'prevue' && x.date < auj).sort((a, b) => a.date.localeCompare(b.date));
export function conseils(e, auj) {
  const l = [], d = e.seances.filter((x) => x.statut === 'faite' && (x.dure || x.allegee) && !x.test && jour(auj) - jour(x.date) <= 28).sort((a, b) => b.date.localeCompare(a.date));
  for (const sport of ['velo', 'course', 'natation']) {
    const t = d.filter((x) => x.sport === sport).slice(0, 3); if (t.length < 3) continue;
    if (verdictCle(t[0]) !== 0 && t.every((x) => verdictCle(x) === verdictCle(t[0])) && e.seuils[sport]) l.push({ sport, texte: `Tes allures de ${NOMS[sport]} ont été ajustées, mais l'écart continue : un nouveau test donnera des cibles plus justes.` });
  }
  if ((e.moteur ?? 1) < MOTEUR) l.unshift({ cle: 'moteur', action: 'recalculer', bouton: 'Recalculer mon plan', texte: (e.moteur ?? 1) >= 2 ? 'Le calcul de la course longue a été corrigé : elle progresse maintenant jusqu\'à environ 19 km pour un 70.3 (12 km pour un M), placée un jour où elle tient en entier. Recalcule ton plan pour en profiter. Tes absences sont gardées.' : 'Le calcul du plan a été amélioré : volume plus proche de tes heures, course longue plus longue, une course intense par semaine. Tes absences sont gardées, mais les séances que tu as déplacées reprendront leur jour conseillé.' });
  const b = bilan(e, auj);
  if (b.seances >= 5 && b.part < 0.7) l.push({ cle: 'charge', action: 'recalculer', bouton: 'Recalculer sur mon rythme réel', texte: `Sur deux semaines, tu as fait ${Math.round(b.part * 100)} % du temps prévu. Le plan peut repartir de ton rythme réel.` });
  else if (b.confirmees >= 8 && b.part >= 0.95 && b.aise && !e.signaux.some((s) => jour(auj) - jour(s.date) <= 14)) l.push({ cle: 'charge', action: 'volume', bouton: 'Voir les variantes', texte: 'Tu encaisses bien la charge depuis deux semaines. Tu peux ajouter un peu de temps si tu en as envie.' });
  return l.filter((c) => !c.cle || !e.masques?.[c.cle] || jour(auj) - jour(e.masques[c.cle]) >= 10);
}
/** Temps fait et temps prévu sur les 14 derniers jours, hors absences et maladie. */
export function bilan(e, auj) {
  const l = e.seances.filter((x) => jour(x.date) < jour(auj) && jour(x.date) >= jour(auj) - 14 && !(x.statut === 'annulee' && ['absence', 'malade', 'douleur'].includes(x.raison)));
  const faites = l.filter((x) => x.statut === 'faite'), prevu = l.filter((x) => !x.libre).reduce((a, x) => a + (x.minutesPrevues ?? x.minutes), 0), fait = faites.reduce((a, x) => a + (x.minutesFaites ?? x.minutes), 0);
  const notees = faites.filter((x) => x.rpe);
  return { seances: l.filter((x) => x.statut !== 'prevue').length, confirmees: faites.length, part: prevu ? fait / prevu : 1, aise: notees.length >= 4 && notees.every((x) => x.rpe <= rpeAttendu(x) + 1), prevu, fait };
}
export function masquer(etat, c, auj) { const e = copie(etat); e.masques = { ...e.masques, [c]: auj }; return e; }
const cleEnvoi = (e, x) => `coach-${x.id}-${e.base.date}`;
const empreinte = (v) => JSON.stringify(v);
/** Différence entre le plan actuel et ce qui a déjà été envoyé. */
export function aEnvoyer(e, auj) {
  const max = iso(jour(auj) + ADAPT.horizonEnvoi), l = e.pause ? [] : avenir(e, auj).filter((x) => x.date <= max), ev = l.map((x) => evenement(x, e.seuils, cleEnvoi(e, x))), voulus = new Set(ev.map((v) => v.external_id));
  return { evenements: ev.filter((v) => e.envoyes[v.external_id]?.contenu !== empreinte(v)),
    supprimer: Object.entries(e.envoyes).filter(([k, v]) => !voulus.has(k) && v.date >= auj).map(([k, v]) => ({ cle: k, id: v.id })) };
}
export function noterEnvoi(etat, envoi, ids) {
  const e = copie(etat);
  for (const v of envoi.evenements) e.envoyes[v.external_id] = { id: ids[v.external_id] ?? null, date: v.start_date_local.slice(0, 10), contenu: empreinte(v) };
  for (const s of envoi.supprimer) delete e.envoyes[s.cle];
  return e;
}
/** Séance dure ou longue réussie (+1), trop dure (-1) ou neutre (0), d'après le ressenti et l'analyse. */
function verdictCle(x) {
  if (!x.rpe && !x.analyse) return 0;
  const att = rpeAttendu(x), an = x.analyse;
  if (an?.verdict === 'manque' || x.rpe >= att + ADAPT.ecartRPE) return -1;
  if (x.rpe && x.rpe <= att - ADAPT.ecartRPE && (!an || an.verdict === 'conforme')) return 1;
  return 0;
}
/** Deux séances dures de suite dans le même sport, trop dures ou trop faciles : les cibles suivantes bougent un peu (fiches Z1, M3). */
function autoreguler(e, sport, auj) {
  const s = e.seuils[sport]; if (!s || sport === 'force') return [];
  const depuis = e.regulation?.[sport] ?? '0000-00-00', l = e.seances.filter((x) => x.sport === sport && x.statut === 'faite' && cle(x) && !x.test && !x.libre && x.date > depuis && jour(auj) - jour(x.date) <= ADAPT.fenetreSeuilJours && (x.rpe || x.analyse)).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 2);
  if (l.length < 2) return [];
  const v = l.map(verdictCle); if (v[0] !== v[1] || !v[0]) return [];
  const f = v[0] < 0 ? 1 - ADAPT.baisseSeuil : 1 + ADAPT.hausseSeuil, avant = s;
  poserSeuil(e, sport, s * f); e.regulation = { ...e.regulation, [sport]: auj };
  for (const y of avenir(e, auj)) finaliser(e, y);
  return [{ texte: v[0] < 0 ? `Tes deux dernières séances dures de ${NOMS[sport]} étaient trop difficiles : tes cibles baissent un peu, de ${ecrit(sport, avant)} à ${ecrit(sport, e.seuils[sport])} au seuil.` : `Tes deux dernières séances dures de ${NOMS[sport]} étaient faciles : tes cibles montent un peu, de ${ecrit(sport, avant)} à ${ecrit(sport, e.seuils[sport])} au seuil.`, fiche: 'Z1', regulation: v[0] }];
}
/** Ajuste un seuil sans toucher à l'historique des tests. */
function poserSeuil(e, sport, v) { e.profil.tests = { ...e.profil.tests, direct: { ...e.profil.tests?.direct, [sport]: v } }; e.seuils = calculSeuils(e.profil.tests); if (sport === 'velo') e.profil.sansCapteur = false; e.course = planCourse(e.profil, e.seuils); }
const ecrit = (sport, v) => (sport === 'velo' ? `${Math.round(v)} watts` : (() => { const m = sport === 'course' ? 1000 : 100, t = Math.round(m / v); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')} par ${m === 1000 ? 'km' : '100 m'}`; })());
export function reprendreSeuils(etat, direct, auj) {
  const e = copie(etat), ch = [];
  for (const [k, v] of Object.entries(direct)) if (v) { poserSeuil(e, k, v); e.alertes = e.alertes.filter((a) => !(a.fiche === 'Z1' && a.texte.includes(NOMS[k]))); ch.push({ texte: `Seuil de ${NOMS[k]} : ${ecrit(k, e.seuils[k])}.`, fiche: 'Z1' }); }
  for (const x of avenir(e, auj)) finaliser(e, x);
  return fin(e, auj, 'Repères repris', ch);
}

/**
 * Intègre des activités réelles : les rapproche du plan, les analyse et adapte la suite.
 * Une activité déjà vue est ignorée. Une activité sans séance correspondante est ajoutée comme activité libre.
 */
export function importer(etat, activites, auj) {
  const e = copie(etat), ch = [], bilans = [], vues = new Set(e.vues ?? []), parEvenement = Object.fromEntries(Object.entries(e.envoyes).map(([k, v]) => [v.id, k]));
  const l = activites.filter((a) => a.minutes >= 5 && a.date <= auj && a.date > e.base.date && !(a.id && vues.has(a.id))).sort((a, b) => a.date.localeCompare(b.date) || b.minutes - a.minutes), prises = new Set();
  for (const a of l) {
    const libre = (y) => !prises.has(y.id) && y.sport === a.sport && !y.analyse && !y.libre, pres = (p, q) => Math.abs(p.minutes - a.minutes) - Math.abs(q.minutes - a.minutes);
    const k = a.evenement && parEvenement[a.evenement];
    let x = (k && e.seances.find((y) => cleEnvoi(e, y) === k && libre(y))) || e.seances.filter((y) => libre(y) && y.statut !== 'annulee' && y.date === a.date).sort(pres)[0]
      || e.seances.filter((y) => libre(y) && y.statut === 'prevue' && Math.abs(jour(y.date) - jour(a.date)) === 1 && a.minutes >= 0.5 * y.minutes && a.minutes <= 1.6 * y.minutes && !(y.date === auj || l.some((b) => b !== a && b.sport === a.sport && b.date === y.date))).sort(pres)[0];
    if (a.id) vues.add(a.id);
    // Même sortie reçue par deux chemins (fichier et synchronisation)
    if (e.seances.some((y) => y.analyse && y.sport === a.sport && y.date === a.date && Math.abs(y.minutesFaites - a.minutes) <= Math.max(2, 0.05 * a.minutes) && (!a.km || !y.analyse.km || Math.abs(a.km - y.analyse.km) <= 0.05 * a.km))) continue;
    const an = analyser(a, x, e.seuils), recent = jour(auj) - jour(a.date) <= 2;
    if (x) {
      const suite = x.statut === 'prevue' && x.date !== a.date ? suiteDe(e, x) : undefined;
      prises.add(x.id); x.date = a.date; x.statut = 'faite'; delete x.raison; x.minutesFaites = a.minutes; x.analyse = an;
      if (suite) { suite.enchaine = false; suite.nom = 'Course facile'; }
      if (a.rpe) x.rpe = a.rpe; else if (!x.rpe) x.sansRessenti = true;
      if (an.dur !== undefined && !x.test) x.dure = an.dur; // la suite tient compte de ce qui a vraiment été fait
      if (recent && an.verdict === 'trop_vite' && !(x.rpe <= 3)) ch.push(...signaler(e, auj, 1, 'séance facile faite trop vite', `seance-${x.id}`));
      else if (recent && (an.verdict === 'manque' || (an.verdict === 'court' && cle(x)))) ch.push(...signaler(e, auj, 1, 'séance clé non tenue', `seance-${x.id}`));
      else if (recent && x.rpe >= rpeAttendu(x) + ADAPT.ecartRPE) ch.push(...signaler(e, auj, 1, 'séance plus dure que prévu', `seance-${x.id}`));
    } else {
      const voisine = e.seances.filter((y) => !y.libre).sort((p, q) => Math.abs(jour(p.date) - jour(a.date)) - Math.abs(jour(q.date) - jour(a.date)))[0];
      x = { id: `act-${a.id ?? `${a.date}-${a.sport}-${e.seances.length}`}`, sport: a.sport, nom: 'Activité hors plan', but: 'Comptée dans ta charge', blocs: [{ fois: 1, pas: [{ s: a.minutes * 60, zone: 1, texte: 'Activité réalisée' }] }], fiches: ['M3'],
        date: a.date, minutes: a.minutes, minutesFaites: a.minutes, dure: !!an.dur, statut: 'faite', libre: true, phase: voisine?.phase, analyse: an, rpe: a.rpe, ...(a.rpe ? {} : { sansRessenti: true }) };
      if (a.km) x.km = a.km;
      e.seances.push(x);
      if (recent && a.minutes >= 30) {
        const y = avenir(e, auj).find((q) => q.date > a.date && semaineDe(e, q.date) === semaineDe(e, a.date) && !cle(q) && !q.enchaine && q.sport !== 'force' && q.minutes >= 35);
        if (y) { const m = y.minutes; y.minutesPrevues ??= m; enFacile(e, y, Math.max(20, 0.6 * m, m - a.minutes / 2)); ch.push({ id: y.id, texte: `Sortie en plus de ${a.minutes} min : la séance de ${NOMS[y.sport]} de ${jourDe(y.date)} passe de ${m} à ${y.minutes} min.`, fiche: 'M3' }); }
      }
    }
    if (a.km && a.sport === 'course') x.kmReel = a.km;
    const n = nouveauxSeuils(a, x.libre ? undefined : x, an, e.seuils);
    try {
      if (n.tests) { const t = { ...e.profil.tests, ...n.tests, direct: { ...e.profil.tests?.direct } }; delete t.direct[a.sport]; const s = calculSeuils(t); e.profil.tests = t; if (a.sport === 'velo') e.profil.sansCapteur = false; e.seuils = s; e.course = planCourse(e.profil, s); e.alertes = e.alertes.filter((q) => !(q.fiche === 'Z1' && q.texte.includes(NOMS[a.sport]))); ch.push({ texte: `Test de ${NOMS[a.sport]} lu automatiquement : ton seuil est à ${ecrit(a.sport, s[a.sport])}. Tes allures sont à jour.`, fiche: 'Z1' }); an.testLu = true; }
      else if (n.seuil) { const avant = e.seuils[a.sport]; poserSeuil(e, a.sport, n.seuil); ch.push({ texte: `Tu progresses en ${NOMS[a.sport]} : ton seuil passe de ${ecrit(a.sport, avant)} à ${ecrit(a.sport, n.seuil)}.`, fiche: 'Z1' }); }
    } catch { /* test incohérent : la saisie à la main reste possible */ }
    if (!n.tests && !n.seuil && x.rpe && !x.libre) ch.push(...autoreguler(e, a.sport, auj));
    if (n.tests || n.seuil) for (const y of avenir(e, auj)) finaliser(e, y);
    bilans.push({ id: x.id, sport: x.sport, date: a.date, libre: !!x.libre, phrases: an.phrases, verdict: an.verdict });
  }
  e.vues = [...vues].slice(-400);
  return bilans.length ? { ...fin(e, auj, `${bilans.length} activité${bilans.length > 1 ? 's' : ''} analysée${bilans.length > 1 ? 's' : ''}`, ch), n: bilans.length, bilans } : { etat: e, changements: [], n: 0, bilans };
}

// ---------- Calendrier distant ----------
/** Ce que l'utilisateur a changé directement sur la plateforme. distants : [{ cle, id, date }]. */
export function comparerCalendrier(e, distants, auj) {
  const d = new Map(distants.map((x) => [x.cle, x])), deplacees = [], supprimees = [];
  for (const [k, v] of Object.entries(e.envoyes)) {
    const x = e.seances.find((y) => cleEnvoi(e, y) === k);
    if (v.date < auj || !x || x.statut !== 'prevue') continue;
    const q = d.get(k);
    if (!q) supprimees.push(x.id); else if (q.date !== v.date && x.date === v.date) deplacees.push({ id: x.id, date: q.date });
  }
  return { deplacees, supprimees };
}
/** Oublie un envoi pour que la séance soit envoyée de nouveau. */
export function renvoyer(etat, ids) { const e = copie(etat); for (const x of e.seances) if (ids.includes(x.id)) delete e.envoyes[cleEnvoi(e, x)]; return e; }

// ---------- Plus ou moins d'heures ----------
function allonger(e, x, min) {
  if (x.test || x.sport === 'force' || x.sport === 'course') return 0;
  const avant = x.minutes;
  for (const b of [...x.blocs].sort((p, q) => q.fois * q.pas[0].s - p.fois * p.pas[0].s)) { const p = b.pas[0]; if (p.zone !== 1 || !/Endurance|endurance/.test(p.texte)) continue; if (p.m) b.fois += Math.max(1, Math.round(min * 60 / b.pas.reduce((a, q) => a + q.s, 0))); else p.s += min * 60; break; }
  x.modifiee = true; finaliser(e, x); return x.minutes - avant;
}
const lundiDe = (d) => iso(jour(d) - ((jour(d) + 3) % 7));
const total = (l) => l.reduce((a, x) => a + (x.minutesFaites ?? x.minutes), 0);
/** Variantes d'une seule semaine (du lundi au dimanche). */
export function variantesSemaine(etat, lundi, auj) {
  const f = iso(jour(lundi) + 6), dans = (e) => actives(e).filter((x) => x.date >= lundi && x.date <= f), ajust = (e) => avenir(e, auj).filter((x) => x.date >= lundi && x.date <= f);
  const base = total(dans(etat)), out = [], R = pour(etat.profil.distance), l0 = ajust(etat);
  if (!l0.length) return { base, variantes: [], note: 'Il ne reste aucune séance à ajuster cette semaine.' };
  const faire = (cleV, nom, texte, f2) => { const e = copie(etat); f2(e, ajust(e)); reparer(e, auj); const t = total(dans(e)); if (Math.abs(t - base) >= 10) out.push({ cle: cleV, nom, texte, minutes: t, ecart: t - base, seances: dans(e).length }); return e; };
  const essentiel = (e, l) => { const g = l.filter(cle); if (!g.length) g.push(...l.slice(0, 2)); for (const x of l) if (!g.includes(x) && !(x.enchaine && g.some((y) => y.sport === 'velo' && y.longue && y.date === x.date))) { x.statut = 'annulee'; x.raison = 'temps'; } };
  const moins = (e, l) => { for (const x of l) if (!x.dure && !x.test && x.sport !== 'force') alleger(e, x, x.longue ? 0.85 : 0.7); else if (x.sport === 'force') { x.statut = 'annulee'; x.raison = 'temps'; } };
  const plus = (part) => (e, l) => {
    let reste = Math.round(base * part / 5) * 5;
    for (let tour = 0; tour < 4 && reste >= 10; tour++) for (const x of l.filter((y) => !y.enchaine && ['velo', 'natation'].includes(y.sport))) { if (reste < 10) break; const max = x.sport === 'natation' ? 75 : x.longue ? R.longueVeloMax : 110; if (x.minutes + 10 <= max) reste -= allonger(e, x, 10); }
    if (reste >= 30) {
      const n = { id: `plus-${e.gen}-${lundi}-${e.seances.length}`, date: lundi, statut: 'prevue', phase: l[0].phase, ajoutee: true, ...S.endurance('velo', Math.min(90, reste)) }; finaliser(e, n);
      const j = Array.from({ length: 7 }, (_, i) => iso(jour(lundi) + i)).filter((d) => d >= auj).map((d) => evaluer(e, n.id, d, auj, { ...n, date: d })).filter((v) => v.niveau !== 'non').sort((p, q) => p.raisons.length - q.raisons.length || actives(e).filter((y) => y.date === p.date).length - actives(e).filter((y) => y.date === q.date).length)[0];
      if (j) e.seances.push({ ...n, date: j.date });
    }
  };
  const etats = { essentiel: faire('essentiel', 'Juste l\'essentiel', 'Les séances qui comptent le plus. Le reste est retiré.', essentiel), moins: faire('moins', 'Un peu moins', 'Séances dures gardées, séances faciles raccourcies.', moins) };
  let note = '';
  const fatigue = etat.signaux.some((s) => jour(auj) - jour(s.date) <= 4);
  if (l0.some((x) => x.allegeeSemaine)) note = 'C\'est une semaine allégée : ajouter du temps maintenant freinerait ta récupération.';
  else if (l0.some((x) => x.phase === 'affutage')) note = 'La course approche : le repos te fera plus de bien que des heures en plus.';
  else if (fatigue) note = 'Tu as signalé de la fatigue il y a peu : attends quelques jours avant d\'en ajouter.';
  else { etats.plus = faire('plus', 'Un peu plus', 'Vélo et natation faciles allongés. La course ne change pas, par prudence.', plus(0.12)); etats.beaucoup = faire('beaucoup', 'Nettement plus', 'Surtout du vélo facile en plus. À ne pas répéter chaque semaine.', plus(0.25)); }
  return { base, variantes: out.sort((a, b) => a.minutes - b.minutes), note, etats };
}
export function choisirSemaine(etat, lundi, c, auj) {
  const v = variantesSemaine(etat, lundi, auj), w = v.variantes.find((x) => x.cle === c);
  if (!w) throw new Error('Cette variante n\'est plus possible.');
  const h = (m) => `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
  return fin(copie(v.etats[c]), auj, `Semaine du ${jourDe(lundi)} : ${w.nom.toLowerCase()}`, [{ texte: `Ta semaine passe de ${h(v.base)} à ${h(w.minutes)}.`, fiche: 'V4' }]);
}
/** Temps par jour nécessaire pour atteindre h heures : allonge d'abord le week-end. */
export function adapterDispo(d, h) {
  const o = { ...d }, somme = () => JOURS.reduce((a, j) => a + o[j], 0), max = { sam: 270, dim: 270 };
  for (let k = 0; somme() < h * 67 && k < 300; k++) { const l = JOURS.filter((j) => o[j] > 0 && o[j] + 15 <= (max[j] ?? 120)).sort((a, b) => o[a] / (max[a] ?? 120) - o[b] / (max[b] ?? 120)); if (!l.length) break; o[l[0]] += 15; }
  return o;
}
/** Variantes de tout le plan, en heures maximales par semaine. libre : nombre d'heures demandé. */
export function variantesPlan(etat, auj, libre) {
  const H = etat.profil.heuresMax, R = pour(etat.profil.distance), arr = (x) => Math.round(x * 2) / 2, out = [];
  const l = libre ? [arr(libre)] : [...new Set([0.7, 0.85, 1.2, 1.4].map((k) => Math.max(3, arr(H * k))))].filter((h) => h !== H && h <= 20);
  const resume = (e) => {
    const S2 = {}; for (const x of actives(e)) if (x.date >= lundiDe(auj) && x.date < e.profil.dateCourse) (S2[lundiDe(x.date)] ??= []).push(x);
    const w = Object.entries(S2).filter(([d]) => d > auj).map(([, q]) => q), c = w.filter((q) => !q.some((x) => x.allegeeSemaine || x.phase === 'affutage')), g = c.length ? c : w, t = g.map(total), long = (s) => Math.max(0, ...w.flat().filter((x) => x.sport === s).map((x) => (s === 'course' ? x.km : x.minutes) ?? 0));
    return { moyenne: Math.round(t.reduce((a, b) => a + b, 0) / Math.max(1, t.length)), pic: Math.max(0, ...t), seances: Math.round(g.reduce((a, q) => a + q.length, 0) / Math.max(1, g.length)), course: long('course'), velo: long('velo') };
  };
  for (const h of l) {
    const disponibilites = adapterDispo(etat.profil.disponibilites, h), modif = { heuresMax: h, disponibilites };
    try { const r = changerSituation(etat, modif, auj).etat; const q = resume(r); out.push({ heures: h, modif, ...q, jours: JOURS.filter((j) => disponibilites[j] !== etat.profil.disponibilites[j]).map((j) => ({ j, avant: etat.profil.disponibilites[j], apres: disponibilites[j] })),
      note: q.course < (etat.profil.distance === 'M' ? 7 : 12) ? 'La course longue reste courte : la fin de l\'épreuve sera difficile.' : h > R.volumeUtile[1] ? `Au-delà de ${nb(R.volumeUtile[1])} h, le gain devient incertain et la fatigue monte.` : h < R.volumeUtile[0] ? 'Suffisant pour finir, court pour viser un temps.' : '' }); }
    catch (x) { out.push({ heures: h, impossible: x.message }); }
  }
  return { actuel: { heures: H, ...resume(etat) }, variantes: out.sort((a, b) => a.heures - b.heures), fatigue: etat.signaux.some((s) => jour(auj) - jour(s.date) <= 7) };
}
