import * as A from './moteur/adaptation.js';
import { zwo } from './moteur/export.js';
import { fitSeance, activitesFit, zip, dezip } from './moteur/fit.js';
import { allure } from './moteur/zones.js';
import { intervalles } from './moteur/seances.js';
import { iso, jour } from './moteur/profil.js';
import { h, brut, SPORT, jourLong, jourCourt, duree, nb, icone, effort, CONSIGNE, etapes, bande, maj, trait, marque, niveau, cible } from './texte.js';
import { faisabilite } from './moteur/faisabilite.js';
import { API } from './intervals.js';

const $ = (s, r = document) => r.querySelector(s), dlg = $('#dlg'), LS = localStorage;
const lire = (k, d = null) => { try { return JSON.parse(LS.getItem(k)) ?? d; } catch { return d; } };
const ecrire = (k, v) => { try { LS.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
const simule = new URLSearchParams(location.search).get('date'); // ?date=AAAA-MM-JJ pour essayer l'application à une autre date
const auj = () => { if (/^\d{4}-\d\d-\d\d$/.test(simule ?? '')) return simule; const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const plus = (d, n) => iso(jour(d) + n), lundi = (d) => plus(d, -((jour(d) + 3) % 7));

let etat = lire('etat'), avant = null, page = 'jour', semaine = lundi(auj()), cnx = { cle: LS.getItem('cle') ?? sessionStorage.getItem('cle'), plateformes: null, seuils: null, statut: '', auto: lire('auto', true), dernier: null, strava: 0 };
let volume = { onglet: 'semaine', libre: null, plan: null }, mois = auj().slice(0, 8) + '01', jourChoisi = auj(), filtre = { q: '', theme: '', idees: false };
const J = [['lun', 'Lundi'], ['mar', 'Mardi'], ['mer', 'Mercredi'], ['jeu', 'Jeudi'], ['ven', 'Vendredi'], ['sam', 'Samedi'], ['dim', 'Dimanche']];

// ---------- État ----------
function garder(e) { etat = e; if (!ecrire('etat', e)) toast('Impossible d\'enregistrer sur cet appareil : espace plein ou navigation privée.'); planifierEnvoi(); }
/** Applique une action du moteur, montre ce qui change et permet de revenir en arrière. */
function agir(f, ok = 'C\'est noté.') {
  let r; try { r = f(); } catch (e) { return erreur(e.message); }
  avant = etat; garder(r.etat); rendre();
  if (r.changements.length || r.proposition) montrerChangements(r); else { fermer(); toast(ok, true); }
}
function montrerChangements(r) {
  ouvrir('Ton plan s\'est adapté', h`${r.changements.length > 0 && h`<ul class="puces">${r.changements.slice(0, 8).map((c) => h`<li>${c.texte}</li>`)}</ul>${r.changements.length > 8 && h`<p>Et ${r.changements.length - 8} autres séances ajustées.</p>`}`}
    ${!r.changements.length && h`<p>La séance est retirée. Tu n'as rien à rattraper.</p>`}
    ${r.proposition && h`<div class="prop"><p>${r.proposition.texte}</p><button class="b1" data-a="reprendre" data-s="${r.proposition.source}" data-c="${r.proposition.cible}">Oui, échanger</button></div>`}
    <div class="act"><button class="${r.proposition ? 'b2' : 'b1'}" data-a="fermer">${r.proposition ? 'Non, laisser ainsi' : 'D\'accord'}</button><button class="b3" data-a="defaire">Revenir en arrière</button></div>`);
}
function toast(t, retour) { const b = $('#toast'); b.innerHTML = h`<span>${t}</span>${retour && h`<button data-a="defaire">Annuler</button>`}`[brut]; b.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => b.classList.remove('on'), 6000); }
function ouvrir(titre, corps) { dlg.innerHTML = h`<div class="dh"><h2 id="dlg-titre" tabindex="-1">${titre}</h2><button class="x" data-a="fermer" aria-label="Fermer">${trait('fermer')}</button></div><p class="err" role="alert" hidden></p>${corps}`[brut]; if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; $('#dlg-titre').focus(); }
const fermer = () => dlg.open && dlg.close();
function erreur(t) { const p = dlg.open ? $('.err', dlg) : $('.err', $('#app')); if (p) { p.textContent = t; p.hidden = false; p.scrollIntoView({ block: 'nearest' }); } else toast(t); }
const seance = (id) => etat.seances.find((x) => x.id === id);

// ---------- Vues ----------
const PAGES = [['jour', 'Accueil'], ['calendrier', 'Calendrier'], ['progres', 'Progrès'], ['conseils', 'Conseils'], ['reglages', 'Réglages']];
function rendre() {
  if (!etat) return rendreAccueil();
  const sync = !cnx.cle ? 'Montre non reliée' : cnx.statut || (cnx.dernier ? `Synchronisé à ${cnx.dernier}` : 'Montre reliée');
  $('#app').innerHTML = h`<div class="cadre"><header class="cote"><p class="nom">${marque()}<strong>Mon plan triathlon</strong></p><nav aria-label="Pages">${PAGES.map(([k, t]) => h`<button data-a="page" data-p="${k}" ${page === k ? { [brut]: 'aria-current="page"' } : ''}>${trait(k)}<span>${t}</span></button>`)}</nav>
    <button class="etatsync ${cnx.cle ? 'on' : ''}" data-a="page" data-p="reglages"><i></i><span>${sync}</span></button></header>
    <main class="p-${page}"><p class="err" role="alert" hidden></p>${etat.pause && bandeauPause()}${VUES[page]()}</main></div>`[brut];
  if (page === 'conseils') listeConseils();
}
const bandeauPause = () => h`<section class="alerte"><h2>Ton plan est suspendu</h2><p>Reprends seulement après l'accord d'un médecin. Si tu as maintenant une douleur dans la poitrine, un malaise ou du mal à respirer, appelle le 15 ou le 112.</p><button class="b2" data-a="lever">J'ai l'accord d'un médecin, je reprends</button></section>`;

/** Une séance en détail. */
function carte(x, { grand = false } = {}) {
  const e = effort(x), futur = x.date > auj(), faite = x.statut === 'faite', pq = (x.fiches ?? []).filter((f) => FICHE[f]).slice(0, 3);
  return h`<article class="seance ${x.statut} ${grand ? 'grand' : ''}"><div class="tete"><div><p class="sport">${icone(x.sport)}${SPORT[x.sport]}</p><h3>${x.nom}</h3></div><p class="dur"><b>${duree(faite ? x.minutesFaites ?? x.minutes : x.minutes)}</b>${(x.kmReel ?? x.km) > 0 && h`<span>${nb(x.kmReel ?? x.km)} km</span>`}</p></div>
    ${x.analyse && vueAnalyse(x)}
    ${!x.analyse && h`${bande(x, true)}<p class="cons">${niveau(x)}<span>${x.sport === 'force' ? 'Reste concentré sur la technique, sans aller à l\'épuisement.' : CONSIGNE[e.c ?? e.k]}</span></p>`}
    ${x.enchaine && h`<p class="note">À faire juste après le vélo.</p>`}${x.nutrition && h`<p class="note">${x.nutrition}</p>`}
    ${!x.libre && h`<details ${grand && !faite ? { [brut]: 'open' } : ''}><summary>${x.analyse ? 'Ce qui était prévu' : 'Le déroulé'}</summary>${x.analyse && bande(x, true)}<p>But : ${x.but.toLowerCase()}.</p>${etapes(x, etat.seuils)}${pq.length > 0 && h`<p class="pourquoi"><span>Pourquoi :</span>${pq.map((f) => h`<button class="tag" data-a="fiche" data-id="${f}">${FICHE[f].titre}</button>`)}</p>`}</details>`}
    ${faite ? (x.rpe ? h`<p class="ok">Faite, effort ressenti ${x.rpe}/10</p>` : h`<div class="act"><button class="b1" data-a="fait" data-id="${x.id}">Dire comment c'était</button></div>`) : x.statut === 'annulee' ? h`<p class="ok">Retirée du plan</p>` : h`<div class="act">${!futur && h`<button class="b1" data-a="fait" data-id="${x.id}">Je l'ai faite</button>`}${x.date >= auj() ? h`<button class="b2" data-a="bouger" data-id="${x.id}">Déplacer</button><button class="b3" data-a="passer" data-id="${x.id}">Je ne peux pas</button>` : h`<button class="b2" data-a="rate" data-id="${x.id}">Pas faite</button>`}${x.sport !== 'force' && x.date >= auj() && h`<button class="b3" data-a="fichier" data-id="${x.id}">Envoyer sur ma montre</button>`}</div>`}</article>`;
}
const VERDICT = { conforme: 'Faite', trop_vite: 'Trop vite', manque: 'Pas tenue', court: 'Courte', long: 'Longue', test: 'Test fait' };
function vueAnalyse(x) {
  const a = x.analyse, z = a.zones, t = z && z[1] + z[2] + z[3], d = [a.fc && `${Math.round(a.fc)} battements par minute`, a.watts && `${Math.round(a.watts)} watts en moyenne`, x.sport === 'course' && a.km > 0 && `${allure(a.km * 1000 / (a.minutes * 60), 1000)} par km`, x.sport === 'natation' && a.km > 0 && `${allure(a.km * 1000 / (a.minutes * 60), 100)} par 100 m`].filter(Boolean);
  return h`<div class="ana"><p><b>${a.phrases.join(' ')}</b></p>${t > 0 && h`<div class="zones" aria-hidden="true">${[1, 2, 3].map((k) => z[k] > 0 && h`<i class="z${k}" style="flex-grow:${z[k]}"></i>`)}</div><p class="leg"><span class="z1">Facile ${z[1]} min</span><span class="z2">Soutenu ${z[2]} min</span><span class="z3">Intense ${z[3]} min</span></p>`}${d.length > 0 && h`<p class="note">${d.join(', ')}</p>`}</div>`;
}
const PHASE = { general: 'Construire la base', specifique: 'Préparer la course', affutage: 'Arriver en forme' }, SPORTS = ['natation', 'velo', 'course', 'force'];
const fait = (x) => (x.statut === 'faite' ? x.minutesFaites ?? x.minutes : 0), prevu = (x) => (x.statut === 'faite' ? x.minutesFaites ?? x.minutes : x.minutes), som = (l, f) => l.reduce((a, x) => a + f(x), 0);
const deLaSemaine = (d) => etat.seances.filter((x) => x.date >= d && x.date <= plus(d, 6) && x.statut !== 'annulee');
const duJour = (d) => etat.seances.filter((x) => x.date === d && x.statut !== 'annulee');
const nomJ = (d) => maj(new Date(`${d}T00:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'short', timeZone: 'UTC' }).replace('.', ''));
const debutPlan = () => etat.seances.filter((x) => !x.libre).reduce((m, x) => (x.date < m ? x.date : m), etat.profil.dateCourse);
const ligneSeance = (x) => h`<button class="rang" data-a="detail" data-id="${x.id}">${icone(x.sport)}<span class="quoi"><b>${x.nom}</b><small>${SPORT[x.sport]}${x.statut === 'faite' ? ', faite' : ''}</small></span>${niveau(x)}<span class="num">${duree(prevu(x))}</span></button>`;

/** Les sept jours qui commencent à d0, une ligne par jour. */
const septJours = (d0) => h`<div class="sept">${Array.from({ length: 7 }, (_, i) => plus(d0, i)).map((d) => { const l = duJour(d), course = d === etat.profil.dateCourse; return h`<div class="ligj ${d === auj() ? 'auj' : ''}"><p class="qj"><span>${nomJ(d)}</span><b>${+d.slice(8)}</b></p><div>${course && h`<p class="grandjour">Jour de course</p>`}${l.map((x) => h`<button class="sj ${x.sport} ${x.statut}" data-a="detail" data-id="${x.id}">${icone(x.sport)}<span class="quoi"><b>${x.nom}</b></span>${x.statut === 'faite' ? h`<span class="fini">Faite</span>` : niveau(x)}<span class="num">${duree(prevu(x))}</span></button>`)}${!l.length && !course && h`<p class="repos">Repos</p>`}</div></div>`; })}</div>`;

function vueJour() {
  const d = auj(), reste = jour(etat.profil.dateCourse) - jour(d);
  if (reste < 0) return h`<div class="entete"><div><h1>Ta course est passée</h1><p>Bravo pour le chemin parcouru. Prends du repos, puis prépare la suite quand l'envie revient.</p></div></div><div class="act"><button class="b1" data-a="recommencer">Préparer une nouvelle course</button></div>`;
  const l = duJour(d), hum = etat.humeurs.find((x) => x.date === d), conf = A.aConfirmer(etat, d), actif = !etat.pause, debut = debutPlan(), avantPlan = d < debut;
  const titre = reste === 0 ? 'C\'est le grand jour' : etat.pause ? 'Plan en pause' : l.length ? (l.every((x) => x.statut === 'faite') ? 'Journée terminée, bravo' : `Aujourd'hui : ${duree(som(l, prevu))}`) : avantPlan ? `Ton plan commence ${jourLong(debut).toLowerCase()}` : 'Repos aujourd\'hui';
  const tous = actif ? A.conseils(etat, d).slice(0, 2) : [], sem = deLaSemaine(lundi(d)), d0 = avantPlan ? debut : l.length ? plus(d, 1) : d;
  return h`<div class="entete"><div><p class="sur">${jourLong(d)}</p><h1>${titre}</h1></div><button class="compte" data-a="page" data-p="progres"><b>${reste}</b><span>jour${reste > 1 ? 's' : ''} avant ton ${etat.profil.distance}<small>${jourCourt(etat.profil.dateCourse)}</small></span></button></div>
    ${tous.map((c) => h`<section class="bloc info"><p>${c.texte}</p><div class="act">${c.cle ? h`<button class="b2" data-a="${c.action}">${c.bouton}</button><button class="b3" data-a="plustard" data-k="${c.cle}">Plus tard</button>` : h`<button class="b2" data-a="test" data-s="${c.sport}">Saisir un nouveau test</button>`}</div></section>`)}
    <div class="cols"><div class="princ">
    ${actif && reste === 0 ? vueCourse() : actif && l.map((x) => carte(x, { grand: true }))}
    ${actif && reste > 0 && h`<section class="bloc"><div class="titreb"><h2>${avantPlan ? 'Ta première semaine' : l.length ? 'Les prochains jours' : 'Ta semaine'}</h2>${sem.length > 0 && !avantPlan && h`<span class="pastille">${duree(som(sem, fait))} faites sur ${duree(som(sem, prevu))}</span>`}</div>${septJours(d0)}<button class="lien" data-a="page" data-p="calendrier">Ouvrir le calendrier</button></section>`}</div>
    <aside>
    ${actif && reste > 0 && h`<section class="bloc forme"><h2>Comment te sens-tu ?</h2><div class="segm" role="group" aria-label="Forme du jour">${['Très mal', 'Fatigué', 'Moyen', 'Bien', 'En forme'].map((t, i) => h`<button data-a="humeur" data-n="${i + 1}" aria-pressed="${hum?.note === i + 1}">${t}</button>`)}</div><button class="lien" data-a="malade">Je suis malade ou j'ai mal</button></section>`}
    ${conf.length > 0 && actif && h`<section class="bloc conf"><h2>${conf.length === 1 ? 'Une séance à confirmer' : `${conf.length} séances à confirmer`}</h2>${conf.slice(-3).map((x) => h`<div class="aconf">${icone(x.sport)}<span class="quoi"><b>${SPORT[x.sport]}</b><small>${jourLong(x.date)}</small></span><button class="b2" data-a="fait" data-id="${x.id}">Faite</button><button class="b3" data-a="rate" data-id="${x.id}">Non</button></div>`)}${conf.length > 1 && h`<div class="act"><button class="lien" data-a="toutfait">Tout fait comme prévu</button></div>`}</section>`}
    ${etat.seances.filter((x) => x.sansRessenti && x.date < d && jour(d) - jour(x.date) <= 3).slice(-2).map((x) => h`<section class="bloc"><div class="aconf">${icone(x.sport)}<span class="quoi"><b>C'était comment ?</b><small>${SPORT[x.sport]}, ${jourLong(x.date).toLowerCase()}</small></span><button class="b2" data-a="fait" data-id="${x.id}">Répondre</button></div></section>`)}
    </aside></div>`;
}

// ---------- Calendrier ----------
function vueCalendrier() {
  const an = +mois.slice(0, 4), mo = +mois.slice(5, 7), suivant = `${mo === 12 ? an + 1 : an}-${String(mo === 12 ? 1 : mo + 1).padStart(2, '0')}-01`, debut = lundi(mois), fin = plus(lundi(plus(suivant, -1)), 6), semaines = [];
  for (let d = debut; d <= fin; d = plus(d, 7)) semaines.push(d);
  const titre = maj(new Date(`${mois}T00:00:00Z`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' })), ch = jourChoisi >= debut && jourChoisi <= fin ? jourChoisi : null;
  const cellule = (d) => { const l = duJour(d); return h`<div class="jour cal-j ${+d.slice(5, 7) !== mo ? 'hors' : ''} ${d === auj() ? 'auj' : ''} ${d < auj() ? 'passe' : ''} ${d === ch ? 'choisi' : ''}" data-date="${d}" data-a="choisir" data-d="${d}" role="gridcell" aria-label="${jourLong(d)}, ${l.length ? `${l.length} séance${l.length > 1 ? 's' : ''}` : 'repos'}"><span class="n">${+d.slice(8)}</span>${d === etat.profil.dateCourse && h`<span class="course-j">Course</span>`}${l.map((x) => h`<button class="puce ${x.sport} ${x.statut} ${x.dure ? 'dure' : ''}" data-a="detail" data-id="${x.id}" draggable="${x.statut === 'prevue' && x.date >= auj()}" title="${SPORT[x.sport]} : ${x.nom}, ${duree(prevu(x))}">${icone(x.sport)}<span>${duree(prevu(x))}</span></button>`)}</div>`; };
  return h`<div class="entete"><h1>${titre}</h1><div class="nav7"><button class="ic" data-a="mois" data-n="-1" aria-label="Mois précédent">${trait('gauche')}</button><button class="b2" data-a="moisici">Aujourd'hui</button><button class="ic" data-a="mois" data-n="1" aria-label="Mois suivant">${trait('droite')}</button></div></div>
    <div class="act outils"><ul class="parts">${SPORTS.map((k) => h`<li class="${k}">${SPORT[k]}</li>`)}</ul><div class="act"><button class="b2" data-a="volume" data-o="plan">Plus ou moins d'heures</button><button class="b2" data-a="absence">Je serai absent</button></div></div>
    <div class="cal" role="grid" aria-label="${titre}"><div class="cal-t" role="row">${['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'].map((j) => h`<span role="columnheader">${j}</span>`)}<span class="tot">Semaine</span></div>
    ${semaines.map((s) => { const l = deLaSemaine(s), m = som(l, prevu); return h`<div class="cal-s ${s === lundi(auj()) ? 'ici' : ''}" role="row">${Array.from({ length: 7 }, (_, i) => cellule(plus(s, i)))}<button class="tot" data-a="semvol" data-d="${s}" aria-label="Semaine du ${jourCourt(s)} : ${duree(m)}. Changer le volume">${m > 0 && h`<b>${duree(Math.round(m / 5) * 5)}</b><small>${l.some((x) => x.allegeeSemaine) ? 'Allégée' : PHASE[l[0]?.phase]?.split(' ').at(-1) ?? ''}</small>`}</button></div>`; })}</div>
    ${ch && h`<section class="bloc"><div class="titreb"><h2>${jourLong(ch)}</h2>${duJour(ch).some((x) => x.statut === 'prevue' && x.sport !== 'force') && h`<button class="b3" data-a="zipsem" data-d="${lundi(ch)}">Télécharger la semaine</button>`}</div>${duJour(ch).length ? h`<div class="rangs">${duJour(ch).map(ligneSeance)}</div>` : h`<p class="vide">${ch === etat.profil.dateCourse ? 'Jour de ta course.' : 'Repos.'}</p>`}</section>`}`;
}

// ---------- Progrès ----------
const kpi = (t, v, s) => h`<div class="kpi"><small>${t}</small><b>${v}</b><span>${s}</span></div>`;
function vueProgres() {
  const f = faisabilite(etat, auj()), S = {}; for (const x of etat.seances) if (x.statut !== 'annulee') (S[lundi(x.date)] ??= []).push(x);
  const t = Object.entries(S).sort(([a], [b]) => a.localeCompare(b)), passees = etat.seances.filter((x) => !x.libre && x.date < auj() && x.statut !== 'annulee'), faites = etat.seances.filter((x) => x.statut === 'faite'), b = A.bilan(etat, auj());
  const reste = Math.max(0, Math.ceil((jour(etat.profil.dateCourse) - jour(auj())) / 7)), N = { bon: 'Bon', juste: 'À surveiller', difficile: 'Difficile' };
  return h`<div class="entete"><div><p class="sur">${etat.profil.distance}, ${jourLong(etat.profil.dateCourse).toLowerCase()} ${etat.profil.dateCourse.slice(0, 4)}</p><h1>Progrès</h1></div><button class="b2" data-a="modif" data-m="course">Changer d'objectif</button></div>
    <section class="bloc verdict ${f.verdict}"><p class="etiquette">Faisabilité de ton objectif</p><h2 class="grand">${f.titre}</h2><ul class="raisons">${f.raisons.map((r) => h`<li class="${r.niveau}"><i aria-hidden="true"></i><div><b>${r.titre}</b><p>${r.texte}</p></div><span class="etat">${N[r.niveau]}</span></li>`)}</ul></section>
    <div class="kpis">${kpi('Séances faites', faites.filter((x) => !x.libre).length, `sur ${passees.length} prévues jusqu'ici`)}${kpi('Régularité', b.seances >= 3 ? `${Math.round(b.part * 100)} %` : '–', 'du temps prévu, sur 14 jours')}${kpi('Heures faites', duree(som(faites, fait)), 'depuis le début du plan')}${kpi('Semaines restantes', reste, `jusqu'au ${jourCourt(etat.profil.dateCourse)}`)}</div>
    <div class="cols egal"><div class="princ">${vueEstimation(f.estimation)}</div><aside>${vueReperes()}</aside></div>
    ${t.length > 0 && vueVolumeGraphe(t)}
    <div class="cols egal"><div class="princ">${vueCourse(false)}</div><aside><section class="bloc"><h2>Derniers changements</h2>${etat.journal.length ? h`<ul class="hist">${etat.journal.slice(0, 8).map((j) => h`<li><small>${jourCourt(j.date)}</small><div>${j.action}${j.changements.length > 0 && h`<details><summary>${j.changements.length} ajustement${j.changements.length > 1 ? 's' : ''}</summary><ul class="puces">${j.changements.map((c) => h`<li>${c}</li>`)}</ul></details>`}</div></li>`)}</ul>` : h`<p class="vide">Rien pour l'instant.</p>`}</section></aside></div>`;
}
function vueEstimation(e) {
  const manque = ['natation', 'velo', 'course'].filter((k) => !etat.seuils[k]);
  if (!e) return h`<section class="bloc"><h2>Temps estimé</h2><p>Il manque ${manque.length > 1 ? 'les tests de' : 'le test de'} ${manque.map((k) => SPORT[k].toLowerCase()).join(', ').replace(/, ([^,]*)$/, ' et $1')} pour estimer ton temps. ${manque.length > 1 ? 'Ils sont prévus' : 'Il est prévu'} dans ton plan.</p><div class="act"><button class="b2" data-a="modif" data-m="tests">J'ai déjà un résultat</button></div></section>`;
  return h`<section class="bloc"><h2>Temps estimé aujourd'hui</h2><p class="chrono">${e.centre}</p><p class="note">Entre ${e.bas} et ${e.haut}, sur parcours plat. Il s'affine à chaque test.</p><div class="splits">${[['natation', 'Natation'], ['velo', 'Vélo'], ['course', 'Course']].map(([k, t]) => h`<div><small>${t}</small><b>${e.detail[k].replace(/^0 h /, '').replace(/^(\d+)$/, '$1 min')}</b></div>`)}</div></section>`;
}
function vueReperes() {
  const r = etat.regulation ?? {};
  return h`<section class="bloc"><div class="titreb"><h2>Tes repères</h2><button class="b3" data-a="modif" data-m="tests">Saisir un test</button></div><div class="reperes">${['natation', 'velo', 'course'].map((k) => h`<div>${icone(k)}<span class="quoi"><b>${etat.seuils[k] ? ecritSeuil(k, etat.seuils[k]) : 'Pas encore de test'}</b><small>${SPORT[k]}${etat.seuils[k] ? ', au seuil' : ''}${r[k] ? `, ajusté le ${jourCourt(r[k])}` : ''}</small></span></div>`)}</div><p class="note">Après deux séances dures de suite trop faciles ou trop dures, tes cibles bougent de 2 % environ.</p></section>`;
}
function vueCourse(avecEstimation = true) {
  const c = etat.course, e = c.estimation, N = { natation: 'Natation', velo: 'Vélo', course: 'Course à pied' };
  return h`<section class="bloc jourj"><h2>Le jour de la course</h2>${avecEstimation && e && h`<p class="chrono">${e.centre}</p><p class="note">Entre ${e.bas} et ${e.haut}.</p>`}
    <dl>${Object.entries(c.cibles).map(([k, v]) => h`<dt>${N[k]}</dt><dd>${v}</dd>`)}<dt>Manger</dt><dd>${c.nutrition.glucides}</dd><dt>La veille</dt><dd>${c.nutrition.recharge}</dd><dt>Boire</dt><dd>${c.nutrition.hydratation}</dd><dt>Caféine</dt><dd>${c.nutrition.cafeine}</dd></dl></section>`;
}
/** Volume de chaque semaine, par sport, avec les étapes du plan. */
function vueVolumeGraphe(t) {
  const max = Math.max(...t.map(([, l]) => som(l, prevu))), H = Math.max(2, Math.ceil(max / 60)), pas = H > 8 ? 4 : 2, haut = Math.ceil(H / pas) * pas * 60, ph = [];
  for (const [, l] of t) { const p = l.at(-1).phase; if (ph.at(-1)?.p === p) ph.at(-1).n++; else ph.push({ p, n: 1 }); }
  return h`<section class="bloc volume"><div class="titreb"><h2>Volume par semaine</h2><ul class="parts">${SPORTS.map((k) => h`<li class="${k}">${SPORT[k]}</li>`)}</ul></div>
    <div class="gv"><div class="ech" aria-hidden="true">${Array.from({ length: haut / 60 / pas + 1 }, (_, i) => h`<span style="bottom:${i * pas * 60 / haut * 100}%">${i * pas} h</span>`)}</div>
    <div class="cols7">${t.map(([d, l]) => h`<button data-a="versem" data-d="${d}" class="${d === lundi(auj()) ? 'ici' : ''} ${plus(d, 6) < auj() ? 'passe' : ''}" aria-label="Semaine du ${jourCourt(d)}, ${duree(som(l, prevu))}" title="Semaine du ${jourCourt(d)} : ${duree(som(l, prevu))}${l.some((x) => x.allegeeSemaine) ? ', allégée' : ''}">${[...SPORTS].reverse().map((k) => { const m = som(l.filter((x) => x.sport === k), prevu); return m > 0 && h`<i class="${k}" style="height:${m / haut * 100}%"></i>`; })}</button>`)}</div></div>
    <div class="phases">${ph.map(({ p, n }) => h`<span style="flex-grow:${n}"><b class="entier">${PHASE[p] ?? ''}</b><b class="bref">${{ general: 'Base', specifique: 'Course', affutage: 'Forme' }[p] ?? ''}</b></span>`)}</div></section>`;
}

// ---------- Conseils ----------
let FICHES = null, FICHE = {}, nEtudes = 0;
const NIV = { A: 'Preuves solides', B: 'Preuves correctes', C: 'Preuves limitées', D: 'Avis d\'experts' }, ORIG = { etude: 'Tiré des études', extrapolation: 'Déduit des études', usage: 'Pratique courante' };
const norm = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');
async function chargerFiches() {
  if (chargerFiches.p) return chargerFiches.p;
  chargerFiches.p = fetch('referentiel/fiches.json').then((r) => r.json()).then((l) => {
    FICHES = l.map((f) => ({ ...f, _txt: norm([f.titre, f.theme, f.regle, f.idee_recue, f.limites, f.exclusions, ...f.parametres.map((p) => `${p.nom} ${p.M} ${p['70.3']}`), ...f.preuves.map((p) => p.constat), ...f.contre_preuves.map((p) => p.constat)].join(' ')) }));
    FICHE = Object.fromEntries(FICHES.map((f) => [f.id, f])); nEtudes = new Set(FICHES.flatMap((f) => [...f.preuves, ...f.contre_preuves].map((p) => p.pmid))).size;
    if (etat && (page === 'conseils' || dlg.open)) rendre();
  }).catch(() => { chargerFiches.p = null; });
  return chargerFiches.p;
}
const preuve = (n) => h`<span class="niv n${n}">${NIV[n] ?? n}</span>`;
function vueConseils() {
  if (!FICHES) { chargerFiches(); return h`<div class="entete"><h1>Conseils</h1></div><p class="vide">Chargement…</p>`; }
  const themes = [...new Set(FICHES.map((f) => f.theme))];
  return h`<div class="entete"><div><h1>Conseils</h1><p class="sur">${FICHES.length} fiches tirées de ${nEtudes} études scientifiques</p></div></div>
    <div class="recherche"><input type="search" id="q" placeholder="Rechercher : sommeil, glucides, chaleur, seuil…" value="${filtre.q}" aria-label="Rechercher un conseil" autocomplete="off"></div>
    <div class="filtres" role="group" aria-label="Filtrer par thème">${[['', 'Tout'], ...themes.map((t) => [t, t])].map(([k, t]) => h`<button data-a="theme" data-t="${k}" aria-pressed="${filtre.theme === k && !filtre.idees}">${t}</button>`)}<button data-a="idees" aria-pressed="${filtre.idees}">Idées reçues</button></div>
    <p class="compteur" id="compteur" role="status"></p><div id="liste-conseils" class="grille-conseils"></div>`;
}
function listeConseils() {
  const z = $('#liste-conseils'); if (!z || !FICHES) return;
  const q = norm(filtre.q).split(/\s+/).filter(Boolean), l = FICHES.filter((f) => (!filtre.theme || f.theme === filtre.theme) && (!filtre.idees || f.idee_recue) && q.every((m) => f._txt.includes(m)));
  $('#compteur').textContent = l.length === FICHES.length ? '' : `${l.length} fiche${l.length > 1 ? 's' : ''}`;
  z.innerHTML = (l.length ? h`${l.map((f) => h`<button class="conseil" data-a="fiche" data-id="${f.id}"><span class="th">${f.theme}</span><b>${f.titre}</b><p>${filtre.idees ? `Idée reçue : ${f.idee_recue}` : f.regle}</p>${preuve(f.niveau)}</button>`)}` : h`<p class="vide">Aucune fiche ne correspond. Essaie un autre mot.</p>`)[brut];
}
const lienEtude = (p) => (/^\d+$/.test(p.pmid) ? `https://pubmed.ncbi.nlm.nih.gov/${p.pmid}/` : /^10\./.test(p.pmid) ? `https://doi.org/${p.pmid}` : null);
function vueFiche(f) {
  const dist = etat?.profil.distance ?? 'M', etude = (p) => h`<li>${p.constat}${lienEtude(p) && h` <a href="${lienEtude(p)}" target="_blank" rel="noopener">Voir l'étude</a>`}</li>`;
  return h`<p class="act"><span class="th">${f.theme}</span>${preuve(f.niveau)}</p><p class="regle">${f.regle}</p>
    ${f.parametres.length > 0 && h`<h3>Concrètement, pour un ${dist}</h3><dl class="params">${f.parametres.map((p) => h`<dt>${p.nom}</dt><dd>${p[dist]}<small>${ORIG[p.origine] ?? ''}</small></dd>`)}</dl>`}
    ${f.idee_recue && h`<div class="prop idee"><b>Idée reçue</b><p>${f.idee_recue}</p></div>`}
    ${f.preuves.length > 0 && h`<h3>Ce que montrent les études</h3><ul class="etudes">${f.preuves.map(etude)}</ul>`}
    ${f.contre_preuves.length > 0 && h`<h3>Ce qui nuance</h3><ul class="etudes">${f.contre_preuves.map(etude)}</ul>`}
    ${f.limites && h`<p class="note"><b>Limites :</b> ${f.limites}</p>`}${f.exclusions && h`<p class="note"><b>Attention :</b> ${f.exclusions}</p>`}`;
}

// ---------- Réglages ----------
function vueReglages() {
  const p = etat.profil, s = etat.seuils, dispo = Object.values(p.disponibilites), sante = [p.sante.symptomes && 'symptômes signalés', p.sante.maladie && 'maladie signalée', p.sante.signesDeficit && 'fatigue durable', p.sante.avisMedical && 'avis médical favorable'].filter(Boolean).join(', ');
  const lig = (a, t, v) => h`<button class="rang" ${{ [brut]: a }}><span class="quoi"><b>${t}</b><small>${v}</small></span>${trait('droite')}</button>`;
  return h`<div class="entete"><h1>Réglages</h1></div>${vueInstaller()}${vueConnexion()}
    <section class="bloc"><h2>Ma situation</h2><div class="rangs">
      ${lig('data-a="modif" data-m="dispo"', 'Disponibilités', `${duree(som(dispo, (x) => x))} sur ${dispo.filter(Boolean).length} jours`)}
      ${lig('data-a="volume" data-o="plan"', 'Plus ou moins d\'heures', `${nb(p.heuresMax)} h au maximum par semaine`)}
      ${lig('data-a="modif" data-m="course"', 'Course et objectif', `${p.distance}, ${jourCourt(p.dateCourse)} ${p.dateCourse.slice(0, 4)}${p.objectifMinutes ? `, en ${duree(p.objectifMinutes)}` : ', sans objectif de temps'}`)}
      ${lig('data-a="modif" data-m="tests"', 'Tests et allures', ['velo', 'course', 'natation'].filter((k) => s[k]).map((k) => `${SPORT[k]} ${ecritSeuil(k, s[k])}`).join(', ') || 'Aucun test enregistré')}
      ${lig('data-a="modif" data-m="sante"', 'Santé', maj(sante || 'rien à signaler'))}
      ${lig('data-a="fichieract"', 'Ajouter une activité à la main', 'Fichier .fit ou .zip exporté de Garmin Connect')}</div></section>
    <section class="bloc"><h2>Mes données</h2><p>Ton plan et tes réponses restent sur cet appareil. Seules les séances partent vers Intervals.icu.</p><div class="act"><button class="b2" data-a="sauver">Télécharger une copie</button><button class="b2" data-a="restaurer">Restaurer une copie</button><button class="b3" data-a="effacer">Tout effacer</button></div></section>
    <p class="note">Cette application ne remplace ni un entraîneur ni un avis médical.</p>`;
}
function vueConnexion() {
  const P = cnx.plateformes, ok = !!cnx.cle, ftp = etat.seuils.velo, n = ok ? A.aEnvoyer(etat, auj()) : null, k = n ? n.evenements.length + n.supprimer.length : 0;
  const etape = (num, titre, statut, fini, corps) => h`<li class="etape ${fini ? 'fait' : ''}"><span class="rond">${fini ? '✓' : num}</span><div><div class="et-t"><h3>${titre}</h3><span class="statut">${statut}</span></div>${corps}</div></li>`;
  const ftpI = seuilsUtiles().velo;
  return h`<section class="bloc cnx"><h2>Relier ta montre et MyWhoosh</h2>
    <p class="flux" aria-label="Ton plan va vers Intervals.icu, qui l'envoie à Garmin et MyWhoosh"><span>Ce plan</span>→<span>Intervals.icu</span>→<span>Garmin</span><span>MyWhoosh</span></p>
    <p>Intervals.icu, gratuit, sert de relais. Il envoie tes séances à ta montre et à MyWhoosh, et renvoie ici tes activités pour adapter la suite.</p>
    <ol class="etapes-cnx">
    ${etape(1, 'Intervals.icu', ok ? 'Relié' : 'À faire', ok, ok ? h`<p role="status">${cnx.statut || (k ? `${k} changement${k > 1 ? 's' : ''} à envoyer.` : 'Tes 4 prochaines semaines sont envoyées.')}${cnx.dernier && !cnx.statut && ` Dernière synchronisation à ${cnx.dernier}.`}</p><div class="act"><button class="b2" data-a="sync">Synchroniser maintenant</button><button class="b3" data-a="deconnecter">Déconnecter</button></div><label class="coche"><input type="checkbox" data-c="auto" ${cnx.auto ? { [brut]: 'checked' } : ''}> Synchroniser tout seul</label>`
      : h`<p>Crée un compte gratuit sur <a href="https://intervals.icu" target="_blank" rel="noopener">intervals.icu</a>. Puis copie ta clé : <span class="chemin">Settings, tout en bas, API Key</span>.</p><form data-f="connecter"><label>Ta clé Intervals.icu<input name="cle" type="password" autocomplete="off" required></label><label class="coche"><input type="checkbox" name="souvenir"> Rester connecté sur cet appareil</label><button class="b1">Connecter</button></form>`)}
    ${etape(2, 'Montre Garmin', P?.Garmin ? 'Reçoit tes séances' : ok && P ? 'À activer' : 'Après l\'étape 1', !!P?.Garmin, h`<p>Dans Intervals.icu : <span class="chemin">Settings, Connections, carte Garmin</span>. Coche « Download activities » et « Upload planned workouts », puis accepte sur la page de Garmin.</p><p class="note">Les séances des 7 prochains jours arrivent dans le calendrier Garmin Connect, puis sur ta montre. Natation, vélo et course.</p>`)}
    ${etape(3, 'MyWhoosh, pour le vélo', 'Se relie dans MyWhoosh', false, h`<p>Dans l'application MyWhoosh : <span class="chemin">menu Connections, Intervals.icu</span>, puis connecte-toi avec ton compte Intervals.icu.</p><p>Tes séances de vélo des 7 prochains jours apparaissent alors dans MyWhoosh. La natation et la course n'y vont pas.</p>${ftp && h`<p><b>Mets le même seuil (FTP) partout : ${Math.round(ftp)} W</b>, dans MyWhoosh et dans Intervals.icu.${ftpI && Math.abs(ftpI / ftp - 1) > 0.03 ? ` Intervals.icu indique ${Math.round(ftpI)} W : corrige-le.` : ''}</p>`}<p class="note">Sans connexion : ouvre une séance de vélo, « Envoyer sur ma montre », puis télécharge le fichier .zwo et importe-le dans MyWhoosh.</p>`)}
    </ol>
    ${cnx.strava > 0 && h`<p class="note">${cnx.strava} activité${cnx.strava > 1 ? 's passent' : ' passe'} par Strava et ne ${cnx.strava > 1 ? 'peuvent' : 'peut'} pas être analysée${cnx.strava > 1 ? 's' : ''}. Relie Garmin directement à Intervals.icu (étape 2).</p>`}
    ${vueSeuils()}</section>`;
}
const BORNES = { velo: [50, 550], course: [1.2, 7], natation: [0.4, 2.2] };
const ecritSeuil = (k, v) => (k === 'velo' ? `${Math.round(v)} watts` : k === 'course' ? `${allure(v, 1000)} par km` : `${allure(v, 100)} par 100 m`);
const seuilsUtiles = () => Object.fromEntries(Object.entries(cnx.seuils ?? {}).filter(([k, v]) => v >= BORNES[k][0] && v <= BORNES[k][1]));
function vueSeuils() {
  const d = seuilsUtiles(), manque = Object.keys(d).filter((k) => !etat.seuils[k]);
  return h`${manque.length > 0 && cnx.seuils && h`<div class="prop"><p>Intervals.icu connaît déjà tes repères : ${manque.map((k) => `${SPORT[k].toLowerCase()} ${ecritSeuil(k, d[k])}`).join(', ')}.</p><button class="b2" data-a="repsseuils">Les utiliser</button></div>`}`;
}
/** Ce qui change après une séance enregistrée, et la prochaine du même sport. */
function bilanSeance(id, ch) {
  const x = seance(id), suite = etat.seances.filter((y) => y.sport === x.sport && y.statut === 'prevue' && y.date >= auj() && y.id !== id).sort((a, b) => a.date.localeCompare(b.date))[0];
  const p = suite?.blocs.flatMap((b) => b.pas).filter((q) => q.bas && !q.texte.startsWith('Test')).sort((a, b) => b.zone - a.zone)[0], c = p && cible(suite, p, etat.seuils);
  const cleS = (x.dure || x.longue) && !x.test && etat.seuils[x.sport], att = A.rpeAttendu(x), M = SPORT[x.sport].toLowerCase();
  const rien = cleS && x.rpe >= att + 2 ? `Séance plus dure que prévu, c'est noté. Si ta prochaine séance dure de ${M} l'est aussi, tes cibles baisseront un peu.` : cleS && x.rpe <= att - 2 ? `Séance facile pour toi. Si ta prochaine séance dure de ${M} l'est aussi, tes cibles monteront un peu.` : 'Rien ne change : ta séance correspond à ce qui était prévu.';
  ouvrir('Séance enregistrée', h`${x.analyse && h`<p>${x.analyse.phrases.join(' ')}</p>`}<h3>Pour la suite</h3>${ch.length ? h`<ul class="puces">${ch.slice(0, 6).map((q) => h`<li>${q.texte}</li>`)}</ul>` : h`<p>${rien}</p>`}
    ${suite && h`<button class="prop suite-s" data-a="detail" data-id="${suite.id}"><small>Prochaine séance de ${SPORT[x.sport].toLowerCase()}</small><b>${suite.nom}</b><span>${jourLong(suite.date)}, ${duree(suite.minutes)}${c ? `. Efforts : ${c}` : ''}</span></button>`}
    <div class="act"><button class="b1" data-a="fermer">D'accord</button><button class="b3" data-a="defaire">Revenir en arrière</button></div>`);
}
/** Installer l'application sur l'appareil, comme une vraie application. */
let invite = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); invite = e; if (page === 'reglages' && etat) rendre(); });
addEventListener('appinstalled', () => { invite = null; toast('Application installée.'); });
const installee = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
function vueInstaller() {
  if (installee()) return '';
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  return h`<section class="bloc"><h2>Installer l'application</h2>${invite ? h`<p>Ajoute-la à ton écran d'accueil ou à ton ordinateur. Elle s'ouvre alors comme une vraie application, même sans connexion.</p><div class="act"><button class="b1" data-a="installer">Installer</button></div>`
    : ios ? h`<p>Sur iPhone, ouvre cette page dans Safari, touche le bouton Partager, puis « Sur l'écran d'accueil ».</p>` : h`<p>Dans ton navigateur, ouvre le menu puis choisis « Installer » ou « Ajouter à l'écran d'accueil ».</p>`}</section>`;
}
const VUES = { jour: vueJour, calendrier: vueCalendrier, progres: vueProgres, conseils: vueConseils, reglages: vueReglages };

