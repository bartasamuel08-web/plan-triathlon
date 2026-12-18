// Échanges avec Intervals.icu, directement depuis le navigateur (Intervals.icu l'autorise).
// La clé reste sur l'appareil : elle n'est envoyée qu'à Intervals.icu.
const local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
// Adresse remplaçable pour les tests, seulement en local : ?intervals=http://localhost:4199
const BASE = (local && new URLSearchParams(location.search).get('intervals')) || 'https://intervals.icu';
const SPORT = { Ride: 'velo', VirtualRide: 'velo', GravelRide: 'velo', MountainBikeRide: 'velo', Run: 'course', VirtualRun: 'course', TrailRun: 'course', Swim: 'natation', OpenWaterSwim: 'natation', WeightTraining: 'force' };
const DATE = /^\d{4}-\d\d-\d\d$/;

async function intervals(cle, methode, chemin, corps, racine = false) {
  if (typeof cle !== 'string' || !/^[\w-]{8,100}$/.test(cle)) throw new Error('Cette clé ne ressemble pas à une clé Intervals.icu.');
  if (!navigator.onLine) throw new Error('Pas de connexion internet.');
  let r;
  try {
    r = await fetch(`${BASE}/api/v1${racine ? '' : '/athlete/0'}${chemin}`, { method: methode, signal: AbortSignal.timeout(20000), credentials: 'omit', referrerPolicy: 'no-referrer',
      headers: { authorization: `Basic ${btoa(`API_KEY:${cle}`)}`, ...(corps ? { 'content-type': 'application/json' } : {}) }, body: corps && JSON.stringify(corps) });
  } catch { throw new Error('Intervals.icu ne répond pas. Réessaie dans un moment.'); }
  if (r.status === 401 || r.status === 403) throw new Error('Clé refusée par Intervals.icu. Vérifie que tu l\'as copiée en entier.');
  if (r.status === 429) throw new Error('Trop de demandes à Intervals.icu. Réessaie dans quelques minutes.');
  if (!r.ok) throw new Error(`Intervals.icu a répondu par une erreur (${r.status}).`);
  return r.json().catch(() => ({}));
}

export const API = {
  async verifier({ cle }) {
    const a = await intervals(cle, 'GET', '');
    const l = Array.isArray(a.sportSettings) ? a.sportSettings : [], de = (t) => l.find((x) => x.types?.includes(t)) ?? {};
    return { plateformes: { Garmin: !!a.icu_garmin_upload_workouts, Coros: !!a.coros_upload_workouts, Wahoo: !!a.wahoo_upload_workouts, Zwift: !!a.zwift_upload_workouts, Suunto: !!a.suunto_upload_workouts },
      seuils: { velo: de('Ride').ftp || null, course: de('Run').threshold_pace || null, natation: de('Swim').threshold_pace || null } };
  },
  async envoyer({ cle, evenements = [], supprimer = [] }) {
    const ids = {};
    if (supprimer.length) await intervals(cle, 'PUT', '/events/bulk-delete', supprimer.map((s) => (Number.isInteger(s.id) ? { id: s.id } : { external_id: String(s.cle) })));
    for (let i = 0; i < evenements.length; i += 100) for (const e of await intervals(cle, 'POST', '/events/bulk?upsert=true&upsertOnUid=false&updatePlanApplied=false', evenements.slice(i, i + 100))) if (e.external_id) ids[e.external_id] = e.id;
    return { ids };
  },
  async activites({ cle, depuis, jusqua }) {
    if (![depuis, jusqua].every((d) => DATE.test(d))) throw new Error('Dates invalides.');
    const l = await intervals(cle, 'GET', `/activities?oldest=${depuis}&newest=${jusqua}T23:59:59`);
    if (!Array.isArray(l)) throw new Error('Activités illisibles.');
    // Les activités venues de Strava sont écartées : ses conditions limitent leur réutilisation.
    const strava = l.filter((a) => a.source === 'STRAVA').length;
    return { strava, activites: l.filter((a) => SPORT[a.type] && a.source !== 'STRAVA' && a.moving_time).map((a) => ({ id: String(a.id), date: String(a.start_date_local).slice(0, 10), sport: SPORT[a.type], minutes: Math.round(a.moving_time / 60),
      km: a.distance ? Math.round(a.distance / 10) / 100 : undefined, fc: a.average_heartrate ?? undefined, watts: a.icu_average_watts ?? undefined, evenement: a.paired_event_id ?? undefined, source: a.source, rpe: a.icu_rpe >= 1 && a.icu_rpe <= 10 ? a.icu_rpe : undefined })) };
  },
  /** Mesures seconde par seconde d'une activité, pour l'analyser ici. */
  async flux({ cle, id }) {
    if (!/^i?\d{1,20}$/.test(id ?? '')) throw new Error('Activité inconnue.');
    const l = await intervals(cle, 'GET', `/activity/${id}/streams.json?types=time,watts,heartrate,velocity_smooth`, undefined, true);
    const de = (t) => (Array.isArray(l) ? l.find((x) => x.type === t)?.data : undefined), t = de('time');
    if (!Array.isArray(t)) return { flux: null };
    const serie = (n) => { const d = de(n); return Array.isArray(d) && d.length === t.length ? d : t.map(() => null); };
    return { flux: { t, w: serie('watts'), fc: serie('heartrate'), v: serie('velocity_smooth') } };
  },
  /** Séances de ce plan présentes dans le calendrier distant. */
  async calendrier({ cle, depuis, jusqua }) {
    if (![depuis, jusqua].every((d) => DATE.test(d))) throw new Error('Dates invalides.');
    const l = await intervals(cle, 'GET', `/events?oldest=${depuis}&newest=${jusqua}&category=WORKOUT`);
    if (!Array.isArray(l)) throw new Error('Calendrier illisible.');
    return { seances: l.filter((x) => String(x.external_id ?? '').startsWith('coach-')).map((x) => ({ cle: x.external_id, id: x.id, date: String(x.start_date_local).slice(0, 10) })) };
  },
};
