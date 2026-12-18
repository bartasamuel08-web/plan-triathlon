// Fichiers FIT (Garmin, Coros…) : écrit une séance planifiée, lit une activité enregistrée. Aucune dépendance.
const EPOQUE = 631065600; // 31/12/1989 en secondes Unix
const TABLE = [0x0000, 0xCC01, 0xD801, 0x1400, 0xF001, 0x3C00, 0x2800, 0xE401, 0xA001, 0x6C00, 0x7800, 0xB401, 0x5000, 0x9C01, 0x8801, 0x4400];
export function crcFit(o, crc = 0) { for (const b of o) { let t = TABLE[crc & 15]; crc = (crc >> 4) & 0x0fff; crc = crc ^ t ^ TABLE[b & 15]; t = TABLE[crc & 15]; crc = (crc >> 4) & 0x0fff; crc = crc ^ t ^ TABLE[(b >> 4) & 15]; } return crc; }
const utf = new TextEncoder();
const texte = (t, max) => { let s = String(t); while (utf.encode(s).length > max - 1) s = s.slice(0, -1); const o = new Uint8Array(max); o.set(utf.encode(s)); return o; };

// Types : [code FIT, octets]
const T = { enum: [0x00, 1], u16: [0x84, 2], u32: [0x86, 4], u32z: [0x8C, 4], txt: [0x07, 0] };
function ecrivain() {
  const o = [], def = {};
  const num = (v, n) => { for (let i = 0; i < n; i++) o.push(Math.floor(v / 2 ** (8 * i)) & 255); };
  return { o, message(local, global, champs) {
    const sig = champs.map(([n, t, v]) => [n, t === 'txt' ? v.length : T[t][1], T[t][0]]);
    const cle = JSON.stringify([global, sig]);
    if (def[local] !== cle) { def[local] = cle; o.push(0x40 | local, 0, 0); num(global, 2); o.push(sig.length); for (const s of sig) o.push(...s); }
    o.push(local);
    for (const [, t, v] of champs) if (t === 'txt') o.push(...v); else num(v, T[t][1]);
  } };
}
const SPORT = { course: [1, 0], velo: [2, 0], natation: [5, 17] };
const INT = { effort: 0, repos: 1, echauffement: 2, retour: 3 };
const allure = (v, m) => { const t = Math.round(m / v); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };

/** Séance structurée pour montre ou compteur. piscine : 25 ou 50 m. quand : Date de création. */
export function fitSeance(x, seuils, { piscine = 25, quand = new Date() } = {}) {
  if (!SPORT[x.sport]) throw new Error('La musculation n\'a pas de fichier pour montre.');
  const s = seuils[x.sport], w = ecrivain(), pas = [], [sport, sous] = SPORT[x.sport];
  const un = (p, bloc, dernier) => {
    const repos = /^(Repos|Récup|Souple|Marche)/.test(p.texte), test = p.texte.startsWith('Test');
    const intensite = repos ? INT.repos : bloc === 0 && p.zone <= 1 && x.blocs.length > 1 ? INT.echauffement : dernier && p.zone <= 1 && x.blocs.length > 1 ? INT.retour : INT.effort;
    let type = 2, bas = 0, haut = 0, note = p.zone <= 1 ? 'Facile' : p.zone === 2 ? 'Soutenu' : 'Intense';
    if (s && p.bas && !test) {
      if (x.sport === 'velo') { type = 4; bas = Math.round(p.bas * s) + 1000; haut = Math.round(p.haut * s) + 1000; note += ` ${bas - 1000}-${haut - 1000} W`; }
      else if (x.sport === 'course') { type = 0; bas = Math.round(p.bas * s * 1000); haut = Math.round(p.haut * s * 1000); note += ` ${allure(p.haut * s, 1000)}-${allure(p.bas * s, 1000)}/km`; }
      else note += ` ${allure(p.haut * s, 100)}-${allure(p.bas * s, 100)}/100 m`; // cible d'allure en natation : en note seulement
    }
    pas.push({ nom: p.texte, dt: p.m ? 1 : 0, dv: p.m ? p.m * 100 : p.s * 1000, type, tv: 0, bas, haut, intensite, note });
  };
  x.blocs.forEach((b, i) => {
    const debut = pas.length; for (const p of b.pas) un(p, i, i === x.blocs.length - 1);
    if (b.fois > 1) pas.push({ nom: '', dt: 6, dv: debut, type: 2, tv: b.fois, bas: 0, haut: 0, intensite: 0, note: '' });
  });
  const t = Math.floor(quand.getTime() / 1000) - EPOQUE;
  w.message(0, 0, [[0, 'enum', 5], [1, 'u16', 255], [2, 'u16', 0], [3, 'u32z', (t % 0xfffffffe) + 1], [4, 'u32', t]]);
  w.message(1, 26, [[4, 'enum', sport], [11, 'enum', sous], [5, 'u32z', 32], [6, 'u16', pas.length], [8, 'txt', texte(`${x.date.slice(8)}/${x.date.slice(5, 7)} ${x.nom}`, 40)], ...(x.sport === 'natation' ? [[14, 'u16', piscine * 100], [15, 'enum', 0]] : [])]);
  pas.forEach((p, i) => w.message(2, 27, [[254, 'u16', i], [0, 'txt', texte(p.nom, 24)], [1, 'enum', p.dt], [2, 'u32', p.dv], [3, 'enum', p.type], [4, 'u32', p.tv], [5, 'u32', p.bas], [6, 'u32', p.haut], [7, 'enum', p.intensite], [8, 'txt', texte(p.note, 48)]]));
  const n = w.o.length, tete = [14, 0x10, 0x54, 0x08, n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >> 24) & 255, 0x2E, 0x46, 0x49, 0x54], c = crcFit(tete);
  const tout = [...tete, c & 255, c >> 8, ...w.o], k = crcFit(tout);
  return new Uint8Array([...tout, k & 255, k >> 8]);
}

