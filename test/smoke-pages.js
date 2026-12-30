// Mode Document : vraies pages à l'écran (mêmes coupures que l'aperçu en feuilles A4), recherche et
// remplacement dans la page, emoji affichés.
const { creerHarnais } = require('./helpers.js');

const h = creerHarnais();
const { check } = h;

const phrase = 'Une phrase assez longue pour occuper plusieurs lignes dans la page, afin que les paragraphes aient une vraie hauteur et que le découpage soit réaliste. ';
const LONG = ['# Rapport', '', ...Array.from({ length: 14 }, (_, i) => [`## Partie ${i + 1}`, '', phrase.repeat(1 + (i % 4)), '', phrase.repeat(2), '']).flat(),
  'Une liste :', '', ...Array.from({ length: 45 }, (_, i) => `- Élément ${i + 1}`), '',
  '| Nom | Valeur |', '|---|---|', ...Array.from({ length: 50 }, (_, i) => `| Ligne ${i + 1} | ${i} |`), '',
  'Avant le saut.', '', '<!-- pagebreak -->', '', '## Après le saut', '', 'Fin du rapport.', ''].join('\n');

(async () => {
  const win = await h.demarrer();
  win.setSize(1280, 900);
  await h.js(`window.mdr.reglages.set('modeDefaut', 'a4'); document.getElementById('mode-affichage').value = 'a4'; window.mdr.onglets.ouvrir({ path: '/tmp/rapport.md', content: ${JSON.stringify(LONG)} }); true`);
  await h.js(`window.commands.run('vue:mode-document')`);
  const paginer = () => h.js('window.mdr.document.paginer(); true');
  const nbPages = () => h.js('document.querySelectorAll(".doc-feuille").length');
  await h.jusqua(nbPages, (n) => n > 5);
  await h.jusqua(() => h.js('document.querySelectorAll("#preview .a4-page").length'), (n) => n > 5);
  await paginer();

  // ── Rien ne tombe entre deux feuilles ──
  const etatPages = () => h.jsonJs(String.raw`(() => {
    const feuilles = [...document.querySelectorAll('.doc-feuille')].map((f) => f.getBoundingClientRect());
    const zoom = document.getElementById('document-page').getBoundingClientRect().width / document.getElementById('document-page').offsetWidth;
    const mm = zoom * 96 / 25.4; const r = window.mdr.reglages;
    const blocs = [...document.querySelectorAll('.pm-doc > *')].filter((e) => !e.matches('.pm-espace, .page-break')).flatMap((e) => (e.matches('ul, ol') ? [...e.querySelectorAll(':scope > li')] : e.matches('table') ? [...e.rows].filter((l) => !l.matches('.pm-espace')) : [e]));
    const debuts = feuilles.map(() => null); let dehors = 0; let hautMal = 0;
    for (const b of blocs) {
      const c = b.getBoundingClientRect(); if (!c.height) continue;
      const k = feuilles.findIndex((f) => c.top >= f.top + r.get('margeA4Haut') * mm - 1.5 && c.bottom <= f.bottom - r.get('margeA4Bas') * mm + 1.5);
      if (k < 0) { dehors += 1; continue; }
      if (debuts[k] === null) { debuts[k] = b.textContent.replace(/\s+/g, '').slice(0, 40); const ecart = (c.top - feuilles[k].top) / zoom - r.get('margeA4Haut') * 96 / 25.4; if (ecart > 60) hautMal += 1; }
    }
    return { n: feuilles.length, dehors, hautMal, debuts, info: document.getElementById('document-pages').textContent, numero: document.querySelector('.doc-numero').textContent };
  })()`);
  let e = await etatPages();
  check('Pages — plusieurs vraies feuilles, comptées et numérotées', e.n > 5 && e.info === `${e.n} pages` && e.numero === `1 / ${e.n}`, JSON.stringify(e));
  check('Pages — aucun bloc, élément de liste ou ligne de tableau entre deux feuilles', e.dehors === 0, JSON.stringify(e));
  check('Pages — chaque page commence en haut de sa feuille', e.hautMal === 0, JSON.stringify(e));
  const apercu = await h.jsonJs(String.raw`[...document.querySelectorAll('#preview .a4-page .a4-contenu')].map((c) => { let p = c.firstElementChild; if (p.matches('.page-break')) p = p.nextElementSibling; if (p.matches('ul, ol')) p = p.children[0]; if (p.matches('table')) p = p.rows[0]; return p.textContent.replace(/\s+/g, '').slice(0, 40); })`);
  check('Pages — mêmes coupures que l’aperçu en feuilles', JSON.stringify(apercu) === JSON.stringify(e.debuts), '\nécran  ' + JSON.stringify(e.debuts) + '\naperçu ' + JSON.stringify(apercu));
  check('Pages — l’en-tête du tableau est répété sur la page suivante', await h.js('document.querySelectorAll(".pm-doc tr.pm-entete-repete").length') >= 1 && await h.js('document.querySelector(".pm-doc tr.pm-entete-repete").textContent') === 'NomValeur');
  check('Pages — le document n’est pas modifié par la mise en pages', await h.js('window.mdr.document.controleur().modifie()') === false && await h.js('window.mdr.editeur().getValue()') === LONG);

  // ── Mêmes hauteurs que l'aperçu, bloc par bloc : sans quoi les coupures s'écarteraient ──
  const VARIE = ['# Titre', '', phrase, '', `> ${phrase}`, '>', '> Suite', '', '> [!NOTE]', `> ${phrase}`, '', '```js', 'const a = 1;', 'const b = 2;', '```', '', '- [ ] tâche', '- [x] faite', '',
    '1. un', '2. deux', '   - imbriqué', '3. trois', '', '- espacé', '', '- aussi', '', String.raw`$$\frac{a}{b}$$`, '', 'Texte $x^2$, `code`, **gras**.', '', '---', '', '| a | b |', '|---|:-:|', '| **x** | `y` |', '', '### Sous-titre', '', phrase, ''].join('\n');
  await h.js(`window.mdr.editeur().setValue(${JSON.stringify(VARIE)}); true`);
  await paginer();
  const hauteursBlocs = () => h.jsonJs(`(() => { const mesurer = (racine, zoom) => [...racine].filter((b) => !b.matches('.pm-espace')).map((b) => [b.tagName, Math.round(b.getBoundingClientRect().height / zoom)]);
    return { ecran: mesurer(document.querySelector('.pm-doc').children, document.getElementById('document-page').currentCSSZoom), apercu: mesurer(document.querySelectorAll('#preview .a4-contenu > *'), document.querySelector('#preview .a4-page')?.currentCSSZoom || 1) }; })()`);
  const pareil = (x) => x.ecran.length === x.apercu.length && x.ecran.every(([nom, haut], i) => nom === x.apercu[i][0] && Math.abs(haut - x.apercu[i][1]) <= 1);
  const comparees = await h.jusqua(hauteursBlocs, pareil);
  check('Pages — chaque bloc a la même hauteur que dans l’aperçu', pareil(comparees), JSON.stringify(comparees));
  await h.js(`window.mdr.editeur().setValue(${JSON.stringify(LONG)}); true`);
  await paginer();

  // ── Ça suit la frappe, l'annulation et le format ──
  const avant = e.n;
  await h.js(`(() => { const v = window.mdr.document.controleur().vue; let tr = v.state.tr; for (let i = 0; i < 40; i += 1) tr = tr.insert(0, v.state.schema.nodes.paragraph.create(null, v.state.schema.text('Ajout ' + i))); v.dispatch(tr); return true; })()`);
  e = await h.jusqua(etatPages, (x) => x.n > avant);
  check('Pages — écrire ajoute des pages, toujours sans débordement', e.n > avant && e.dehors === 0 && e.hautMal === 0, JSON.stringify(e));
  await h.js('window.mdr.document.controleur().annuler(); true');
  e = await h.jusqua(etatPages, (x) => x.n === avant);
  check('Pages — une seule annulation suffit : la mise en pages n’entre pas dans l’historique', e.n === avant && e.dehors === 0 && await h.js('window.mdr.editeur().getValue().includes("Ajout")') === false, JSON.stringify(e));
  await h.js(`window.mdr.reglages.set('pdfFormat', 'A5'); true`);
  e = await h.jusqua(etatPages, (x) => x.n > avant + 3);
  check('Pages — format A5 : davantage de pages, sans débordement', e.n > avant + 3 && e.dehors === 0 && e.hautMal === 0, JSON.stringify(e));
  await h.js(`window.mdr.reglages.set('pdfFormat', 'A4'); true`);
  await h.jusqua(etatPages, (x) => x.n === avant);

  // Un bloc plus haut qu'une page : sa feuille s'allonge, la suite reprend.
  const poser = async (md) => { await h.js(`window.mdr.editeur().setValue(${JSON.stringify(md)}); true`); await paginer(); };
  await poser(`Avant\n\n\`\`\`txt\n${Array.from({ length: 90 }, (_, i) => 'ligne ' + i).join('\n')}\n\`\`\`\n\nAprès\n`);
  e = await etatPages();
  const hauteurs = await h.jsonJs('[...document.querySelectorAll(".doc-feuille")].map((f) => f.offsetHeight)');
  check('Pages — un bloc plus haut qu’une page a une feuille allongée', e.n === 3 && e.dehors === 0 && hauteurs[1] > hauteurs[0] * 1.3 && hauteurs[2] === hauteurs[0], JSON.stringify([e, hauteurs]));
  await poser('');
  check('Pages — document vide : une page', (await etatPages()).info === '1 page');

  // ── Recherche ──
  await poser(`# Le chat\n\nUn **chat**, des chats, un CHAT.\n\n${phrase.repeat(30)}\n\n${phrase.repeat(20)}\n\nDernier chat.\n`);
  const touche = (cible, key, plus = {}) => h.js(`(${cible}).dispatchEvent(new KeyboardEvent('keydown', { key: '${key}', bubbles: true, cancelable: true, ...${JSON.stringify(plus)} })); true`);
  const ecrire = (id, v) => h.js(`(() => { const c = document.getElementById('${id}'); c.value = ${JSON.stringify(v)}; c.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  const compte = () => h.js('document.getElementById("rd-compte").textContent');
  const cocher = (id) => h.js(`document.getElementById('${id}').click(); true`);
  await touche('document.querySelector(".pm-doc")', 'f', { ctrlKey: true });
  check('Recherche — Cmd/Ctrl+F ouvre la barre, prête à écrire', await h.js('!document.getElementById("recherche-document").hidden && document.activeElement.id === "rd-texte"'));
  await ecrire('rd-texte', 'chat');
  check('Recherche — toutes les occurrences sont comptées et surlignées', await compte() === '1 / 5' && await h.js('document.querySelectorAll(".pm-doc .trouve").length') === 5, await compte());
  await touche('document.getElementById("rd-texte")', 'Enter', { shiftKey: true });
  check('Recherche — précédent revient à la dernière, amenée à l’écran', await compte() === '5 / 5' && await h.js('(() => { const a = document.querySelector(".trouve.courant").getBoundingClientRect(); const z = document.getElementById("document-zone").getBoundingClientRect(); return a.top >= z.top && a.bottom <= z.bottom; })()'), await compte());
  check('Recherche — la barre garde le clavier', await h.js('document.activeElement.id') === 'rd-texte');
  await cocher('rd-casse');
  check('Recherche — respecter la casse', (await compte()).endsWith('/ 4'), await compte());
  await cocher('rd-mot');
  check('Recherche — mot entier', (await compte()).endsWith('/ 3'), await compte());
  await cocher('rd-casse'); await cocher('rd-mot');
  await ecrire('rd-par', 'chaton');
  await ecrire('rd-texte', 'chat');
  await h.js('window.mdr.document.controleur().vue.dispatch(window.mdr.document.controleur().vue.state.tr); true');
  const avantTout = await h.js('window.mdr.editeur().getValue()');
  await cocher('rd-tout');
  const apres = await h.jusqua(() => h.js('window.mdr.editeur().getValue()'), (t) => t.includes('Dernier chaton'));
  check('Remplacer tout — la mise en forme reste', apres.startsWith('# Le chaton\n\nUn **chaton**, des chatons, un chaton.') && await compte() === '5 remplacements', apres.slice(0, 80) + ' | ' + await compte());
  await h.js('window.mdr.document.controleur().annuler(); true');
  check('Remplacer tout — une seule étape à annuler', (await h.jusqua(() => h.js('window.mdr.editeur().getValue()'), (t) => t === avantTout)) === avantTout);
  await ecrire('rd-texte', 'dernier');
  await ecrire('rd-par', 'Premier');
  await cocher('rd-remplacer');
  check('Remplacer un — un seul résultat change', (await h.jusqua(() => h.js('window.mdr.editeur().getValue()'), (t) => t.includes('Premier chat.'))).includes('Premier chat.') && await compte() === 'Aucun résultat', await compte());
  await ecrire('rd-texte', 'zzz');
  check('Recherche — aucun résultat : dit et boutons éteints', await compte() === 'Aucun résultat' && await h.js('document.getElementById("rd-tout").disabled'));
  // Un autre document arrive pendant que la barre est ouverte : le compte se refait tout seul.
  await poser('zzz et encore zzz\n');
  check('Recherche — un autre document arrive : le compte se refait', await compte() === '1 / 2' && await h.js('document.querySelectorAll(".pm-doc .trouve").length') === 2, await compte());
  await touche('document.getElementById("rd-texte")', 'Escape');
  check('Recherche — Échap ferme, efface le surlignage et rend le clavier à la page', await h.js('document.getElementById("recherche-document").hidden && !document.querySelector(".pm-doc .trouve") && document.querySelector(".pm-doc").contains(document.activeElement)'));
  await h.js('window.commands.run("vue:mode-code")');
  await touche('document.body', 'f', { ctrlKey: true });
  check('Recherche — en mode code, la barre de la page ne s’ouvre pas', await h.js('document.getElementById("recherche-document").hidden'));
  await h.js('window.commands.run("vue:mode-document")');

  // ── Emoji ──
  await poser('Bravo :tada: à tous\n\n`:tada:` et :inconnu:\n');
  await h.js(`(() => { const c = window.mdr.document.controleur(); const v = c.vue; v.dispatch(v.state.tr.setSelection(v.state.selection.constructor.create(v.state.doc, 1))); return true; })()`);
  check('Emoji — affiché dans la page, sauf dans le code et s’il est inconnu', await h.js('document.querySelector(".pm-doc .emoji-page").textContent === "🎉" && document.querySelectorAll(".pm-doc .emoji-page").length === 1 && getComputedStyle(document.querySelector(".emoji-nom")).display === "none"'));
  await h.js(`(() => { const v = window.mdr.document.controleur().vue; v.dispatch(v.state.tr.setSelection(v.state.selection.constructor.create(v.state.doc, 9))); return true; })()`);
  check('Emoji — son nom revient quand le curseur le touche', await h.js('!document.querySelector(".pm-doc .emoji-page") && document.querySelector(".pm-doc p").textContent.includes(":tada:")'));
  check('Emoji — le fichier garde :tada:', await h.js('window.mdr.editeur().getValue()') === 'Bravo :tada: à tous\n\n`:tada:` et :inconnu:\n');

  h.terminer();
})().catch(h.erreurFatale);
