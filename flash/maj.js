// maj.js : envoie un programme à la carte en Bluetooth, et survit aux coupures. Protocole : moteur80/carte/MAJ.md.
//   const c = new Carte(transportBluetooth(appareil)); await c.ouvre(); const e = await c.etat();
//   await c.metAJour(octets, { suivi(texte, part) {} });
// Les erreurs sont des Error dont le message peut être montré tel quel.
const S = n => `ab12000${n}-b5a3-f393-e0a9-e50e24dcca9e`;
export const NOM = 'flip-g80-esp32';
const dors = ms => new Promise(r => setTimeout(r, ms));
const limite = (p, ms, texte) => { let h; return Promise.race([p, new Promise((_, non) => { h = setTimeout(() => non(new Error(texte)), ms); })]).finally(() => clearTimeout(h)); };
const COUPE = 'La liaison Bluetooth a été coupée.';

export async function choisit() {
  if (!globalThis.navigator?.bluetooth) throw new Error('Ce navigateur ne sait pas parler en Bluetooth. Utilise Chrome ou Edge, sur ordinateur ou Android.');
  try { return await navigator.bluetooth.requestDevice({ filters: [{ name: NOM }], optionalServices: [S(1)] }); }
  catch (e) { throw new Error(e.name === 'NotFoundError' ? 'Aucune carte choisie.' : e.name === 'SecurityError' ? 'Le Bluetooth est bloqué dans cette page. Ouvre-la dans son propre onglet.' : 'Le Bluetooth ne répond pas. Vérifie qu’il est allumé.'); }
}

// Un transport : { ouvre(), ecrit(octets, sûr), ferme(), surLigne, surCoupure }
export function transportBluetooth(appareil) {
  const t = { surLigne() {}, surCoupure() {} }, dec = new TextDecoder(); let entree = null, morceau = '', file = Promise.resolve();
  appareil.addEventListener('gattserverdisconnected', () => { entree = null; t.surCoupure(); });
  const recu = e => {
    const v = e.target.value, d = new Uint8Array(v.buffer, v.byteOffset, v.byteLength); if (d[0] > 1) return;
    morceau += dec.decode(d.subarray(1)); if (d[0] !== 1) return;
    const l = morceau.split('\n'); morceau = ''; for (const x of l) if (x.trim()) t.surLigne(x.trim());
  };
  t.ouvre = async () => {
    morceau = ''; file = Promise.resolve();
    const s = await (await appareil.gatt.connect()).getPrimaryService(S(1)), out = await s.getCharacteristic(S(2)), e = await s.getCharacteristic(S(3));
    out.removeEventListener('characteristicvaluechanged', recu); out.addEventListener('characteristicvaluechanged', recu); await out.startNotifications(); entree = e;
  };
  // Une écriture à la fois : Web Bluetooth refuse deux opérations en même temps.
  t.ecrit = (o, sur) => file = file.catch(() => {}).then(() => { if (!entree) throw new Error(COUPE); return sur ? entree.writeValueWithResponse(o) : entree.writeValueWithoutResponse(o); });
  t.ferme = () => { entree = null; try { appareil.gatt.disconnect(); } catch {} };
  return t;
}

const REFUS = {
  essai: 'Le programme de la carte vient d’être installé et n’est pas encore confirmé. Reconnecte-toi et attends une minute.',
  decoupage: 'La mémoire de cette carte n’est pas préparée pour le Bluetooth. Installe d’abord le programme par USB.',
};
const ECHECS = { carte: 'Ce programme n’est pas fait pour cette carte. Elle l’a refusé et garde l’ancien.', confirmer: 'La carte n’a pas d’identité et attend ta confirmation. Recommence.', abime: 'Le programme est arrivé abîmé. La carte l’a refusé et garde l’ancien.', place: 'Ce programme est trop gros pour la carte.', fichier: 'Ce fichier n’est pas un programme pour la carte.', memoire: 'La carte n’arrive pas à écrire dans sa mémoire. Elle garde l’ancien programme.', silence: 'La carte n’a plus rien reçu pendant trois minutes. Elle garde l’ancien programme.' };

const ECHECS_JEU = { abime: 'Le jeu est arrivé abîmé. La carte l’a refusé.', plein: 'Il n’y a plus assez de place sur la carte. Retire un jeu, puis recommence.', fichier: 'Ce fichier n’est pas un .zip de ROM.', memoire: 'La carte n’arrive pas à ranger le jeu dans sa mémoire.', silence: 'La carte n’a plus rien reçu pendant trois minutes.' };
// Place prise sur la carte : SPIFFS ajoute environ 6 %, et la carte garde 8 Ko de marge.
const occupe = taille => Math.ceil(taille * 17 / 16);

