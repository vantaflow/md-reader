// Diagrammes décrits par des listes (classes, états, Gantt, entités, parcours, camembert, frise,
// quadrant, carte mentale) : génération, relecture, et refus de ce qui n'est pas compris.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const ML = require('../renderer/lib/mermaid-listes.js');

const aller = (code) => ML.analyser(code);
const retour = (code) => { const r = aller(code); assert.ok(r.ok, r.raison); return ML.generer(r.modele); };
const refuse = (code, motif) => { const r = aller(code); assert.equal(r.ok, false, code); assert.match(r.raison, motif); };

test('neuf types, chacun avec un nom, des listes et un exemple qui se relit à l’identique', () => {
  assert.deepEqual(ML.TYPES.map((t) => t.id), ['classes', 'etats', 'gantt', 'entites', 'parcours', 'camembert', 'frise', 'quadrant', 'mindmap']);
  for (const t of ML.TYPES) {
    assert.ok(t.nom && t.listes.length, t.id);
    const modele = ML.modeleVide(t.id);
    const code = ML.generer(modele);
    const lu = aller(code);
    assert.ok(lu.ok, `${t.id} : ${lu.raison}\n${code}`);
    assert.deepEqual(lu.modele, modele, t.id);
    assert.equal(ML.generer(lu.modele), code, t.id);
  }
});

test('deux exemples du même type ne partagent rien', () => {
  const a = ML.modeleVide('camembert');
  a.parts[0].nom = 'changé';
  assert.notEqual(ML.modeleVide('camembert').parts[0].nom, 'changé');
});

test('textes difficiles : accents, guillemets, deux-points, points-virgules, crochets, dièse', () => {
  const T = 'Été : "l’an" [2027]; (n° #1) {a} | b, c';
  for (const t of ML.TYPES) {
    const modele = ML.modeleVide(t.id);
    for (const l of t.listes) for (const e of modele[l.cle]) for (const c of l.champs) if (c.genre === 'texte' && !c.strict) e[c.cle] = T;
    const lu = aller(ML.generer(modele));
    assert.ok(lu.ok, `${t.id} : ${lu.raison}\n${ML.generer(modele)}`);
    assert.deepEqual(lu.modele, modele, `${t.id}\n${ML.generer(modele)}`);
  }
});

test('classes : membres, titres, relations dans les deux sens, cardinalités', () => {
  const code = 'classDiagram\n  direction LR\n  class Animal {\n    +String nom\n    +manger() bool\n  }\n  class Chien["Le chien"]\n  Animal <|-- Chien : est un\n  Chien "1" --> "*" Os';
  const { modele } = aller(code);
  assert.equal(modele.direction, 'LR');
  assert.deepEqual(modele.classes, [{ id: 'Animal', texte: 'Animal', membres: '+String nom\n+manger() bool' }, { id: 'Chien', texte: 'Le chien', membres: '' }, { id: 'Os', texte: 'Os', membres: '' }]);
  assert.deepEqual(modele.relations, [{ de: 'Animal', type: '<|--', vers: 'Chien', texte: 'est un', carteDe: '', carteVers: '' }, { de: 'Chien', type: '-->', vers: 'Os', texte: '', carteDe: '1', carteVers: '*' }]);
  assert.deepEqual(aller(ML.generer(modele)).modele, modele);
  assert.equal(aller('classDiagram\n  Chien : +aboyer()\n  Chien : -age').modele.classes[0].membres, '+aboyer()\n-age');
  refuse('classDiagram\n  namespace Zoo {\n    class A\n  }', /non géré/);
  refuse('classDiagram\n  class Forme\n  <<interface>> Forme', /non géré/);
  refuse('classDiagram\n  note "x"', /non géré/);
});

