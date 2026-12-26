{
const C = globalThis.Core, $ = id => document.getElementById(id);
const tete = $('tete'), scene = $('scene'), pied = $('pied');
const CLE = 'les5fautes-2', ANCIENNE = 'les5fautes';
const insecable = s => String(s).replace(/« /g, '«\u00a0').replace(/ ([»:;!?])/g, '\u00a0$1');
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
let phrases = [], parId = new Map();
let S = C.vide();
let maj = false, symboles = false, curseur = 0, prevenu = false;

/* ---------- Sauvegarde : sur l'appareil, et sur le compte quand la page est ouverte dans Claude ---------- */
let lancee = false, docCompte = null, ecriture = null, aEcrire = false;
function lireLocal() { try { return JSON.parse(localStorage.getItem(CLE) || localStorage.getItem(ANCIENNE)); } catch { return null; } }
function sauver() {
  if (S.cur) S.cur.maj = Date.now();
  try { localStorage.setItem(CLE, JSON.stringify(S)); } catch { /* stockage refusé : la partie continue */ }
  aEcrire = true; envoyer();
}
function envoyer() {
  if (!docCompte || ecriture || !aEcrire) return;
  ecriture = setTimeout(async () => {
    aEcrire = false;
    try { await docCompte.set({ json: JSON.stringify(S) }); } catch { /* repris à la prochaine action */ }
    ecriture = null; envoyer();
  }, 1200);
}
async function brancherCompte() {
  if (!window.claude?.use) return;
  try {
    const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]);
    const id = await user?.id?.();
    if (!db || !id) return;
    // on attend la réponse du serveur, pas la copie locale, avant d'écrire par-dessus
    const lire = d => new Promise((oui, non) => {
      let fini, ok = false;
      fini = d.onSnapshot(x => { if (x.metadata.fromCache || ok) return; ok = true; oui(x); fini?.(); }, non);
      if (ok) fini();
    });
    const d = db.doc('data/users/' + id + '/partie-2');
    let snap = await lire(d);
    if (!snap.exists) snap = await lire(db.doc('data/users/' + id + '/partie'));
    const { cur, defi } = S, enCours = lancee && cur;
    if (snap.exists) S = C.fusion(S, JSON.parse(snap.data().json));
    if (enCours) { S.cur = cur; S.defi = defi; }
    docCompte = d; sauver();
  } catch { /* hors ligne ou non connecté : sauvegarde sur l'appareil seulement */ }
}

/* ---------- Voix ---------- */
const synth = window.speechSynthesis;
let voix = null, parole = null, parle = false;
function choisirVoix() {
  const l = (synth?.getVoices() || []).filter(v => /^fr/i.test(v.lang));
  const fantaisie = /eddy|flo\b|grand|reed|rocko|sandy|shelley/i;
  const pts = v => (/fr[-_]FR/i.test(v.lang) ? 4 : 0) + (/premium/i.test(v.name + v.voiceURI) ? 3 : /enhanced|améliorée/i.test(v.name + v.voiceURI) ? 2 : 0) - (fantaisie.test(v.name) ? 6 : 0);
  voix = l.sort((a, b) => pts(b) - pts(a))[0] || null;
}
if (synth) { choisirVoix(); synth.addEventListener?.('voiceschanged', choisirVoix); }
function dire(texte) {
  synth.cancel();
  const u = parole = new SpeechSynthesisUtterance(texte); // gardé en mémoire : sinon iOS perd la fin de lecture
  u.lang = 'fr-FR'; if (voix) u.voice = voix;
  u.rate = S.cur?.lent ? 0.6 : 0.88;
  const fin = e => {
    if (parole !== u) return;
    parle = false; radio();
    if (e.type === 'error' && !/interrupted|canceled/.test(e.error)) annoncer('La voix ne répond pas. Touche encore une fois.');
  };
  u.onend = fin; u.onerror = fin;
  parle = true; synth.speak(u); radio();
}
const taire = () => { parole = null; parle = false; synth?.cancel(); };