export class Carte {
  constructor(t, { lent = 1 } = {}) {
    this.t = t; this.lent = lent; this.attentes = []; this.relie = false; this.surCoupure = () => {}; this.progres = () => {}; this.surJeu = () => {};
    t.surLigne = l => { if (l.startsWith('FW:')) this.version = l.slice(3); if (!l.startsWith('!maj:')) return;
      const q = Object.fromEntries(new URLSearchParams(l.slice(5))); if (q.rom) return this.surJeu(q); this.progres(q); this.attentes = this.attentes.filter(a => !(a.si(q) && (a.ok(q), true))); };
    t.surCoupure = () => { this.relie = false; for (const a of this.attentes) a.non(new Error(COUPE)); this.attentes = []; this.progres(null); this.surCoupure(); };
  }
  async ouvre() {
    const loin = 'La carte ne répond pas. Rapproche-toi et vérifie qu’elle est allumée.';
    try { await limite(this.t.ouvre(), 15000 * this.lent, loin); this.relie = true; }
    catch (e) { this.t.ferme(); throw e.message === loin ? e : new Error('Connexion impossible. Vérifie que la carte est allumée et qu’aucune autre page ne l’utilise.'); }
  }
  ferme() { this.relie = false; this.t.ferme(); }
  dit(l) { const o = new TextEncoder().encode(l), p = new Uint8Array(o.length + 1); p[0] = 1; p.set(o, 1); return this.t.ecrit(p, true); }
  attend(si, ms, texte) { let a; return limite(new Promise((ok, non) => { a = { si, ok, non }; this.attentes.push(a); }), ms * this.lent, texte).finally(() => { this.attentes = this.attentes.filter(x => x !== a); }); }
  async demande(l, si, ms, texte) { const p = this.attend(si, ms, texte); p.catch(() => {}); await this.dit(l); return p; }
  async demandeVersion() { await this.dit('@version:').catch(() => {}); for (let i = 0; i < 15 && !this.version; i++) await dors(100); }   // programmes d'avant la 4
  // null : programme trop ancien, qui ne connaît pas les mises à jour
  async etat() { for (let i = 0; i < 3; i++) { try { return await this.demande('@maj:etat', q => q.etat, 2500, 'muette'); } catch (e) { if (e.message !== 'muette') throw e; } } return null; }

  async retrouve(ms, suivi) {                 // la carte redémarre ou s'est éloignée
    const fin = Date.now() + ms * this.lent; suivi?.('Je retrouve la carte…');
    for (;;) {
      try { if (!this.relie) await this.ouvre(); const e = await this.etat(); if (e) return e; this.ferme(); } catch {}
      if (Date.now() > fin) throw new Error('La carte ne revient pas en Bluetooth. Éteins-la, rallume-la, puis reconnecte-toi : elle repart sur un programme qui marche.');
      await dors(1500);
    }
  }

  async prepare(suivi) {                      // la carte redémarre sans le jeu
    suivi('La carte arrête le jeu et se prépare…');
    try { const r = await this.demande('@maj:prepare', q => q.redemarre || q.refus || q.mode === '1', 5000, 'La carte ne répond pas.'); if (r.refus) throw new Error(REFUS[r.refus] || 'La carte refuse la mise à jour.'); if (r.redemarre) { await dors(1200 * this.lent); this.ferme(); } }
    catch (x) { if (x.message !== COUPE) throw x; }
  }
  async modeMaj(suivi) {
    for (let i = 0; i < 4; i++) { const e = this.relie ? await this.etat() : await this.retrouve(60000, suivi); if (e?.mode === '1') return; await this.prepare(suivi); await this.retrouve(60000, suivi); }
    if ((await this.etat())?.mode !== '1') throw new Error('La carte ne se prépare pas. Éteins-la, rallume-la, puis recommence.');
  }