test('états : début et fin, textes, transitions ; états composés refusés', () => {
  const { modele } = aller('stateDiagram-v2\n  [*] --> Attente\n  state "En cours" as EC\n  Attente --> EC : démarrer\n  EC --> [*]\n  Attente : En attente');
  assert.deepEqual(modele.etats, [{ id: 'Attente', texte: 'En attente' }, { id: 'EC', texte: 'En cours' }]);
  assert.deepEqual(modele.transitions, [{ de: '[*]', vers: 'Attente', texte: '' }, { de: 'Attente', vers: 'EC', texte: 'démarrer' }, { de: 'EC', vers: '[*]', texte: '' }]);
  assert.deepEqual(aller(ML.generer(modele)).modele, modele);
  assert.match(retour('stateDiagram\n  A --> B'), /^stateDiagram\n/);
  refuse('stateDiagram-v2\n  state A {\n    B --> C\n  }', /non géré/);
  refuse('stateDiagram-v2\n  state x <<fork>>', /non géré/);
});

test('Gantt : sections, états, dates, durées, dépendances', () => {
  const code = 'gantt\n  title Projet\n  dateFormat YYYY-MM-DD\n  axisFormat %d/%m\n  section Étude\n  Cadrage :done, a1, 2026-01-05, 5d\n  Maquette :active, a2, after a1, 1w\n  section Suite\n  Livraison :milestone, 2026-02-02, 0d\n  Bilan :crit, 3d';
  const { modele } = aller(code);
  assert.equal(modele.titre, 'Projet');
  assert.equal(modele.axe, '%d/%m');
  assert.deepEqual(modele.taches.map((t) => [t.section, t.nom, t.etat, t.debut, t.apres, t.duree, t.unite]), [
    ['Étude', 'Cadrage', 'done', '2026-01-05', '', 5, 'd'], ['Étude', 'Maquette', 'active', '', 'a1', 1, 'w'],
    ['Suite', 'Livraison', 'milestone', '2026-02-02', '', 0, 'd'], ['Suite', 'Bilan', 'crit', '', modele.taches[2].id, 3, 'd'],
  ]);
  assert.equal(new Set(modele.taches.map((t) => t.id)).size, 4);
  assert.deepEqual(aller(ML.generer(modele)).modele, modele);
  // Une date de fin devient une durée ; ce qui changerait le calcul est refusé.
  assert.equal(aller('gantt\n dateFormat YYYY-MM-DD\n A :2026-01-01, 2026-01-05').modele.taches[0].duree, 4);
  assert.equal(aller('gantt\n dateFormat YYYY-MM-DD\n A :2026-03-28, 2026-03-30').modele.taches[0].duree, 2); // passage à l'heure d'été
  refuse('gantt\n dateFormat DD/MM/YYYY\n A :01/01/2026, 5d', /format de date/);
  refuse('gantt\n dateFormat YYYY-MM-DD\n excludes weekends\n A :2026-01-01, 5d', /non géré/);
  refuse('gantt\n dateFormat YYYY-MM-DD\n A :after b c, 5d', /non géré/);
  refuse('gantt\n dateFormat YYYY-MM-DD\n A :5d', /date de début/);
});

test('entités : cardinalités, attributs, lien pointillé, noms affichés', () => {
  const code = 'erDiagram\n  CLIENT ||--o{ COMMANDE : passe\n  COMMANDE }|..|| ADRESSE : "livrée à"\n  CLIENT {\n    int id PK\n    string nom "nom complet"\n  }\n  p["Personne"]';
  const { modele } = aller(code);
  assert.deepEqual(modele.relations, [
    { de: 'CLIENT', carteDe: '||', trait: '--', carteVers: 'o{', vers: 'COMMANDE', texte: 'passe' },
    { de: 'COMMANDE', carteDe: '}|', trait: '..', carteVers: '||', vers: 'ADRESSE', texte: 'livrée à' }]);
  assert.deepEqual(modele.entites.map((e) => [e.id, e.texte, e.attributs]), [['CLIENT', 'CLIENT', 'int id PK\nstring nom "nom complet"'], ['COMMANDE', 'COMMANDE', ''], ['ADRESSE', 'ADRESSE', ''], ['p', 'Personne', '']]);
  assert.deepEqual(aller(ML.generer(modele)).modele, modele);
  // Une ligne d'attribut incomplète est complétée plutôt que de casser le diagramme.
  modele.entites[0].attributs = 'nom\n  \nint âge du client';
  assert.match(ML.generer(modele), /CLIENT \{\n {4}string nom\n {4}int âge_du_client\n {2}\}/);
});