function vueVolume() {
  const on = (o, t) => h`<button data-a="volume" data-o="${o}" aria-pressed="${volume.onglet === o}">${t}</button>`, hm = (m) => duree(Math.round(m / 5) * 5), tete = h`<div class="segm" role="group" aria-label="Période">${on('semaine', 'Une semaine')}${on('plan', 'Tout le plan')}</div>`;
  if (volume.onglet === 'semaine') {
    const v = A.variantesSemaine(etat, semaine, auj());
    return h`${tete}<p>Semaine du ${jourCourt(semaine)} : ${hm(v.base)} prévues.</p><div class="vars">${v.variantes.map((x) => h`<button data-a="varsem" data-k="${x.cle}"><b>${x.nom}</b><span class="v">${hm(x.minutes)}</span><small>${x.seances} séances, ${x.ecart > 0 ? '+' : '−'}${hm(Math.abs(x.ecart))}. ${x.texte}</small></button>`)}</div>${v.note && h`<p class="note">${v.note}</p>`}`;
  }
  volume.plan = A.variantesPlan(etat, auj(), volume.libre);
  const { actuel: a, variantes, fatigue } = volume.plan, JJ = Object.fromEntries(J), dit = (x) => h`${x.seances} séances par semaine${x.course > 0 && h`, course longue ${nb(x.course)} km`}${x.velo > 0 && h`, vélo long ${duree(x.velo)}`}.`;
  return h`${tete}<p>Aujourd'hui : ${a.heures} h au maximum, ${hm(a.moyenne)} en moyenne. ${dit(a)}</p>
    ${fatigue && h`<p class="note">Tu as signalé de la fatigue cette semaine. Attends d'aller mieux avant de monter.</p>`}
    <div class="vars">${variantes.map((x, i) => (x.impossible ? h`<div class="non"><b>${nb(x.heures)} h au maximum</b><small>${x.impossible}</small></div>` : h`<button data-a="varplan" data-i="${i}"><b>${nb(x.heures)} h au maximum</b><span class="v">${hm(x.moyenne)} en moyenne</span><small>${dit(x)} ${x.note}${x.jours.length > 0 && ` Temps à prévoir : ${x.jours.map((q) => `${JJ[q.j].toLowerCase()} ${duree(q.apres)} au lieu de ${duree(q.avant)}`).join(', ')}.`}</small></button>`))}</div>
    <form data-f="heures" class="ligne"><label>Un autre nombre d'heures<input type="number" name="h" min="3" max="20" step="0.5" value="${volume.libre ?? ''}" required></label><button class="b2">Voir</button></form><p class="note">La hausse reste progressive : environ 7 % par semaine.</p>`;
}

