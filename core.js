// Règles du jeu, sans affichage : tirage, notation, découpage de la dictée.
(function (root) {
  const NB_FAUTES = 5;

  const norme = s => s.normalize('NFC').replace(/[’ʼ]/g, "'").replace(/œ/g, 'oe').replace(/Œ/g, 'Oe')
    .replace(/\.\.\./g, '…').replace(/\u00a0|\u202f/g, ' ');

  const phraseValide = p => p && typeof p.id === 'string' && Array.isArray(p.tokens) && Array.isArray(p.errors)
    && p.tokens.length % 2 === 0 && p.tokens.every(t => typeof t === 'string')
    && p.errors.length === NB_FAUTES && new Set(p.errors.map(e => e.i)).size === NB_FAUTES
    && p.errors.every(e => Number.isInteger(e.i) && e.i >= 0 && e.i < p.tokens.length
      && typeof e.right === 'string' && e.right !== p.tokens[e.i]);

  function correcte(p) {
    const t = p.tokens.slice();
    p.errors.forEach(e => { t[e.i] = e.right; });
    return t;
  }

  // Tirage sans remise : une phrase vue ne revient qu'une fois toutes les autres passées.
  function tirer(etat, ids, eviter = [], hasard = Math.random) {
    let vus = new Set(etat.seen);
    let reste = ids.filter(id => !vus.has(id));
    if (!reste.length) {
      etat.seen = []; etat.cycle++;
      reste = ids.filter(id => !eviter.includes(id));
      if (!reste.length) reste = ids.slice();
    }
    const id = reste[Math.floor(hasard() * reste.length)];
    etat.seen.push(id);
    return id;
  }

  // Fautes trouvées, et pour chacune la tuile touchée. « also » : l'autre mot d'un accord raté
  // (« les tambour ») compte aussi, mais un même toucher ne vaut qu'une faute.
  function reperees(p, sel) {
    const par = new Map(p.errors.filter(e => sel.includes(e.i)).map(e => [e.i, e.i])), pris = new Set();
    for (const e of p.errors) {
      if (par.has(e.i)) continue;
      const k = (e.also || []).find(a => sel.includes(a) && !pris.has(a));
      if (k !== undefined) { par.set(e.i, k); pris.add(k); }
    }
    return par;
  }
  const noteReperage = (p, sel) => reperees(p, sel).size;

  function bonneReponse(err, saisie) {
    if (typeof saisie !== 'string' || saisie === '') return false;
    const espace = err.i % 2 === 1;
    const n = s => espace ? norme(s).replace(/\s+/g, '') : norme(s).trim();
    return [err.right, ...(err.accept || [])].some(r => n(r) === n(saisie));
  }
  const noteCorrection = (p, rep) => p.errors.filter(e => bonneReponse(e, rep[e.i])).length;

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
      mots.push(tokens[i]);
      const g = norme(tokens[i + 1] || '').trim();
      if (g) vider(g);
    }
    vider('');
    return sortie;
  }

  // Réunit deux sauvegardes (téléphone et compte) sans perdre de phrase vue ni de partie.
  function fusion(a, b) {
    if (!b || b.v !== 1) return a;
    if (!a || a.v !== 1) return b;
    const seen = a.cycle === b.cycle ? [...new Set([...a.seen, ...b.seen])] : (a.cycle > b.cycle ? a : b).seen;
    const hist = [...new Map([...a.hist, ...b.hist].map(h => [h.t, h])).values()].sort((x, y) => x.t - y.t);
    const finies = new Set(hist.map(h => h.t));
    const cur = [a.cur, b.cur].filter(c => c && !finies.has(c.t)).sort((x, y) => (y.maj || 0) - (x.maj || 0))[0] || null;
    return { v: 1, cycle: Math.max(a.cycle, b.cycle), seen: seen.slice(), hist, cur };
  }

  // Objectif : dépasser 15/20 (ou les trois quarts des points si l'appareil n'a pas de voix pour la dictée).
  const total = h => h.a + h.b + (h.c || 0);
  const surCombien = h => h.c === null ? 10 : 20;
  const reussie = h => total(h) / surCombien(h) > 0.75;

  // Parties jouées depuis la dernière réussite, la réussite qui clôt la série comprise.
  function serie(hist) {
    let k = hist.length - 1;
    while (k > 0 && !reussie(hist[k - 1])) k--;
    return hist.slice(Math.max(0, k));
  }

  function message(hist) {
    const s = serie(hist), d = s[s.length - 1], n = s.length;
    const notes = s.slice(-10).map(h => `${total(h)}/${surCombien(h)}`).join(', ');
    return `Les 5 fautes : j'ai eu ${total(d)}/${surCombien(d)} !\n`
      + `Fautes trouvées ${d.a}/5, corrigées ${d.b}/5${d.c === null ? '' : `, dictée ${d.c}/10`}.\n`
      + (n === 1 ? 'Réussi du premier coup.' : `Réussi en ${n} parties${n > 10 ? ', les 10 dernières' : ''} : ${notes}.`);
  }

  root.Core = { total, surCombien, reussie, serie, message, NB_FAUTES, norme, phraseValide, correcte, tirer, reperees, noteReperage, bonneReponse, noteCorrection, comparer, morceaux, fusion };
})(globalThis);
