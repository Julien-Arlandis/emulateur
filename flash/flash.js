// flash.js : onglet « Flasher ma carte ». La page appelle FLASH.ouvre(section) la première fois qu'on l'ouvre.
globalThis.FLASH = (() => {
  const ICI = document.currentScript ? document.currentScript.src : new URL('flash/flash.js', document.baseURI).href;
  const NOM = globalThis.NOM || 'Émulateur';   // moteur80/NOM
  const URLS = n => new URL(n, ICI).href, ROMS = new URL('../roms/', ICI).href, V = new URL(ICI).search;
  const PAGE = `
<style>
  .flash-corps { max-width: 760px; } .flash-corps p { max-width: 64ch; } .flash-corps .aide { margin: 4px 0 12px; }
  .flash-carte { border: 1px solid var(--trait); border-radius: 10px; padding: 16px 18px 18px; margin: 16px 0; background: var(--creux); } .flash-carte h3 { margin: 0 0 4px; font-size: 17px; }
  .flash-carte button.plein { font-weight: 600; min-height: 46px; padding: 0 22px; } .flash-jeux { display: flex; flex-wrap: wrap; gap: 2px 16px; margin: 6px 0 12px; } .flash-corps label { display: flex; gap: 8px; align-items: center; min-height: 36px; }
  .flash-corps input[type=radio] { accent-color: var(--entree); width: 18px; height: 18px; margin: 0; flex: none; }
  .flash-etat { margin: 0 0 12px; } .flash-etat b { font-weight: 600; } .flash-suivi { margin: 14px 0 0; } .flash-suivi p { margin: 0 0 8px; } .flash-suivi .erreur { color: var(--bobine); } .flash-suivi .bon { color: var(--verre); }
  .flash-versions { display: grid; grid-template-columns: auto 1fr; gap: 6px 18px; margin: 0 0 12px; } .flash-versions dt { color: var(--gris); } .flash-versions dd { margin: 0; font-weight: 600; font-variant-numeric: tabular-nums; } .flash-versions dd.absent { font-weight: 400; }
  .flash-corps progress { width: 100%; height: 10px; accent-color: var(--entree); } .flash-corps details { margin-top: 12px; }
</style>
<div class="flash-corps">
  <h2>Flasher ma carte</h2>
  <p class="aide" id="flash-programme">Je cherche le programme…</p>
  <div class="flash-carte">
    <h3>Première installation, par câble</h3>
    <p class="aide">Installe tout, même sur une carte vierge. À faire une seule fois, sur un ordinateur. Branche la carte sur sa prise USB marquée UART ou COM.</p>
    <label><input type="radio" name="flash-j" value="copie" checked> Copier ces jeux sur la carte. Ils remplacent ceux qui y sont.</label>
    <div class="flash-jeux" id="flash-jeux"></div>
    <label><input type="radio" name="flash-j" value="garde"> Garder les jeux déjà sur la carte</label>
    <div class="ligne"><button class="plein" id="flash-usb" disabled>Installer par USB</button><button id="flash-manuel" hidden>C’est fait, réessayer</button></div>
    <div class="flash-suivi" id="flash-suivi-usb" role="status"></div>
  </div>
  <div class="flash-carte">
    <h3>Mises à jour, sans câble</h3>
    <p class="aide">Le jeu s’arrête pendant l’envoi, quelques minutes. Si l’envoi est coupé, la carte garde l’ancien programme. Ses jeux et ses réglages ne changent pas.</p>
    <dl class="flash-versions"><dt>Modèle de ta carte</dt><dd id="flash-v-modele"></dd><dt>Sur ta carte</dt><dd id="flash-v-carte"></dd><dt>Mise à jour proposée</dt><dd id="flash-v-neuf"></dd><dt>Dans ce navigateur</dt><dd id="flash-v-page"></dd></dl>
    <p class="flash-etat" id="flash-etat" role="status" hidden></p>
    <div class="ligne"><button id="flash-relie">Connecter ma carte en Bluetooth</button><button class="plein" id="flash-ble" hidden>Mettre à jour en Bluetooth</button></div>
    <div class="flash-suivi" id="flash-suivi-ble" role="status"></div>
  </div>
  <div class="flash-carte" id="flash-rom" hidden>
    <h3>Jeux de ta carte, sans câble</h3>
    <p class="aide" id="flash-place"></p>
    <div id="flash-rom-corps"><p class="aide">Coche les jeux à envoyer</p><div class="flash-jeux" id="flash-envoie"></div>
    <p class="aide" id="flash-retire-titre">Coche les jeux à retirer de la carte</p><div class="flash-jeux" id="flash-retire"></div>
    <div class="ligne"><button class="plein" id="flash-applique" disabled>Envoyer en Bluetooth</button></div></div>
    <div class="flash-suivi" id="flash-suivi-rom" role="status"></div>
  </div>
  <details id="flash-identite" hidden><summary>Carte d’essai</summary><p id="flash-identite-texte"></p><div class="ligne"><button id="flash-essai"></button></div></details>
  <details><summary>Installer un autre fichier</summary><p>Un programme <code>.bin</code> fait pour cette carte remplace alors celui du site, dans les deux boutons.</p><div class="ligne"><button id="flash-choisir">Choisir un fichier</button><button id="flash-site" hidden>Revenir au programme du site</button><input type="file" id="flash-fichier" accept=".bin" hidden></div></details>
  <details><summary>Détails techniques</summary><pre id="flash-journal"></pre></details>
</div>`;

  let ferme = () => {}, enCours = () => false;
  async function ouvre(section) {
    if (enCours()) return;                      // rouvert pendant une installation : on garde son suivi
    section.innerHTML = PAGE;
    const $ = n => section.querySelector('#flash-' + n), fichiers = new Map(), miens = new Map(); let plan = null, autre = null, carte = null, etat = null, identite = null, rangs = null, duSite = [], occupe = false, verrou = null;
    const journal = t => { const j = $('journal'); j.textContent = (j.textContent + t + '\n').slice(-20000); j.scrollTop = j.scrollHeight; };
    const suivi = zone => (texte, part) => { const z = $('suivi-' + zone); z.replaceChildren(Object.assign(document.createElement('p'), { textContent: texte })); if (part !== undefined) z.append(Object.assign(document.createElement('progress'), { max: 1, value: part })); };
    const dit = (zone, texte, classe) => $('suivi-' + zone).replaceChildren(Object.assign(document.createElement('p'), { textContent: texte, className: classe }));
    const prend = async nom => { const r = await fetch(nom); if (!r.ok) throw new Error('Le programme n’a pas pu être téléchargé. Vérifie ta connexion à internet.'); return new Uint8Array(await r.arrayBuffer()); };
    const hexa = async o => [...new Uint8Array(await crypto.subtle.digest('SHA-256', o))].map(x => x.toString(16).padStart(2, '0')).join('');
    async function fichier(cle) {                 // téléchargé une fois, et contrôlé
      if (cle === 'programme' && autre) return autre.octets;
      if (!fichiers.has(cle)) { const f = plan.fichiers[cle], o = await prend(URLS('programme/' + f.nom)); if (await hexa(o) !== f.sha256) throw new Error('Le programme a été mal téléchargé. Recharge la page et recommence.'); fichiers.set(cle, o); }
      return fichiers.get(cle);
    }
    const quitte = e => { e.preventDefault(); e.returnValue = ''; };
    async function seul(zone, f) {                // une seule opération à la fois, écran allumé
      if (occupe) return; occupe = true; montre(); addEventListener('beforeunload', quitte);
      try { verrou = await navigator.wakeLock?.request('screen'); } catch {}
      try { await f(); } catch (e) { journal(String(e.stack || e)); dit(zone, e.message, 'erreur'); $('manuel').hidden = !e.boutons; if (e.boutons) dit(zone, e.message + ' Maintiens le bouton BOOT de la carte, appuie une fois sur RESET, relâche BOOT, puis clique sur « C’est fait, réessayer ».', 'erreur'); }
      finally { occupe = false; removeEventListener('beforeunload', quitte); verrou?.release?.().catch(() => {}); verrou = null; montre(); }
    }
    function montre() {
      const nom = autre ? `Fichier choisi : ${autre.nom}` : plan ? `${NOM} ${plan.version} du ${new Date(plan.date + 'T12:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}, pour carte ${plan.puce} avec ${plan.flash} Mo de mémoire.` : null;
      if (nom) $('programme').textContent = nom;
      for (const b of ['usb', 'manuel', 'relie', 'ble', 'choisir', 'site']) $(b).disabled = occupe || !plan || (/usb|manuel/.test(b) && !navigator.serial) || (b === 'relie' && !navigator.bluetooth);
      for (const i of section.querySelectorAll('input')) i.disabled = occupe;
      $('site').hidden = !autre;
      const la = carte?.relie && etat, p = $('etat'), page = globalThis.VERSION || '', neuf = autre ? autre.version : plan?.version; $('relie').textContent = la ? 'Déconnecter' : 'Connecter ma carte en Bluetooth';
      const v = (n, t, vide) => { $('v-' + n).textContent = t || vide; $('v-' + n).classList.toggle('absent', !t); };
      v('carte', la && etat.version && `${NOM} ${etat.version}`, la ? 'inconnu' : 'connecte ta carte pour le voir'); v('neuf', neuf && `${NOM} ${neuf}` + (autre ? `, fichier ${autre.nom}` : ''), 'inconnue'); v('page', page && `${NOM} ${page}`, 'inconnu');
      v('modele', la && identite && I.nomIdentite(identite), 'connecte ta carte pour le voir');
      boutonJeux(); $('essai').disabled = occupe; if (occupe) return;
      $('identite').hidden = !la || !identite?.connue || !/aucune|flash/.test(identite.source);
      if (identite) { const e = identite.source === 'flash'; $('essai').textContent = e ? 'Ce n’est plus une carte d’essai' : 'En faire une carte d’essai'; $('identite-texte').textContent = e ? 'Cette carte est notée comme carte d’essai : elle accepte tous les émulateurs, sans demander de confirmation.' : 'Une carte d’essai accepte tous les émulateurs, sans demander de confirmation. Cette identité s’efface quand tu veux : rien n’est gravé dans la puce.'; }
      $('rom').hidden = !la || !etat.etat; $('ble').hidden = !la || !etat.etat; p.hidden = !la; if (!la) return;
      const meme = etat.version === neuf;
      p.textContent = !etat.etat ? 'Ce programme est trop ancien pour les mises à jour sans câble : installe d’abord le nouveau par USB, une seule fois.'
        : meme ? 'Ta carte a déjà cette version. Tu peux quand même la réinstaller.' : `La mise à jour fera passer ta carte de la version ${etat.version} à la version ${neuf}.`;
      if (identite?.accord === 'non') p.textContent = 'Le programme installé n’est pas fait pour cette carte : le jeu ne démarre pas et les bobines restent coupées. ' + (meme ? 'Installe celui qui correspond à ta carte.' : p.textContent);
      if (!autre && page && neuf && page !== neuf) p.textContent += ' La page ouverte n’a pas le même numéro : recharge-la pour avoir la dernière.';
    }

    const coche = (n, texte = n, mis = true) => { const l = document.createElement('label'), i = Object.assign(document.createElement('input'), { type: 'checkbox', value: n, checked: mis }); l.append(i, texte); return l; };
    const coches = n => [...$(n).querySelectorAll('input:checked')].map(i => i.value), ko = o => `${Math.ceil(o / 1024)} Ko`;
    function boutonJeux() { const e = coches('envoie').length, t = coches('retire').length; $('applique').textContent = t && !e ? 'Retirer en Bluetooth' : t ? 'Envoyer et retirer en Bluetooth' : 'Envoyer en Bluetooth'; $('applique').disabled = occupe || !rangs || !(e + t); }
    async function listeJeux() {                 // les jeux de la carte, et ceux qu'on peut lui envoyer
      rangs = null; $('rom-corps').hidden = true;
      if (etat?.roms !== '1') { $('place').textContent = 'Mets d’abord ta carte à jour : son programme ne sait pas encore recevoir un jeu en Bluetooth.'; return; }
      $('place').textContent = 'Je demande à la carte ses jeux…'; rangs = await carte.jeux(); const la = new Set(rangs.jeux.map(j => j.nom));
      $('place').textContent = `Le jeu en cours s’arrête pendant l’envoi. Place libre sur la carte : ${ko(rangs.libre)}.`;
      $('envoie').replaceChildren(...[...miens.keys()].map(n => coche(n, `${n} (le tien${la.has(n) ? ', remplace celui de la carte' : ''})`, !la.has(n) && miens.size <= 10)), ...duSite.filter(n => !miens.has(n) && !la.has(n)).map(n => coche(n, n, false)));
      $('retire').replaceChildren(...rangs.jeux.map(j => coche(j.nom, `${j.nom}, ${ko(j.octets)}`, false))); $('retire-titre').hidden = !rangs.jeux.length; $('rom-corps').hidden = false; montre();
    }
    async function appliqueJeux() {
      const s = suivi('rom'), noms = coches('envoie'), retire = coches('retire').filter(n => !noms.includes(n)), ajoute = [];
      s('Je prépare les jeux…'); for (const nom of noms) ajoute.push({ nom, octets: miens.get(nom) || await prend(ROMS + nom + '.zip') });
      try { etat = await carte.changeJeux({ retire, ajoute, suivi: s }); await listeJeux(); dit('rom', 'C’est fait. Choisis le jeu dans l’onglet Jouer, une fois ta carte connectée.', 'bon'); }
      catch (e) { etat = carte.relie ? await carte.etat().catch(() => null) : null; if (etat?.etat) await listeJeux().catch(() => {}); throw e; }
    }
    const I = await import(URLS('identite.js' + V));
    // Question dans la page. Rend vrai pour « oui ».
    const demande = (zone, texte, oui) => new Promise(r => {
      const p = Object.assign(document.createElement('p'), { textContent: texte }), l = Object.assign(document.createElement('div'), { className: 'ligne' });
      const bouton = (t, v, c = '') => { const b = Object.assign(document.createElement('button'), { textContent: t, className: c }); b.onclick = () => r(v); return b; };
      l.append(bouton(oui, true, 'plein'), bouton('Annuler', false)); $('suivi-' + zone).replaceChildren(p, l);
    });
    // Le programme est-il fait pour cette carte ? Lève une erreur sinon. Rend vrai si la personne a dû confirmer.
    async function verifieCarte(zone, id, programme) {
      const cartes = I.cartesDe(programme), a = I.accord(id, cartes); if (a === 'oui') return false;
      if (a === 'non') throw new Error(I.refus(id, cartes));
      const pour = I.nomCartes(cartes);
      if (!await demande(zone, `Cette carte n’a pas encore d’identité, je ne peux donc pas vérifier son modèle. ${pour ? `Ce programme est fait pour : ${pour}.` : 'Ce programme ne dit pas pour quelle carte il est fait.'} Est-ce bien la bonne carte\u00a0?`, 'Oui, installer')) throw new Error('Installation annulée. Rien n’a été changé sur la carte.');
      return true;
    }
    async function essai() {
      identite = await carte.identite(identite.source !== 'flash'); dit('ble', identite.source === 'flash' ? 'C’est noté : cette carte est une carte d’essai.' : 'L’identité d’essai est effacée.', 'bon');
    }
    const { choisitPort, installe } = await import(URLS('usb.js' + V)), { Carte, choisit, transportBluetooth } = await import(URLS('maj.js' + V));

    async function usb(manuel) {
      const port = await choisitPort(), s = suivi('usb'); $('manuel').hidden = true; s('Téléchargement du programme…');
      const octets = {}; for (const k of ['demarrage', 'decoupage', 'programme']) octets[k] = await fichier(k);
      let jeux = null;
      if (section.querySelector('[name=flash-j]:checked').value === 'copie') {
        const noms = [...$('jeux').querySelectorAll('input:checked')].map(i => i.value); if (!noms.length) throw new Error('Choisis au moins un jeu à copier, ou garde ceux de la carte.');
        jeux = []; for (const nom of noms) jeux.push({ nom, octets: miens.get(nom) || await prend(ROMS + nom + '.zip') });
      }
      await installe({ port, plan, octets, jeux, manuel, suivi: s, journal, verifie: id => verifieCarte('usb', id, octets.programme) });
      dit('usb', 'Installation terminée. Si la carte ne redémarre pas seule, appuie sur RESET. Les prochaines mises à jour se feront en Bluetooth.', 'bon');
    }
    async function relie() {
      if (carte?.relie) { carte.ferme(); carte = null; etat = null; return montre(); }
      const a = await choisit(), c = new Carte(transportBluetooth(a)), s = suivi('ble'); s('Connexion…');
      await c.ouvre(); const e = await c.etat(); if (!e) await c.demandeVersion(); carte = c; etat = e || { version: c.version }; c.surCoupure = () => { if (!occupe) { etat = null; montre(); dit('ble', 'La carte s’est déconnectée.', ''); } };
      identite = e ? await c.identite() : { source: 'aucune', connue: false };
      if (e?.essai === '1') etat = await c.confirme(null, s);      // une mise à jour précédente attendait la page
      $('suivi-ble').replaceChildren(); $('suivi-rom').replaceChildren(); if (etat.etat) await listeJeux().catch(e => { journal(String(e)); $('place').textContent = e.message; });
    }
    async function ble() {
      const s = suivi('ble'); s('Téléchargement du programme…'); const o = await fichier('programme');
      const force = await verifieCarte('ble', identite, o);
      try { etat = await carte.metAJour(o, { suivi: s, force }); identite = await carte.identite(); dit('ble', `Mise à jour terminée. Ta carte a maintenant ${NOM} ${etat.version}.`, 'bon'); await listeJeux().catch(e => journal(String(e))); }
      catch (e) { etat = carte.relie ? await carte.etat().catch(() => null) : null; throw e; }
    }
    enCours = () => occupe; ferme = () => { if (!occupe && carte?.relie) { carte.ferme(); carte = null; etat = null; montre(); } };
    $('usb').onclick = () => seul('usb', () => usb(false)); $('manuel').onclick = () => seul('usb', () => usb(true));
    $('relie').onclick = () => seul('ble', relie); $('ble').onclick = () => seul('ble', ble); $('essai').onclick = () => seul('ble', essai); $('applique').onclick = () => seul('rom', appliqueJeux); $('rom').onchange = boutonJeux;
    $('choisir').onclick = () => $('fichier').click(); $('site').onclick = () => { autre = null; montre(); };
    $('fichier').onchange = async e => {
      const f = e.target.files[0]; e.target.value = ''; if (!f) return; const o = new Uint8Array(await f.arrayBuffer()), v = new DataView(o.buffer);
      // en-tête d'un programme ESP32-S3 (puce 9), et pas un programme de démarrage
      if (o.length < 4096 || o[0] !== 0xe9 || v.getUint16(12, true) !== 9 || v.getUint32(32, true) !== 0xabcd5432) return dit('ble', `${f.name} n’est pas un programme pour cette carte.`, 'erreur');
      if (o.length > plan.max) return dit('ble', `${f.name} est trop gros pour la carte.`, 'erreur');
      autre = { nom: f.name, octets: o, version: new TextDecoder().decode(o.subarray(48, 80)).split('\0')[0] || 'sans numéro' }; $('suivi-ble').replaceChildren(); montre();
    };
    try {
      plan = await (await fetch(URLS('programme/manifest.json'), { cache: 'no-cache' })).json();
      const jeux = await (await fetch(ROMS + 'manifest.json', { cache: 'no-cache' })).json();
      // Les jeux chargés par l'utilisateur s'ajoutent à ceux du site ; à nom égal, le sien remplace celui du site.
      for (const j of await Promise.resolve(globalThis.ROMS_A_MOI?.()).catch(e => { journal(String(e)); }) || []) miens.set(j.nom, j.octets);
      // Une grande collection ne tiendrait pas sur la carte : au-delà de dix, c'est à l'utilisateur de cocher.
      duSite = jeux; $('jeux').replaceChildren(...[...miens.keys()].map(n => coche(n, n + ' (le tien)', miens.size <= 10)), ...jeux.filter(n => !miens.has(n)).map(n => coche(n)));
    } catch (e) { journal(String(e)); plan = null; $('programme').textContent = 'Le programme de la carte n’a pas pu être téléchargé. Recharge la page.'; }
    montre();
    if (!navigator.serial) dit('usb', 'Ce navigateur ne sait pas parler à la carte par USB. Utilise Chrome ou Edge, sur ordinateur.', '');
    if (!navigator.bluetooth) dit('ble', 'Ce navigateur ne sait pas parler en Bluetooth. Utilise Chrome ou Edge, sur ordinateur ou Android.', '');
  }
  return { ouvre, ferme: () => ferme() };      // ferme : quand on quitte l'onglet, rend le Bluetooth à l'émulateur
})();
