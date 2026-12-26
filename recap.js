// La page ouverte par le parent : tout vient du lien. La banque n'ajoute que la phrase entière et la règle.
{
const C = globalThis.Core, scene = document.getElementById('scene');
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const insecable = s => String(s).replace(/« /g, '«\u00a0').replace(/ ([»:;!?])/g, '\u00a0$1');
const cite = x => `<b>«\u00a0${esc(x)}\u00a0»</b>`, s = n => n > 1 ? 's' : '';
let banque = null;

function dire(f, j) {
  if (j === 'dictee') return f.v === 'o' ? `Oublié : ${cite(f.r)}` : f.v === 't' ? `En trop : ${cite(f.e)}` : `Écrit ${cite(f.e)}, il fallait ${cite(f.r)}`;
  const trouvee = f.t ? '' : 'Faute pas repérée. ';
  return trouvee + ({
    j: `Bien corrigée ensuite : ${cite(f.o)} devient ${cite(f.r)}`,
    v: `Pas de réponse pour ${cite(f.o)}, il fallait ${cite(f.r)}`,
    g: `${cite(f.o)} laissé tel quel, il fallait ${cite(f.r)}`,
  }[f.v] || `${cite(f.o)} corrigé en ${cite(f.e)}, il fallait ${cite(f.r)}`);
}
function partie(e, r) {
  const p = banque?.get(e.id), connue = p && C.signature(p) === e.h && p, dictee = r.j === 'dictee';
  if (e.genre === 'n') return '<p class="note">Le détail de cette partie n’avait pas été gardé.</p>';
  if (e.genre === 'v') return '<p class="note">Partie passée sans répondre.</p>';
  const points = dictee ? '' : `<p class="note">${e.pts[0]} faute${s(+e.pts[0])} trouvée${s(+e.pts[0])} sur 5, ${e.pts[1]} corrigée${s(+e.pts[1])} sur 5.</p>`;
  const rates = new Set(e.f.map(f => f.k));
  const phrase = connue ? `<p class="phrase">${C.correcte(connue).map((t, i) => { const k = connue.errors.findIndex(x => x.i === i); return k >= 0 && rates.has(k) && t.trim() ? t.replace(/\S(.*\S)?/, m => `<mark>${esc(m)}</mark>`) : esc(t); }).join('')}</p>` : '';
  const reste = dictee ? e.pts - e.f.length : 0;
  return points + phrase + (e.f.length ? `<ul class="lecons">${e.f.map(f => {
    const why = connue && connue.errors[f.k]?.why;
    return `<li><small>${esc(insecable(f.nom))}</small><p>${dire(f, r.j)}.</p>${why ? `<p class="why">${esc(insecable(why))}</p>` : ''}</li>`;
  }).join('')}</ul>${reste > 0 ? `<p class="note">Et ${reste} autre${s(reste)} erreur${s(reste)}.</p>` : ''}` : '<p>Aucune faute.</p>');
}
function graphique(r) {
  if (!r.stats.length) return '<p>Aucune faute pour le moment.</p>';
  const max = r.stats[0].rate;
  return `<ul class="barres">${r.stats.map(x => `<li><span>${esc(insecable(x.nom))}</span><span class="nb"><b>${x.rate}</b>${x.vue ? ` sur ${x.vue}` : ''}</span><i style="width:${Math.max(2, 100 * x.rate / max)}%"></i></li>`).join('')}</ul>`;
}
function afficher(r) {
  const [der, ...avant] = r.essais, note = r.notes[r.notes.length - 1], d = new Date(r.t);
  const date = d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }) + ' à ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const ouverts = [...scene.querySelectorAll('details')].map(x => x.open), caches = r.n - r.essais.length;
  scene.innerHTML = `<div class="affiche"><h1>${r.j === 'dictee' ? 'La dictée' : 'Les 5 fautes'}</h1><p class="sous">${esc(date[0].toUpperCase() + date.slice(1))}</p>
  <p class="gros" role="img" aria-label="${note} sur 10">${[...`${note}/10`].map(x => `<b class="${x === '/' ? 'barre' : ''}">${x}</b>`).join('')}</p>
  <p class="sous">${r.n === 1 ? 'Réussi du premier coup.' : `Réussi en ${r.n} parties${r.n > 10 ? ', les 10 dernières' : ''} : ${r.notes.map(n => n + '/10').join(', ')}.`}</p></div>
  <section><h2>Fautes de la partie réussie</h2>${partie(der, r)}</section>
  ${avant.length || caches ? `<section><h2>Fautes des essais d’avant</h2>${avant.map((e, k) => `<details><summary>Note : ${e.note}/10${e.genre === 'd' ? ` <span>${r.j === 'dictee' ? `${e.pts} erreur${s(+e.pts)}` : `${e.f.length} faute${s(e.f.length)} à revoir`}</span>` : ''}</summary>${partie(e, r)}</details>`).join('')}${caches > 0 ? `<p class="note">${caches} essai${s(caches)} plus ancien${s(caches)} sans détail, pour garder un lien court.</p>` : ''}</section>` : ''}
  ${r.parties ? `<section><h2>Ses fautes les plus courantes</h2><p class="note">${r.parties > 1 ? `Sur ses ${r.parties} dernières parties, les deux jeux ensemble.` : 'Sur une seule partie pour le moment.'} «\u00a03 sur 8\u00a0» veut dire : ratée 3 fois sur les 8 fois où elle s’est présentée.</p>${graphique(r)}</section>` : ''}`;
  scene.querySelectorAll('details').forEach((x, k) => { x.open = ouverts[k] ?? false; });
}
async function demarrer() {
  const r = C.lire(location.hash.slice(1));
  if (!r || !r.essais.length) { scene.innerHTML = '<p class="attente">Ce lien est incomplet. Demande un nouvel envoi depuis le jeu.</p>'; return; }
  afficher(r);
  try {
    const l = await (await fetch('phrases.json')).json(), ids = new Set(r.essais.map(e => e.id));
    banque ||= new Map(l.filter(p => ids.has(p.id) && C.phraseValide(p)).map(p => [p.id, C.preparer(p)]));
    afficher(r);
  } catch { /* sans la banque, le récapitulatif reste complet, sans la phrase ni la règle */ }
}
addEventListener('hashchange', () => { banque = null; demarrer(); });
demarrer();
}
