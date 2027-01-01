// usb.js : installation complète par câble, même sur une puce vierge, avec l'outil d'Espressif (esptool.js).
import { imageSpiffs } from './spiffs.js';
import { lisParUsb } from './identite.js';

const PORTS_ESP = [{ usbVendorId: 0x303a }, { usbVendorId: 0x1a86 }, { usbVendorId: 0x10c4 }, { usbVendorId: 0x0403 }];   // Espressif, WCH, Silicon Labs, FTDI
export const usbPossible = () => !!globalThis.navigator?.serial;
export async function choisitPort() {
  if (!usbPossible()) throw new Error('Ce navigateur ne sait pas parler à la carte par USB. Utilise Chrome ou Edge, sur ordinateur.');
  try { return await navigator.serial.requestPort({ filters: PORTS_ESP }); }
  catch (e) { throw new Error(e.name === 'NotFoundError' ? 'Aucune carte choisie. Si la liste est vide, essaie un autre câble : certains ne servent qu’à charger.' : 'Le port USB est bloqué dans cette page. Ouvre-la dans son propre onglet.'); }
}

// plan : le manifeste. octets : { demarrage, decoupage, programme }. jeux : [{ nom, octets }], ou null pour garder ceux de la carte.
// verifie(identite) : appelée avant la première écriture ; elle lève une erreur pour tout arrêter.
// manuel : la carte est déjà en mode installation (boutons BOOT et RESET), ne pas essayer de l'y mettre.
export async function installe({ port, plan, octets, jeux, manuel, verifie, suivi = () => {}, journal = () => {}, outil }) {
  const { ESPLoader, Transport } = outil || await import('./esptool.js');
  const transport = new Transport(port, false), f = plan.fichiers;
  const terminal = { clean() {}, write: journal, writeLine: journal };
  const loader = new ESPLoader({ transport, baudrate: 460800, romBaudrate: 115200, terminal });
  try {
    suivi('Je cherche la puce…');
    try { await loader.main(manuel ? 'no_reset' : 'default_reset'); }
    catch (e) { journal(String(e)); const x = new Error(/open|access|lock/i.test(e.message) && !/connect/i.test(e.message) ? 'Le port USB est déjà utilisé. Ferme les autres pages et programmes qui parlent à la carte.' : 'La carte n’entre pas seule en mode installation.'); x.boutons = true; throw x; }
    if (loader.chip.CHIP_NAME !== plan.puce) throw new Error(`Cette carte a une puce ${loader.chip.CHIP_NAME}. Ce programme est fait pour l’${plan.puce}.`);
    const m = await loader.detectFlashSize(), mo = parseInt(m) || 0;
    if (!/MB/.test(m || '') || mo < plan.flash) throw new Error(`Il faut une puce avec ${plan.flash} Mo de mémoire. Celle-ci en a ${m ? m.replace('MB', ' Mo').replace('KB', ' Ko') : 'une taille inconnue'}.`);
    suivi('Je lis l’identité de la carte…'); let id;
    try { id = await lisParUsb(a => loader.readReg(a), (a, n) => loader.readFlash(a, n)); } catch (e) { journal(String(e)); throw new Error('L’identité de la carte n’a pas pu être lue. Vérifie le câble, puis recommence.'); }
    journal(`Identité : ${JSON.stringify(id)}`); await verifie(id);
    // Le programme de démarrage en dernier : tant qu'il manque, une puce vierge reste en attente d'installation.
    const liste = [{ data: octets.programme, address: f.programme.adresse, texte: 'Copie du programme' }];
    if (jeux) liste.push({ data: imageSpiffs(plan.jeux.taille, jeux.map(j => ({ nom: `/roms/${j.nom}.zip`, octets: j.octets }))), address: plan.jeux.adresse, texte: 'Copie des jeux' });
    liste.push({ data: new Uint8Array(plan.choix.taille).fill(0xff), address: plan.choix.adresse, texte: 'Derniers réglages' });   // oublie les mises à jour précédentes
    liste.push({ data: octets.decoupage, address: f.decoupage.adresse, texte: 'Derniers réglages' }, { data: octets.demarrage, address: f.demarrage.adresse, texte: 'Derniers réglages' });
    const tout = liste.reduce((s, x) => s + x.data.length, 0); let avant = 0;
    for (const x of liste) {                 // chaque morceau est relu et comparé par l'outil
      try {
        await loader.writeFlash({ fileArray: [{ data: x.data, address: x.address }], flashMode: 'keep', flashFreq: 'keep', flashSize: 'keep', eraseAll: false, compress: true,
          reportProgress: (_, fait, total) => suivi(x.texte + '…', (avant + x.data.length * Math.min(1, fait / (total || 1))) / tout) });
      } catch (e) { journal(String(e)); throw new Error('La copie a été interrompue. Vérifie le câble, puis relance l’installation : elle repart de zéro.'); }
      avant += x.data.length;
    }
    suivi('Redémarrage de la carte…', 1);
    try { await loader.after('hard_reset'); } catch (e) { journal(String(e)); }
  } finally { try { await transport.disconnect(); } catch {} }
}
