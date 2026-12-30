// Petit lecteur de XML bien formé (sortie MathML de KaTeX) vers { nom, attrs, enfants, texte } : la forme
// attendue par renderer/lib/omml.js, que le renderer obtient lui-même depuis le DOM.
const ENTITES = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
const decoder = (t) => t.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (tout, e) => {
  if (e[0] !== '#') return ENTITES[e] ?? tout;
  return String.fromCodePoint(e[1].toLowerCase() === 'x' ? Number.parseInt(e.slice(2), 16) : Number(e.slice(1)));
});

function lireXml(source) {
  const racine = { nom: '#racine', attrs: {}, enfants: [] };
  const pile = [racine];
  for (const morceau of source.split(/(?=<)|(?<=>)/).filter(Boolean)) {
    const parent = pile.at(-1);
    if (!morceau.startsWith('<')) { parent.enfants.push({ texte: decoder(morceau) }); continue; }
    const nom = /^<\/?([\w:-]+)/.exec(morceau)?.[1];
    if (morceau.startsWith('</')) {
      if (parent.nom !== nom) throw new Error(`</${nom}> inattendu dans <${parent.nom}>`);
      pile.pop();
      continue;
    }
    const attrs = Object.fromEntries([...morceau.matchAll(/\s([\w:-]+)="([^"]*)"/g)].map((x) => [x[1], decoder(x[2])]));
    const noeud = { nom, attrs, enfants: [] };
    parent.enfants.push(noeud);
    if (!morceau.endsWith('/>')) pile.push(noeud);
  }
  if (pile.length !== 1) throw new Error(`<${pile.at(-1).nom}> non fermé`);
  return racine;
}

function trouver(noeud, nom) {
  if (noeud.nom === nom) return noeud;
  for (const e of noeud.enfants || []) { const t = trouver(e, nom); if (t) return t; }
  return null;
}

module.exports = { lireXml, trouver };
