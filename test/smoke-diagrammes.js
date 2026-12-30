// Diagrammes en listes (Gantt, classes, états, entités, parcours, camembert, frise, quadrant, carte
// mentale) : le code produit est rendu par le vrai Mermaid, puis l'éditeur est manipulé comme à la souris.
const { creerHarnais } = require('./helpers.js');

const h = creerHarnais();
const { check } = h;
const DIFFICILE = 'Été : "l’an" [2027]; (n° #1) {a} | b';

(async () => {
  await h.demarrer();
  await h.js(String.raw`window.mdr.onglets.ouvrir({ path: '/tmp/d.md', content: 'Texte\n' }); true`);
  const code = () => h.js('document.getElementById("dg-code").textContent');
  const clic = (sel) => h.js(`document.querySelector(${JSON.stringify(sel)}).click(); true`);
  const saisir = (sel, valeur, evenement = 'input') => h.js(`(() => { const c = document.querySelector(${JSON.stringify(sel)}); c.focus(); c.value = ${JSON.stringify(valeur)}; c.dispatchEvent(new Event('${evenement}', { bubbles: true })); return true; })()`);
  const champ = (liste, index, nom) => `#dg-liste-${liste} [data-index="${index}"][data-champ="${nom}"]`;
  const cm = () => h.js('window.mdr.editeur().getValue()');
  const poser = (texte) => h.js(`window.mdr.editeur().setValue(${JSON.stringify(texte)}); true`);
  const ouvrir = async () => { await h.js('window.commands.run("diagramme:nouveau")'); await h.jusqua(() => h.js('!!document.getElementById("dg-code")'), Boolean); };
  // La modale se ferme, puis le document est mis à jour : on attend le texte voulu.
  const valider = async (convient) => { await clic('#dg-valider'); return h.jusqua(cm, convient); };
  const attendreCode = (convient) => h.jusqua(code, convient);

  // ── Le vrai Mermaid accepte et dessine ce que l'éditeur écrit ──
  const rendus = await h.js(String.raw`(async () => {
    const ML = window.mdrMermaidListes; const sortie = [];
    for (const t of ML.TYPES) {
      for (const cas of ['exemple', 'textes difficiles', 'mots réservés']) {
        const m = ML.modeleVide(t.id);
        if (cas !== 'exemple') {
          const texte = cas === 'mots réservés' ? 'Section finale' : ${JSON.stringify(DIFFICILE)};
          for (const c of t.reglages) if (c.genre === 'texte') m[c.cle] = texte;
          for (const l of t.listes) for (const e of m[l.cle]) for (const c of l.champs) if (c.genre === 'texte') e[c.cle] = texte;
        }
        const source = ML.generer(m);
        try {
          const { svg } = await window.mermaid.render('essai-' + t.id + sortie.length, source);
          const zone = document.createElement('div'); zone.innerHTML = svg;
          for (const s of zone.querySelectorAll('style')) s.remove();
          sortie.push({ type: t.id, cas, ok: !/Syntax error/.test(svg), texte: zone.textContent.replace(/\s+/g, ' '), source });
        } catch (e) { sortie.push({ type: t.id, cas, ok: false, texte: String(e.message || e).slice(0, 300), source }); }
      }
    }
    return sortie;
  })()`);
  for (const r of rendus) {
    check(`Mermaid — ${r.type}, ${r.cas} : dessiné sans erreur`, r.ok, r.texte + '\n' + r.source);
    // Mermaid coupe les longs textes en plusieurs lignes : on compare sans les espaces.
    const lu = r.texte.replace(/\s/g, '');
    if (r.cas === 'textes difficiles') check(`Mermaid — ${r.type} : le texte difficile s’affiche tel quel`, lu.includes(DIFFICILE.replace(/\s/g, '')), r.texte.slice(0, 300) + '\n' + r.source);
    if (r.cas === 'mots réservés') check(`Mermaid — ${r.type} : « Section finale » reste un nom`, lu.includes('Sectionfinale'), r.texte.slice(0, 300) + '\n' + r.source);
  }

  // ── Un nouveau planning ──
  await poser('Texte\n');
  await ouvrir();
  check('Éditeur — onze types proposés à la création', await h.js('document.querySelectorAll("#dg-type option").length') === 11);
  await saisir('#dg-type', 'gantt', 'change');
  check('Gantt — trois tâches, réglages et aperçu', await h.js('document.querySelectorAll("#dg-liste-taches .dg-ligne").length === 3 && !!document.querySelector("#dg-reglages")')
    && await h.jusqua(() => h.js('!!document.querySelector("#dg-apercu svg")'), Boolean));
  await saisir('#dg-reglages [data-champ="titre"]', 'Mon projet');
  await saisir(champ('taches', 0, 'nom'), 'Étude : phase 1');
  check('Gantt — le nom changé suit dans « Commence »', /après : Étude : phase 1/.test(await h.js(`document.querySelector('${champ('taches', 1, 'apres')}').textContent`)));
  check('Gantt — la date ne se montre que sans tâche à suivre', await h.js(`getComputedStyle(document.querySelector('${champ('taches', 0, 'debut')}').closest('.dg-champ')).visibility === 'visible' && getComputedStyle(document.querySelector('${champ('taches', 1, 'debut')}').closest('.dg-champ')).visibility === 'hidden'`));
  await saisir(champ('taches', 1, 'apres'), '', 'change');
  await saisir(champ('taches', 1, 'debut'), '2027-03-01');
  await saisir(champ('taches', 1, 'duree'), '4');
  let c = await attendreCode((x) => x.includes('2027-03-01, 4'));
  check('Gantt — titre, nom protégé, date et durée dans le code', /title Mon projet/.test(c) && /Étude #58; phase 1 :done, t1/.test(c) && /Maquette :active, t2, 2027-03-01, 4w/.test(c), c);
  await clic('#dg-ajouter-taches');
  check('Gantt — ajouter une tâche : son nom est prêt à être tapé', await h.js('document.activeElement.dataset.champ === "nom" && document.activeElement.dataset.index === "3"'));
  await clic('#dg-liste-taches .dg-ligne:nth-of-type(1) [data-action="supprimer"]');
  c = await attendreCode((x) => !x.includes('Étude'));
  check('Gantt — supprimer une tâche', !/t1\b/.test(c) && /Tâche 4 :t4, after t3, 3d/.test(c), c);
  let resultat = await valider((x) => x.includes('gantt'));
  check('Gantt — inséré dans le document', /Texte\n\n```mermaid\ngantt\n/.test(resultat), resultat);

  // ── Une carte mentale existante, modifiée au clavier ──
  await poser('# T\n\n```mermaid\nmindmap\n  root((Projet))\n    Idées\n    Suite\n```\n\nFin\n');
  await h.js('window.mdr.editeur().view.dispatch({ selection: { anchor: 20 } }); true');
  await ouvrir();
  check('Carte mentale — ouverte telle quelle depuis le document', await h.js('document.getElementById("dg-valider").textContent') === 'Remplacer' && await h.js(`[...document.querySelectorAll('#dg-liste-idees [data-champ="texte"]')].map((x) => x.value).join()`) === 'Projet,Idées,Suite');
  check('Carte mentale — la racine ne change pas de niveau', await h.js(`[...document.querySelectorAll('#dg-liste-idees .dg-ligne')][0].querySelectorAll('.dg-niveau button:disabled').length`) === 2);
  await h.js(`[...document.querySelectorAll('#dg-liste-idees .dg-ligne')][2].querySelector('.dg-niveau button:last-child').click(); true`);
  await saisir(champ('idees', 2, 'texte'), 'Suite (à voir)');
  resultat = await valider((x) => x.includes('voir'));
  check('Carte mentale — niveau et texte écrits, le reste du document intact', resultat === '# T\n\n```mermaid\nmindmap\n  ((Projet))\n    Idées\n      Suite #40;à voir#41;\n```\n\nFin\n', resultat);

  // ── Ordre, suppression en cascade, refus ──
  await poser('```mermaid\nclassDiagram\n  class A\n  class B\n  A <|-- B : est un\n```\n');
  await h.js('window.mdr.editeur().view.dispatch({ selection: { anchor: 14 } }); true');
  await ouvrir();
  await saisir(champ('classes', 1, 'membres'), '+int age\n+dormir()');
  await clic('#dg-liste-classes .dg-ligne:nth-of-type(2) .dg-actions button:nth-child(1)');
  c = await attendreCode((x) => /class B \{[\s\S]*class A/.test(x));
  check('Classes — membres en lignes et ordre changé', /class B \{\n {4}\+int age\n {4}\+dormir\(\)\n {2}\}\n {2}class A\n/.test(c), c);
  await clic('#dg-liste-classes .dg-ligne:nth-of-type(1) [data-action="supprimer"]');
  c = await attendreCode((x) => !x.includes('class B'));
  check('Classes — supprimer une classe retire ses relations', c === 'classDiagram\n  class A', c);
  await clic('#dg-annuler');
  const avant = '```mermaid\npie\n  %% ne pas perdre\n  "A" : 1\n```\n';
  await poser(avant);
  await h.js('window.mdr.editeur().view.dispatch({ selection: { anchor: 12 } }); true');
  await h.js('window.commands.run("diagramme:nouveau")');
  await h.jusqua(() => h.js('!!document.getElementById("dg-lecture")'), Boolean);
  check('Un diagramme commenté s’ouvre en lecture seule', await h.js('!!document.getElementById("dg-lecture") && !document.getElementById("dg-valider")'));
  await clic('#dg-fermer');
  check('… et reste inchangé', await cm() === avant);

  h.terminer();
})().catch(h.erreurFatale);