/* ---------- Petits outils ---------- */
let minuteur;
function annoncer(t) {
  const a = $('annonce'); a.textContent = t; a.classList.add('vu');
  clearTimeout(minuteur); minuteur = setTimeout(() => a.classList.remove('vu'), 2800);
}
const visible = t => t.trim() || '';
const dansGap = t => t.trim() || '␣';
const phrase = () => parId.get(S.cur.id);
const estVide = i => i % 2 === 1;
function entete(titre, pts) {
  tete.innerHTML = `<button id="retour" aria-label="Retour à l'accueil">${trace(GAUCHE, 24)}</button><h1>${titre}</h1><span class="pts">${pts}</span>`;
  $('retour').onclick = () => { taire(); accueil(); };
}
function boutonPied(texte, action) {
  pied.className = ''; pied.innerHTML = `<button class="go" id="suivant">${texte}</button>`;
  $('suivant').onclick = action;
}
// Une case par mot et par espace. « texte(e) » remplace les mots d'une faute, eux aussi à un mot par case.
function mur(classe, texte, touchable = () => false) {
  const p = phrase(), t = p.tokens, cases = [];
  for (let i = 0; i < t.length; i++) {
    const e = C.fauteEn(p, i), neuf = e && texte ? texte(e) : undefined;
    if (neuf === undefined) { cases.push([i, estVide(i) ? visible(t[i]) : t[i], estVide(i)]); continue; }
    const mots = /[\p{L}\d]/u.test(neuf);
    if (estVide(i)) cases.push([i, mots ? '' : neuf, true]);
    if (mots) neuf.trim().replace(/« /g, '«\u00a0').split(/ +/).forEach((m, k) => { if (k) cases.push([i, '', true]); cases.push([i, m, false]); });
    if (estVide(i) && mots) cases.push([i, '', true]);
    i = e.f;
  }
  const tuile = ([i, mot, vide]) => {
    const nom = vide ? `Espace ${mot ? 'avec ' + mot + ' ' : ''}après ${estVide(i) ? t[i - 1] : t[i]}` : mot, b = touchable(i) ? 'button' : 'span';
    return `<${b} class="t ${vide ? 'vide' + (mot.length > 2 ? ' serre' : '') : 'mot'} ${classe(i)}" data-i="${i}" aria-label="${esc(nom)}">${esc(mot)}</${b}>`;
  };
  let h = '';
  for (let k = 0; k < cases.length; k += 2) h += `<span class="duo">${tuile(cases[k])}${cases[k + 1] ? tuile(cases[k + 1]) : ''}</span>`;
  return `<div class="mur">${h}</div>`;
}
function etape(nom) { S.cur.etape = nom; prevenu = false; sauver(); afficher(); scene.scrollTop = 0; }

/* ---------- Envoi du score : l'enfant choisit lui-même le contact, aucun numéro n'est dans le jeu ---------- */
function envoi(essais) {
  const t = encodeURIComponent(C.message(essais, jeu(essais[0].j).nom)), ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const wa = ios && !window.claude ? 'whatsapp://send?text=' + t : 'https://wa.me/?text=' + t;
  return `<div class="envoi"><a class="go" id="whatsapp" href="${wa}">WhatsApp</a><a class="go" id="sms" href="sms:${ios ? '&' : '?'}body=${t}">SMS</a></div>`;
}

