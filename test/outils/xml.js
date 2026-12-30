// Petit lecteur de XML bien formé (sortie MathML de KaTeX) vers { nom, attrs, enfants, texte } : la forme
// attendue par renderer/lib/omml.js, que le renderer obtient lui-même depuis le DOM.
const ENTITES = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
const decoder = (t) => t.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (tout, e) => {
  if (e[0] !== '#') return ENTITES[e] ?? tout;
  return String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1)));
});

function lireXml(source) {
  const racine = { nom: '#racine', attrs: {}, enfants: [] };
  const pile = [racine];
  for (const m of source.matchAll(/<(\/?)([\w:-]+)((?:\s+[\w:-]+="[^"]*")*)\s*(\/?)>|([^<]+)/g)) {
    const parent = pile.at(-1);
    if (m[5] !== undefined) { parent.enfants.push({ texte: decoder(m[5]) }); continue; }
    if (m[1]) {
      if (parent.nom !== m[2]) throw new Error(`</${m[2]}> inattendu dans <${parent.nom}>`);
      pile.pop();
      continue;
    }
    const attrs = Object.fromEntries([...m[3].matchAll(/([\w:-]+)="([^"]*)"/g)].map((a) => [a[1], decoder(a[2])]));
    const noeud = { nom: m[2], attrs, enfants: [] };
    parent.enfants.push(noeud);
    if (!m[4]) pile.push(noeud);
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