  // Envoie un programme, ou un jeu si rom est donné. Rend l'emplacement du programme d'avant.
  async depose(octets, { suivi = () => {}, rom = '', force = false, quoi = 'Envoi du programme' } = {}) {
    const causes = rom ? ECHECS_JEU : ECHECS, garde = rom ? '' : ' : elle garde l’ancien programme';
    const empreinte = [...new Uint8Array(await crypto.subtle.digest('SHA-256', octets))].map(x => x.toString(16).padStart(2, '0')).join('');
    const debut = r => `@maj:debut&taille=${octets.length}&sha=${empreinte}&reprend=${r}${rom && `&rom=${rom}`}${force ? '&force=1' : ''}`;
    let e = await this.etat(); if (!e) throw new Error('Le programme de cette carte est trop ancien. Installe d’abord le nouveau par USB.');
    if (!rom && octets.length > +e.max) throw new Error(ECHECS.place);
    const avant = e.ici;
    envoi: for (let essais = 0; ; essais++) {
      if (essais > 4) throw new Error('La liaison se coupe sans arrêt. Rapproche-toi de la carte et recommence' + garde + '.');
      if (e.mode !== '1') {
        await this.prepare(suivi);
        e = await this.retrouve(60000, suivi); if (e.mode !== '1') continue;
      }
      try {
        // La liaison est revenue pendant l'envoi : on continue où la carte en était.
        let r = await this.demande(debut(e.etat === 'recoit' ? 1 : 0), q => /recoit|echec|fini/.test(q.etat) || q.refus, rom ? 60000 : 20000, COUPE);
        if (r.refus === 'occupe') { await this.dit('@maj:quitte'); await dors(1200 * this.lent); this.ferme(); e = await this.retrouve(60000, suivi); continue; }
        if (r.etat === 'fini') break envoi;      // la réponse s'était perdue avec la liaison
        if (r.etat !== 'recoit') throw new Error(causes[r.cause] || 'La carte refuse la mise à jour.');
        const f = await this.envoie(octets, r, suivi, quoi);
        if (f.etat === 'echec') throw new Error(causes[f.cause] || (rom ? 'L’envoi du jeu a échoué.' : 'La mise à jour a échoué. La carte garde l’ancien programme.'));
        break envoi;
      } catch (x) { if (x.message !== COUPE) throw x; this.ferme(); e = await this.retrouve(150000, suivi); if (!rom && e.mode !== '1' && e.ici !== avant) break; }
    }
    return avant;
  }
  // force : la personne a confirmé, pour une carte sans identité
  async metAJour(octets, { suivi = () => {}, force = false } = {}) {
    const avant = await this.depose(octets, { suivi, force });
    // La carte redémarre sur le nouveau programme. Elle ne le garde que si on le confirme.
    suivi('La carte redémarre sur le nouveau programme…', 1); await dors(1500 * this.lent); this.ferme();
    return this.confirme(avant, suivi);
  }

  // { source, famille, revision, licence, accord, puce }. Un programme d'avant la 4.4 ne connaît pas les identités : connue vaut alors faux.
  async identite(essai) {
    const q = await this.demande('@maj:identite' + (essai === undefined ? '' : `&essai=${essai ? 1 : 0}`), x => x.identite || x.refus, 10000, 'La carte ne donne pas son identité. Recommence.');
    if (q.refus) { if (essai !== undefined) throw new Error('La carte refuse : son identité est gravée.'); return { source: 'aucune', connue: false }; }
    return { source: q.identite, famille: +q.famille, revision: +q.revision, licence: +q.licence, accord: q.accord, puce: q.puce, connue: true };
  }

  // Jeux rangés sur la carte : { jeux: [{ nom, octets }], libre }. efface : en retire un d'abord, en mode mise à jour.
  async jeux(efface = '') {
    for (let i = 0; i < 4; i++) {
      const l = new Map(); this.surJeu = q => l.set(q.rom, +q.octets);
      try { const q = await this.demande(efface ? `@maj:efface&rom=${efface}` : '@maj:roms', x => x.roms && x.libre || x.refus, i ? 20000 : 60000, 'muette'); if (!q.refus && l.size === +q.roms) return { jeux: [...l].map(([nom, octets]) => ({ nom, octets })), libre: +q.libre }; }
      catch (e) { if (e.message !== 'muette') throw e; } finally { this.surJeu = () => {}; }
    }
    throw new Error('La carte ne donne pas la liste de ses jeux. Reconnecte-toi et recommence.');
  }
  // retire : noms. ajoute : [{ nom, octets }]. Le jeu s'arrête pendant l'opération et repart à la fin.
  async changeJeux({ retire, ajoute, suivi = () => {} }) {
    const la = await this.jeux(), prise = n => occupe(la.jeux.find(j => j.nom === n)?.octets || 0); let libre = la.libre + retire.reduce((s, n) => s + prise(n), 0);
    for (const j of ajoute) {                    // le nouveau est complet avant que l'ancien du même nom soit retiré
      if (occupe(j.octets.length) + 8192 > libre) throw new Error(`Il manque de la place pour ${j.nom}. Retire un jeu, ou envoies-en moins. Rien n’a été changé sur la carte.`);
      libre += (retire.includes(j.nom) ? 0 : prise(j.nom)) - occupe(j.octets.length);
    }
    try {
      for (const nom of retire) { await this.modeMaj(suivi); suivi(`Je retire ${nom}…`); await this.jeux(nom); }
      let n = 0; for (const j of ajoute) await this.depose(j.octets, { rom: j.nom, suivi, quoi: `Envoi de ${j.nom}${ajoute.length > 1 ? `, jeu ${++n} sur ${ajoute.length}` : ''}` });
    } finally {
      if (this.relie) { const e = await this.etat().catch(() => null); if (e?.mode === '1') { await this.dit('@maj:quitte').catch(() => {}); await dors(1200 * this.lent); this.ferme(); } }
    }
    suivi('La carte redémarre avec ses jeux…', 1); return this.retrouve(90000);
  }

