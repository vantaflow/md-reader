// Vraies pages dans le mode Document : mesure les blocs affichés, demande le découpage à decoupage.js, puis pose
// des espaces entre les blocs (décorations ProseMirror : le document lui-même n'est jamais modifié) et dessine
// les feuilles derrière le texte.
import { Plugin, PluginKey } from 'prosemirror-state';
import { Decoration, DecorationSet } from 'prosemirror-view';
import { decouper, disposer } from './decoupage.js';

const ECART_PX = 24; // entre deux feuilles
const DELAI_MS = 120; // après la dernière frappe
const PASSES_MAX = 3;

const cle = new PluginKey('pages');

export function greffonPages() {
  return new Plugin({
    key: cle,
    state: {
      init: () => DecorationSet.empty,
      apply(tr, decorations) {
        const nouvelles = tr.getMeta(cle);
        return nouvelles ? DecorationSet.create(tr.doc, nouvelles) : decorations.map(tr.mapping, tr.doc);
      },
    },
    props: { decorations: (etat) => cle.getState(etat) },
  });
}

// Marge réelle d'un bloc, du côté « Top » ou « Bottom » : celle de son premier ou dernier enfant la traverse s'il n'a
// ni bordure ni remplissage de ce côté.
function margeReelle(dom, cote) {
  const s = getComputedStyle(dom);
  const marge = parseFloat(s['margin' + cote]) || 0;
  const enfant = cote === 'Top' ? dom.firstElementChild : dom.lastElementChild;
  const traverse = enfant && (s.display === 'block' || s.display === 'list-item') && !parseFloat(s['padding' + cote]) && !parseFloat(s[`border${cote}Width`]) && s.overflowY === 'visible';
  return traverse ? Math.max(marge, margeReelle(enfant, cote)) : marge;
}

