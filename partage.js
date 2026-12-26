// Le détail des fautes d'une partie, et le lien récapitulatif envoyé au parent.
// Tout le contenu du lien est après le # : rien n'est envoyé au serveur, et le lien reste lisible si la banque change.
(function (root) {
  const C = root.Core;

  // Les lettres sont dans les liens déjà envoyés : en ajouter, mais ne jamais changer le sens d'une lettre.
  const FAMILLES = {
    e: ['Terminaisons en é ou er', ['e_er', 'participe', 'infinitif']],
    h: ['Homonymes (ces, ses, c’est…)', ['homophone']],
    n: ['Accords au pluriel et au féminin', ['accord_nom', 'accord_adjectif', 'accord_attribut', 'accord_determinant']],
    s: ['Accord du verbe avec son sujet', ['accord_sujet']],
    p: ['Accord du participe passé', ['accord_participe']],
    c: ['Conjugaison', ['conjugaison']],
    v: ['Ponctuation', ['ponctuation']],
    q: ['« que » oublié', ['oral_que']],
    o: ['Autres tournures de l’oral', []],
    r: ['Pronoms (lui, leur, auquel…)', ['pronom']],
    m: ['Orthographe des mots', ['invariable', 'orthographe']],
    z: ['Autres mots de la dictée', []],
    u: ['Autres fautes', []],
  };
  const DE = Object.fromEntries(Object.entries(FAMILLES).flatMap(([l, [, types]]) => types.map(t => [t, l])));
  const famille = type => DE[type] || (/^oral_/.test(type) ? 'o' : 'u');

  // La forme écrite, avec ses voisins corrigés quand la faute est dans un espace : « crois que je ».
  function forme(p, e, texte) {
    if (e.i % 2 === 0) return C.nu(texte).trim();
    const mots = k => (C.fauteEn(p, k)?.right ?? p.tokens[k] ?? '').trim().split(/ +/), apres = mots(e.i + 1)[0], t = texte.trim();
    const milieu = t.endsWith(' ' + apres) ? t.slice(0, -apres.length - 1) : t; // il a pu réécrire aussi le mot qui suit
    return `${C.nu(mots(e.i - 1).pop())}${!milieu || /^[,.…]/.test(milieu) ? '' : ' '}${milieu} ${apres}`.trim();
  }

  // La dictée comparée à la phrase, chaque erreur reliée au piège de la phrase où elle tombe, s'il y en a un.
  function corrigerDictee(p, texte) {
    const jus = C.correcte(p), r = C.comparer(jus.join(''), texte), oe = s => s.replace(/oe(?=u|il)/g, 'œ').replace(/Oe(?=u|il)/g, 'Œ');
    let pos = 0; const pieges = [];
    // « comparer » compte les positions après « norme », qui écrit oe pour œ
    jus.forEach((t, i) => { const d = pos; pos += C.norme(t).length; const e = p.errors.find(x => x.i === i); if (e) pieges.push({ e, d, f: pos }); });
    r.ops.forEach(o => { if (!o.ok && o.at >= 0) o.e = pieges.find(x => o.at >= x.d && o.at < x.f)?.e; o.bon = oe(o.bon); });
    return r;
  }

  // Ce qu'on garde d'une partie : s = par famille [ratées, rencontrées], f = les fautes ratées, vide = passée sans répondre.
  const MAX_FAUTES = 12;
  function detail(p, c) {
    const s = {}, f = [], noter = (l, rate, vue) => { const x = s[l] ||= [0, 0]; x[0] += rate; x[1] += vue; };
    const garde = { id: c.id, h: signature(p), s, f };
    if (c.j === 'dictee') {
      if (!c.texte.trim()) return { ...garde, vide: 1 };
      const vus = new Set(); let avant = '';
      p.errors.forEach(e => noter(famille(e.type), 0, 1));
      for (const o of corrigerDictee(p, c.texte).ops) {
        if (!o.ok) {
          const signe = !/[\p{L}\d]/u.test(o.bon + o.lu), l = o.e ? famille(o.e.type) : signe ? 'v' : 'z';
          if (!o.e) noter(l, 1, signe ? 1 : 0); else if (!vus.has(o.e)) noter(l, 1, 0);
          // un signe seul ne se comprend pas sans le mot qui le précède
          const cite = x => !x ? '' : /[\p{L}\d]/u.test(x) ? x : /^[,.…)]/.test(x) ? avant + x : `${avant} ${x}`;
          if (f.length < MAX_FAUTES) f.push({ l, k: o.e && !vus.has(o.e) ? p.errors.indexOf(o.e) : -1, t: 1, v: !o.lu ? 'o' : o.bon ? 'x' : 't', o: '', r: cite(o.bon), e: cite(o.lu) });
          if (o.e) vus.add(o.e);
        }
        if (o.bon) avant = o.bon.split(' ').pop();
      }
      return garde;
    }
    if (!c.sel.length && !Object.values(c.rep).some(x => x.trim())) return { ...garde, vide: 1 };
    const trouvees = C.reperees(p, c.sel);
    p.errors.map((e, k) => [e, k]).sort((a, b) => a[0].i - b[0].i).forEach(([e, k]) => {
      const lu = c.rep[e.i] || '', quoi = C.verdict(p, e, lu), t = trouvees.has(e.i) ? 1 : 0, rate = !t || quoi !== 'juste', l = famille(e.type);
      noter(l, rate ? 1 : 0, 1);
      if (rate) f.push({ l, k, t, v: { juste: 'j', vide: 'v', gardee: 'g' }[quoi] || 'x', o: forme(p, e, C.original(p, e)), r: forme(p, e, e.right), e: forme(p, e, lu) });
    });
    return garde;
  }

  const RECENTES = 30;
  function bilanFautes(hist) {
    const l = hist.filter(h => h.s && !h.vide).slice(-RECENTES), s = {};
    l.forEach(h => Object.entries(h.s).forEach(([k, [r, v]]) => { const x = s[k] ||= [0, 0]; x[0] += r; x[1] += v; }));
    return { parties: l.length, s };
  }

  const somme = s => [...s].reduce((h, c) => (h * 31 + c.codePointAt(0)) >>> 0, 7);
  // Change dès que la phrase ou une correction change : le récapitulatif n'affiche alors plus la phrase, seulement ce que dit le lien.
  const signature = p => (somme(JSON.stringify([p.tokens, p.errors.map(e => [e.i, e.f, e.right])])) % 46656).toString(36);

  // Un octet par lettre, puis base64 pour adresses web.
  const RARES = { '…': '\x85', 'œ': '\x9c', 'Œ': '\x8c' }, RENDUES = Object.fromEntries(Object.entries(RARES).map(x => x.reverse()));
  const coder = s => btoa([...s.normalize('NFC')].map(c => RARES[c] || (c.codePointAt(0) > 255 ? '?' : c)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const decoder = s => [...atob(s.replace(/-/g, '+').replace(/_/g, '/'))].map(c => RENDUES[c] || c).join('');
  const controle = s => (somme(s) % 1296).toString(36).padStart(2, '0');
  const propre = s => s.replace(/[’ʼ]/g, "'").replace(/[\u00a0\u202f]/g, ' ').replace(/[\x00-\x1f]/g, '');
  const court = s => { const x = propre(s); return x.length > 40 ? x.slice(0, 39) + '…' : x; };

  // essais : la partie réussie et celles qui l'ont précédée. Les plus anciennes perdent leur détail si le lien devient trop long pour un SMS.
  const LONGUEUR = 700;
  function lien(essais, hist) {
    const der = essais[essais.length - 1], b = bilanFautes(hist);
    const tete = ['1' + (der.j === 'dictee' ? 'd' : 'f'), Math.floor(der.t / 60000).toString(36), essais.length, essais.slice(-10).map(h => C.total(h).toString(11)).join(''), b.parties].join('\x01');
    const stats = Object.entries(b.s).filter(([, x]) => x[0]).map(([k, [r, v]]) => `${k}${r}.${v}`).join('\x01');
    const lignes = [tete, stats];
    for (const h of essais.slice(-10).reverse()) {
      const l = [!h.s ? 'n' : [h.vide ? 'v' : 'd', h.id, h.h, h.j === 'dictee' ? 10 - h.c : `${h.a}${h.b}`].join('\x01'),
        ...(h.f || []).map(x => [`${x.l}${x.k < 0 ? '-' : x.k}${x.t}${x.v}`, court(x.r), court(x.o), x.v === 'x' || x.v === 't' ? court(x.e) : ''].join('\x01').replace(/\x01+$/, ''))].join('\t');
      if (lignes.length > 2 && coder([...lignes, l].join('\n')).length > LONGUEUR) break;
      lignes.push(l);
    }
    const x = coder(lignes.join('\n'));
    return controle(x) + x;
  }

  // Rend null si le lien est incomplet ou abîmé.
  function lire(code) {
    try {
      const x = code.slice(2); if (!x || controle(x) !== code.slice(0, 2)) return null;
      const [tete, stats, ...l] = decoder(x).split('\n'), [type, t, n, notes, parties] = tete.split('\x01');
      if (type[0] !== '1') return null;
      const j = type[1] === 'd' ? 'dictee' : 'fautes', notees = [...notes].map(c => parseInt(c, 11));
      return {
        j, t: parseInt(t, 36) * 60000, n: +n, notes: notees, parties: +parties,
        stats: stats ? stats.split('\x01').map(s => { const [r, v] = s.slice(1).split('.').map(Number); return { nom: (FAMILLES[s[0]] || FAMILLES.u)[0], l: s[0], rate: r, vue: v }; }).sort((a, b) => b.rate - a.rate || b.rate / (b.vue || 1e9) - a.rate / (a.vue || 1e9)) : [],
        essais: l.map((ligne, k) => {
          const [h, ...f] = ligne.split('\t'), [genre, id, sig, pts] = h.split('\x01');
          return { note: notees[notees.length - 1 - k], genre, id, h: sig, pts, f: f.map(y => { const [c, r = '', o = '', e = ''] = y.split('\x01'); return { l: c[0], nom: (FAMILLES[c[0]] || FAMILLES.u)[0], k: c[1] === '-' ? -1 : +c[1], t: +c[2], v: c[3], r, o, e }; }) };
        }),
      };
    } catch { return null; }
  }

  Object.assign(C, { FAMILLES, famille, forme, corrigerDictee, detail, bilanFautes, signature, lien, lire });
})(globalThis);