  // Le programme neuf n'est gardé que si le jeu tourne et que la liaison tient. avant : emplacement de l'ancien.
  async confirme(avant, suivi = () => {}) {
    const fin = Date.now() + 120000 * this.lent; let bon = 0;
    for (;;) {
      const e = await this.retrouve(90000);
      if (e.mode === '1' || e.ici === avant) throw new Error('Le nouveau programme n’a pas tenu. La carte est revenue toute seule à l’ancien.');
      if (e.essai === '0') return e;
      suivi('J’attends que le jeu démarre, puis je confirme…', 1);
      bon = e.jeu === '1' ? bon + 1 : 0;      // le jeu tourne et la liaison tient plusieurs secondes de suite
      if (bon >= 4) { try { await this.dit('@maj:confirme'); await dors(1000 * this.lent); } catch {} }
      if (Date.now() > fin) throw new Error('Le jeu ne démarre pas avec le nouveau programme. La carte reviendra seule à l’ancien dans moins de cinq minutes.');
      await dors(1500);
    }
  }

  // Envoie par paquets sans accusé radio, et compte sur ceux de la carte, tous les 4 Ko.
  async envoie(octets, e, suivi, quoi) {
    const place = Math.max(15, +e.place - 5); let pos = +e.recu, acquis = pos, fenetre = 16384, trous = 0, sur = false, vu = Date.now(), fini = null, coupe = false, reveil = () => {};
    const depart = Date.now(), base = pos;
    let demandes = 0;
    this.progres = q => {
      if (!q) coupe = true;
      else if (q.recu && !q.etat) { if (+q.recu > acquis) { acquis = +q.recu; vu = Date.now(); if (!trous) fenetre = Math.min(40960, fenetre + 1024); } }
      else if (q.renvoie) { pos = +q.renvoie; trous++; fenetre = Math.max(8192 + 4096, fenetre >> 1); if (trous > 12) sur = true; }   // la radio perd trop : accusé à chaque paquet
      else if (q.etat === 'fini' || q.etat === 'echec') fini = q;
      else if (q.etat === 'verifie') { vu = Date.now(); demandes = 0; }      // elle range ou contrôle, et répond : on attend
      else if (q.etat === 'recoit' && +q.recu >= acquis) { acquis = +q.recu; if (Date.now() - vu > 3000 * this.lent) pos = acquis; }
      reveil();
    };
    const attendUnPeu = ms => new Promise(r => { const h = setTimeout(r, ms); reveil = () => { clearTimeout(h); r(); }; });
    try {
      for (;;) {
        if (fini) return fini;
        if (coupe) throw new Error(COUPE);
        if (pos < octets.length && pos - acquis < fenetre) {
          const n = Math.min(place, octets.length - pos), p = new Uint8Array(n + 5), ici = pos; p[0] = 2; new DataView(p.buffer).setUint32(1, ici, true); p.set(octets.subarray(ici, ici + n), 5); pos = ici + n;
          try { await limite(this.t.ecrit(p, sur), 8000 * this.lent, COUPE); } catch { throw new Error(COUPE); }
          continue;
        }
        const avance = acquis; await attendUnPeu(1000 * this.lent);
        const s = (Date.now() - depart) / 1000, reste = acquis > base && s > 4 ? (octets.length - acquis) * s / (acquis - base) : 0;
        suivi(acquis >= octets.length ? 'La carte vérifie ce qu’elle a reçu…' : `${quoi}${reste ? `, encore ${reste < 60 ? 'moins d’une minute' : `${Math.ceil(reste / 60)} minutes environ`}` : '…'}`, acquis / octets.length);
        if (acquis > avance) demandes = 0;
        else if (Date.now() - vu > 3000 * this.lent) {     // plus rien n'avance : paquet ou accusé perdu
          if (++demandes > 5) throw new Error(COUPE);
          this.dit('@maj:etat').catch(() => {}); await attendUnPeu(2000 * this.lent);
        }
      }
    } finally { this.progres = () => {}; }
  }
}