// ---------- Formulaires ----------
const opt = (l, v) => l.map(([k, t]) => h`<option value="${k}" ${String(k) === String(v) ? { [brut]: 'selected' } : ''}>${t}</option>`);
const radio = (n, l, v) => h`<div class="cartes">${l.map(([k, t, d]) => h`<label><input type="radio" name="${n}" value="${k}" ${v === k ? { [brut]: 'checked' } : ''} required><b>${t}</b>${d && h`<span>${d}</span>`}</label>`)}</div>`;
const TEMPS = [0, 30, 45, 60, 75, 90, 120, 150, 180, 240, 300];
function totalDispo(l, max, fait) {
  const t = l.reduce((a, m) => a + m, 0);
  return `${duree(t)} disponibles par semaine.${t < max * 60 ? ` C'est moins que ton maximum de ${nb(max)} h.` : t < max * 66 ? ' C\'est juste : un peu de marge aide à tout placer.' : ''}${fait && Math.min(t / 60, max) < fait * 0.95 ? ` Tu fais déjà ${nb(fait)} h : avec moins, ton niveau risque de baisser.` : ''}`;
}
const LENT = [['', 'Je ne sais pas'], ...[510, 480, 450, 420, 390, 360, 345, 330, 315, 300, 285, 270].map((t) => [Math.round(1e5 / t) / 100, `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')} par km`])];
const chAllure = (p) => h`<label>Ton allure tranquille en course à pied<select name="allureFacile">${opt(LENT, p.allureFacile ?? '')}</select></label>`;
const chDispo = (p) => h`<div class="dispo">${J.map(([k, t]) => { const v = p.disponibilites[k], l = TEMPS.includes(v) ? TEMPS : [...TEMPS, v].sort((a, b) => a - b); return h`<label>${t}<select name="d_${k}">${opt(l.map((m) => [m, m ? duree(m) : 'Pas dispo']), v)}</select></label>`; })}</div><p class="total note" role="status">${totalDispo(Object.values(p.disponibilites), p.heuresMax, p.historique?.heuresSemaine)}</p><label>Au maximum par semaine<select name="heuresMax">${opt([...new Set([4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 16, 20, p.heuresMax])].sort((x, y) => x - y).map((x) => [x, `${nb(x)} heures`]), p.heuresMax)}</select></label>`;
const chCourse = (p) => h`<fieldset><legend>Quelle distance ?</legend>${radio('distance', [['M', 'M (olympique)', '1,5 km de natation, 40 km de vélo, 10 km à pied'], ['70.3', '70.3 (half)', '1,9 km de natation, 90 km de vélo, 21 km à pied']], p.distance)}</fieldset><label>Date de la course<input type="date" name="dateCourse" value="${p.dateCourse}" min="${plus(auj(), 28)}" required></label>
  <fieldset><legend>Ton temps visé (facultatif)</legend><div class="duo"><label>Heures<input type="number" name="oh" min="1" max="12" value="${p.objectifMinutes ? Math.floor(p.objectifMinutes / 60) : ''}"></label><label>Minutes<input type="number" name="om" min="0" max="59" value="${p.objectifMinutes ? p.objectifMinutes % 60 : ''}"></label></div><p class="note">Laisse vide si tu veux surtout finir.</p></fieldset>`;