test('parcours : sections, notes bornées de 1 à 5, plusieurs acteurs', () => {
  const { modele } = aller('journey\n  title Achat\n  section Avant\n    Chercher: 4: Client\n    Comparer: 2: Client, Ami\n  section Après\n    Recevoir: 5');
  assert.deepEqual(modele.etapes, [{ section: 'Avant', nom: 'Chercher', note: 4, acteurs: 'Client' }, { section: 'Avant', nom: 'Comparer', note: 2, acteurs: 'Client, Ami' }, { section: 'Après', nom: 'Recevoir', note: 5, acteurs: '' }]);
  modele.etapes[0].note = 12;
  assert.match(ML.generer(modele), /Chercher: 5: Client/);
});

test('camembert : titre, valeurs affichées, valeurs négatives ramenées à zéro', () => {
  const { modele } = aller('pie showData title Budget\n  "Loyer" : 45.5\n  "Repas" : 30');
  assert.deepEqual(modele, { type: 'camembert', titre: 'Budget', valeurs: 'oui', parts: [{ nom: 'Loyer', valeur: 45.5 }, { nom: 'Repas', valeur: 30 }] });
  assert.deepEqual(aller('pie\n  title Budget\n  "A" : 1').modele.titre, 'Budget');
  modele.parts[1].valeur = -3;
  assert.match(ML.generer(modele), /"Repas" : 0$/);
});

test('frise : périodes, plusieurs évènements, lignes de suite', () => {
  const { modele } = aller('timeline\n  title Histoire\n  section Débuts\n  2002 : LinkedIn\n  2004 : Facebook : Google\n       : Autre');
  assert.deepEqual(modele.periodes, [{ section: 'Débuts', periode: '2002', evenements: 'LinkedIn' }, { section: 'Débuts', periode: '2004', evenements: 'Facebook\nGoogle\nAutre' }]);
  assert.deepEqual(aller(ML.generer(modele)).modele, modele);
});

test('quadrant : axes, noms des quarts, points bornés entre 0 et 1', () => {
  const { modele } = aller('quadrantChart\n  title Priorités\n  x-axis Facile --> Difficile\n  y-axis Faible\n  quadrant-1 Planifier\n  quadrant-3 Laisser\n  Idée A: [0.3, 0.6]\n  "Idée B": [1, 0]');
  assert.deepEqual([modele.gauche, modele.droite, modele.bas, modele.haut, modele.q1, modele.q2, modele.q3, modele.q4], ['Facile', 'Difficile', 'Faible', '', 'Planifier', '', 'Laisser', '']);
  assert.deepEqual(modele.points, [{ nom: 'Idée A', x: 0.3, y: 0.6 }, { nom: 'Idée B', x: 1, y: 0 }]);
  modele.points[0].x = 7;
  assert.match(ML.generer(modele), /\[1, 0\.6\]/);
  refuse('quadrantChart\n  A: [0.3, 0.6] radius: 12', /non géré/);
});

test('carte mentale : niveaux d’après le retrait, formes, une seule racine', () => {
  const { modele } = aller('mindmap\n  root((Projet))\n    Idées\n      Une[Encadrée]\n      (Arrondie)\n    Suite');
  assert.deepEqual(modele.idees, [
    { texte: 'Projet', niveau: 0, forme: 'cercle' }, { texte: 'Idées', niveau: 1, forme: 'simple' }, { texte: 'Encadrée', niveau: 2, forme: 'rectangle' },
    { texte: 'Arrondie', niveau: 2, forme: 'arrondi' }, { texte: 'Suite', niveau: 1, forme: 'simple' }]);
  assert.deepEqual(aller(ML.generer(modele)).modele, modele);
  refuse('mindmap\n  A\n  B', /racine/);
  refuse('mindmap\n  A\n    ::icon(fa fa-book)', /non géré/);
  // Un niveau impossible (racine en retrait, saut de deux) est ramené au plus proche.
  modele.idees[0].niveau = 3; modele.idees[1].niveau = 0; modele.idees[2].niveau = 5;
  assert.deepEqual(aller(ML.generer(modele)).modele.idees.map((i) => i.niveau), [0, 1, 2, 2, 1]);
});

