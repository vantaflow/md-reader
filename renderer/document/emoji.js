// Emoji `:nom:` affichés dans la page. Le document garde le texte `:nom:` ; il réapparaît quand le curseur le
// touche, pour pouvoir le corriger.
import { Plugin, PluginKey } from 'prosemirror-state';
import { Decoration, DecorationSet } from 'prosemirror-view';
import emoji from '../lib/emoji.js';

const cle = new PluginKey('emoji');

export function trouverEmoji(doc) {
  const trouves = [];
  doc.descendants((noeud, pos) => {
    if (noeud.type.spec.code) return false;
    if (!noeud.isText || noeud.marks.some((m) => m.type.name === 'code')) return true;
    for (const m of noeud.text.matchAll(/:([a-z0-9_+-]+):/g)) if (emoji.existe(m[1])) trouves.push({ from: pos + m.index, to: pos + m.index + m[0].length, signe: emoji.TABLE[m[1]] });
    return true;
  });
  return trouves;
}

function dessiner(signe, nom) {
  const e = document.createElement('span');
  e.className = 'emoji-page';
  e.textContent = signe;
  e.title = nom;
  return e;
}

export function greffonEmoji() {
  return new Plugin({
    key: cle,
    state: { init: (_, etat) => trouverEmoji(etat.doc), apply: (tr, avant) => (tr.docChanged ? trouverEmoji(tr.doc) : avant) },
    props: {
      decorations(etat) {
        const { from, to } = etat.selection;
        const visibles = cle.getState(etat).filter((x) => to < x.from || from > x.to);
        if (!visibles.length) return null;
        return DecorationSet.create(etat.doc, visibles.flatMap((x) => {
          const nom = etat.doc.textBetween(x.from, x.to);
          return [Decoration.widget(x.from, () => dessiner(x.signe, nom), { key: nom, side: 1 }), Decoration.inline(x.from, x.to, { class: 'emoji-nom' })];
        }));
      },
    },
  });
}