const ouiNon = (n, t, v) => h`<fieldset><legend>${t}</legend>${radio(n, [['non', 'Non'], ['oui', 'Oui']], v === undefined ? undefined : v ? 'oui' : 'non')}</fieldset>`;
const chSante = (s) => h`${ouiNon('symptomes', 'As-tu eu récemment une douleur dans la poitrine, un malaise à l\'effort ou un essoufflement anormal ?', s.symptomes)}${ouiNon('maladie', 'As-tu une maladie du cœur, des reins ou du métabolisme, comme le diabète ?', s.maladie)}${ouiNon('signesDeficit', 'As-tu une fatigue qui dure, une fracture de fatigue récente ou une disparition de tes règles ?', s.signesDeficit)}<label class="coche"><input type="checkbox" name="avisMedical" ${s.avisMedical ? { [brut]: 'checked' } : ''}> Un médecin m'a autorisé à m'entraîner de façon intense</label>`;
const ms = (n, t) => h`<fieldset><legend>${t}</legend><div class="duo"><label>min<input type="number" name="${n}_m" min="0" max="30"></label><label>s<input type="number" name="${n}_s" min="0" max="59"></label></div></fieldset>`;
const chTest = (s) => ({
  velo: h`<label>Vélo : puissance moyenne sur 20 minutes à fond (watts)<input type="number" name="p20" min="50" max="600"></label>`,
  natation: h`<p>Natation : tes temps à fond, le même jour.</p>${ms('t400', '400 m')}${ms('t200', '200 m')}`,
  course: h`<p>Course à pied : la distance parcourue à fond.</p><div class="duo"><label>En 3 minutes (mètres)<input type="number" name="c3" min="300" max="1400"></label><label>En 12 minutes (mètres)<input type="number" name="c12" min="1000" max="5000"></label></div>` })[s];