// `page` : l'élément .doc-page qui contient l'éditeur `vue`. `dimensions()` : { hauteur, margeHaut, margeBas } en
// pixels. `surPages(n)` est appelé après chaque découpage.
export function creerPaginateur({ vue, page, dimensions, surPages = () => {} }) {
  const fond = document.createElement('div');
  fond.className = 'doc-feuilles';
  page.insertBefore(fond, page.firstChild);
  let minuterie = 0;
  let hauteurPosee = -1;

  // Le zoom exact : le déduire de largeurs arrondies décalerait un peu plus chaque page.
  const echelle = () => page.currentCSSZoom || 1;

  // Unités du document (voir decoupage.js), avec leur position ; les espaces déjà posés sont retirés de la mesure.
  // `pos` est l'endroit où couper : devant le bloc entier pour sa première unité, à l'intérieur pour les suivantes.
  function mesurer() {
    page.classList.add('mesure');
    const origine = page.getBoundingClientRect().top;
    const zoom = echelle();
    const bornes = (pos) => {
      const dom = vue.nodeDOM(pos);
      const r = dom && dom.getBoundingClientRect ? dom.getBoundingClientRect() : null;
      return r && { haut: (r.top - origine) / zoom, bas: (r.bottom - origine) / zoom };
    };
    const unites = [];
    let marges = {};
    const ajouter = (type, pos, b, reste = {}) => { if (b) unites.push({ type, pos, ...b, ...marges, premier: true, ...reste }); };
    vue.state.doc.forEach((noeud, pos) => {
      const nom = noeud.type.name;
      const dom = vue.nodeDOM(pos);
      marges = dom && dom.nodeType === 1 ? { margeHaut: margeReelle(dom, 'Top'), marge: margeReelle(dom, 'Bottom') } : {};
      if (nom === 'bullet_list' || nom === 'ordered_list') {
        noeud.forEach((_, decalage, i) => ajouter('element', i ? pos + 1 + decalage : pos, bornes(pos + 1 + decalage), { premier: i === 0 }));
      } else if (nom === 'table') {
        const premiere = noeud.firstChild;
        let aEntete = noeud.childCount > 1;
        premiere.forEach((c) => { if (c.type.name !== 'table_header') aEntete = false; });
        const b0 = bornes(pos + 1);
        noeud.forEach((_, decalage, i) => {
          const b = bornes(pos + 1 + decalage);
          if (aEntete && i === 0) return; // l'en-tête ne se sépare pas de la première ligne
          const debut = aEntete && i === 1;
          ajouter('ligne', i === 0 || debut ? pos : pos + 1 + decalage, debut && b && b0 ? { haut: b0.haut, bas: b.bas } : b, { premier: i === 0 || debut, entete: aEntete && b0 ? b0.bas - b0.haut : 0 });
        });
      } else if (nom === 'page_break') {
        const b = bornes(pos);
        ajouter('saut', pos, b && { haut: b.haut, bas: b.haut });
      } else ajouter(nom === 'heading' ? 'titre' : 'bloc', pos, bornes(pos));
    });
    page.classList.remove('mesure');
    return unites;
  }

  // Première ligne d'un tableau, recopiée en haut de la page où il se poursuit.
  function copieEntete(pos) {
    const ligne = vue.nodeDOM(vue.state.doc.resolve(pos).start());
    const copie = document.createElement('tr');
    copie.className = 'pm-entete-repete';
    copie.setAttribute('aria-hidden', 'true');
    for (const c of ligne.cells) { const cellule = c.cloneNode(true); cellule.classList.remove('selectedCell'); copie.appendChild(cellule); }
    return copie;
  }

  function creerEspace(dansTableau) {
    const e = document.createElement(dansTableau ? 'tr' : 'div');
    e.className = 'pm-espace';
    e.setAttribute('aria-hidden', 'true');
    if (dansTableau) { const c = document.createElement('td'); c.colSpan = 1000; e.appendChild(c); }
    return e;
  }
  const reglerHauteur = (e, h) => { (e.firstChild || e).style.height = `${h}px`; };
  const hauteurReglee = (e) => parseFloat((e.firstChild || e).style.height) || 0;

  // Pose les espaces aux coupures voulues ; garde ceux qui sont déjà en place. Rend les éléments, dans l'ordre.
  function poser(coupures) {
    const enPlace = cle.getState(vue.state).find().filter((d) => d.spec.espace).sort((a, b) => a.from - b.from);
    const identiques = enPlace.length === coupures.length && coupures.every((c, i) => enPlace[i].from === c.pos && enPlace[i].spec.dansTableau === c.dansTableau && !!enPlace[i].spec.entete === !!c.entete);
    if (identiques) {
      coupures.forEach((c, i) => { if (c.entete) enPlace[i].spec.entete.replaceChildren(...copieEntete(c.pos).childNodes); });
      return enPlace.map((d) => d.spec.espace);
    }
    const decorations = [];
    const espaces = coupures.map((c) => {
      const espace = creerEspace(c.dansTableau);
      const entete = c.entete ? copieEntete(c.pos) : null;
      const commun = { ignoreSelection: true, stopEvent: () => false };
      decorations.push(Decoration.widget(c.pos, espace, { ...commun, side: -2, espace, entete, dansTableau: c.dansTableau }));
      if (entete) decorations.push(Decoration.widget(c.pos, entete, { ...commun, side: -1 }));
      return espace;
    });
    vue.dispatch(vue.state.tr.setMeta(cle, decorations));
    return espaces;
  }

  // Règle chaque espace pour que le bloc qui le suit commence en haut de sa feuille. Un espace agit sur tout
  // ce qui est plus bas : on ne lui demande que ce que les précédents n'ont pas déjà donné.
  function ajuster(coupures, espaces) {
    for (let passe = 0; passe < PASSES_MAX; passe += 1) {
      const origine = page.getBoundingClientRect().top;
      const zoom = echelle();
      const manques = coupures.map((c) => c.cible - (vue.nodeDOM(c.pos).getBoundingClientRect().top - origine) / zoom);
      if (manques.every((m) => Math.abs(m) < 0.5)) return;
      let donne = 0;
      espaces.forEach((e, i) => {
        const avant = hauteurReglee(e);
        const apres = Math.max(0, avant + manques[i] - donne);
        reglerHauteur(e, apres);
        donne += apres - avant;
      });
    }
  }

  function dessiner({ feuilles, total }) {
    while (fond.children.length > feuilles.length) fond.lastChild.remove();
    while (fond.children.length < feuilles.length) {
      const f = document.createElement('div');
      f.className = 'doc-feuille';
      f.appendChild(document.createElement('span')).className = 'doc-numero';
      fond.appendChild(f);
    }
    feuilles.forEach((f, i) => {
      const e = fond.children[i];
      e.style.top = `${f.haut}px`;
      e.style.height = `${f.hauteur}px`;
      e.firstChild.textContent = `${i + 1} / ${feuilles.length}`;
    });
    page.style.height = `${total}px`;
  }

  function paginer() {
    clearTimeout(minuterie);
    minuterie = 0;
    if (!page.offsetWidth || vue.isDestroyed) return; // mode code : rien n'est affiché
    if (vue.composing) { planifier(); return; } // accent ou idéogramme en cours de frappe
    const { hauteur, margeHaut, margeBas } = dimensions();
    const unites = mesurer();
    const pages = decouper(unites, { utile: Math.max(60, hauteur - margeHaut - margeBas) });
    const place = disposer(pages, { hauteur, margeHaut, margeBas, ecart: ECART_PX });
    const coupures = pages.map((p, i) => ({ p, i })).filter(({ p, i }) => i > 0 && p.debut < unites.length)
      .map(({ p, i }) => ({ pos: unites[p.debut].pos, dansTableau: unites[p.debut].type === 'ligne' && !unites[p.debut].premier, entete: p.entete, cible: place.feuilles[i].contenu + (unites[p.debut].margeHaut || 0) + p.entete }));
    ajuster(coupures, poser(coupures));
    dessiner(place);
    hauteurPosee = vue.dom.offsetHeight;
    surPages(pages.length);
  }

  function planifier() {
    clearTimeout(minuterie);
    minuterie = setTimeout(paginer, DELAI_MS);
  }

  // Image chargée, diagramme rendu, police arrivée : la hauteur change sans que le document change.
  const veille = new ResizeObserver(() => { if (Math.abs(vue.dom.offsetHeight - hauteurPosee) >= 1) planifier(); });
  veille.observe(vue.dom);

  return { paginer, planifier, detruire() { clearTimeout(minuterie); veille.disconnect(); fond.remove(); } };
}
