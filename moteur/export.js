import { RPE, minutes } from './seances.js';
import { allure } from './zones.js';
const xml = (t) => String(t).replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));
const TYPE = { velo: 'Ride', course: 'Run', natation: 'Swim', force: 'WeightTraining' };
const duree = (s) => { const m = Math.floor(s / 60), r = Math.round(s % 60); return `${m ? `${m}m` : ''}${r || !m ? `${r}s` : ''}`; };
// Watts et allures réels : les pourcentages dépendraient des seuils saisis dans Intervals.icu
const cibleReelle = (sport, x, s) => (sport === 'velo' ? `${Math.round(x.bas * s)}-${Math.round(x.haut * s)}w` : sport === 'course' ? `${allure(x.haut * s, 1000)}-${allure(x.bas * s, 1000)}/km Pace` : `${allure(x.haut * s, 100)}-${allure(x.bas * s, 100)}/100m Pace`);

/** Fichier .zwo (Zwift, MyWhoosh) d'une séance de vélo. Puissances en fraction de FTP : régler la FTP dans la plateforme. */
export function zwo(se) {
  if (se.sport !== 'velo') throw new Error('Le format ZWO est réservé au vélo.');
  const p = (x) => ((x.bas + x.haut) / 2).toFixed(3), c = [];
  for (const b of se.blocs) {
    if (b.fois > 1 && b.pas.length === 2) c.push(`    <IntervalsT Repeat="${b.fois}" OnDuration="${b.pas[0].s}" OffDuration="${b.pas[1].s}" OnPower="${p(b.pas[0])}" OffPower="${p(b.pas[1])}"/>`);
    else for (let i = 0; i < b.fois; i++) for (const x of b.pas) c.push(x.texte.startsWith('Test') ? `    <FreeRide Duration="${x.s}" FlatRoad="1"/>` : `    <SteadyState Duration="${x.s}" Power="${p(x)}"/>`);
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<workout_file>\n  <author>Coach triathlon</author>\n  <name>${xml(`${se.date} ${se.nom}`)}</name>\n  <description>${xml(se.but)}</description>\n  <sportType>bike</sportType>\n  <tags/>\n  <workout>\n${c.join('\n')}\n  </workout>\n</workout_file>\n`;
}

/** Texte structuré d'Intervals.icu. Sans seuil connu, pas de cible chiffrée : ressenti seulement. */
export function texteIntervals(se, seuil) {
  const l = [se.but + '.'];
  if (se.nutrition) l.push(`Nutrition : ${se.nutrition}`);
  if (se.sport === 'force') return [...l, se.blocs[0].pas[0].texte].join('\n');
  const z = Math.max(...se.blocs.flatMap((b) => b.pas.map((x) => x.zone)));
  l.push(`Ressenti : ${RPE[z]}${z > 1 ? ' sur les efforts' : ''}.`);
  for (const b of se.blocs) {
    l.push('', ...(b.fois > 1 ? [`${b.fois}x`] : []));
    for (const x of b.pas) {
      const cible = x.bas && seuil && !x.texte.startsWith('Test') ? ` ${cibleReelle(se.sport, x, seuil)}` : '';
      l.push(`- ${x.texte.replace(/\d/g, '').trim()} ${x.m ? `${x.m}mtr` : duree(x.s)}${cible}`);
    }
  }
  return l.join('\n').trim();
}

/** Un événement Intervals.icu. L'identifiant ne dépend pas de la date : déplacer une séance met à jour la même entrée. */
export const evenement = (se, seuils, cle) => ({ category: 'WORKOUT', start_date_local: `${se.date}T00:00:00`, type: TYPE[se.sport], name: se.nom,
  description: texteIntervals(se, seuils[se.sport]), moving_time: Math.round(minutes(se) * 60), external_id: cle });

/** Corps de requête pour POST /api/v1/athlete/0/events/bulk?upsert=true. Rien n'est envoyé ici. */
export const evenementsIntervals = (plan) => numeroter(plan).map((se) => evenement(se, plan.seuils, `coach-${plan.dateCourse}-${se.id}`));

/** Met les séances à plat avec un identifiant stable. */
export function numeroter(plan, gen = 1) {
  return plan.semaines.flatMap((w) => { const n = {}; return w.seances.map((se) => ({ ...se, id: `g${gen}-s${w.numero}-${se.sport}-${(n[se.sport] = (n[se.sport] ?? 0) + 1)}`, phase: w.phase, allegeeSemaine: w.allegee })); });
}
