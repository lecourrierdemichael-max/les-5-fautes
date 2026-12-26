// Règles du jeu, sans affichage : tirage, notation, découpage de la dictée.
(function (root) {
  const NB_FAUTES = 5;

  const norme = s => s.normalize('NFC').replace(/[’ʼ]/g, "'").replace(/œ/g, 'oe').replace(/Œ/g, 'Oe')
    .replace(/\.\.\./g, '…').replace(/\u00a0|\u202f/g, ' ');

  const phraseValide = p => p && typeof p.id === 'string' && Array.isArray(p.tokens) && Array.isArray(p.errors)
    && p.tokens.length % 2 === 0 && p.tokens.every(t => typeof t === 'string')
    && p.errors.length === NB_FAUTES && new Set(p.errors.map(e => e.i)).size === NB_FAUTES
    && p.errors.every(e => Number.isInteger(e.i) && e.i >= 0 && e.i < p.tokens.length
      && (e.to === undefined || Number.isInteger(e.to) && e.to >= e.i && e.to < p.tokens.length && (e.to - e.i) % 2 === 0)
      && typeof e.right === 'string' && e.right !== p.tokens.slice(e.i, (e.to ?? e.i) + 1).join(''));

  // La banque peut grouper plusieurs mots dans une case (« il est où »). Ici, une case = un mot, et une faute
  // couvre les cases i à f. Les mots communs à la faute et à toutes ses corrections sortent de la faute
  // (« j'ai tombé / je suis tombé » devient « j'ai / je suis »), sauf s'il ne restait rien à écrire.
  // Un guillemet ouvrant reste collé à son mot.
  function preparer(p) {
    const mots = s => s.trim().replace(/« /g, '«\u00a0').split(/ +/), tokens = [], place = [];
    p.tokens.forEach((t, i) => {
      place[i] = tokens.length;
      if (i % 2) tokens.push(t); else mots(t).forEach((m, k) => tokens.push(...(k ? [' ', m] : [m])));
    });
    const cases = i => i % 2 ? [place[i]] : mots(p.tokens[i]).map((_, k) => place[i] + 2 * k);
    const errors = p.errors.map(e => {
      const n = { ...e, i: place[e.i], f: place[e.i], also: (e.also || []).flatMap(cases) };
      if (e.i % 2) return n;
      // « to » : dernier mot d'une faute qui en couvre plusieurs.
      const v = [p.tokens.slice(e.i, (e.to ?? e.i) + 1).join(''), e.right, ...(e.accept || [])].map(mots);
      const reste = () => v.every(x => x.length > 1);
      n.f = place[e.i] + 2 * (v[0].length - 1);
      while (reste() && v.every(x => x[x.length - 1] === v[0][v[0].length - 1])) { v.forEach(x => x.pop()); n.f -= 2; }
      while (reste() && v.every(x => x[0] === v[0][0])) { v.forEach(x => x.shift()); n.i += 2; }
      [n.right, ...n.accept] = v.slice(1).map(x => x.join(' '));
      // Mot oublié (« je / que je ») : la faute est l'espace où il manque, et le mot voisin compte aussi.
      const mot = v[0][0], g = n.i - 1;
      if (v[0].length === 1 && v.slice(1).every(x => x.length > 1 && x[x.length - 1] === mot) && tokens[g] === ' ' && !p.errors.some(x => place[x.i] === g)) {
        const entier = [n.right, ...n.accept];
        [n.right, ...n.accept] = [...v.slice(1).map(x => ` ${x.slice(0, -1).join(' ')} `), ...entier];
        n.also = [n.i, ...n.also.filter(a => a !== g)]; n.i = n.f = g;
      }
      return n;
    });
    const groupe = tokens.length !== p.tokens.length || errors.some((e, k) => e.i !== place[p.errors[k].i]);
    return { ...p, tokens, errors, groupe };
  }
  // Change dès que les cases ou les fautes d'une phrase changent : une partie en cours ne peut alors pas être reprise.
  const empreinte = p => [...JSON.stringify([p.tokens, p.errors.map(e => [e.i, e.f])])].reduce((h, c) => (h * 31 + c.codePointAt(0)) >>> 0, 7);
  const fauteEn = (p, i) => p.errors.find(e => i >= e.i && i <= e.f);
  const original = (p, e) => p.tokens.slice(e.i, e.f + 1).join('');

  // La phrase juste, avec les mêmes positions : la correction est à la place i, les autres cases de la faute sont vides.
  function correcte(p) {
    const t = p.tokens.slice();
    p.errors.forEach(e => { t.fill('', e.i, e.f + 1); t[e.i] = e.right; });
    return t;
  }

  // Tirage sans remise : une phrase vue ne revient qu'une fois toutes les autres passées.
  // « prefere » choisit d'abord dans un groupe, tant qu'il y reste des phrases non vues.
  function tirer(etat, ids, eviter = [], prefere = null, hasard = Math.random) {
    let vus = new Set(etat.seen);
    let reste = ids.filter(id => !vus.has(id));
    if (!reste.length) {
      etat.seen = []; etat.cycle++;
      reste = ids.filter(id => !eviter.includes(id));
      if (!reste.length) reste = ids.slice();
    }
    const choix = prefere ? reste.filter(prefere) : [];
    if (choix.length) reste = choix;
    const id = reste[Math.floor(hasard() * reste.length)];
    etat.seen.push(id);
    return id;
  }

  // Fautes trouvées, et pour chacune la tuile touchée. « also » : l'autre mot d'un accord raté
  // (« les tambour ») compte aussi, mais un même toucher ne vaut qu'une faute.
  function reperees(p, sel) {
    const par = new Map(), pris = new Set();
    for (const e of p.errors) { const k = sel.find(i => i >= e.i && i <= e.f); if (k !== undefined) par.set(e.i, k); }
    for (const e of p.errors) {
      if (par.has(e.i)) continue;
      const k = (e.also || []).find(a => sel.includes(a) && !pris.has(a));
      if (k !== undefined) { par.set(e.i, k); pris.add(k); }
    }
    return par;
  }
  const noteReperage = (p, sel) => reperees(p, sel).size;

  // Le guillemet ouvrant collé à un mot n'est pas à réécrire.
  const nu = s => s.replace(/^\s*«\s*/, '');
  function bonneReponse(err, saisie) {
    if (typeof saisie !== 'string' || saisie === '') return false;
    const espace = err.i % 2 === 1;
    const n = s => espace ? norme(s).replace(/\s+/g, '') : nu(norme(s)).trim().replace(/\s+/g, ' ');
    return [err.right, ...(err.accept || [])].some(r => n(r) === n(saisie));
  }
  const noteCorrection = (p, rep) => p.errors.filter(e => bonneReponse(e, rep[e.i])).length;

  // Ce qu'on peut dire de sa réponse sans se tromper : juste, vide, faute laissée, ou seulement un accent ou une majuscule à revoir.
  function verdict(p, e, saisie) {
    if (bonneReponse(e, saisie)) return 'juste';
    if (!saisie) return 'vide';
    const net = s => (e.i % 2 ? norme(s) : nu(norme(s))).trim().replace(/\s+/g, ' '), sans = s => net(s).normalize('NFD').replace(/\p{M}/gu, ''), lu = net(saisie);
    if (lu === net(original(p, e))) return 'gardee';
    const bons = [e.right, ...(e.accept || [])];
    if (bons.some(b => net(b).toLowerCase() === lu.toLowerCase())) return 'majuscule';
    return bons.some(b => sans(b) === sans(saisie)) ? 'accent' : 'autre';
  }

  const MOT = /[\p{L}\d'-]+|[^\s\p{L}\d'-]/gu;
  const morceler = s => [...norme(s).matchAll(MOT)].map(m => ({ t: m[0], at: m.index }));
  const colle = s => s.replace(/['-]/g, '');

  // Compare la dictée au texte attendu. Chaque mot ou signe faux, oublié ou ajouté compte pour une erreur.
  function comparer(attendu, saisi) {
    const a = morceler(attendu), b = morceler(saisi), n = a.length, m = b.length;
    const signe = x => !/[\p{L}\d]/u.test(x);
    const d = Array.from({ length: n + 1 }, () => Array(m + 1).fill(Infinity));
    const v = Array.from({ length: n + 1 }, () => Array(m + 1).fill(null));
    d[0][0] = 0;
    const poser = (i, j, c, pi, pj) => { if (c < d[i][j]) { d[i][j] = c; v[i][j] = [pi, pj]; } };
    for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
      if (i && j) {
        const x = a[i - 1].t, y = b[j - 1].t;
        // un mot remplacé par un signe reste un oubli plus un ajout
        poser(i, j, d[i - 1][j - 1] + (x === y ? 0 : signe(x) !== signe(y) ? 2.5 : 1), i - 1, j - 1);
        // mot coupé ou soudé (« peut être » pour « peut-être ») : une seule erreur
        if (j > 1 && colle(x) && colle(x) === colle(b[j - 2].t + y)) poser(i, j, d[i - 1][j - 2] + 1, i - 1, j - 2);
        if (i > 1 && colle(y) && colle(y) === colle(a[i - 2].t + x)) poser(i, j, d[i - 2][j - 1] + 1, i - 2, j - 1);
      }
      if (i) poser(i, j, d[i - 1][j] + 1, i - 1, j);
      if (j) poser(i, j, d[i][j - 1] + 1, i, j - 1);
    }
    const ops = [];
    for (let i = n, j = m; i || j;) {
      const [pi, pj] = v[i][j];
      const bon = a.slice(pi, i).map(x => x.t).join(' '), lu = b.slice(pj, j).map(x => x.t).join(' ');
      ops.unshift({ bon, lu, ok: bon === lu, at: i > pi ? a[pi].at : -1 });
      i = pi; j = pj;
    }
    const erreurs = ops.filter(o => !o.ok).length;
    return { ops, erreurs, note: saisi.trim() ? Math.max(0, 10 - erreurs) : 0 };
  }

  const NOMS = { ',': 'virgule', '.': 'point', ';': 'point-virgule', ':': 'deux-points', '!': "point d'exclamation",
    '?': "point d'interrogation", '…': 'points de suspension', '«': 'ouvrez les guillemets', '»': 'fermez les guillemets',
    '(': 'ouvrez la parenthèse', ')': 'fermez la parenthèse', '–': 'tiret', '—': 'tiret' };
  const LIAISON = new Set("et ou mais car donc que qui dont où quand lorsque si comme pour dans sur sous avec sans chez vers par à au aux de du des après avant pendant depuis jusqu'au afin parce puis".split(' '));

  const DETERMINANT = new Set("le la les un une des du au aux de ce cet cette ces mon ma mes ton ta tes son sa ses notre votre leur leurs nos vos chaque plusieurs très si trop en à pour sans".split(' '));

  // Groupes de 3 à 7 mots, coupés de préférence aux signes et avant un mot de liaison ; la ponctuation est dite.
  function morceaux(tokens) {
    const sortie = []; let mots = [];
    const vider = suite => {
      while (mots.length > 7) {
        let c = [5, 4, 6, 3].find(k => !DETERMINANT.has(mots[k - 1].toLowerCase()) && mots.length - k > 1) || 5;
        for (const k of [5, 4, 6, 3]) if (LIAISON.has(mots[k].toLowerCase()) && mots.length - k > 1) { c = k; break; }
        sortie.push(mots.splice(0, c).join(' '));
      }
      const dits = [...suite].filter(c => NOMS[c]).map(c => NOMS[c]).join(', ');
      if (mots.length) sortie.push(mots.join(' ') + (dits ? ', ' + dits : ''));
      else if (dits && sortie.length) sortie[sortie.length - 1] += ', ' + dits;
      mots = [];
    };
    for (let i = 0; i < tokens.length; i += 2) {
      if (tokens[i]) mots.push(...tokens[i].split(' '));
      const g = norme(tokens[i + 1] || '').trim();
      if (/[\p{L}\d]/u.test(g)) mots.push(...g.split(' ')); // mot oublié, remis à sa place
      else if (g) vider(g);
    }
    vider('');
    return sortie;
  }

  // Chaque jeu est noté sur 10. Une partie : { t, j: 'fautes', a, b } ou { t, j: 'dictee', c }.
  const total = h => h.j === 'dictee' ? h.c : h.a + h.b;
  const reussie = h => total(h) > 8;
  const vide = () => ({ v: 2, cycle: 0, seen: [], hist: [], cur: null, defi: null });

  // Un jeu commencé reste imposé (« defi ») jusqu'à une note de plus de 8/10.
  const serie = (hist, defi) => hist.filter(h => h.j === defi.j && h.t >= defi.t);
  const defiFini = (hist, defi) => serie(hist, defi).some(reussie);

  // La dernière réussite, avec les essais qui l'ont précédée depuis la réussite d'avant.
  function derniereReussite(hist) {
    const d = hist[hist.length - 1];
    if (!d || !reussie(d)) return null;
    const l = hist.filter(h => h.j === d.j && !h.ancien); let k = l.length - 1;
    while (k > 0 && !reussie(l[k - 1])) k--;
    return l.slice(Math.max(0, k));
  }

  function message(s, nom) {
    const d = s[s.length - 1], n = s.length;
    return `${nom} : j'ai eu ${total(d)}/10 !\n`
      + (d.j === 'fautes' ? `Fautes trouvées ${d.a}/5, corrigées ${d.b}/5.\n` : '')
      + (n === 1 ? 'Réussi du premier coup.' : `Réussi en ${n} parties${n > 10 ? ', les 10 dernières' : ''} : ${s.slice(-10).map(h => total(h) + '/10').join(', ')}.`);
  }

  // Première version du jeu : une partie enchaînait les deux jeux et comptait sur 20.
  function migrer(e) {
    if (!e || e.v !== 1) return e && e.v === 2 ? e : vide();
    const hist = e.hist.flatMap(h => [{ t: h.t, j: 'fautes', a: h.a, b: h.b, ancien: 1 }, ...(h.c === null ? [] : [{ t: h.t, j: 'dictee', c: h.c, ancien: 1 }])]);
    const c = e.cur; let cur = null;
    if (c && ['reperer', 'reperees', 'corriger', 'corrigees'].includes(c.etape)) cur = { t: c.t, j: 'fautes', id: c.id, etape: c.etape, sel: c.sel, rep: c.rep, actif: c.actif, maj: c.maj };
    if (c && c.etape === 'dictee') cur = { t: c.t, j: 'dictee', id: c.dictee, etape: 'dictee', texte: c.texte, lent: c.lent, bout: c.bout, maj: c.maj };
    return { v: 2, cycle: e.cycle, seen: e.seen, hist, cur, defi: cur && { j: cur.j, t: cur.t } };
  }

  // Réunit deux sauvegardes (téléphone et compte) sans perdre de phrase vue ni de partie.
  function fusion(a, b) {
    a = migrer(a); b = migrer(b);
    const seen = a.cycle === b.cycle ? [...new Set([...a.seen, ...b.seen])] : (a.cycle > b.cycle ? a : b).seen;
    const hist = [...new Map([...a.hist, ...b.hist].map(h => [h.t + h.j, h])).values()].sort((x, y) => x.t - y.t);
    const finies = new Set(hist.map(h => h.t + h.j));
    const defi = [a.defi, b.defi].filter(d => d && !defiFini(hist, d)).sort((x, y) => y.t - x.t)[0] || null;
    const cur = [a.cur, b.cur].filter(c => c && defi && c.j === defi.j && !finies.has(c.t + c.j)).sort((x, y) => (y.maj || 0) - (x.maj || 0))[0] || null;
    return { v: 2, cycle: Math.max(a.cycle, b.cycle), seen: seen.slice(), hist, cur, defi };
  }

  root.Core = { nu, total, reussie, vide, serie, defiFini, derniereReussite, message, NB_FAUTES, norme, phraseValide, preparer, empreinte, fauteEn, original, correcte, tirer, reperees, noteReperage, bonneReponse, verdict, noteCorrection, comparer, morceaux, fusion };
})(globalThis);
