// Recherche dans la page du mode Document : trouve un texte dans chaque paragraphe, titre, cellule ou bloc de code,
// à travers la mise en forme (le « cha**t** » de Markdown se trouve en cherchant « chat »). Sans DOM.
import { Plugin, PluginKey } from 'prosemirror-state';
import { Decoration, DecorationSet } from 'prosemirror-view';

const MOT = String.raw`[\p{L}\p{N}_]`;
export const OCCURRENCES_MAX = 5000; // surlignées ; « tout remplacer » n'a pas de limite

function motif({ recherche, casse = false, motEntier = false }) {
  const source = String(recherche || '').replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
  if (!source) return null;
  return new RegExp(motEntier ? `(?<!${MOT})${source}(?!${MOT})` : source, casse ? 'gu' : 'giu');
}

// Texte d'un bloc où chaque caractère garde sa position : une image, une formule ou un retour à la ligne
// (un seul rang dans le document) devient un caractère qui ne se cherche pas.
function texteDuBloc(bloc) {
  let t = '';
  bloc.forEach((n) => { t += n.isText ? n.text : '\ufffc'.repeat(n.nodeSize); });
  return t;
}

// Plages { from, to } du document ProseMirror où le texte est trouvé, dans l'ordre.
export function chercher(doc, parametres, max = OCCURRENCES_MAX) {
  const re = motif(parametres);
  const plages = [];
  if (!re) return plages;
  doc.descendants((noeud, pos) => {
    if (plages.length >= max) return false;
    if (!noeud.isTextblock) return true;
    for (const m of texteDuBloc(noeud).matchAll(re)) plages.push({ from: pos + 1 + m.index, to: pos + 1 + m.index + m[0].length });
    return false;
  });
  return plages.slice(0, max);
}

// Remplace les plages dans une transaction, de la fin vers le début pour que les positions restantes soient
// justes. Le texte neuf garde la mise en forme de l'ancien.
export function remplacer(tr, plages, texte) {
  for (const { from, to } of [...plages].reverse()) {
    if (texte) tr.replaceWith(from, to, tr.doc.type.schema.text(texte, tr.doc.nodeAt(from).marks));
    else tr.delete(from, to);
  }
  return tr;
}

// Recherche en cours : { parametres, plages, courante } ; les plages suivent les modifications du document.
const cle = new PluginKey('recherche');
const AUCUNE = { parametres: null, plages: [], courante: -1 };
export const rechercheEnCours = (etat) => cle.getState(etat);

export function greffonRecherche() {
  return new Plugin({
    key: cle,
    state: {
      init: () => AUCUNE,
      apply(tr, avant) {
        const demande = tr.getMeta(cle);
        if (demande) return demande;
        if (!tr.docChanged || !avant.parametres) return avant;
        const plages = chercher(tr.doc, avant.parametres);
        return { ...avant, plages, courante: Math.min(avant.courante, plages.length - 1) };
      },
    },
    props: {
      decorations(etat) {
        const { plages, courante } = cle.getState(etat);
        return plages.length ? DecorationSet.create(etat.doc, plages.map((p, i) => Decoration.inline(p.from, p.to, { class: i === courante ? 'trouve courant' : 'trouve' }))) : null;
      },
    },
  });
}

// Lance une recherche : la première occurrence après `depuis` devient la courante.
export function lancerRecherche(etat, parametres, depuis) {
  if (!parametres?.recherche) return etat.tr.setMeta(cle, AUCUNE);
  const plages = chercher(etat.doc, parametres);
  const suivante = plages.findIndex((p) => p.from >= depuis);
  return etat.tr.setMeta(cle, { parametres, plages, courante: plages.length ? Math.max(0, suivante) : -1 });
}

// Passe à l'occurrence suivante (pas = 1) ou précédente (-1), en boucle.
export function avancer(etat, pas) {
  const r = cle.getState(etat);
  const n = r.plages.length;
  return etat.tr.setMeta(cle, { ...r, courante: n ? (r.courante + pas + n) % n : -1 });
}
