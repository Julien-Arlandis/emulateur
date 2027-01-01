// identite.js : pour quelle carte un programme est fait, et quelle carte on a devant soi. Format : moteur80/carte/IDENTITE.md
export const ESSAI = 0xffff, ADRESSE = 0xfff000, FUSES = 0x6000707c;      // FUSES : bloc 3 de l'ESP32-S3
const FAMILLES = { 1: 'Gottlieb System 80, 80A et 80B' };
const crc16 = o => { let c = 0xffff; for (const x of o) { c ^= x << 8; for (let i = 0; i < 8; i++) c = (c & 0x8000 ? c << 1 ^ 0x1021 : c << 1) & 0xffff; } return c; };

// 25 octets. source : « aucune », « illisible », ou celle donnée.
export function decode(o, source) {
  const d = o.subarray(0, 25), v = new DataView(d.buffer, d.byteOffset, 25);
  if (d.every(x => x === 0) || d.every(x => x === 255)) return { source: 'aucune' };
  if (d[0] !== 1 || crc16(d.subarray(0, 23)) !== v.getUint16(23, true)) return { source: 'illisible' };
  return { source, famille: v.getUint16(1, true), revision: d[3], licence: v.getUint32(4, true) };
}
// Par USB : les fuses d'abord, sinon l'identité effaçable. lisRegistre(adresse), lisMemoire(adresse, taille)
export async function lisParUsb(lisRegistre, lisMemoire) {
  const m = new Uint32Array(7); for (let k = 0; k < 7; k++) m[k] = await lisRegistre(FUSES + 4 * k);
  const f = decode(new Uint8Array(m.buffer), 'fuses'); if (f.source !== 'aucune') return f;
  const e = decode(await lisMemoire(ADRESSE, 28), 'flash'); return e.source === 'illisible' ? { source: 'aucune' } : e;
}
// Ce qu'un programme annonce, ou null : [{ famille, min, max }]
export function cartesDe(programme) {
  const P = 288; if (programme.length < P + 44 || new TextDecoder().decode(programme.subarray(P, P + 8)) !== 'FLIPCART' || programme[P + 8] !== 1) return null;
  const v = new DataView(programme.buffer, programme.byteOffset + P + 12, 32);
  return Array.from({ length: Math.min(8, programme[P + 9]) }, (_, k) => ({ famille: v.getUint16(4 * k, true), min: v.getUint8(4 * k + 2), max: v.getUint8(4 * k + 3) }));
}
// « oui », « inconnu » (carte sans identité, à confirmer) ou « non » : la même règle que la carte, identite.c
export function accord(id, cartes) {
  if (id.source === 'aucune') return 'inconnu';
  if (id.source === 'illisible') return 'non';
  if (id.source === 'flash' && id.famille === ESSAI) return 'oui';
  return (cartes || []).some(c => c.famille === id.famille && id.revision >= c.min && id.revision <= c.max) ? 'oui' : 'non';
}
export const nomFamille = f => FAMILLES[f] || `modèle n° ${f}`;
export const nomCartes = cartes => cartes?.length ? cartes.map(c => nomFamille(c.famille) + (c.min > 1 || c.max < 255 ? `, révision ${c.min}${c.max > c.min ? ` à ${c.max}` : ''}` : '')).join(' ; ') : null;
export const nomIdentite = id => id.source === 'aucune' ? 'pas encore identifiée' : id.source === 'illisible' ? 'identité illisible' : id.famille === ESSAI ? 'carte d’essai' : `${nomFamille(id.famille)}, révision ${id.revision}` + (id.licence ? `, licence n° ${id.licence}` : '');
export const refus = (id, cartes) => id.source === 'illisible' ? 'L’identité gravée dans cette carte est illisible. Je n’installe rien.' : `Ce programme n’est pas fait pour cette carte. La carte : ${nomIdentite(id)}. Le programme : ${nomCartes(cartes) || 'il n’annonce aucune carte'}. Je n’installe rien.`;
