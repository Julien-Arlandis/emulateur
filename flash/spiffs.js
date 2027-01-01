// spiffs.js : fabrique l'image de la zone des jeux (système de fichiers SPIFFS d'ESP-IDF, réglages par défaut).
// Donne, à l'octet près, le même résultat que l'outil spiffsgen.py d'Espressif.
const PAGE = 256, BLOC = 4096, PAR_BLOC = BLOC / PAGE, NOM = 32, META = 4, ENTETE = 5, UTILE = PAGE - ENTETE;
const TABLE0 = ENTETE + 3 + 4 + 1 + NOM + META, PLACES0 = (PAGE - TABLE0) >> 1, PLACES = (PAGE - 8) >> 1;

// fichiers : [{ nom: '/roms/rock.zip', octets: Uint8Array }]
export function imageSpiffs(taille, fichiers) {
  const img = new Uint8Array(taille).fill(0xff), v = new DataView(img.buffer), blocs = taille / BLOC;
  let bloc = -1, page = PAR_BLOC;                         // page libre suivante dans le bloc en cours
  const u16 = (p, x) => v.setUint16(p, x, true);
  const suivante = (id, index) => {                       // réserve une page et la note dans l'index du bloc
    if (page >= PAR_BLOC) { if (++bloc >= blocs) throw new Error('Trop de jeux : ils ne tiennent pas sur la carte.'); page = 1; }
    u16(bloc * BLOC + (page - 1) * 2, index ? id ^ 0x8000 : id);
    return bloc * BLOC + page++ * PAGE;
  };
  fichiers.forEach(({ nom, octets }, i) => {
    const id = i + 1, n = new TextEncoder().encode(nom); let index, rang = 0, place = 0, reste = 0;
    if (n.length >= NOM) throw new Error(`Nom de jeu trop long : ${nom}`);
    const ouvre = () => {
      index = suivante(id, true); u16(index, id ^ 0x8000); u16(index + 2, rang); img[index + 4] = 0xf8;
      if (rang === 0) { v.setUint32(index + 8, octets.length, true); img[index + 12] = 1; img.fill(0, index + 13, index + TABLE0); img.set(n, index + 13); place = TABLE0; reste = PLACES0; }
      else { place = 8; reste = PLACES; }
      rang++;
    };
    ouvre();
    for (let p = 0, k = 0; p < octets.length; p += UTILE, k++) {
      if (!reste) ouvre();
      const d = suivante(id, false); u16(d, id); u16(d + 2, k); img[d + 4] = 0xfc; img.set(octets.subarray(p, p + UTILE), d + ENTETE);
      u16(index + place, d / PAGE); place += 2; reste--;
    }
  });
  for (let b = 0; b < blocs; b++) u16(b * BLOC + PAGE - 4, (0x20140529 ^ PAGE ^ (blocs - b)) & 0xffff);   // marque de chaque bloc
  return img;
}