test('supprimer un élément retire ce qui le cite ; identifiants toujours libres', () => {
  const m = ML.modeleVide('classes');
  const premier = m.classes[0].id;
  const ajout = ML.ajouter(m, 'classes');
  assert.ok(ajout.id && m.classes.filter((c) => c.id === ajout.id).length === 1);
  ML.supprimer(m, 'classes', 0);
  assert.ok(!m.relations.some((r) => r.de === premier || r.vers === premier));
  const g = ML.modeleVide('gantt');
  const cible = g.taches.findIndex((t) => g.taches.some((u) => u.apres === t.id));
  const id = g.taches[cible].id;
  ML.supprimer(g, 'taches', cible);
  assert.ok(!g.taches.some((t) => t.apres === id));
  assert.ok(aller(ML.generer(g)).ok);
});

test('déplacer un élément, sans sortir de la liste', () => {
  const m = ML.modeleVide('camembert');
  const noms = m.parts.map((p) => p.nom);
  ML.deplacer(m, 'parts', 0, 1);
  assert.deepEqual(m.parts.slice(0, 2).map((p) => p.nom), [noms[1], noms[0]]);
  ML.deplacer(m, 'parts', 0, -1);
  assert.equal(m.parts[0].nom, noms[1]);
});

test('régler un champ : nombres bornés, choix numériques, dates du planning', () => {
  const p = ML.modeleVide('camembert');
  const champ = (type, liste, cle) => ML.TYPES.find((t) => t.id === type).listes.find((l) => l.cle === liste).champs.find((c) => c.cle === cle);
  ML.regler(p, p.parts[0], champ('camembert', 'parts', 'valeur'), '-4');
  assert.equal(p.parts[0].valeur, 0);
  ML.regler(p, p.parts[0], champ('camembert', 'parts', 'valeur'), '12.5');
  assert.equal(p.parts[0].valeur, 12.5);
  const j = ML.modeleVide('parcours');
  ML.regler(j, j.etapes[0], champ('parcours', 'etapes', 'note'), '5');
  assert.equal(j.etapes[0].note, 5);
  // Planning : une date ou une tâche à suivre, jamais les deux ni aucune.
  const g = ML.modeleVide('gantt');
  ML.regler(g, g.taches[1], champ('gantt', 'taches', 'apres'), '');
  assert.match(g.taches[1].debut, /^\d{4}-\d{2}-\d{2}$/);
  ML.regler(g, g.taches[1], champ('gantt', 'taches', 'apres'), 't1');
  assert.equal(g.taches[1].debut, '');
  // Carte mentale : un niveau impossible est ramené au plus proche.
  const i = ML.modeleVide('mindmap');
  ML.regler(i, i.idees[1], champ('mindmap', 'idees', 'niveau'), 4);
  assert.equal(i.idees[1].niveau, 1);
});

test('références : bornes d’état, noms lisibles, pas de tâches qui se suivent en rond', () => {
  const champ = (type, liste, cle) => ML.TYPES.find((t) => t.id === type).listes.find((l) => l.cle === liste).champs.find((c) => c.cle === cle);
  const e = ML.modeleVide('etats');
  assert.deepEqual(ML.references(e, champ('etats', 'transitions', 'de'), e.transitions[0]), [['[*]', '● Début'], ['E1', 'En attente'], ['E2', 'En cours']]);
  const g = ML.modeleVide('gantt'); // t1 <- t2 <- t3
  const apres = champ('gantt', 'taches', 'apres');
  assert.deepEqual(ML.references(g, apres, g.taches[0]).map((x) => x[0]), ['']);
  assert.deepEqual(ML.references(g, apres, g.taches[1]).map((x) => x[0]), ['', 't1']);
  assert.deepEqual(ML.references(g, apres, g.taches[2]).map((x) => x[0]), ['', 't1', 't2']);
});