/* ---------- Accueil ---------- */
const trace = (d, t = 20) => `<svg width="${t}" height="${t}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const GAUCHE = 'M15 5l-7 7 7 7', DROITE = 'M9 5l7 7-7 7';
// Ajouter un jeu : une ligne ici, son premier écran dans ECRANS, et sa note dans C.total.
const HAUT_PARLEUR = trace('M4 9.500v5h3.500L12 18.500V5.500L7.500 9.500zM15.500 9a4 4 0 0 1 0 6M18.200 6.300a8 8 0 0 1 0 11.400', 28);
const JEUX = [
  { j: 'fautes', nom: 'Les 5 fautes', dit: 'Trouve et corrige', signe: 'é', etape: 'reperer', neuf: id => ({ cases: C.empreinte(parId.get(id)), sel: [], rep: {}, actif: null }) },
  { j: 'dictee', nom: 'La dictée', dit: 'Écoute et écris', signe: HAUT_PARLEUR, etape: 'dictee', neuf: () => ({ texte: '', lent: false, bout: 0 }), possible: () => synth && window.SpeechSynthesisUtterance },
];
const jeu = j => JEUX.find(x => x.j === j);
function accueil() {
  tete.innerHTML = '';
  const vues = S.seen.filter(id => parId.has(id)).length, defi = S.defi, gagne = !defi && C.derniereReussite(S.hist);
  scene.innerHTML = `<div class="affiche"><h1 class="titre">${(defi ? 'Va au bout' : 'Choisis ton jeu').split(' ').map(m => `<span>${m}</span>`).join(' ')}</h1><p class="sous">${defi ? `Il te faut plus de 8/10 à «\u00a0${jeu(defi.j).nom}\u00a0» pour finir.` : 'Chaque jeu est noté sur 10. Il faut plus de 8 pour réussir.'}</p></div>`;
  pied.className = '';
  pied.innerHTML = '<div class="jeux">' + JEUX.map(x => {
    const notes = S.hist.filter(h => h.j === x.j).map(C.total), absent = x.possible && !x.possible(), bloque = defi && defi.j !== x.j;
    const essais = defi && !bloque ? C.serie(S.hist, defi) : [];
    const info = absent ? 'Cet appareil n’a pas de voix' : bloque ? `Finis d’abord «\u00a0${jeu(defi.j).nom}\u00a0»` : essais.length ? `Dernière note : ${C.total(essais[essais.length - 1])}/10` : defi ? 'Partie commencée' : notes.length ? `Record : ${Math.max(...notes)}/10` : x.dit;
    return `<button class="jeu" id="jeu-${x.j}" ${absent || bloque ? 'disabled' : ''}><i>${x.signe}</i><span><b>${x.nom}</b>${info}</span>${defi && !bloque ? '<em>Continuer</em>' : absent || bloque ? '' : trace(DROITE)}</button>`;
  }).join('') + '</div>' + (gagne ? '<div id="envoi"><button class="go doux" id="renvoyer">Envoyer mon dernier score</button></div>' : vues ? `<p class="vues">${vues} phrase${vues > 1 ? 's' : ''} vue${vues > 1 ? 's' : ''} sur ${phrases.length}</p>` : '');
  if (gagne) $('renvoyer').onclick = () => { $('envoi').innerHTML = envoi(gagne); };
  JEUX.forEach(x => $('jeu-' + x.j).onclick = () => {
    if (S.cur && S.cur.etape !== 'bilan') return afficher();
    nouvelle(x.j);
  });
}
function nouvelle(j) {
  const t = Date.now(), x = jeu(j);
  // « Les 5 fautes » : un tiers de français parlé, un tiers d'homonymes, un tiers du reste. La dictée laisse le français parlé.
  const themes = [...new Set(phrases.map(p => p.theme))], theme = themes[Math.floor(Math.random() * themes.length)];
  const groupe = id => j === 'fautes' ? parId.get(id).theme === theme : parId.get(id).theme !== 'oral';
  if (!S.defi) S.defi = { j, t };
  const id = C.tirer(S, phrases.map(p => p.id), S.cur ? [S.cur.id] : [], groupe);
  S.cur = { t, j, id, etape: x.etape, ...x.neuf(id) };
  etape(x.etape);
}

/* ---------- 1. Repérer ---------- */
function reperer() {
  const c = S.cur;
  entete('Trouve les 5 fautes', '');
  scene.innerHTML = `<p class="consigne">Touche les 5 fautes : un mot, une ponctuation, ou l’espace où il manque quelque chose. Un seul toucher par faute.</p><div class="plateau"><div class="lampes" id="lampes" role="img"></div>${mur(i => c.sel.includes(i) ? 'choisi' : '', null, () => true)}</div>`;
  const lampes = () => {
    $('lampes').innerHTML = Array.from({ length: 5 }, (_, k) => `<i class="${k < c.sel.length ? 'on' : ''}"></i>`).join('');
    $('lampes').setAttribute('aria-label', c.sel.length + ' choix sur 5');
  };
  lampes();
  scene.querySelectorAll('.mur button').forEach(b => {
    b.setAttribute('aria-pressed', c.sel.includes(+b.dataset.i));
    b.onclick = () => {
      const i = +b.dataset.i, k = c.sel.indexOf(i);
      if (k >= 0) c.sel.splice(k, 1);
      else if (c.sel.length < 5) c.sel.push(i);
      else {
        annoncer('Tu as déjà 5 choix. Touche une tuile jaune pour la retirer.');
        b.classList.remove('secoue'); void b.offsetWidth; b.classList.add('secoue'); return;
      }
      prevenu = false;
      b.classList.toggle('choisi', k < 0); b.setAttribute('aria-pressed', k < 0); lampes(); sauver();
    };
  });
  boutonPied('Suivant', () => {
    const m = 5 - c.sel.length;
    if (m && !prevenu) { prevenu = true; return annoncer(`Il y a 5 fautes : encore ${m} à choisir. Touche encore Suivant pour passer quand même.`); }
    etape('reperees');
  });
}
function reperees() {
  const c = S.cur, p = phrase(), n = C.noteReperage(p, c.sel), trouvees = C.reperees(p, c.sel), hors = c.sel.filter(i => !C.fauteEn(p, i));
  const voisins = new Set(hors.filter(i => p.errors.some(e => (e.also || []).includes(i)))), trop = hors.some(i => !voisins.has(i));
  const etat = i => { const e = C.fauteEn(p, i); return e ? (trouvees.has(e.i) ? 'trouve' : 'rate') : voisins.has(i) ? 'voisin' : c.sel.includes(i) ? 'trop' : ''; };
  entete('Fautes repérées', '');
  scene.innerHTML = `<p class="score"><strong>${n}<small>/5</small></strong><span>${['Regarde bien où elles étaient.', 'Une de trouvée, regarde les autres.', 'Regarde celles qui t’ont échappé.', 'Bien vu, il en manquait deux.', 'Très bien, il n’en manquait qu’une.', 'Bravo, aucune ne t’a échappé.'][n]}</span></p><div class="plateau">${mur(etat)}</div>
  <ul class="legende">${n ? '<li><b class="l-trouve"></b>Trouvée</li>' : ''}${voisins.size ? '<li><b class="l-voisin"></b>Bien vu : c’est la même faute</li>' : ''}${n < 5 ? '<li><b class="l-rate"></b>Oubliée</li>' : ''}${trop ? '<li><b class="l-trop"></b>Pas une faute</li>' : ''}</ul>`;
  const faux = hors.filter(i => !voisins.has(i)).sort((a, b) => a - b), liste = l => l.join(', ').replace(/, ([^,]*)$/, ' et $1');
  const justes = [...faux.filter(i => !estVide(i)).map(i => `«\u00a0${p.tokens[i]}\u00a0»`), ...faux.filter(estVide).map(i => `${p.tokens[i].trim() ? 'la ponctuation' : 'l’espace'} après «\u00a0${p.tokens[i - 1]}\u00a0»`)];
  if (justes.length) { const t = liste(justes); scene.insertAdjacentHTML('beforeend', `<p class="note">${esc(t[0].toUpperCase() + t.slice(1))} : rien à corriger, c’était déjà juste.</p>`); }
  boutonPied('Corriger les 5 fautes', () => { c.actif = Math.min(...p.errors.map(e => e.i)); etape('corriger'); });
}

/* ---------- 2. Corriger ---------- */
function corriger() {
  const c = S.cur, p = phrase(), t = p.tokens, fautes = p.errors.map(e => e.i).sort((a, b) => a - b);
  if (!fautes.includes(c.actif)) c.actif = fautes[0]; // fautes : première case de chacune
  curseur = (c.rep[c.actif] || '').length; symboles = false; maj = false;
  entete('Corrige', '');
  scene.innerHTML = `<p class="consigne">Réécris ce qui est souligné en rouge, majuscules et accents compris. Tu peux ajouter ou enlever un mot.</p><div class="plateau" id="tab"></div>`;
  const suivantVide = () => fautes.find(i => !(i in c.rep));
  const dessiner = () => {
    const s = c.rep[c.actif] || '', i = c.actif;
    const debut = k => C.fauteEn(p, k)?.i;
    $('tab').innerHTML = mur(k => { const d = debut(k); return d === undefined ? '' : (d === c.actif ? 'actif' : c.rep[d] ? 'ecrit' : 'afaire') + ' large'; },
      e => c.rep[e.i]?.trim() ? c.rep[e.i] : c.rep[e.i] && estVide(e.i) ? dansGap(c.rep[e.i]) : undefined, k => debut(k) !== undefined);
    scene.querySelectorAll('.mur button').forEach(b => b.onclick = () => { valider(); c.actif = debut(+b.dataset.i); curseur = (c.rep[c.actif] || '').length; symboles = false; maj = false; touches(); dessiner(); });
    const montre = x => estVide(i) ? esc(x).replace(/ /g, '␣') : esc(x);
    const avant = C.original(p, C.fauteEn(p, i));
    $('champ').classList.toggle('long', !estVide(i) && s.length + avant.length > 18);
    $('champ').innerHTML = `<s>${esc(estVide(i) ? t[i - 1] + ' ' + (visible(t[i]) || '…') + ' ' + (t[i + 1] || '') : avant)}</s><span>${montre(s.slice(0, curseur))}<i class="curs"></i>${montre(s.slice(curseur))}</span>${estVide(i) && !s ? '<small>Mot ou signe, ou espace si rien</small>' : ''}`;
    const reste = fautes.filter(k => !(k in c.rep) && k !== c.actif);
    $('ok').textContent = reste.length ? 'OK' : 'Suivant';
    scene.querySelector('.actif')?.scrollIntoView({ block: 'nearest' });
  };
  const valider = () => { if (!(c.actif in c.rep)) c.rep[c.actif] = ''; sauver(); };
  const ok = () => {
    valider();
    const k = suivantVide();
    if (k !== undefined) { c.actif = k; curseur = 0; symboles = false; maj = false; touches(); return dessiner(); }
    const vides = fautes.filter(x => !c.rep[x]);
    if (vides.length && !prevenu) {
      prevenu = true; c.actif = vides[0]; curseur = 0; symboles = false; touches(); dessiner();
      return annoncer(`Il reste ${vides.length} correction${vides.length > 1 ? 's' : ''} vide${vides.length > 1 ? 's' : ''}. Touche encore Suivant pour passer.`);
    }
    etape('corrigees');
  };
  clavier(`<div class="ligne"><div class="champ" id="champ" aria-label="Ta correction"></div><button class="ok" id="ok">OK</button></div>`, {
    lire: () => c.rep[c.actif] || '', ecrire: s => { c.rep[c.actif] = s; prevenu = false; sauver(); }, dessiner, ok, max: 70 });
}
// La forme écrite, avec ses voisins corrigés quand la faute est dans un espace : « crois que je ».
function forme(p, e, texte) {
  if (!estVide(e.i)) return texte.trim();
  const mots = k => (C.fauteEn(p, k)?.right ?? p.tokens[k] ?? '').trim().split(/ +/), apres = mots(e.i + 1)[0], t = texte.trim();
  const milieu = t.endsWith(' ' + apres) ? t.slice(0, -apres.length - 1) : t; // il a pu réécrire aussi le mot qui suit
  return `${mots(e.i - 1).pop()}${!milieu || /^[,.…]/.test(milieu) ? '' : ' '}${milieu} ${apres}`;
}
const REPONSES = {
  juste: ['Juste', (lu, bon) => `Tu as écrit ${bon}, c’est la bonne réponse.`],
  vide: ['Pas de réponse', (lu, bon) => `Il fallait écrire ${bon}.`],
  gardee: ['À revoir', (lu, bon) => `Tu as laissé ${lu}, mais la faute était là. Il fallait écrire ${bon}.`],
  majuscule: ['Presque', (lu, bon) => `Tu as écrit ${lu}. Regarde les majuscules : il fallait ${bon}.`],
  accent: ['Presque', (lu, bon) => `Tu as écrit ${lu}. Regarde les accents : il fallait ${bon}.`],
  autre: ['À revoir', (lu, bon) => `Tu as écrit ${lu}. Il fallait écrire ${bon}.`],
};
// Une règle à la fois, sous le tableau : sa réponse d'abord, puis pourquoi elle est juste ou fausse.
function corrigees() {
  const c = S.cur, p = phrase(), n = C.noteCorrection(p, c.rep), err = p.errors.slice().sort((x, y) => x.i - y.i);
  entete('Correction', `${n}/5`);
  scene.innerHTML = '<div class="plateau" id="tab"></div>';
  const montrer = k => {
    c.regle = k; sauver();
    const e = err[k], lu = c.rep[e.i] || '', quoi = C.verdict(p, e, lu), [titre, dire] = REPONSES[quoi], cite = x => `<b>«\u00a0${esc(x)}\u00a0»</b>`;
    const bon = quoi === 'juste' && !estVide(e.i) ? lu : e.right, si = quoi !== 'juste' && e.forms?.[C.norme(lu.trim() || C.original(p, e)).trim().toLowerCase()];
    $('tab').innerHTML = mur(i => { const f = C.fauteEn(p, i); return f ? `${C.bonneReponse(f, c.rep[f.i]) ? 'trouve' : 'faux'}${f === e ? ' vise' : ''}` : ''; }, f => estVide(f.i) ? visible(f.right) && f.right : f.right, i => !!C.fauteEn(p, i));
    scene.querySelectorAll('.mur button').forEach(b => b.onclick = () => montrer(err.indexOf(C.fauteEn(p, +b.dataset.i))));
    pied.className = 'regle';
    pied.innerHTML = `<div class="texte" aria-live="polite"><p class="verdict ${quoi === 'juste' ? 'juste' : 'du'}"><b>${titre}</b><span>Faute ${k + 1} sur 5</span></p><p>${dire(cite(forme(p, e, lu)), cite(forme(p, e, bon)))}</p><p class="pourquoi">${si ? esc(insecable(si)) + ' ' : ''}${esc(insecable(e.why || ''))}</p></div>
    <div class="suite">${k ? `<button class="go doux" id="avant" aria-label="Faute précédente">${trace(GAUCHE, 24)}</button>` : ''}<button class="go" id="suivant">${k < 4 ? 'Faute suivante' : 'Voir ma note'}</button></div>`;
    if (k) $('avant').onclick = () => montrer(k - 1);
    $('suivant').onclick = () => k < 4 ? montrer(k + 1) : finir();
    scene.querySelector('.vise')?.scrollIntoView({ block: 'center' });
  };
  montrer(Math.min(c.regle || 0, 4));
}

/* ---------- 3. Dictée ---------- */
let bouts = [];
function radio() {
  const r = $('radio'); if (!r) return;
  const c = S.cur;
  r.innerHTML = `<button id="tout" class="${parle && c.mode === 'tout' ? 'on' : ''}">${parle && c.mode === 'tout' ? 'Arrêter' : 'Toute la phrase'}</button><button id="lent" aria-pressed="${!!c.lent}">Voix lente${c.lent ? ' : oui' : ''}</button>
  <div class="trio"><button id="av" aria-label="Morceau précédent" ${c.bout ? '' : 'disabled'}>${trace(GAUCHE)}</button><button id="un" class="${parle && c.mode === 'un' ? 'on' : ''}">Morceau ${c.bout + 1} sur ${bouts.length}</button><button id="ap" aria-label="Morceau suivant" ${c.bout < bouts.length - 1 ? '' : 'disabled'}>${trace(DROITE)}</button></div>`;
  const un = () => { c.mode = 'un'; dire(bouts[c.bout]); sauver(); };
  $('tout').onclick = () => { if (parle && c.mode === 'tout') { taire(); return radio(); } c.mode = 'tout'; dire(C.correcte(parId.get(c.id)).join('')); };
  $('un').onclick = un;
  $('av').onclick = () => { c.bout--; un(); };
  $('ap').onclick = () => { c.bout++; un(); };
  $('lent').onclick = () => { c.lent = !c.lent; sauver(); if (parle) { taire(); } radio(); };
}
function dictee() {
  const c = S.cur;
  bouts = C.morceaux(C.correcte(parId.get(c.id)));
  c.bout = Math.min(c.bout, bouts.length - 1);
  entete('Dictée', '');
  symboles = false; maj = false; curseur = c.texte.length;
  scene.innerHTML = `<div class="radio" id="radio"></div><div class="feuille" id="feuille" aria-label="Ta dictée"></div><p class="note">La ponctuation est dite quand tu écoutes par morceaux. Monte le son du téléphone.</p>`;
  radio();
  const dessiner = () => {
    const f = $('feuille'), l = [...c.texte].map((ch, k) => `${k === curseur ? '<i class="curs"></i>' : ''}<span data-k="${k}">${esc(ch)}</span>`).join('');
    f.innerHTML = l + (curseur >= c.texte.length ? '<i class="curs"></i>' : '') + (c.texte ? '' : '<span class="aide"> Écoute, puis écris ici.</span>');
    f.querySelector('.curs')?.scrollIntoView({ block: 'nearest' });
  };
  $('feuille').onclick = e => {
    const k = e.target.dataset?.k;
    if (k === undefined) curseur = c.texte.length;
    else { const r = e.target.getBoundingClientRect(); curseur = +k + (e.clientX > r.left + r.width / 2 ? 1 : 0); }
    dessiner();
  };
  const ok = () => {
    if (!c.texte.trim() && !prevenu) { prevenu = true; return annoncer('Ta dictée est vide. Touche encore Suivant pour passer.'); }
    taire(); etape('dictee_corrigee');
  };
  clavier('<div class="ligne"><button class="ok seul" id="ok">Suivant</button></div>', {
    lire: () => c.texte, ecrire: s => { c.texte = s; prevenu = false; sauver(); }, dessiner, ok, max: 400 });
}
function dictee_corrigee() {
  const c = S.cur, p = parId.get(c.id), jus = C.correcte(p), r = C.comparer(jus.join(''), c.texte);
  entete('Dictée corrigée', '');
  // position de chaque piège dans la phrase, pour rappeler la règle quand il a été raté
  let pos = 0; const pieges = jus.map((t, i) => { const d = pos; pos += t.length; const e = p.errors.find(x => x.i === i); return e && { e, d, f: pos }; }).filter(Boolean);
  const vus = new Set(), rappels = [];
  const texte = r.ops.map(o => {
    const colle = /^[,.)…]$/.test(o.bon || o.lu) ? '' : ' ';
    if (o.ok) return colle + `<span class="juste">${esc(o.bon)}</span>`;
    const g = o.at >= 0 && pieges.find(x => o.at >= x.d && o.at < x.f);
    if (g && !vus.has(g)) { vus.add(g); rappels.push([o, g.e]); }
    return colle + (o.lu ? `<s>${esc(o.lu)}</s> ` : '') + (o.bon ? `<span class="du">${esc(o.bon)}</span>` : '');
  }).join('');
  scene.innerHTML = `<p class="score"><strong>${r.note}<small>/10</small></strong><span>${!c.texte.trim() ? 'Dictée non écrite.' : r.erreurs ? `${r.erreurs} erreur${r.erreurs > 1 ? 's' : ''}, un point chacune.` : 'Sans faute.'}</span></p><div class="copie">${texte}</div>${rappels.length && c.texte.trim() ? `<ul class="lecons">${rappels.map(([o, e]) => `<li><div class="r"><span class="du">${esc(o.bon)}</span>${o.lu ? `<s>${esc(o.lu)}</s>` : ''}</div><p>${esc(insecable(e.why || ''))}</p></li>`).join('')}</ul>` : ''}`;
  boutonPied('Suivant', finir);
}
function finir() {
  const c = S.cur, p = phrase();
  if (!S.hist.some(h => h.t === c.t && h.j === c.j)) S.hist.push(c.j === 'dictee'
    ? { t: c.t, j: c.j, c: C.comparer(C.correcte(p).join(''), c.texte).note }
    : { t: c.t, j: c.j, a: C.noteReperage(p, c.sel), b: C.noteCorrection(p, c.rep) });
  if (S.defi && C.defiFini(S.hist, S.defi)) S.defi = null;
  etape('bilan');
}
function bilan() {
  const c = S.cur, h = S.hist.find(x => x.t === c.t && x.j === c.j), n = C.total(h), gagne = C.reussie(h), nb = gagne ? C.derniereReussite(S.hist) : C.serie(S.hist, S.defi);
  tete.innerHTML = '';
  scene.innerHTML = `<div class="bilan"><div class="affiche"><h1>${n === 10 ? 'Parfait' : gagne ? 'Bravo, réussi' : 'Dommage'}</h1><div><p class="gros" role="img" aria-label="${n} sur 10">${[...`${n}/10`].map(x => `<b class="${x === '/' ? 'barre' : ''}">${x}</b>`).join('')}</p><div class="lampes">${Array.from({ length: 10 }, (_, k) => `<i class="${k < n ? 'on' : ''}"></i>`).join('')}</div></div></div>
  <p class="consigne">${gagne ? (nb.length > 1 ? `Réussi en ${nb.length} parties. ` : 'Réussi du premier coup. ') + 'Envoie ton score\u00a0:' : `Il faut plus de 8/10 pour finir. ${nb.length > 1 ? `${nb.length} parties jouées, continue.` : 'Tente une nouvelle partie.'}`}</p>
  ${gagne ? envoi(nb) : ''}${h.j === 'fautes' ? `<table><tr><td>Fautes trouvées</td><td>${h.a}/5</td></tr><tr><td>Fautes corrigées</td><td>${h.b}/5</td></tr></table>` : ''}</div>`;
  boutonPied(gagne ? 'Terminer' : 'Nouvelle partie', gagne ? () => { S.cur = null; sauver(); accueil(); } : () => nouvelle(c.j));
}

/* ---------- Clavier intégré : aucun champ natif, donc ni correction ni suggestion d'iOS ---------- */
let K = null;
const LETTRES = ['éèêàâçùûîô', 'azertyuiop', 'qsdfghjklm', '⇧wxcvbn\'⌫', '#-, .⏎'];
const SIGNES = ['1234567890', ',:.!?…-\'', '«»()ëïüœ⌫', '#, .⏎'];
function clavier(haut, k) {
  K = k; pied.className = 'clavier'; pied.innerHTML = haut + '<div id="touches"></div>';
  $('ok').onclick = k.ok; touches(); k.dessiner();
}
function touches() {
  const noms = { '⇧': 'Majuscule', '⌫': 'Effacer', '#': symboles ? 'Lettres' : 'Chiffres et signes', ' ': 'Espace', '⏎': 'Valider' };
  $('touches').innerHTML = (symboles ? SIGNES : LETTRES).map((l, r) => '<div class="rang">' + [...l].map(t => {
    const x = maj && /\p{L}/u.test(t) ? t.toUpperCase() : t;
    const cl = t === ' ' ? 'esp' : '⇧⌫#⏎'.includes(t) ? 'f' + (t === '⇧' && maj ? ' maj' : '') : !symboles && !r ? 'acc' : '';
    return `<button data-t="${esc(x)}" class="${cl}" aria-label="${esc(noms[t] || x)}">${t === '#' ? (symboles ? 'abc' : '?123') : t === ' ' ? 'espace' : t === '⏎' ? 'OK' : t === '⇧' ? trace('M12 4l8 9h-4.500v6h-7v-6H4z') : t === '⌫' ? trace('M9 5h11v14H9l-6-7zM12 9.500l5 5M17 9.500l-5 5') : esc(x)}</button>`;
  }).join('') + '</div>').join('');
}
function taper(t) {
  if (!K) return;
  const s = K.lire();
  if (t === '⇧') { maj = !maj; return touches(); }
  if (t === '#') { symboles = !symboles; return touches(); }
  if (t === '⏎') return K.ok();
  if (t === '⌫') { if (curseur) { K.ecrire(s.slice(0, curseur - 1) + s.slice(curseur)); curseur--; } return K.dessiner(); }
  if (s.length >= K.max) return;
  K.ecrire(s.slice(0, curseur) + t + s.slice(curseur)); curseur += t.length;
  if (maj) { maj = false; touches(); }
  K.dessiner();
}
let repete;
const lacher = () => { clearTimeout(repete); clearInterval(repete); pied.querySelectorAll('.bas').forEach(b => b.classList.remove('bas')); };
pied.addEventListener('pointerdown', e => {
  const b = e.target.closest('[data-t]'); if (!b) return;
  e.preventDefault(); lacher(); b.classList.add('bas'); const t = b.dataset.t;
  if (t === '⌫') repete = setTimeout(() => { repete = setInterval(() => taper('⌫'), 80); }, 450);
  if (t !== '⏎') taper(t);
});
pied.addEventListener('click', e => {
  const b = e.target.closest('[data-t]'); if (!b) return;
  // OK agit au relâchement, pour ne pas toucher le bouton de l'écran suivant ; detail 0 = lecteur d'écran
  if (b.dataset.t === '⏎' || e.detail === 0) taper(b.dataset.t);
});
for (const x of ['pointerup', 'pointercancel', 'blur']) addEventListener(x, lacher);
addEventListener('keydown', e => {
  if (!K || e.metaKey || e.ctrlKey || e.altKey && e.key.length > 1) return;
  if (e.target.closest?.('button') && (e.key === 'Enter' || e.key === ' ')) return;
  const n = K.lire().length;
  if (e.key === 'ArrowLeft') { curseur = Math.max(0, curseur - 1); K.dessiner(); }
  else if (e.key === 'ArrowRight') { curseur = Math.min(n, curseur + 1); K.dessiner(); }
  else if (e.key === 'Backspace') taper('⌫');
  else if (e.key === 'Enter') taper('⏎');
  else if (e.key.length === 1) taper(e.key);
  else return;
  e.preventDefault();
});

/* ---------- Démarrage ---------- */
const ECRANS = { reperer, reperees, corriger, corrigees, dictee, dictee_corrigee, bilan };
function afficher() { K = null; $('annonce').classList.remove('vu'); ECRANS[S.cur.etape](); }
async function demarrer() {
  S = C.fusion(lireLocal(), S);
  try {
    const r = await fetch('phrases.json'); if (!r.ok) throw 0;
    phrases = (await r.json()).filter(C.phraseValide).map(C.preparer);
    if (!phrases.length) throw 0;
  } catch {
    scene.innerHTML = '<p class="attente">Les phrases ne se chargent pas. Vérifie la connexion.</p>';
    return boutonPied('Réessayer', () => { pied.innerHTML = ''; demarrer(); });
  }
  parId = new Map(phrases.map(p => [p.id, p]));
  await Promise.race([brancherCompte(), new Promise(r => setTimeout(r, 6000))]);
  // Les cases de la phrase ont changé depuis : la partie déjà notée va au résultat, l'autre reprend au début, sur la même phrase.
  const c = S.cur, p = c?.j === 'fautes' && parId.get(c.id);
  if (p && c.cases !== C.empreinte(p)) {
    if (c.cases !== undefined || p.groupe || p.theme === 'oral') Object.assign(c, S.hist.some(h => h.t === c.t && h.j === c.j) ? { etape: 'bilan' } : { etape: 'reperer', sel: [], rep: {}, actif: null });
    c.cases = C.empreinte(p);
  }
  if (S.cur && !(parId.has(S.cur.id) && ECRANS[S.cur.etape])) S.cur = null;
  const d = S.defi && jeu(S.defi.j);
  if (S.defi && (!d || d.possible && !d.possible())) S.defi = S.cur = null; // jeu impossible sur cet appareil : on ne bloque pas les autres
  lancee = true;
  accueil();
}
document.addEventListener('visibilitychange', () => { if (document.hidden) taire(); });
if (!window.claude && self === top && 'serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
demarrer();
}
