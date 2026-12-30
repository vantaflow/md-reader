// Découpage du mode Document en pages : règles pures, sur des hauteurs déjà mesurées (renderer/document/pages.js
// mesure et dessine). Mêmes règles que l'aperçu en feuilles A4 (renderer/renderer.js, `paginer`) : un bloc ne se
// coupe pas, sauf une liste (entre deux éléments) et un tableau (entre deux lignes, en-tête répété) ; un titre ne
// reste pas seul en bas de page.
//
// Unité : { type, haut, bas, margeHaut, marge, premier, entete }
//   type    'bloc', 'titre', 'saut' (saut de page), 'element' (d'une liste) ou 'ligne' (d'un tableau)
//   haut, bas  position dans la page sans aucune coupure, en pixels
//   margeHaut  marge au-dessus du bloc, gardée en haut de page (comme dans l'aperçu)
//   marge      marge sous le bloc : elle doit tenir aussi dans la page
//   premier    vrai si l'unité commence son bloc : le titre qui la précède la suit sur la page suivante
//   entete     hauteur de l'en-tête à répéter si la page commence par cette ligne de tableau

// Les arrondis du zoom peuvent faire dépasser d'un pixel une feuille remplie au ras.
const GARDE_PX = 3;
const TOLERANCE_PX = 1;

// L'unité `i` ne tient pas : elle part sur la page suivante, avec les titres juste au-dessus de son bloc. Le
// premier titre de la page y reste : une page ne se vide jamais.
function remonterTitres(unites, debut, i) {
  let coupe = i;
  while (unites[i].premier && coupe - 1 > debut && unites[coupe - 1].type === 'titre') coupe -= 1;
  return coupe;
}

// Pages : { debut, fin, entete, contenu, longue } ; `fin` est exclue, `contenu` est la hauteur occupée.
export function decouper(unites, { utile }) {
  const pages = [];
  let debut = 0;
  const entete = () => (unites[debut] && !unites[debut].premier && unites[debut].entete) || 0;
  const occupe = (i) => (unites[debut].margeHaut || 0) + entete() + unites[i].bas - unites[debut].haut;
  const tient = (i) => occupe(i) <= utile - GARDE_PX && occupe(i) + (unites[i].marge || 0) <= utile + TOLERANCE_PX;
  const fermer = (fin, longue = false) => {
    pages.push({ debut, fin, entete: entete(), contenu: fin > debut ? occupe(fin - 1) : 0, longue });
    debut = fin;
  };
  let i = 0;
  while (i < unites.length) {
    if (unites[i].type === 'saut') {
      if (i > 0) fermer(i + 1); // en tête du document, un saut ne fait pas de page blanche
      i += 1;
    } else if (tient(i)) {
      i += 1;
    } else if (i === debut) {
      fermer(i + 1, true); // seul et trop haut : une feuille allongée
      i += 1;
    } else {
      i = remonterTitres(unites, debut, i);
      fermer(i);
    }
  }
  // Un document vide a une page ; un saut de page final en ouvre une.
  if (debut < unites.length || !pages.length || unites.at(-1).type === 'saut') fermer(unites.length);
  return pages;
}

// Place des feuilles les unes sous les autres : haut et hauteur de chacune, haut de son contenu.
export function disposer(pages, { hauteur, margeHaut, margeBas, ecart }) {
  let y = 0;
  const feuilles = pages.map((p) => {
    const f = { haut: y, hauteur: p.longue ? Math.max(hauteur, margeHaut + p.contenu + margeBas) : hauteur, contenu: y + margeHaut };
    y += f.hauteur + ecart;
    return f;
  });
  return { feuilles, total: y - ecart };
}