const f2o = (f) => Object.fromEntries(new FormData(f));
const lireDispo = (o) => ({ disponibilites: Object.fromEntries(J.map(([k]) => [k, +o[`d_${k}`]])), heuresMax: +o.heuresMax });
const lireCourse = (o) => ({ distance: o.distance, dateCourse: o.dateCourse, objectifMinutes: o.oh ? +o.oh * 60 + +(o.om || 0) : undefined });
const lireSante = (o) => ({ sante: { symptomes: o.symptomes === 'oui', maladie: o.maladie === 'oui', signesDeficit: o.signesDeficit === 'oui', avisMedical: !!o.avisMedical } });
function lireTests(o) {
  const t = {}, s = (n) => +(o[`${n}_m`] || 0) * 60 + +(o[`${n}_s`] || 0);
  if (o.p20) t.velo = { p20: +o.p20 };
  if (s('t400') || s('t200')) { if (!s('t400') || !s('t200')) throw new Error('Il faut les deux temps de natation, ou aucun.'); t.natation = { t400: s('t400'), t200: s('t200') }; }
  if (o.c3 || o.c12) { if (!o.c3 || !o.c12) throw new Error('Il faut les deux distances de course, ou aucune.'); t.course = { efforts: [{ m: +o.c3, s: 180 }, { m: +o.c12, s: 720 }] }; }
  return t;
}

