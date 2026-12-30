// Mode Document : découpage en pages et recherche dans la page. Règles pures, sans DOM ni Electron.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EditorState } from 'prosemirror-state';
import { decouper, disposer } from '../renderer/document/decoupage.js';
import { chercher, remplacer, greffonRecherche, rechercheEnCours, lancerRecherche, avancer } from '../renderer/document/recherche.js';
import { analyserMarkdown, serialiserMarkdown } from '../renderer/document/markdown.js';

// Une colonne de blocs de 100 px, sans marge, sur des pages de 303 px utiles : trois par page (3 px de garde).
const blocs = (...types) => types.map((type, i) => ({ type, haut: i * 100, bas: (i + 1) * 100, premier: true }));
const debuts = (unites, options) => decouper(unites, { utile: 303, ...options }).map((p) => p.debut);

test('trois blocs par page, puis une page de plus', () => {
  assert.deepEqual(debuts(blocs('bloc', 'bloc', 'bloc')), [0]);
  assert.deepEqual(debuts(blocs('bloc', 'bloc', 'bloc', 'bloc', 'bloc', 'bloc', 'bloc')), [0, 3, 6]);
  assert.deepEqual(debuts([]), [0]);
});

test('un titre ne reste pas seul en bas de page, même suivi d’un autre titre', () => {
  assert.deepEqual(debuts(blocs('bloc', 'bloc', 'titre', 'bloc', 'bloc')), [0, 2]);
  assert.deepEqual(debuts(blocs('bloc', 'titre', 'titre', 'bloc')), [0, 1]);
  // Une page ne se vide jamais entièrement : son premier titre y reste.
  assert.deepEqual(debuts(blocs('titre', 'titre', 'titre', 'bloc')), [0, 1]);
});

test('une liste se coupe entre deux éléments ; son titre la suit si rien n’en tient', () => {
  const liste = blocs('bloc', 'bloc', 'bloc', 'element', 'element', 'element').map((u, i) => ({ ...u, premier: i <= 3 }));
  assert.deepEqual(debuts(liste), [0, 3]);
  liste[2].type = 'titre';
  assert.deepEqual(debuts(liste), [0, 2, 5]);
  // La coupure tombe au milieu de la liste : le titre, plus haut, ne bouge pas.
  const longue = blocs('titre', 'element', 'element', 'element', 'element').map((u, i) => ({ ...u, premier: i <= 1 }));
  assert.deepEqual(debuts(longue), [0, 3]);
});

test('saut de page : la suite commence une page ; deux sauts laissent une page vide', () => {
  const saut = (h) => ({ type: 'saut', haut: h, bas: h, premier: true });
  const bloc = (h) => ({ type: 'bloc', haut: h, bas: h + 50, premier: true });
  assert.deepEqual(decouper([bloc(0), saut(50), bloc(50)], { utile: 303 }).map((p) => [p.debut, p.fin]), [[0, 2], [2, 3]]);
  assert.equal(decouper([bloc(0), saut(50), saut(50), bloc(50)], { utile: 303 }).length, 3);
  assert.equal(decouper([saut(0), bloc(0)], { utile: 303 }).length, 1); // en tête du document : pas de page blanche
  assert.equal(decouper([bloc(0), saut(50)], { utile: 303 }).length, 2);
});

test('un bloc plus haut qu’une page occupe une feuille allongée, la suite reprend normalement', () => {
  const unites = [{ type: 'bloc', haut: 0, bas: 100, premier: true }, { type: 'bloc', haut: 100, bas: 900, premier: true }, { type: 'bloc', haut: 900, bas: 1000, premier: true }];
  const pages = decouper(unites, { utile: 303 });
  assert.deepEqual(pages.map((p) => [p.debut, p.longue]), [[0, false], [1, true], [2, false]]);
  assert.equal(pages[1].contenu, 800);
});

test('tableau coupé : la place de l’en-tête répété est comptée', () => {
  const lignes = Array.from({ length: 7 }, (_, i) => ({ type: 'ligne', haut: i * 100, bas: (i + 1) * 100, premier: i === 0, entete: 100 }));
  assert.deepEqual(debuts(lignes), [0, 3, 5]);
  assert.deepEqual(decouper(lignes, { utile: 303 }).map((p) => p.entete), [0, 100, 100]);
});

test('les marges entre blocs comptent, et celle du premier bloc de la page', () => {
  const u = [0, 120, 240, 360].map((h) => ({ type: 'bloc', haut: h, bas: h + 100, premier: true }));
  assert.deepEqual(decouper(u, { utile: 343 }).map((p) => p.debut), [0, 3]);
  assert.deepEqual(decouper(u, { utile: 342 }).map((p) => p.debut), [0, 2]);
  assert.deepEqual(decouper(u.map((x) => ({ ...x, margeHaut: 20 })), { utile: 362 }).map((p) => p.debut), [0, 2]);
  assert.deepEqual(decouper(u.map((x) => ({ ...x, margeHaut: 20 })), { utile: 363 }).map((p) => p.debut), [0, 3]);
});

test('la marge sous un bloc doit tenir aussi, à un pixel près', () => {
  const u = blocs('bloc', 'bloc', 'bloc').map((x) => ({ ...x, marge: 16 }));
  assert.deepEqual(debuts(u, { utile: 315 }), [0]);
  assert.deepEqual(debuts(u, { utile: 314 }), [0, 2]);
});

