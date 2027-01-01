// Diagrammes et formules en images, pour ce qui ne sait lire ni SVG ni CSS : Word, Outlook, Teams.
// Les diagrammes sont rendus ici depuis leur code, toujours en thème clair, sans dépendre de l'aperçu
// (masqué en mode « éditeur seul », sombre selon le thème).
(() => {
  const ECHELLE_DIAGRAMME = 2;
  const ECHELLE_FORMULE = 3;
  const COTE_MAX_PX = 8000; // au-delà, Chromium peut rendre une image vide
  const TAILLE_TEXTE_PX = 14; // celle du texte copié (renderer/lib/html-riche.js)
  const COULEUR_TEXTE = '#222222';
  const LARGEUR_MAX_PX = 900; // affichage dans un message ; l'image reste nette au double

  let compteur = 0;

  // Un SVG (texte) en PNG, sur fond blanc. Passe par une adresse `data:` : avec une adresse `blob:`,
  // Chromium refuse de relire le dessin dès que le SVG contient du HTML (les étiquettes de Mermaid).
  async function enPng(svg, largeur, hauteur, echelleVoulue) {
    const echelle = Math.min(echelleVoulue, COTE_MAX_PX / Math.max(largeur, hauteur, 1));
    const img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    await img.decode();
    const toile = document.createElement('canvas');
    toile.width = Math.max(1, Math.round(largeur * echelle));
    toile.height = Math.max(1, Math.round(hauteur * echelle));
    const dessin = toile.getContext('2d');
    dessin.fillStyle = '#ffffff';
    dessin.fillRect(0, 0, toile.width, toile.height);
    dessin.drawImage(img, 0, 0, toile.width, toile.height);
    return toile.toDataURL('image/png');
  }

  function imageDe({ src, alt, largeur, hauteur, style = '' }) {
    const img = document.createElement('img');
    img.setAttribute('src', src);
    img.setAttribute('alt', alt);
    img.setAttribute('width', String(Math.round(largeur)));
    img.setAttribute('height', String(Math.round(hauteur)));
    if (style) img.setAttribute('style', style);
    return img;
  }

  // ── Diagrammes ────────────────────────────────────────────────────────────
  // Rend le <svg> d'un diagramme à ses dimensions propres, ou null si son code est invalide.
  async function svgDiagramme(code) {
    compteur += 1;
    const id = `mdr-image-${compteur}`;
    try {
      const { svg } = await window.mermaid.render(id, code);
      const el = new DOMParser().parseFromString(svg, 'text/html').querySelector('svg');
      const vue = (el.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number);
      const largeur = Math.ceil(vue[2]) || 600;
      const hauteur = Math.ceil(vue[3]) || 300;
      el.setAttribute('width', String(largeur));
      el.setAttribute('height', String(hauteur));
      el.style.maxWidth = '';
      el.dataset.w = String(largeur);
      el.dataset.h = String(hauteur);
      return el;
    } catch {
      return null; // l'appelant garde le code du diagramme, lisible
    } finally {
      document.getElementById('d' + id)?.remove(); // reste d'un rendu en erreur
    }
  }

  // Remplace chaque bloc Mermaid de `racine` par ce que rend `fabriquer(svg)`.
  async function remplacerDiagrammes(racine, fabriquer) {
    const blocs = [...racine.querySelectorAll('pre code.language-mermaid')];
    if (!blocs.length || !window.mermaid) return;
    await mermaidPending.catch(() => {}); // l'aperçu finit d'abord avec son thème à lui
    const sombre = document.documentElement.dataset.theme === 'dark';
    if (sombre) configurerMermaid(false);
    try {
      for (const code of blocs) {
        const svg = await svgDiagramme(code.textContent);
        const image = svg && await Promise.resolve(fabriquer(svg)).catch(() => null);
        if (image) code.closest('pre').replaceWith(image); // sinon son code reste, et la suite est traitée
      }
    } finally {
      if (sombre) configurerMermaid(true);
    }
  }

  // Pour Word : le SVG lui-même, que renderer/docx-src.js met en image à la largeur de la page.
  const diagrammesEnSvg = (racine) => remplacerDiagrammes(racine, (svg) => svg);

  // Pour un message : une image PNG, sur sa ligne.
  const diagrammesEnPng = (racine) => remplacerDiagrammes(racine, async (svg) => {
    const largeur = Number(svg.dataset.w);
    const hauteur = Number(svg.dataset.h);
    const src = await enPng(new XMLSerializer().serializeToString(svg), largeur, hauteur, ECHELLE_DIAGRAMME);
    const reduction = Math.min(1, LARGEUR_MAX_PX / largeur);
    const p = document.createElement('p');
    p.appendChild(imageDe({ src, alt: 'Diagramme', largeur: largeur * reduction, hauteur: hauteur * reduction }));
    return p;
  });

  // ── Formules ──────────────────────────────────────────────────────────────
  // La feuille de KaTeX, ses polices à part : une image SVG ne charge aucun fichier, elles y sont
  // intégrées, seulement celles dont la formule se sert.
  let feuille = null;
  async function lireFeuille() {
    const css = await loadKatexCss();
    const polices = new Map(); // famille -> règles @font-face
    for (const [regle] of css.matchAll(/@font-face\s*\{[^}]*\}/g)) {
      const famille = /font-family:\s*["']?([^;"'}]+)/.exec(regle)?.[1].trim();
      if (famille) polices.set(famille, [...(polices.get(famille) || []), regle]);
    }
    return { regles: css.replace(/@font-face\s*\{[^}]*\}/g, ''), polices, integrees: new Map() };
  }

  async function integrer(regle) {
    const url = /url\(["']?([^)"']+\.woff2)["']?\)/.exec(regle)?.[1];
    if (!url) return '';
    const octets = await (await fetch(url)).arrayBuffer();
    return regle.replace(/src:[^;}]*/, `src:url(data:font/woff2;base64,${window.mdr.rendu.enBase64(octets)}) format("woff2")`);
  }

  async function cssPour(noeud) {
    if (!feuille) feuille = lireFeuille().catch((e) => { feuille = null; throw e; });
    const { regles, polices, integrees } = await feuille;
    const familles = new Set([noeud, ...noeud.querySelectorAll('*')].map((e) => getComputedStyle(e).fontFamily.split(',')[0].replace(/["']/g, '').trim()));
    const css = await Promise.all([...familles].filter((f) => polices.has(f)).map((famille) => {
      if (!integrees.has(famille)) {
        const lue = Promise.all(polices.get(famille).map(integrer)).then((r) => r.join(''));
        integrees.set(famille, lue.catch((e) => { integrees.delete(famille); throw e; }));
      }
      return integrees.get(famille);
    }));
    return css.join('') + regles;
  }

  // Une formule composée par KaTeX (élément `.katex`) en image, posée sur la ligne du texte.
  async function imageFormule(katex) {
    const hote = document.createElement('div');
    hote.setAttribute('style', `position:absolute;left:0;top:-10000px;font-size:${TAILLE_TEXTE_PX}px;line-height:1.5;color:${COULEUR_TEXTE};`);
    const cadre = document.createElement('div');
    cadre.setAttribute('style', 'display:inline-block;white-space:nowrap;padding:3px 2px;');
    const formule = katex.cloneNode(true);
    formule.querySelector('.katex-mathml')?.remove();
    const numero = formule.querySelector('.tag');
    if (numero) numero.style.marginLeft = '2em';
    const base = document.createElement('span'); // sa base est celle du texte
    base.setAttribute('style', 'display:inline-block;width:0;height:0;');
    cadre.append(formule, base);
    hote.appendChild(cadre);
    document.body.appendChild(hote);
    try {
      await document.fonts.ready;
      const boite = cadre.getBoundingClientRect();
      const largeur = Math.ceil(boite.width);
      const hauteur = Math.ceil(boite.height);
      const sousLaBase = Math.max(0, Math.round(boite.bottom - base.getBoundingClientRect().bottom));
      const css = await cssPour(formule);
      const contenu = cadre.cloneNode(true);
      contenu.setAttribute('style', `${cadre.getAttribute('style')}font-size:${TAILLE_TEXTE_PX}px;line-height:1.5;color:${COULEUR_TEXTE};`);
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${largeur}" height="${hauteur}"><foreignObject x="0" y="0" width="100%" height="100%">`
        + `<style xmlns="http://www.w3.org/1999/xhtml"><![CDATA[${css}]]></style>${new XMLSerializer().serializeToString(contenu)}</foreignObject></svg>`;
      const src = await enPng(svg, largeur, hauteur, ECHELLE_FORMULE);
      const tex = katex.querySelector('annotation[encoding="application/x-tex"]');
      return imageDe({ src, alt: tex ? tex.textContent.trim() : 'Formule', largeur, hauteur, style: `vertical-align:-${sousLaBase}px;` });
    } finally { hote.remove(); }
  }

  async function formulesEnPng(racine) {
    for (const katex of racine.querySelectorAll('.katex')) { // liste figée : la remplacer en route est sans danger
      let image;
      try { image = await imageFormule(katex); } catch { continue; } // la formule reste en HTML
      const bloc = katex.closest('.katex-display');
      if (!bloc) { katex.replaceWith(image); continue; }
      // Seule dans son paragraphe : c'est lui qui la centre, Outlook ignorant `display:block`.
      const p = bloc.parentElement;
      const seule = p?.tagName === 'P' && [...p.childNodes].every((x) => x === bloc || !x.textContent.trim());
      if (seule) { p.setAttribute('align', 'center'); p.style.textAlign = 'center'; bloc.replaceWith(image); continue; }
      const centre = document.createElement('div');
      centre.setAttribute('align', 'center');
      centre.style.textAlign = 'center';
      centre.appendChild(image);
      bloc.replaceWith(centre);
    }
  }

  window.mdr = window.mdr || {};
  window.mdr.renduImages = { diagrammesEnSvg, diagrammesEnPng, formulesEnPng };
})();