test('estVide, et types inconnus ou réglés à la main refusés', () => {
  const m = ML.modeleVide('mindmap');
  assert.equal(ML.estVide(m), false);
  m.idees = [];
  assert.equal(ML.estVide(m), true);
  refuse('gitGraph\n  commit', /type de diagramme non géré : gitGraph/);
  refuse('', /vide/);
  refuse('%%{init: {"theme": "forest"}}%%\npie\n  "A" : 1', /réglages/);
  refuse('---\ntitle: x\n---\npie\n  "A" : 1', /réglages/);
  refuse('pie\n  %% remarque à garder\n  "A" : 1', /commentaire/);
});

// ── Rien ne se perd : un diagramme existant est réécrit fidèlement, ou refusé ──
test('état décrit deux fois : refusé, Mermaid affiche les deux descriptions', () => {
  refuse('stateDiagram-v2\n  state "Moteur" as M\n  M : En marche\n  M : Vitesse 30', /décrit plusieurs fois/);
  refuse('stateDiagram-v2\n  M : En marche\n  M : En marche', /décrit plusieurs fois/);
});

test('titres d’accessibilité, classes de style et remarques « # » : refusés partout', () => {
  for (const t of ML.TYPES) {
    const [entete, ...reste] = ML.generer(ML.modeleVide(t.id)).split('\n');
    for (const ligne of ['  accTitle: Mon schéma', '  accDescr: Une description', '  accDescr {', '  A:::urgent', ...(t.id === 'mindmap' ? [] : ['  # remarque'])]) refuse([entete, ligne, ...reste].join('\n'), /non géré/);
  }
});

test('entités : les nôtres se relisent, les autres sont refusées, un numéro impossible reste du texte', () => {
  for (const entite of ['#lt;', '#amp;', '#nbsp;', '&amp;', '&#60;']) refuse(`stateDiagram-v2\n  A --> B : x ${entite} 3`, /non géré/);
  assert.equal(aller('stateDiagram-v2\n  A --> B : x #60; 3').modele.transitions[0].texte, 'x < 3');
  assert.equal(aller('pie\n  "Ticket #1234567; suite" : 2').modele.parts[0].nom, 'Ticket #1234567; suite');
});

test('carte mentale : retours à la ligne et guillemets gardés', () => {
  const code = 'mindmap\n  Projet\n    Une idée<br/>sur deux lignes\n    "Citation"';
  assert.deepEqual(aller(code).modele.idees.map((i) => i.texte), ['Projet', 'Une idée<br/>sur deux lignes', '"Citation"']);
  assert.match(retour(code), /Une idée<br\/>sur deux lignes\n {4}#quot;Citation#quot;$/);
});

test('Gantt : un identifiant que Mermaid ne sait pas suivre est refusé', () => {
  refuse('gantt\n dateFormat YYYY-MM-DD\n Cadrage :étude, 2026-01-05, 5d\n Maquette :3d', /non géré/);
});

test('valeurs hors limites : refusées à la lecture, jamais rabotées en silence', () => {
  assert.equal(aller('gantt\n dateFormat YYYY-MM-DD\n Règne :r, 1900-01-01, 1950-01-01').modele.taches[0].duree, 18262);
  assert.match(retour('gantt\n dateFormat YYYY-MM-DD\n Règne :r, 1900-01-01, 1950-01-01'), /18262d/);
  refuse('gantt\n dateFormat YYYY-MM-DD\n Ère :r, 1900-01-01, 9999999d', /hors limites/);
  assert.match(retour('pie\n  "Dette" : 3200000000000'), /3200000000000$/);
  refuse('journey\n  Attendre: 0: Client', /hors limites/);
});

test('une section sans élément est refusée, elle disparaîtrait', () => {
  refuse('gantt\n dateFormat YYYY-MM-DD\n section À venir\n section Suite\n A :a, 2026-01-05, 5d', /section vide/);
  refuse('journey\n  section Avant\n    Chercher: 4\n  section Après', /section vide/);
  refuse('timeline\n  section Vide\n  section Pleine\n  2002 : x', /section vide/);
});
