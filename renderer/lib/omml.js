// Formules : MathML produit par KaTeX vers équations Word modifiables (OMML).
// Format UMD, sans DOM : l'entrée et la sortie sont des arbres simples
// { nom, attrs, enfants } (ou { texte }), ce qui le rend testable par `node --test`.
// renderer/docx-src.js lit le MathML dans la page et pose le résultat dans le document.
(function (racine, fabrique) {
  if (typeof module === 'object' && module.exports) module.exports = fabrique();
  else racine.mdrOmml = fabrique();
})(typeof self !== 'undefined' ? self : this, function () {
  const VIDE = '\u200b'; // Word dessine une case en pointillés là où un argument est vide.
  const APPLICATION = '\u2061'; // signe invisible que KaTeX place après « sin », « lim »…
  const ESPACE_FINE = '\u2009';

  // Opérateurs à bornes et à terme (« n-aires » pour Word).
  const NAIRES = new Set('∑∏∐∫∬∭∮∯∰⋀⋁⋂⋃⨀⨁⨂⨄⨆'.split(''));
  // Ce qui clôt le terme d'une somme : une relation, une ponctuation.
  const RELATIONS = new Set('=<>≤≥≠≈≡∼≃≅∝→←↔⇒⇐⇔⟹⟸⟺↦∈∉⊂⊆⊃⊇,;:'.split(''));
  const OUVRANTS = new Set('([{⟨⌊⌈'.split(''));
  const FERMANTS = new Set(')]}⟩⌋⌉'.split(''));

  // Accent de KaTeX -> caractère combinant attendu par Word.
  const ACCENTS = {
    '^': '\u0302', 'ˆ': '\u0302', '~': '\u0303', '˜': '\u0303', 'ˉ': '\u0304', '¯': '\u0304', '˙': '\u0307', '¨': '\u0308',
    'ˇ': '\u030c', '˘': '\u0306', 'ˊ': '\u0301', '´': '\u0301', 'ˋ': '\u0300', '`': '\u0300', '˚': '\u030a', '⃗': '\u20d7',
  };
  const BARRES = new Set(['‾', '¯', '_', '\u0332']);

  // Variante de MathML -> écriture (m:scr) et style (m:sty) de Word.
  const VARIANTES = {
    normal: [null, 'p'], bold: [null, 'b'], italic: [null, 'i'], 'bold-italic': [null, 'bi'],
    'double-struck': ['double-struck', 'p'], script: ['script', 'p'], 'bold-script': ['script', 'b'],
    fraktur: ['fraktur', 'p'], 'bold-fraktur': ['fraktur', 'b'], 'sans-serif': ['sans-serif', 'p'],
    'bold-sans-serif': ['sans-serif', 'b'], 'sans-serif-italic': ['sans-serif', 'i'], monospace: ['monospace', 'p'],
  };
  const COULEURS = {
    red: 'FF0000', blue: '0000FF', green: '008000', black: '000000', white: 'FFFFFF', gray: '808080', grey: '808080',
    orange: 'FFA500', purple: '800080', teal: '008080', brown: 'A52A2A', magenta: 'FF00FF', cyan: '00FFFF', yellow: 'FFFF00',
  };

  // ── Fabrique de nœuds OMML ───────────────────────────────────────────────
  const n = (nom, enfants = [], attrs = {}) => ({ nom, attrs, enfants });
  const val = (nom, v) => n(nom, [], { 'm:val': v });

  function run(texte, { variante = null, texteSimple = false, couleur = null } = {}) {
    const proprietes = [];
    if (texteSimple) proprietes.push(n('m:nor'));
    else if (variante) {
      const [ecriture, style] = variante;
      if (ecriture) proprietes.push(val('m:scr', ecriture));
      proprietes.push(val('m:sty', style));
    }
    const police = [n('w:rFonts', [], { 'w:ascii': 'Cambria Math', 'w:hAnsi': 'Cambria Math' })];
    if (couleur) police.push(n('w:color', [], { 'w:val': couleur }));
    return n('m:r', [
      ...(proprietes.length ? [n('m:rPr', proprietes)] : []),
      n('w:rPr', police),
      n('m:t', [{ texte }], { 'xml:space': 'preserve' }),
    ]);
  }

  // Argument (base, exposant, numérateur…) : jamais vide, voir VIDE.
  const arg = (nom, enfants) => n(nom, enfants.length ? enfants : [run(VIDE)]);

  // ── Lecture du MathML ────────────────────────────────────────────────────
  const elements = (noeud) => (noeud.enfants || []).filter((e) => e.nom && e.nom !== 'annotation');
  const texteDe = (noeud) => (noeud.texte !== undefined ? noeud.texte : (noeud.enfants || []).map(texteDe).join(''));
  // Conteneurs sans effet propre : leur contenu se lit à leur place.
  const TRANSPARENTS = new Set(['mrow', 'semantics', 'mpadded', 'math']);
  const deplier = (noeuds) => noeuds.flatMap((e) => (TRANSPARENTS.has(e.nom) && !estDelimite(e) ? deplier(elements(e)) : [e]));
  // `\bigl(` porte aussi `fence`, avec une taille fixe : c'est un simple signe.
  const estCloture = (e) => e?.nom === 'mo' && e.attrs.fence === 'true' && !e.attrs.minsize;

  // `\left … \right` : KaTeX en fait un mrow qui commence (et finit) par une clôture extensible.
  function estDelimite(e) {
    if (e.nom !== 'mrow') return false;
    const el = elements(e);
    return el.length > 1 && estCloture(el[0]);
  }

  // Signe porté par un nœud, à travers les groupes à un seul élément : ∑ dans <mrow><mo>∑</mo></mrow>.
  function signe(e) {
    const el = e.nom === 'mo' ? null : deplier([e]);
    if (el?.length === 1 && el[0] !== e) return signe(el[0]);
    return e.nom === 'mo' ? texteDe(e).trim() : null;
  }

  const SCRIPTS = new Set(['msub', 'msup', 'msubsup', 'munder', 'mover', 'munderover']);
  const estNaire = (e) => NAIRES.has(signe(SCRIPTS.has(e.nom) ? elements(e)[0] || e : e));
  // « sin⁡ », « lim⁡ » : le nom d'une fonction, dont l'argument suit.
  const finitParApplication = (e) => texteDe(SCRIPTS.has(e.nom) ? elements(e)[0] || e : e).endsWith(APPLICATION);

  // ── Conversion ───────────────────────────────────────────────────────────
  function feuille(e, ctx) {
    const brut = texteDe(e).split(APPLICATION).join('');
    if (!brut) return [];
    const { couleur } = ctx;
    if (e.nom === 'mtext' || e.nom === 'ms') return [run(brut, { texteSimple: true, couleur })];
    const variante = VARIANTES[e.attrs.mathvariant] || (e.nom === 'mi' && [...brut].length > 1 ? VARIANTES.normal : null);
    return [run(brut, { variante, couleur })];
  }

  // Le terme d'une somme : ce qui suit, jusqu'à une relation ou à la parenthèse qui entoure la somme.
  function finDuTerme(noeuds, debut) {
    let profondeur = 0;
    let i = debut;
    for (; i < noeuds.length; i += 1) {
      const s = signe(SCRIPTS.has(noeuds[i].nom) ? elements(noeuds[i])[0] || noeuds[i] : noeuds[i]);
      if (profondeur === 0 && (FERMANTS.has(s) || RELATIONS.has(s))) break;
      if (OUVRANTS.has(s)) profondeur += 1;
      if (FERMANTS.has(s)) profondeur -= 1;
    }
    return i;
  }

  function naire(e, terme, ctx) {
    const el = elements(e);
    const scripts = SCRIPTS.has(e.nom);
    const bornes = { sub: null, sup: null };
    if (/^(msub|munder)$/.test(e.nom)) bornes.sub = el[1];
    else if (/^(msup|mover)$/.test(e.nom)) bornes.sup = el[1];
    else if (scripts) { bornes.sub = el[1]; bornes.sup = el[2]; }
    const proprietes = [val('m:chr', signe(scripts ? el[0] : e)), val('m:limLoc', /^m(under|over|underover)$/.test(e.nom) ? 'undOvr' : 'subSup')];
    if (!bornes.sub) proprietes.push(val('m:subHide', '1'));
    if (!bornes.sup) proprietes.push(val('m:supHide', '1'));
    const borne = (nom, b) => (b ? arg(nom, suite([b], ctx)) : n(nom));
    return n('m:nary', [n('m:naryPr', proprietes), borne('m:sub', bornes.sub), borne('m:sup', bornes.sup), arg('m:e', suite(terme, ctx))]);
  }

  // Une suite de nœuds MathML frères.
  function suite(bruts, ctx) {
    const noeuds = deplier(bruts);
    const sortie = [];
    let i = 0;
    while (i < noeuds.length) {
      const e = noeuds[i];
      if (estNaire(e)) {
        const fin = finDuTerme(noeuds, i + 1);
        sortie.push(naire(e, noeuds.slice(i + 1, fin), ctx));
        i = fin;
      } else {
        sortie.push(...noeud(e, ctx));
        const suivant = noeuds[i + 1];
        if (suivant && finitParApplication(e) && !OUVRANTS.has(signe(suivant)) && !estDelimite(suivant)) sortie.push(run(ESPACE_FINE));
        i += 1;
      }
    }
    return sortie;
  }

  function delimite(e, ctx) {
    const el = elements(e);
    const ferme = estCloture(el.at(-1));
    const interieur = el.slice(1, ferme ? -1 : undefined);
    // `\middle|` : une clôture au milieu sépare les parties.
    const parties = [[]];
    let separateur = null;
    for (const x of interieur) {
      if (estCloture(x)) { separateur = texteDe(x); parties.push([]); } else parties.at(-1).push(x);
    }
    const proprietes = [val('m:begChr', texteDe(el[0]))];
    if (separateur) proprietes.push(val('m:sepChr', separateur));
    proprietes.push(val('m:endChr', ferme ? texteDe(el.at(-1)) : ''));
    return n('m:d', [n('m:dPr', proprietes), ...parties.map((p) => arg('m:e', suite(p, ctx)))]);
  }

  // Accent, barre, accolade ou flèche posés sur (ou sous) une expression ; sinon, null.
  function decoration(e, ctx) {
    const [base, dessus] = elements(e);
    const s = dessus && signe(dessus);
    if (!s) return null;
    const enBas = e.nom === 'munder';
    const contenu = () => arg('m:e', suite([base], ctx));
    if ((e.attrs.accent === 'true' || e.attrs.accentunder === 'true') && BARRES.has(s)) return n('m:bar', [n('m:barPr', [val('m:pos', enBas ? 'bot' : 'top')]), contenu()]);
    const etire = dessus.attrs?.stretchy === 'true';
    if (!enBas && e.attrs.accent === 'true' && ACCENTS[s]) return n('m:acc', [n('m:accPr', [val('m:chr', ACCENTS[s])]), contenu()]);
    if (!enBas && e.attrs.accent === 'true' && s === '→' && !etire) return n('m:acc', [n('m:accPr', [val('m:chr', ACCENTS['⃗'])]), contenu()]);
    if (!etire) return null;
    return n('m:groupChr', [n('m:groupChrPr', [val('m:chr', s), val('m:pos', enBas ? 'bot' : 'top'), val('m:vertJc', enBas ? 'top' : 'bot')]), contenu()]);
  }

  const limite = (nom, base, lim) => n(nom, [n('m:e', base), lim]);

  function tableau(e, ctx) {
    const lignes = elements(e).map((l) => elements(l));
    const alignements = (e.attrs.columnalign || '').split(/\s+/).filter(Boolean);
    // `\tag` : KaTeX centre l'équation entre deux colonnes vides et met le numéro au bout.
    if (e.attrs.width === '100%') return lignes.flatMap((l) => l.flatMap((c, i) => (i === l.length - 1 ? [run('\u2003'), ...suite(elements(c), ctx)] : suite(elements(c), ctx))));
    // `aligned`, `align`, `split` : colonnes « droite gauche » collées ; Word les aligne sur « & ».
    if (alignements.length > 1 && alignements.every((a, i) => a === (i % 2 ? 'left' : 'right')) && (e.attrs.columnspacing || '').startsWith('0em')) {
      return [n('m:eqArr', lignes.map((l) => arg('m:e', l.flatMap((c, i) => [...(i ? [run('&')] : []), ...suite(elements(c), ctx)]))))];
    }
    const nb = Math.max(1, ...lignes.map((l) => l.length));
    const colonnes = Array.from({ length: nb }, (_, i) => n('m:mc', [n('m:mcPr', [val('m:count', '1'), val('m:mcJc', alignements[i] || 'center')])]));
    return [n('m:m', [
      n('m:mPr', [n('m:mcs', colonnes)]),
      ...lignes.map((l) => n('m:mr', Array.from({ length: nb }, (_, i) => arg('m:e', l[i] ? suite(elements(l[i]), ctx) : [])))),
    ])];
  }

  function encadre(e, ctx) {
    const notations = new Set((e.attrs.notation || 'box').split(/\s+/));
    const traits = [];
    if (!notations.has('box')) for (const cote of ['Top', 'Bot', 'Left', 'Right']) traits.push(val(`m:hide${cote}`, '1'));
    if (notations.has('horizontalstrike')) traits.push(val('m:strikeH', '1'));
    if (notations.has('updiagonalstrike')) traits.push(val('m:strikeBLTR', '1'));
    if (notations.has('downdiagonalstrike')) traits.push(val('m:strikeTLBR', '1'));
    return n('m:borderBox', [...(traits.length ? [n('m:borderBoxPr', traits)] : []), arg('m:e', suite(elements(e), ctx))]);
  }

  function espace(e) {
    if (e.attrs.linebreak === 'newline') return [n('m:r', [n('w:br')])];
    const largeur = Number.parseFloat(e.attrs.width) || 0;
    if (largeur <= 0) return [];
    if (largeur >= 1) return [run('\u2003'.repeat(Math.min(4, Math.round(largeur))))];
    if (largeur >= 0.5) return [run('\u2002')];
    return [run(largeur > 0.2 ? '\u2005' : ESPACE_FINE)];
  }

  function couleurDe(c, defaut) {
    const v = String(c || '').trim().toLowerCase();
    const court = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(v);
    if (court) return court.slice(1).map((x) => x + x).join('').toUpperCase();
    return /^#[0-9a-f]{6}$/.test(v) ? v.slice(1).toUpperCase() : COULEURS[v] || defaut;
  }

  function noeud(e, ctx) {
    const el = elements(e);
    const a = (nom, x) => arg(nom, x ? suite([x], ctx) : []);
    if (estDelimite(e)) return [delimite(e, ctx)];
    switch (e.nom) {
      case 'mi': case 'mn': case 'mo': case 'mtext': case 'ms': return feuille(e, ctx);
      case 'mspace': return espace(e);
      case 'mstyle': return suite(el, { ...ctx, couleur: couleurDe(e.attrs.mathcolor, ctx.couleur) });
      case 'mfrac': return [n('m:f', [...(/^0(\D|$)/.test(e.attrs.linethickness || '') ? [n('m:fPr', [val('m:type', 'noBar')])] : []), a('m:num', el[0]), a('m:den', el[1])])];
      case 'msqrt': return [n('m:rad', [n('m:radPr', [val('m:degHide', '1')]), n('m:deg'), arg('m:e', suite(el, ctx))])];
      case 'mroot': return [n('m:rad', [a('m:deg', el[1]), a('m:e', el[0])])];
      case 'msup': return [n('m:sSup', [a('m:e', el[0]), a('m:sup', el[1])])];
      case 'msub': return [n('m:sSub', [a('m:e', el[0]), a('m:sub', el[1])])];
      case 'msubsup': return [n('m:sSubSup', [a('m:e', el[0]), a('m:sub', el[1]), a('m:sup', el[2])])];
      case 'munder': return [decoration(e, ctx) || limite('m:limLow', a('m:e', el[0]).enfants, a('m:lim', el[1]))];
      case 'mover': return [decoration(e, ctx) || limite('m:limUpp', a('m:e', el[0]).enfants, a('m:lim', el[1]))];
      case 'munderover': return [limite('m:limUpp', [limite('m:limLow', a('m:e', el[0]).enfants, a('m:lim', el[1]))], a('m:lim', el[2]))];
      case 'mtable': return tableau(e, ctx);
      case 'menclose': return [encadre(e, ctx)];
      case 'mphantom': return [n('m:phant', [n('m:phantPr', [val('m:show', '0')]), arg('m:e', suite(el, ctx))])];
      default: return suite(el, ctx);
    }
  }

  // `math` : l'élément <math> de KaTeX. Rend l'arbre d'un <m:oMath>.
  function convertir(math) {
    return n('m:oMath', suite(elements(math), { couleur: null }));
  }

  // Une formule seule sur sa ligne : centrée par Word.
  function centrer(oMath) {
    return n('m:oMathPara', [n('m:oMathParaPr', [val('m:jc', 'center')]), oMath]);
  }

  const echapper = (t) => String(t).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  function versXml(x) {
    if (x.texte !== undefined) return echapper(x.texte);
    const attrs = Object.entries(x.attrs).map(([k, v]) => ` ${k}="${echapper(v).replaceAll('"', '&quot;')}"`).join('');
    return x.enfants.length ? `<${x.nom}${attrs}>${x.enfants.map(versXml).join('')}</${x.nom}>` : `<${x.nom}${attrs}/>`;
  }

  return { convertir, centrer, versXml };
});