test('saut de page juste après un bloc trop haut : pas de page blanche', () => {
  const u = [{ type: 'bloc', haut: 0, bas: 900, premier: true }, { type: 'saut', haut: 900, bas: 900, premier: true }, { type: 'bloc', haut: 900, bas: 950, premier: true }];
  assert.deepEqual(decouper(u, { utile: 303 }).map((p) => [p.debut, p.fin, p.longue]), [[0, 2, true], [2, 3, false]]);
});

test('un titre et un bloc qui ne tiennent pas ensemble partagent une feuille allongée', () => {
  const u = [{ type: 'bloc', haut: 0, bas: 100, premier: true }, { type: 'titre', haut: 100, bas: 150, premier: true }, { type: 'bloc', haut: 150, bas: 440, premier: true }, { type: 'bloc', haut: 440, bas: 500, premier: true }];
  assert.deepEqual(decouper(u, { utile: 303 }).map((p) => [p.debut, p.fin, p.longue]), [[0, 1, false], [1, 3, true], [3, 4, false]]);
});

test('disposer : place de chaque feuille et de son contenu', () => {
  const pages = [{ longue: false, contenu: 200 }, { longue: true, contenu: 900 }, { longue: false, contenu: 10 }];
  const d = disposer(pages, { hauteur: 400, margeHaut: 40, margeBas: 50, ecart: 20 });
  assert.deepEqual(d.feuilles, [{ haut: 0, hauteur: 400, contenu: 40 }, { haut: 420, hauteur: 990, contenu: 460 }, { haut: 1430, hauteur: 400, contenu: 1470 }]);
  assert.equal(d.total, 1830);
});

// ── Recherche ──
const doc = (md) => analyserMarkdown(md).doc;
const textes = (d, plages) => plages.map((p) => d.textBetween(p.from, p.to));

test('chercher : casse, mot entier, à travers le gras et les liens', () => {
  const d = doc('# Le chat\n\nUn **cha**t, des chats et un [CHAT](https://a.fr).\n\n- chat\n');
  assert.deepEqual(textes(d, chercher(d, { recherche: 'chat' })), ['chat', 'chat', 'chat', 'CHAT', 'chat']);
  assert.equal(chercher(d, { recherche: 'chat', casse: true }).length, 4);
  assert.equal(chercher(d, { recherche: 'chat', motEntier: true }).length, 4);
  assert.deepEqual(chercher(d, { recherche: '' }), []);
  assert.equal(chercher(doc('a.c abc'), { recherche: 'a.c' }).length, 1); // le point est un point
});

test('chercher : accents, tableau, code ; pas d’un paragraphe à l’autre ni à travers une image', () => {
  assert.equal(chercher(doc('Été à l’école'), { recherche: 'été' }).length, 1);
  assert.equal(chercher(doc('déjeté'), { recherche: 'jet', motEntier: true }).length, 0); // é est une lettre
  assert.equal(chercher(doc('| a | b |\n|---|---|\n| mot | mot |\n\n```js\nmot\n```\n'), { recherche: 'mot' }).length, 3);
  assert.equal(chercher(doc('un\n\ndeux'), { recherche: 'undeux' }).length, 0);
  assert.equal(chercher(doc('av![x](x.png)ant'), { recherche: 'avant' }).length, 0);
});

const etatDe = (md) => EditorState.create({ doc: doc(md), plugins: [greffonRecherche()] });

test('remplacer partout : la mise en forme reste, les longueurs différentes ne décalent rien', () => {
  const etat = etatDe('Un **chat** et un chat, [chat](https://a.fr).');
  const plages = chercher(etat.doc, { recherche: 'chat' });
  assert.equal(serialiserMarkdown(remplacer(etat.tr, plages, 'éléphant').doc), 'Un **éléphant** et un éléphant, [éléphant](https://a.fr).\n');
  assert.equal(serialiserMarkdown(remplacer(etatDe('un chat noir').tr, [{ from: 4, to: 9 }], '').doc), 'un noir\n');
});

test('recherche en cours : départ au curseur, tour complet, suivi des modifications', () => {
  let etat = etatDe('chat un\n\nchat deux\n\nchat trois');
  etat = etat.apply(lancerRecherche(etat, { recherche: 'chat' }, 5));
  assert.equal(rechercheEnCours(etat).courante, 1);
  etat = etat.apply(avancer(etat, 1));
  etat = etat.apply(avancer(etat, 1));
  assert.equal(rechercheEnCours(etat).courante, 0);
  etat = etat.apply(avancer(etat, -1));
  assert.equal(rechercheEnCours(etat).courante, 2);
  etat = etat.apply(etat.tr.delete(1, 5)); // le premier « chat » disparaît
  assert.equal(rechercheEnCours(etat).plages.length, 2);
  assert.equal(rechercheEnCours(etat).courante, 1);
  etat = etat.apply(lancerRecherche(etat, { recherche: '' }, 0));
  assert.deepEqual(rechercheEnCours(etat).plages, []);
});
test('remplacer tout ne s’arrête pas en route sur un très long document', () => {
  const d = doc(`${'mot '.repeat(3000)}\n\n${'mot '.repeat(3000)}`);
  assert.equal(chercher(d, { recherche: 'mot' }).length, 5000);
  assert.equal(chercher(d, { recherche: 'mot' }, Infinity).length, 6000);
});
