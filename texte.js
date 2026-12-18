// Traduit les données du moteur en mots simples.
import { minutes as total } from './moteur/seances.js';
export const brut = Symbol('brut');
const ech = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const val = (x) => (Array.isArray(x) ? x.map(val).join('') : x === false || x == null ? '' : x[brut] !== undefined ? x[brut] : ech(x));
/** Gabarit HTML : toute valeur est échappée, sauf un autre gabarit. */
export const h = (t, ...v) => ({ [brut]: t.reduce((a, s, i) => a + val(v[i - 1]) + s) });
export const SPORT = { natation: 'Natation', velo: 'Vélo', course: 'Course à pied', force: 'Musculation' };
export const jourLong = (d) => maj(new Date(`${d}T00:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }));
export const jourCourt = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
export const maj = (t) => t[0].toUpperCase() + t.slice(1);
export const duree = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, '0')}` : ''}`);
export const nb = (x) => String(x).replace('.', ',');
const D = { natation: '<path d="M3 15q3-3 6 0t6 0 6 0M3 19.500q3-3 6 0t6 0 6 0M7 11l5-4 5 4"/><circle cx="18.500" cy="7" r="1.800"/>', velo: '<circle cx="6" cy="16" r="3.800"/><circle cx="18" cy="16" r="3.800"/><path d="M6 16l4-7h6l2 7M10 9l3 7h-7M15 6h2l-1 3M8.500 7h3"/>', course: '<circle cx="14.500" cy="4.500" r="1.900"/><path d="M6 10l4-2.500 4 1-2.500 5 3.500 3v5M11.500 13.500L9.500 17 5 18M14 8.500l2 3 3 .5"/>', force: '<path d="M4 9v6M7 6.500v11M17 6.500v11M20 9v6M7 12h10"/>' };
export const icone = (s) => ({ [brut]: `<span class="ico ${s}" aria-hidden="true"><svg viewBox="0 0 24 24">${D[s]}</svg></span>` });

export function effort(x) {
  if (x.test) return { mot: 'Test', k: 4 };
  if (x.sport === 'force') return { mot: 'Moyen', k: 2 };
  return x.dure ? { mot: 'Dur', k: 3, c: total(x, 3) >= 3 ? 3 : 2 } : total(x, 2) + total(x, 3) >= 5 ? { mot: 'Moyen', k: 2 } : { mot: 'Facile', k: 1 };
}
export const CONSIGNE = { 1: 'Tu dois pouvoir parler normalement du début à la fin.', 2: 'Soutenu : tu peux dire des phrases courtes.', 3: 'Intense : quelques mots au maximum pendant les efforts.', 4: 'Échauffe-toi bien, puis donne le meilleur de toi-même de façon régulière.' };
const allure = (v, m) => { const t = Math.round(m / v); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
export function cible(x, p, seuils) {
  if (!p.bas || p.texte.startsWith('Test')) return '';
  const s = seuils[x.sport];
  if (!s) return ['', 'facile, tu peux parler', 'soutenu, phrases courtes', 'intense, quelques mots'][p.zone];
  if (x.sport === 'velo') return `${Math.round(p.bas * s)} à ${Math.round(p.haut * s)} watts`;
  return x.sport === 'course' ? `${allure(s * p.haut, 1000)} à ${allure(s * p.bas, 1000)} par km` : `${allure(s * p.haut, 100)} à ${allure(s * p.bas, 100)} par 100 m`;
}
const temps = (p) => (p.m ? `${p.m} m` : p.s < 60 ? `${p.s} s` : p.s % 60 ? `${Math.floor(p.s / 60)} min ${p.s % 60}` : `${p.s / 60} min`);
export function etapes(x, seuils) {
  if (x.sport === 'force') return h`<p>${x.blocs[0].pas[0].texte}</p>`;
  const ligne = (p) => h`<li class="z${p.zone}"><b>${temps(p)}</b> <span>${p.texte}</span> <small>${cible(x, p, seuils)}</small></li>`;
  return h`<ol class="etapes">${x.blocs.map((b) => (b.fois > 1 ? h`<li class="rep"><b>${b.fois} fois</b><ul>${b.pas.map(ligne)}</ul></li>` : b.pas.map(ligne)))}</ol>`;
}
/** Profil de la séance : largeur = durée, hauteur = intensité. axe ajoute les repères de temps. */
export function bande(x, axe = false) {
  if (x.sport === 'force') return '';
  const l = x.blocs.flatMap((b) => Array.from({ length: b.fois }, () => b.pas).flat()), T = l.reduce((a, p) => a + p.s, 0);
  const haut = (p) => (!p.bas || p.texte === 'Repos' ? 8 : Math.round(Math.min(100, Math.max(22, ((p.bas + p.haut) / 2 - 0.4) / 0.8 * 100))));
  const min = Math.round(T / 60), pas = min > 150 ? 60 : min > 75 ? 30 : min > 40 ? 15 : 10, reperes = Array.from({ length: Math.floor((min - pas * 0.4) / pas) + 1 }, (_, i) => i * pas);
  return h`<div class="graph ${axe ? 'axe' : ''}" aria-hidden="true"><div class="bande">${l.map((p) => h`<i class="z${!p.bas || p.texte === 'Repos' ? 0 : p.zone}" style="flex-grow:${p.s};height:${haut(p)}%"></i>`)}</div>${axe && h`<div class="temps">${reperes.map((m) => h`<span style="left:${m / min * 100}%">${m}</span>`)}<span class="fin">${min} min</span></div>`}</div>`;
}
const T = { jour: '<path d="M4 11l8-6.500 8 6.500V19a1 1 0 0 1-1 1h-4.500v-5.500h-5V20H5a1 1 0 0 1-1-1z"/>', calendrier: '<rect x="4" y="5" width="16" height="15" rx="2.500"/><path d="M4 10h16M8.500 3v4M15.500 3v4M8 14h2M14 14h2M8 17h2"/>', progres: '<path d="M4 19h16M6 15l4-4 3 3 5-6"/><path d="M15 8h3v3"/>', conseils: '<path d="M5 4.500h9a3 3 0 0 1 3 3V20H8a3 3 0 0 1-3-3z"/><path d="M17 7.500h2V20h-2M9 9h5M9 12.500h5"/>', semaine: '<path d="M5 5v14M12 5v14M19 5v14"/>', plan: '<path d="M4 20h16M7 16v-4M12 16V6M17 16v-7"/>', reglages: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>', gauche: '<path d="M14.500 6l-6 6 6 6"/>', droite: '<path d="M9.500 6l6 6-6 6"/>', fermer: '<path d="M6.500 6.500l11 11M17.500 6.500l-11 11"/>', synchro: '<path d="M19 8a8 8 0 0 0-14 1M5 16a8 8 0 0 0 14-1M19 4v4h-4M5 20v-4h4"/>' };
export const trait = (n) => ({ [brut]: `<svg class="trait" viewBox="0 0 24 24" aria-hidden="true">${T[n]}</svg>` });
export const marque = () => ({ [brut]: '<svg class="marque" viewBox="0 0 24 24" aria-hidden="true"><rect class="natation" x="3" y="13" width="4.600" height="8" rx="1.200"/><rect class="velo" x="9.700" y="8" width="4.600" height="13" rx="1.200"/><rect class="course" x="16.400" y="3" width="4.600" height="18" rx="1.200"/></svg>' });
/** Niveau d'effort : trois barres et un mot. */
export const niveau = (x, mot) => { const e = effort(x); return h`<span class="eff k${e.k}"><i></i><i></i><i></i>${mot ?? e.mot}</span>`; };