/** Lit tous les messages d'un fichier FIT : [{ n, t, c: { champ: valeur } }]. */
export function lireFit(octets) {
  const v = new DataView(octets.buffer, octets.byteOffset, octets.byteLength), h = octets[0];
  if (octets.length < 14 || (h !== 12 && h !== 14) || String.fromCharCode(...octets.slice(8, 12)) !== '.FIT') throw new Error('Ce n\'est pas un fichier FIT.');
  const fin = Math.min(h + v.getUint32(4, true), octets.length), defs = {}, out = [];
  let i = h, temps = 0;
  const L = { 0: ['getUint8', 1, 255], 1: ['getInt8', 1, 127], 2: ['getUint8', 1, 255], 3: ['getInt16', 2, 32767], 4: ['getUint16', 2, 65535], 5: ['getInt32', 4, 2147483647], 6: ['getUint32', 4, 4294967295], 8: ['getFloat32', 4, NaN], 9: ['getFloat64', 8, NaN], 10: ['getUint8', 1, 0], 11: ['getUint16', 2, 0], 12: ['getUint32', 4, 0], 13: ['getUint8', 1, 255] };
  try {
    while (i < fin) {
      const b = octets[i++], court = b & 0x80, local = court ? (b >> 5) & 3 : b & 15;
      if (!court && b & 0x40) {
        const le = octets[i + 1] === 0, n = v.getUint16(i + 2, le), k = octets[i + 4], f = []; i += 5;
        for (let j = 0; j < k; j++, i += 3) f.push([octets[i], octets[i + 1], octets[i + 2] & 31]);
        let dev = 0; if (b & 0x20) { const d = octets[i++]; for (let j = 0; j < d; j++, i += 3) dev += octets[i + 1]; }
        defs[local] = { n, le, f, dev }; continue;
      }
      const d = defs[local]; if (!d) throw 0;
      const c = {};
      for (const [num, taille, type] of d.f) { const l = L[type]; if (l && taille === l[1]) { const x = v[l[0]](i, d.le); if (x !== l[2] && !Number.isNaN(x)) c[num] = x; } i += taille; }
      i += d.dev;
      if (court) { const o = b & 31; temps += (o - (temps & 31) + 32) & 31; c[253] = temps; } else if (c[253] !== undefined) temps = c[253];
      out.push({ n: d.n, c });
    }
  } catch { if (!out.some((m) => m.n === 18)) throw new Error('Fichier FIT incomplet ou abîmé.'); }
  return out;
}
const SPORTS = { 1: 'course', 2: 'velo', 5: 'natation' };