// ---------- Premier plan ----------
let etape = 0, b = lire('brouillon') ?? { distance: 'M', dateCourse: '', sante: {}, historique: { heuresSemaine: 4, courseKmSemaine: 10, plusLongueCourseKm: 5 }, disponibilites: { lun: 0, mar: 60, mer: 60, jeu: 60, ven: 0, sam: 120, dim: 90 }, heuresMax: 7, tests: {}, age: '', poids: '', sexe: 'N' };
const ETAPES = [
  ['Ta course', () => chCourse(b), (o) => Object.assign(b, lireCourse(o))],
  ['Toi', () => h`<div class="duo"><label>Âge<input type="number" name="age" min="18" max="99" value="${b.age}" required></label><label>Poids (kg)<input type="number" name="poids" min="35" max="200" value="${b.poids}" required></label></div><label>Sexe<select name="sexe">${opt([['N', 'Je préfère ne pas répondre'], ['F', 'Femme'], ['H', 'Homme']], b.sexe)}</select></label><p class="note">Le poids sert aux conseils de nutrition et à l'estimation de ton temps. Le sexe sert seulement à un conseil médical.</p>`, (o) => Object.assign(b, { age: +o.age, poids: +o.poids, sexe: o.sexe })],
  ['Ton sport en ce moment', () => h`<p>Pense à une semaine normale du dernier mois. Une réponse honnête donne un départ sans blessure.</p><label>Heures de sport par semaine, en tout<select name="heuresSemaine">${opt([1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 15].map((x) => [x, x === 1 ? '1 heure ou moins' : `${x} heures`]), b.historique.heuresSemaine)}</select></label><label>Course à pied par semaine<select name="courseKmSemaine">${opt([[0, 'Je ne cours pas'], ...[5, 10, 15, 20, 30, 40, 50, 70].map((x) => [x, `environ ${x} km`])], b.historique.courseKmSemaine)}</select></label><label>Ta plus longue course des 30 derniers jours<select name="plusLongueCourseKm">${opt([[0, 'Aucune'], ...[2, 3, 5, 7, 10, 12, 15, 18, 21, 25].map((x) => [x, `${x} km`])], b.historique.plusLongueCourseKm)}</select></label>${chAllure(b)}`, (o) => { b.historique = { heuresSemaine: +o.heuresSemaine, courseKmSemaine: +o.courseKmSemaine, plusLongueCourseKm: +o.plusLongueCourseKm }; b.allureFacile = +o.allureFacile || undefined; if (!b.dispoVue) { b.dispoVue = true; b.heuresMax = [4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 16, 20].find((x) => x >= b.historique.heuresSemaine * 1.25); b.disponibilites = A.adapterDispo(b.disponibilites, b.heuresMax); } }],
  ['Ton temps libre', () => h`<p>Combien de temps peux-tu donner chaque jour ? C'est une proposition, à corriger. Tu pourras la changer à tout moment.</p>${chDispo(b)}`, (o) => Object.assign(b, lireDispo(o))],
  ['Ta santé', () => h`<p>Ces réponses restent sur ton appareil.</p>${chSante(b.sante)}`, (o) => Object.assign(b, lireSante(o))],
  ['Tes repères', () => h`<p>Tu ne connais pas ces chiffres ? Passe cette étape : ton plan prévoira des tests simples.</p>${ouiNon('capteur', 'As-tu un capteur de puissance ou un home-trainer connecté ?', b.sansCapteur === undefined ? undefined : !b.sansCapteur)}<details><summary>J'ai des tests récents</summary>${['velo', 'natation', 'course'].map(chTest)}</details>`, (o) => { b.sansCapteur = o.capteur !== 'oui'; b.tests = lireTests(o); }],
];
function rendreAccueil() {
  if (etape === 0 && !b.vu) {
    const ex = intervalles('velo', 60, 20);
    $('#app').innerHTML = h`<main class="accueil"><div class="pitch"><p class="nom">${marque()}<strong>Mon plan triathlon</strong></p><h1>Un plan de triathlon qui s'adapte à ta vie</h1><p>Réponds à quelques questions. Tu reçois tes séances jour par jour, expliquées simplement. Un empêchement, une mauvaise nuit ? Le plan se réorganise.</p><div class="act"><button class="b1" data-a="commencer">Créer mon plan</button><button class="b2" data-a="restaurer">J'ai déjà une copie</button></div><p class="note">Pour les adultes, sur distance M ou 70.3. Ne remplace pas un avis médical.</p></div>
      <div class="exemple" aria-hidden="true"><p class="sur">Exemple de séance</p><article class="seance"><div class="tete"><div><p class="sport">${icone('velo')}Vélo</p><h3>${ex.nom}</h3></div><p class="dur"><b>1 h</b></p></div>${bande(ex, true)}${etapes(ex, {})}</article></div></main>`[brut]; return;
  }
  const [t, f] = ETAPES[etape];
  $('#app').innerHTML = h`<main class="form"><p class="nom">${marque()}<strong>Mon plan triathlon</strong></p><p class="prog">Étape ${etape + 1} sur ${ETAPES.length}</p><progress max="${ETAPES.length}" value="${etape + 1}" aria-hidden="true"></progress><h1 tabindex="-1">${t}</h1><form data-f="etape">${f()}<p class="err" role="alert" hidden></p><div class="act"><button class="b1">${etape === ETAPES.length - 1 ? 'Créer mon plan' : 'Continuer'}</button>${etape > 0 && h`<button type="button" class="b3" data-a="retour">Retour</button>`}</div></form></main>`[brut];
  scrollTo(0, 0); $('h1').focus();
}

// ---------- Envoi ----------
const api = (r, corps) => API[r]({ cle: cnx.cle, ...corps });
let envoiEnCours = false;
function planifierEnvoi() { clearTimeout(planifierEnvoi.t); if (cnx.cle && cnx.auto && etat) planifierEnvoi.t = setTimeout(envoyer, 2500); }
async function envoyer() {
  if (envoiEnCours) return planifierEnvoi();
  const v = A.aEnvoyer(etat, auj()), n = v.evenements.length + v.supprimer.length;
  if (!n) { cnx.statut = ''; return; }
  envoiEnCours = true; cnx.statut = 'Envoi en cours…'; if (page === 'reglages') rendre();
  try { const { ids } = await api('envoyer', v); etat = A.noterEnvoi(etat, v, ids); if (avant) avant = { ...avant, envoyes: etat.envoyes }; ecrire('etat', etat); cnx.statut = ''; if (!$('#toast.on button')) toast(n > 1 ? `${n} changements envoyés à Intervals.icu.` : 'Changement envoyé à Intervals.icu.'); }
  catch (e) { cnx.statut = `Envoi impossible : ${e.message}`; toast(cnx.statut); }
  envoiEnCours = false; if (page === 'reglages' && !dlg.open) rendre();
}
async function connecter(silence) {
  try { const r = await api('verifier'); cnx.plateformes = r.plateformes; cnx.seuils = r.seuils; cnx.statut = ''; } catch (e) { if (!silence) cnx.cle = null; throw e; }
}
let synchroEnCours = false, demande = false;
/** Synchronisation complète : calendrier distant, activités réelles, puis envoi des changements. */
async function synchroniser(manuel) {
  if (!cnx.cle || !etat || synchroEnCours) return;
  synchroEnCours = true; cnx.statut = 'Synchronisation en cours…'; if (page === 'reglages' && !dlg.open) rendre();
  let message = '', supprimees = [];
  try {
    if (!cnx.plateformes) await connecter(true);
    if (Object.values(etat.envoyes).some((v) => v.date >= auj())) {
      const { seances } = await api('calendrier', { depuis: auj(), jusqua: plus(etat.profil.dateCourse, 1) }), c = A.comparerCalendrier(etat, seances, auj()), refus = [];
      for (const m of c.deplacees) { try { const r = A.deplacer(etat, m.id, m.date, auj()); avant = etat; garder(r.etat); message = 'Séance déplacée comme dans Intervals.icu.'; } catch (e) { refus.push(m.id); message = `Déplacement refusé : ${e.message}`; } }
      if (refus.length) garder(A.renvoyer(etat, refus));
      supprimees = c.supprimees;
    }
    const debut = [plus(auj(), -21), plus(etat.base.date, 1)].sort().at(-1);
    if (debut <= auj()) {
      const { activites, strava } = await api('activites', { depuis: debut, jusqua: auj() }), vues = new Set(etat.vues ?? []), neuves = activites.filter((a) => !vues.has(a.id)); cnx.strava = strava;
      for (const a of neuves.filter((x) => x.sport === 'velo' || x.sport === 'course').slice(0, 15)) { const { flux } = await api('flux', { id: a.id }).catch(() => ({ flux: null })); if (flux) a.flux = flux; }
      if (neuves.length) integrer(neuves);
    }
    const v = A.aEnvoyer(etat, auj()); if (v.evenements.length || v.supprimer.length) { synchroEnCours = false; await envoyer(); synchroEnCours = true; }
    if (!cnx.statut.startsWith('Envoi impossible')) { cnx.statut = ''; cnx.dernier = new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }); synchroniser.t = Date.now(); if (message) toast(message); else if (manuel && !dlg.open) toast('Tout est synchronisé.'); }
  } catch (e) { cnx.statut = `Synchronisation impossible : ${e.message}`; if (manuel) toast(cnx.statut); }
  synchroEnCours = false; if (!dlg.open) rendre();
  supprimees = supprimees.filter((id) => seance(id)?.statut === 'prevue');
  if (supprimees.length && !dlg.open && (manuel || !demande)) { demande = true; const n = supprimees.length; ouvrir(n > 1 ? `${n} séances supprimées` : 'Une séance supprimée', h`<p>${n > 1 ? 'Elles ont été effacées' : 'Elle a été effacée'} de ton calendrier Intervals.icu. Que faire ici ?</p><ul>${supprimees.slice(0, 6).map((id) => h`<li>${SPORT[seance(id).sport]}, ${jourLong(seance(id).date).toLowerCase()}</li>`)}</ul><div class="act"><button class="b1" data-a="distretirer" data-l="${supprimees.join(' ')}">Retirer aussi du plan</button><button class="b2" data-a="distrenvoyer" data-l="${supprimees.join(' ')}">Renvoyer</button></div>`); }
}
/** Analyse des activités, adapte le plan et montre le bilan. */
function integrer(l) {
  const r = A.importer(etat, l, auj());
  if (!r.n) { garder(r.etat); return 0; }
  avant = etat; garder(r.etat); rendre();
  const b = r.bilans.slice(-4).reverse();
  if (dlg.open) { toast(`${r.n} activité${r.n > 1 ? 's' : ''} analysée${r.n > 1 ? 's' : ''}.`); return r.n; }
  ouvrir(r.n > 1 ? `${r.n} activités analysées` : 'Activité analysée', h`${b.map((x) => h`<div class="prop"><div class="aconf">${icone(x.sport)}<span class="quoi"><b>${SPORT[x.sport]}</b><small>${jourLong(x.date)}${x.libre && ', hors plan'}</small></span></div>${x.phrases.length > 0 && h`<p>${x.phrases.join(' ')}</p>`}${r.n === 1 && seance(x.id)?.sansRessenti && h`<button class="b2" data-a="fait" data-id="${x.id}">Dire comment c'était</button>`}</div>`)}
    ${r.changements.length ? h`<h3>Ce qui change dans ton plan</h3><ul class="puces">${r.changements.slice(0, 8).map((c) => h`<li>${c.texte}</li>`)}</ul>` : h`<p>${r.bilans.every((x) => x.verdict === 'conforme') ? 'Ton plan ne change pas : tu es dans le bon rythme.' : 'Rien à changer dans les deux prochains jours. C\'est compté pour la suite.'}</p>`}
    <div class="act"><button class="b1" data-a="fermer">D'accord</button><button class="b3" data-a="defaire">Revenir en arrière</button></div>`);
  return r.n;
}

// ---------- Actions ----------
function fichier(nom, contenu, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([contenu], { type })); a.download = nom; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
const nomFit = (x, i) => `${x.date}-${x.sport}${i === undefined ? '' : `-${i + 1}`}.fit`;
const ACT = {
  fermer, page: (d) => { page = d.p; rendre(); scrollTo(0, 0); },
  commencer: () => { b.vu = true; rendreAccueil(); }, retour: () => { etape--; rendreAccueil(); },
  defaire: () => { if (!avant) return; const { envoyes, vues } = etat; garder({ ...avant, envoyes, vues }); avant = null; fermer(); rendre(); toast('Retour en arrière effectué.'); },
  humeur: (d) => agir(() => A.humeur(etat, +d.n, auj()), 'C\'est noté, rien à changer.'),
  detail: (d) => ouvrir(jourLong(seance(d.id).date), carte(seance(d.id), { grand: true })),
  fait: (d) => {
    const x = seance(d.id);
    ouvrir(`${SPORT[x.sport]} : c'était comment ?`, h`<form data-f="fait" data-id="${x.id}"><fieldset><legend>L'effort ressenti</legend><div class="segm col">${[[2, 'Très facile'], [4, 'Facile'], [6, 'Moyen'], [8, 'Dur'], [10, 'Épuisant']].map(([v, t]) => h`<label><input type="radio" name="rpe" value="${v}" required><span>${t}</span></label>`)}</div></fieldset>
      <label>Durée réelle (minutes)<input type="number" name="minutes" value="${x.minutesFaites ?? x.minutes}" min="1" max="900" required></label><label class="coche"><input type="checkbox" name="douleur"> J'ai eu une douleur inhabituelle</label>
      ${x.test && !x.analyse?.testLu && h`<details open><summary>Résultat du test (facultatif)</summary>${chTest(x.sport)}</details>`}<button class="b1">Enregistrer</button></form>`);
  },
  rate: (d) => agir(() => A.marquerNonFaite(etat, d.id, auj()), 'C\'est noté. Tu n\'as rien à rattraper.'),
  toutfait: () => { avant = etat; const e = structuredClone(etat); for (const x of A.aConfirmer(e, auj())) { x.statut = 'faite'; x.minutesFaites = x.minutes; } garder(e); rendre(); toast('Séances confirmées.', true); },
  rienfait: () => agir(() => A.rienFait(etat, A.aConfirmer(etat, auj())[0].date, auj()), 'C\'est noté. Tu n\'as rien à rattraper.'),
  bouger: (d) => {
    const x = seance(d.id), l = A.joursPossibles(etat, x.id, auj()), M = { bon: 'Idéal', possible: 'Possible', non: 'Impossible' };
    ouvrir('Déplacer à quel jour ?', h`<p>${SPORT[x.sport]}, ${duree(x.minutes)}, prévue ${jourLong(x.date).toLowerCase()}.</p><div class="choixjours">${l.map((v) => h`<button data-a="allera" data-id="${x.id}" data-d="${v.date}" class="${v.niveau} ${v.conseille ? 'cons1' : ''}" ${v.niveau === 'non' ? { [brut]: 'disabled' } : ''}><b>${jourLong(v.date)}</b><span class="v">${v.conseille ? 'Conseillé' : M[v.niveau]}</span>${v.raisons.length > 0 && h`<small>${v.raisons.join(' ')}</small>`}</button>`)}</div>`);
  },
  allera: (d) => agir(() => A.deplacer(etat, d.id, d.d, auj()), 'Séance déplacée.'),
  passer: (d) => ouvrir('Que se passe-t-il ?', h`<div class="liste"><button class="b2" data-a="bouger" data-id="${d.id}">Je préfère un autre jour</button><button class="b2" data-a="oter" data-id="${d.id}" data-r="temps">Je n'ai pas le temps</button><button class="b2" data-a="oter" data-id="${d.id}" data-r="fatigue">Je suis trop fatigué</button><button class="b2" data-a="malade">Je suis malade ou j'ai mal</button><button class="b2" data-a="absence">Je serai absent plusieurs jours</button></div>`),
  oter: (d) => agir(() => A.annuler(etat, d.id, d.r, auj()), 'Séance retirée. Tu n\'as rien à rattraper.'),
  reprendre: (d) => agir(() => A.reprendre(etat, d.s, d.c, auj())),
  malade: () => ouvrir('Qu\'est-ce que tu as ?', h`<div class="liste"><button class="b2" data-a="grave">Douleur à la poitrine, malaise, palpitations ou essoufflement anormal</button><button class="b2" data-a="duree" data-r="fievre">Fièvre, courbatures partout, maux de ventre ou toux profonde</button><button class="b2" data-a="duree" data-r="leger">Petit rhume, sans fièvre</button><button class="b2" data-a="mal">Une douleur musculaire ou articulaire</button></div>`),
  grave: () => agir(() => A.suspendre(etat, auj())), lever: () => agir(() => A.lever(etat, auj()), 'Bon retour.'),
  mal: () => ouvrir('Quel sport te fait mal ?', h`<div class="liste">${Object.entries(SPORT).map(([k, t]) => h`<button class="b2" data-a="douleur" data-s="${k}">${t}</button>`)}</div>`),
  douleur: (d) => agir(() => A.douleur(etat, d.s, auj())),
  duree: (d) => ouvrir('Jusqu\'à quand, à ton avis ?', h`<p>Une estimation suffit. Tu pourras revenir la prolonger.</p><form data-f="absence" data-r="${d.r}"><input type="hidden" name="debut" value="${auj()}"><label>Dernier jour<input type="date" name="fin" min="${auj()}" max="${plus(etat.profil.dateCourse, -1)}" value="${plus(auj(), 2)}" required></label><button class="b1">Adapter mon plan</button></form>`),
  absence: () => ouvrir('Quand seras-tu absent ?', h`<p>Les séances importantes seront déplacées si possible. Les autres seront retirées.</p><form data-f="absence" data-r="indisponible"><label>Premier jour<input type="date" name="debut" min="${auj()}" value="${semaine > auj() ? semaine : auj()}" required></label><label>Dernier jour<input type="date" name="fin" min="${auj()}" value="${plus(semaine > auj() ? semaine : auj(), 2)}" required></label><button class="b1">Adapter mon plan</button></form>`),
  mois: (d) => { const [a, m] = mois.split('-').map(Number), t = (a * 12 + m - 1) + +d.n; mois = `${Math.floor(t / 12)}-${String(t % 12 + 1).padStart(2, '0')}-01`; rendre(); },
  moisici: () => { mois = auj().slice(0, 8) + '01'; jourChoisi = auj(); rendre(); }, choisir: (d) => { jourChoisi = d.d; rendre(); },
  versem: (d) => { mois = d.d.slice(0, 8) + '01'; jourChoisi = d.d; page = 'calendrier'; rendre(); scrollTo(0, 0); },
  semvol: (d) => { semaine = d.d; ACT.volume({ o: 'semaine' }); },
  theme: (d) => { filtre.theme = d.t; filtre.idees = false; rendre(); }, idees: () => { filtre.idees = !filtre.idees; rendre(); },
  fiche: async (d) => { await chargerFiches(); const f = FICHE[d.id]; if (f) ouvrir(f.titre, vueFiche(f)); },
  test: (d) => ouvrir('Nouveau test', h`<form data-f="tests">${chTest(d.s)}<button class="b1">Mettre à jour mes allures</button></form>`),
  modif: (d) => { const p = etat.profil; ouvrir({ dispo: 'Mes disponibilités', course: 'Ma course et mon objectif', sante: 'Ma santé', tests: 'Mes tests' }[d.m], d.m === 'tests' ? h`<form data-f="tests"><p>Remplis seulement ce que tu connais.</p>${['velo', 'natation', 'course'].map(chTest)}${!etat.seuils.course && chAllure(p)}<button class="b1">Mettre à jour mes allures</button></form>` : h`<form data-f="modif" data-m="${d.m}">${{ dispo: chDispo, course: chCourse, sante: (q) => chSante(q.sante) }[d.m](p)}<button class="b1">Recalculer mon plan</button></form>`); },
  volume: (d) => { volume.onglet = d.o ?? 'plan'; if (!dlg.open) volume.libre = null; ouvrir('Plus ou moins d\'heures', vueVolume()); },
  varsem: (d) => agir(() => A.choisirSemaine(etat, semaine, d.k, auj())),
  varplan: (d) => { const v = volume.plan.variantes[+d.i]; agir(() => A.changerSituation(etat, v.modif, auj())); },
  recalculer: () => agir(() => A.changerSituation(etat, {}, auj())), plustard: (d) => { garder(A.masquer(etat, d.k, auj())); rendre(); },
  repsseuils: () => agir(() => A.reprendreSeuils(etat, Object.fromEntries(Object.entries(seuilsUtiles()).filter(([k]) => !etat.seuils[k])), auj())),
  distretirer: (d) => agir(() => { let e = etat; for (const id of d.l.split(' ')) if (e.seances.find((x) => x.id === id)?.statut === 'prevue') e = A.annuler(e, id, 'temps', auj()).etat; return { etat: e, changements: [] }; }, 'Séances retirées du plan.'),
  distrenvoyer: (d) => { garder(A.renvoyer(etat, d.l.split(' '))); fermer(); toast('Les séances vont être renvoyées.'); if (!cnx.auto) envoyer(); },
  sync: () => synchroniser(true),
  fichieract: () => { const i = document.createElement('input'); i.type = 'file'; i.accept = '.fit,.zip'; i.multiple = true; i.onchange = async () => { try { const l = []; for (const f of i.files) { if (f.size > 4e7) throw new Error('Fichier trop volumineux.'); const o = new Uint8Array(await f.arrayBuffer()), z = /\.zip$/i.test(f.name) ? (await dezip(o)).filter((q) => /\.fit$/i.test(q.nom)).map((q) => q.octets) : [o]; if (!z.length) throw new Error('Aucun fichier .fit dans cette archive.'); for (const q of z) l.push(...activitesFit(q)); } const vieux = l.every((a) => a.date <= etat.base.date); if (!l.length) throw new Error('Aucune activité de natation, vélo ou course dans ce fichier.'); if (!integrer(l)) toast(vieux ? 'Cette activité date d\'avant ton plan.' : 'Cette activité est déjà prise en compte.'); } catch (e) { toast(e instanceof RangeError ? 'Fichier illisible.' : e.message); } }; i.click(); },
  fichier: (d) => { const x = seance(d.id), auto = cnx.cle && (cnx.plateformes?.Garmin || cnx.plateformes?.Coros);
    ouvrir('Envoyer sur ma montre', h`<p>${SPORT[x.sport]}, ${x.nom.toLowerCase()}, ${jourLong(x.date).toLowerCase()}.</p>
      <div class="prop"><h3>Automatique</h3><p>${auto ? 'Cette séance part toute seule vers ta montre, 7 jours avant.' : 'Le plus simple pour Garmin, Coros et MyWhoosh : relie tes comptes une fois, puis les séances partent seules.'}</p>${!auto && h`<button class="b1" data-a="relier">Relier mes comptes</button>`}</div>
      <div class="prop"><h3>Fichier pour Garmin, par câble</h3>${x.sport === 'natation' && h`<label>Longueur de ta piscine<select data-c="piscine">${opt([[25, '25 mètres'], [50, '50 mètres']], etat.profil.piscine ?? 25)}</select></label>`}<button class="b2" data-a="fit" data-id="${x.id}">Télécharger (.fit)</button><details><summary>Comment faire ?</summary><ol><li>Branche la montre à l'ordinateur avec son câble.</li><li>Copie le fichier dans son dossier GARMIN/NewFiles.</li><li>Débranche la montre : la séance apparaît dans ses entraînements.</li></ol><p>Le site Garmin Connect n'accepte pas ce fichier. Sans câble, utilise l'envoi automatique.</p></details></div>
      ${x.sport === 'velo' && h`<div class="prop"><h3>Fichier pour MyWhoosh ou Zwift</h3><button class="b2" data-a="zwo" data-id="${x.id}">Télécharger (.zwo)</button></div>`}
      <p class="note">Coros n'accepte pas de fichier de séance : utilise l'envoi automatique.${x.sport !== 'velo' && ' MyWhoosh reçoit seulement le vélo.'}</p>`); },
  installer: async () => { if (!invite) return; invite.prompt(); await invite.userChoice; invite = null; rendre(); },
  relier: () => { fermer(); page = 'reglages'; rendre(); scrollTo(0, 0); },
  fit: (d) => { const x = seance(d.id); fichier(nomFit(x), fitSeance(x, etat.seuils, { piscine: etat.profil.piscine ?? 25 }), 'application/octet-stream'); toast('Fichier téléchargé.'); },
  zipsem: (d) => { if (d?.d) semaine = d.d; const l = etat.seances.filter((x) => x.statut === 'prevue' && x.sport !== 'force' && x.date >= semaine && x.date <= plus(semaine, 6)); if (!l.length) return toast('Aucune séance à télécharger cette semaine.'); const enc = new TextEncoder(); fichier(`semaine-${semaine}.zip`, zip(l.flatMap((x, i) => [{ nom: `garmin/${nomFit(x, i)}`, octets: fitSeance(x, etat.seuils, { piscine: etat.profil.piscine ?? 25 }) }, ...(x.sport === 'velo' ? [{ nom: `mywhoosh-zwift/${nomFit(x, i).replace('.fit', '.zwo')}`, octets: enc.encode(zwo(x)) }] : [])])), 'application/zip'); toast(`${l.length} séances téléchargées, pour Garmin et MyWhoosh.`); },
  zwo: (d) => { const x = seance(d.id); fichier(`${x.date}-velo.zwo`, zwo(x), 'application/xml'); toast('Fichier téléchargé. Importe-le dans MyWhoosh ou Zwift.'); },
  sauver: () => fichier(`plan-triathlon-${auj()}.json`, JSON.stringify(etat), 'application/json'),
  restaurer: () => { const i = document.createElement('input'); i.type = 'file'; i.accept = '.json'; i.onchange = async () => { try { const e = JSON.parse(await i.files[0].text()); if (e.version !== 1 || !Array.isArray(e.seances) || !e.profil?.dateCourse || !e.base) throw 0; A.aEnvoyer(e, auj()); avant = etat; garder(e); rendre(); toast('Copie restaurée.'); } catch { toast('Ce fichier n\'est pas une copie valide.'); } }; i.click(); },
  effacer: () => ouvrir('Tout effacer ?', h`<p>Ton plan et ton historique seront supprimés de cet appareil, sans retour possible. Les séances déjà envoyées restent sur tes plateformes.</p><div class="act"><button class="b1" data-a="effacervrai">Effacer définitivement</button><button class="b2" data-a="fermer">Garder mon plan</button></div>`),
  effacervrai: () => { LS.clear(); sessionStorage.clear(); location.reload(); }, recommencer: () => ACT.effacer(),
  deconnecter: () => { LS.removeItem('cle'); sessionStorage.removeItem('cle'); cnx.cle = cnx.plateformes = cnx.seuils = cnx.dernier = null; cnx.statut = ''; rendre(); toast('Déconnecté.'); },
};
const FORM = {
  etape: (o, f) => { try { ETAPES[etape][2](o); const { vu, dispoVue, ...p } = b; ecrire('brouillon', b); if (etape < ETAPES.length - 1) { etape++; return rendreAccueil(); } garder(A.creerEtat({ ...p, dateDebut: auj() })); LS.removeItem('brouillon'); page = 'jour'; rendre(); scrollTo(0, 0); } catch (e) { const p = $('.err', f); p.textContent = e.message; p.hidden = false; } },
  fait: (o, f) => { const x = seance(f.dataset.id); let r; try { const t = x.test ? lireTests(o) : {}; r = A.valider(etat, x.id, { rpe: +o.rpe, minutes: +o.minutes, douleur: !!o.douleur }, auj()); if (Object.keys(t).length) { const s = A.enregistrerTests(r.etat, t, auj()); r = { etat: s.etat, changements: [...r.changements, ...s.changements] }; } } catch (e) { return erreur(e.message); } avant = etat; garder(r.etat); rendre(); bilanSeance(x.id, r.changements); },
  absence: (o, f) => agir(() => A.absence(etat, { debut: o.debut, fin: o.fin, raison: f.dataset.r }, auj())),
  tests: (o) => agir(() => { const t = lireTests(o); if (!Object.keys(t).length && +o.allureFacile && +o.allureFacile !== etat.profil.allureFacile) return A.changerSituation(etat, { allureFacile: +o.allureFacile }, auj()); if (!Object.keys(t).length) throw new Error('Remplis au moins un test.'); return A.enregistrerTests(etat, t, auj()); }),
  modif: (o, f) => agir(() => A.changerSituation(etat, { dispo: lireDispo, course: lireCourse, sante: lireSante }[f.dataset.m](o), auj())),
  heures: (o) => { volume.libre = +o.h; volume.onglet = 'plan'; ouvrir('Plus ou moins d\'heures', vueVolume()); },
  connecter: async (o, f) => { const bt = $('button', f); bt.disabled = true; cnx.cle = o.cle.trim(); try { await connecter(); (o.souvenir ? LS : sessionStorage).setItem('cle', cnx.cle); rendre(); toast('Connecté à Intervals.icu.'); synchroniser(true); } catch (e) { bt.disabled = false; erreur(e.message); } },
};
document.addEventListener('click', (e) => { const x = e.target.closest('[data-a]'); if (x) { e.preventDefault(); ACT[x.dataset.a]?.(x.dataset); } else if (e.target === dlg) fermer(); });
document.addEventListener('submit', (e) => { const f = e.target.closest('[data-f]'); if (f) { e.preventDefault(); FORM[f.dataset.f](f2o(f), f); } });
document.addEventListener('input', (e) => { if (e.target.id === 'q') { filtre.q = e.target.value; listeConseils(); } });
document.addEventListener('change', (e) => {
  if (e.target.dataset.c === 'piscine') garder({ ...etat, profil: { ...etat.profil, piscine: +e.target.value } });
  const f = e.target.form, t = f && $('.total', f); if (t) { const o = f2o(f); t.textContent = totalDispo(J.map(([k]) => +o[`d_${k}`]), +o.heuresMax, (etat?.profil ?? b).historique.heuresSemaine); }
  if (e.target.dataset.c === 'auto') { cnx.auto = e.target.checked; ecrire('auto', cnx.auto); planifierEnvoi(); } });