/** Activités d'un fichier FIT (plusieurs si c'est un enchaînement), au format commun de l'analyse. */
export function activitesFit(octets) {
  const m = lireFit(octets), fichier = m.find((x) => x.n === 0)?.c;
  if (fichier && fichier[0] !== undefined && fichier[0] !== 4) throw new Error('Ce fichier FIT n\'est pas une activité enregistrée.');
  const act = m.find((x) => x.n === 34)?.c, decal = act?.[5] !== undefined && act[253] !== undefined ? act[5] - act[253] : -new Date().getTimezoneOffset() * 60;
  return m.filter((x) => x.n === 18).map(({ c: s }) => {
    const t0 = s[2] ?? s[253] - (s[7] ?? 0) / 1000, t1 = t0 + (s[7] ?? s[8] ?? 0) / 1000 + 1, flux = { t: [], w: [], fc: [], v: [] };
    for (const { c } of m.filter((x) => x.n === 20 && x.c[253] >= t0 && x.c[253] <= t1)) { flux.t.push(c[253] - t0); flux.w.push(c[7] ?? null); flux.fc.push(c[3] ?? null); const v = c[73] ?? c[6]; flux.v.push(v === undefined ? null : v / 1000); }
    const tours = m.filter((x) => x.n === 19 && (x.c[2] ?? 0) >= t0 && (x.c[2] ?? 0) <= t1 && x.c[9] && x.c[8]).map(({ c }) => ({ m: c[9] / 100, s: c[8] / 1000 }));
    const min = Math.round((s[8] ?? s[7] ?? 0) / 60000);
    return { id: `fit-${t0}-${s[5] ?? 0}`, date: new Date((t0 + EPOQUE + decal) * 1000).toISOString().slice(0, 10), sport: s[5] === 10 || s[5] === 4 ? 'force' : SPORTS[s[5]], minutes: min, km: s[9] ? Math.round(s[9] / 1000) / 100 : undefined, fc: s[16], watts: s[20], tours, flux: flux.t.length ? flux : undefined, source: 'Fichier' };
  }).filter((a) => a.sport && a.minutes > 0);
}

// ---------- ZIP : regrouper les séances d'une semaine, ouvrir les exports Garmin ----------
let TC;
const crc32 = (o) => { TC ??= Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; }); let c = 0xFFFFFFFF; for (const b of o) c = TC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
export function zip(fichiers) {
  const p = [], rep = []; let pos = 0;
  for (const { nom, octets } of fichiers) {
    const n = utf.encode(nom), e = new DataView(new ArrayBuffer(30)), c = new DataView(new ArrayBuffer(46)), crc = crc32(octets);
    [[0, 0x04034b50, 4], [4, 20, 2], [6, 0x800, 2], [12, 33, 2], [14, crc, 4], [18, octets.length, 4], [22, octets.length, 4], [26, n.length, 2]].forEach(([o, v, t]) => e[t === 4 ? 'setUint32' : 'setUint16'](o, v, true));
    [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [8, 0x800, 2], [14, 33, 2], [16, crc, 4], [20, octets.length, 4], [24, octets.length, 4], [28, n.length, 2], [42, pos, 4]].forEach(([o, v, t]) => c[t === 4 ? 'setUint32' : 'setUint16'](o, v, true));
    p.push(new Uint8Array(e.buffer), n, octets); rep.push(new Uint8Array(c.buffer), n); pos += 30 + n.length + octets.length;
  }
  const t = rep.reduce((a, x) => a + x.length, 0), f = new DataView(new ArrayBuffer(22));
  f.setUint32(0, 0x06054b50, true); f.setUint16(8, fichiers.length, true); f.setUint16(10, fichiers.length, true); f.setUint32(12, t, true); f.setUint32(16, pos, true);
  const tout = [...p, ...rep, new Uint8Array(f.buffer)], r = new Uint8Array(pos + t + 22); let i = 0; for (const x of tout) { r.set(x, i); i += x.length; } return r;
}
/** Fichiers contenus dans un ZIP. */
export async function dezip(o) {
  const v = new DataView(o.buffer, o.byteOffset, o.byteLength); let f = o.length - 22;
  while (f >= 0 && v.getUint32(f, true) !== 0x06054b50) f--;
  if (f < 0) throw new Error('Archive ZIP illisible.');
  const out = []; let i = v.getUint32(f + 16, true);
  for (let k = v.getUint16(f + 10, true); k > 0 && out.length < 200; k--) {
    const meth = v.getUint16(i + 10, true), tc = v.getUint32(i + 20, true), taille = v.getUint32(i + 24, true), nl = v.getUint16(i + 28, true), loc = v.getUint32(i + 42, true), nom = new TextDecoder().decode(o.slice(i + 46, i + 46 + nl));
    if (taille > 5e7) throw new Error('Fichier trop volumineux.');
    const d = loc + 30 + v.getUint16(loc + 26, true) + v.getUint16(loc + 28, true), brut = o.slice(d, d + tc);
    if (meth === 0) out.push({ nom, octets: brut }); else if (meth === 8) out.push({ nom, octets: new Uint8Array(await new Response(new Blob([brut]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()) });
    i += 46 + nl + v.getUint16(i + 30, true) + v.getUint16(i + 32, true);
  }
  return out;
}