// Glisser-déposer (ordinateur) : les jours prennent la couleur du verdict
let glisse = null;
document.addEventListener('dragstart', (e) => { const x = e.target.closest?.('.puce[draggable=true]'); if (!x) return; glisse = x.dataset.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', glisse); const d0 = seance(glisse).date; for (const s of document.querySelectorAll('.cal-j')) if (s.dataset.date !== d0) { const v = A.evaluer(etat, glisse, s.dataset.date, auj()); s.classList.add('v-' + v.niveau); } });
document.addEventListener('dragover', (e) => { const s = e.target.closest?.('.cal-j'); if (glisse && s && (s.classList.contains('v-bon') || s.classList.contains('v-possible'))) e.preventDefault(); });
document.addEventListener('drop', (e) => { const s = e.target.closest?.('.cal-j'); if (!glisse || !s) return; e.preventDefault(); const id = glisse; glisse = null; if (s.dataset.date !== seance(id).date) agir(() => A.deplacer(etat, id, s.dataset.date, auj()), 'Séance déplacée.'); });
document.addEventListener('dragend', () => { glisse = null; for (const s of document.querySelectorAll('.cal-j')) s.classList.remove('v-bon', 'v-possible', 'v-non'); });

rendre(); chargerFiches();
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => {});
if (etat && cnx.cle) synchroniser();
document.addEventListener('visibilitychange', () => { if (!document.hidden && cnx.auto && Date.now() - (synchroniser.t ?? 0) > 3e5) synchroniser(); });
setInterval(() => { if (!document.hidden && cnx.auto && !dlg.open) synchroniser(); }, 9e5);
