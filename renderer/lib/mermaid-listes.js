// Diagrammes Mermaid « sans code » décrits par des listes : classes, états, Gantt, entités-relations,
// parcours utilisateur, camembert, frise chronologique, quadrant et carte mentale. (Organigramme et
// séquence : renderer/lib/mermaid-visuel.js, qui aiguille vers ce module.)
//
// Chaque type déclare ses réglages et ses listes ; l'interface (features/diagramme.js) les dessine sans
// rien savoir du type. Fonctions pures, sans DOM, format UMD. Un code qui contient autre chose que ce que
// le type sait réécrire est refusé (`{ ok: false, raison }`) : il s'ouvre en lecture seule, jamais réécrit.
(function (racine, fabrique) {
  if (typeof module === 'object' && module.exports) module.exports = fabrique();
  else racine.mdrMermaidListes = fabrique();
})(typeof self !== 'undefined' ? self : this, function () {
  const NON = (raison) => ({ ok: false, raison });
  const nonGere = (ligne) => NON(`élément non géré : « ${ligne.trim()} »`);

  // ───────────────────────── Textes ─────────────────────────
  // Mermaid lit `#58;` comme le caractère 58 : ce qui aurait un sens pour lui est écrit ainsi.
  const LIBRE = /["#;]/g; // texte entre guillemets, ou jusqu'à la fin de la ligne
  const COUPE = /["#;:]/g; // texte arrêté par « : »
  const NU = /["#;:()[\]{}]/g; // texte sans guillemets ni délimiteurs
  // Un nom qui commence par un mot de Mermaid (« Section finale ») serait lu comme une consigne.
  const RESERVES = ['title', 'section', 'gantt', 'click', 'date', 'todaymarker', 'tickinterval', 'weekday', 'weekend', 'excludes', 'includes', 'topaxis', 'inclusive', 'axis', 'acctitle', 'accdescr', 'journey', 'timeline', 'end', 'class', 'state', 'note', 'direction'];
  const estReserve = (t) => { const debut = t.toLowerCase(); return RESERVES.some((mot) => debut.startsWith(mot)); };

  const code = (c) => (c === '"' ? '#quot;' : `#${c.codePointAt(0)};`);
  const uneLigne = (t) => String(t ?? '').split('\n').map((l) => l.trim()).filter(Boolean).join(' ');
  const enc = (t, interdits = LIBRE) => uneLigne(t).replace(interdits, code);
  const encDebut = (t, interdits) => { const s = enc(t, interdits); return estReserve(s) ? code(s[0]) + s.slice(1) : s; };
  // `#58;` -> « : » ; un numéro qui n'est pas un caractère reste tel quel.
  const caractere = (entite, n) => (Number(n) > 0x10ffff || (Number(n) >= 0xd800 && Number(n) <= 0xdfff) ? entite : String.fromCodePoint(Number(n)));
  const dec = (t) => String(t ?? '').replaceAll('#quot;', '"').replace(/#(\d+);/g, caractere).trim();
  const sansGuillemets = (t) => dec(String(t ?? '').trim().replace(/^"([^"]*)"$/, '$1'));
  const ouPoints = (t) => (uneLigne(t) ? t : '…'); // un nom obligatoire laissé vide

  const lignesDe = (t) => String(t ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
  const nombre = (v, min, max, defaut) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(max, Math.max(min, Number(v))) : defaut);

  const ID = String.raw`[\p{L}_][\p{L}\p{N}_]*`;
  const DIRECTIONS = [['', 'Automatique'], ['TB', 'Haut → bas'], ['LR', 'Gauche → droite'], ['BT', 'Bas → haut'], ['RL', 'Droite → gauche']];
  const RE_DIRECTION = /^direction\s+(TB|LR|BT|RL)$/;
  const TITRE = { cle: 'titre', libelle: 'Titre', genre: 'texte' };
  const SECTION = { cle: 'section', libelle: 'Section', genre: 'texte', aide: 'vide : celle du dessus' };

  // Morceaux de code communs à plusieurs types ; vides quand il n'y a rien à écrire.
  const ligneTitre = (m) => (uneLigne(m.titre) ? ['  title ' + enc(m.titre)] : []);
  const ligneSens = (m) => (m.direction ? ['  direction ' + m.direction] : []);
  const nomAffiche = (e) => (uneLigne(e.texte) && e.texte !== e.id ? '["' + enc(e.texte) + '"]' : '');
  const suiteTexte = (t) => (uneLigne(t) ? ' : ' + enc(t, COUPE) : '');
  const RE_SECTION = /^section\s+(\S.*)$/;
  const motifTitre = (m) => [/^title\s+(\S.*)$/, (x) => { m.titre = dec(x[1]); }];

  // Éléments nommés cités par d'autres (classes, états, entités) : créés à la première mention.
  function registre(vide) {
    const elements = new Map();
    return {
      liste: () => [...elements.values()],
      noter(id, champs = {}) {
        if (!elements.has(id)) elements.set(id, { id, texte: id, ...vide });
        return Object.assign(elements.get(id), champs);
      },
    };
  }

  // Lignes de section suivies de leurs éléments ; `ecrire` rend la ligne d'un élément.
  function parSection(elements, ecrire) {
    const sortie = [];
    let courante = '';
    for (const e of elements) {
      const section = uneLigne(e.section);
      if (section && section !== courante) { sortie.push(`  section ${enc(section, COUPE)}`); courante = section; }
      sortie.push(ecrire(e));
    }
    return sortie;
  }

  // Section en cours pendant la lecture. Une section sans élément serait perdue à la réécriture : refusée.
  function suiviSections(elements) {
    let debut = -1;
    const vide = () => (debut === elements.length ? NON('section vide, qui serait perdue') : null);
    const suivi = { nom: '', fin: vide };
    suivi.motif = [RE_SECTION, (x) => {
      const refus = vide();
      suivi.nom = dec(x[1]);
      debut = elements.length;
      return refus;
    }];
    return suivi;
  }

  // Lit chaque ligne utile avec le premier motif qui convient ; s'arrête à la première incomprise.
  function lire(lignes, motifs) {
    for (const brute of lignes) {
      const ligne = brute.trim();
      if (!ligne) continue;
      const motif = motifs.find(([re]) => re.test(ligne));
      if (!motif) return nonGere(ligne);
      const refus = motif[1](motif[0].exec(ligne), ligne);
      if (refus) return refus;
    }
    return null;
  }

  // ───────────────────────── Classes ─────────────────────────
  const RELATIONS = [
    ['<|--', 'a pour cas particulier'], ['--|>', 'est un cas de (héritage)'], ['*--', 'est composée de'], ['--*', 'compose'], ['o--', 'regroupe'], ['--o', 'fait partie de'],
    ['-->', 'est associée à'], ['<--', 'est associée depuis'], ['..>', 'dépend de'], ['<..', 'est utilisée par'], ['..|>', 'réalise'], ['<|..', 'est réalisée par'], ['--', 'liée à'], ['..', 'liée à (pointillé)'],
  ];
  const RE_RELATION = new RegExp(String.raw`^(${ID})\s*(?:"([^"]*)"\s*)?(<\|--|--\|>|\*--|--\*|o--|--o(?=\s)|-->|<--|\.\.\|>|<\|\.\.|\.\.>|<\.\.|--|\.\.)\s*(?:"([^"]*)"\s*)?(${ID})(?:\s*:\s*(.+))?$`, 'u');

  const classes = {
    id: 'classes', nom: 'Classes', entete: /^classDiagram(?:-v2)?$/,
    reglages: [{ cle: 'direction', libelle: 'Sens', genre: 'choix', choix: DIRECTIONS }],
    listes: [
      { cle: 'classes', titre: 'Classes', ajouter: 'Classe', prefixe: 'C', nouveau: (m) => ({ texte: `Classe ${m.classes.length + 1}`, membres: '' }), champs: [
        { cle: 'texte', libelle: 'Nom de la classe', genre: 'texte' }, { cle: 'membres', libelle: 'Membres, un par ligne : +String nom, +payer()', genre: 'lignes' }] },
      { cle: 'relations', titre: 'Relations', ajouter: 'Relation', nouveau: (m) => (m.classes.length ? { de: m.classes[0].id, type: '-->', vers: (m.classes[1] || m.classes[0]).id, texte: '', carteDe: '', carteVers: '' } : null), champs: [
        { cle: 'de', libelle: 'Départ', genre: 'ref', vers: 'classes' }, { cle: 'type', libelle: 'Relation', genre: 'choix', choix: RELATIONS }, { cle: 'vers', libelle: 'Arrivée', genre: 'ref', vers: 'classes' },
        { cle: 'texte', libelle: 'Texte', genre: 'texte' }, { cle: 'carteDe', libelle: 'Nb départ', genre: 'texte', court: true }, { cle: 'carteVers', libelle: 'Nb arrivée', genre: 'texte', court: true }] },
    ],
    exemple: () => ({ mot: 'classDiagram', direction: '', classes: [{ id: 'C1', texte: 'Client', membres: '+String nom\n+commander()' }, { id: 'C2', texte: 'Commande', membres: '+Date date\n+total() float' }],
      relations: [{ de: 'C1', type: '-->', vers: 'C2', texte: 'passe', carteDe: '1', carteVers: '*' }] }),
    generer(m) {
      const s = [m.mot, ...ligneSens(m)];
      for (const c of m.classes) {
        const membres = lignesDe(c.membres).map((l) => `    ${l.replace(/[{}]/g, code)}`);
        const tete = `  class ${c.id}${nomAffiche(c)}`;
        s.push(...(membres.length ? [`${tete} {`, ...membres, '  }'] : [tete]));
      }
      for (const r of m.relations) {
        const carte = (v) => (uneLigne(v) ? ` "${enc(v)}"` : '');
        s.push(`  ${r.de}${carte(r.carteDe)} ${r.type}${carte(r.carteVers)} ${r.vers}${suiteTexte(r.texte)}`);
      }
      return s;
    },
    analyser(lignes, mot) {
      const c = registre({ membres: '' });
      const m = { mot, direction: '', classes: null, relations: [] };
      let ouverte = null;
      const membre = (classe, texte) => { classe.membres = [...lignesDe(classe.membres), dec(texte)].join('\n'); };
      for (const brute of lignes) {
        const ligne = brute.trim();
        if (!ligne) continue;
        if (ouverte) {
          if (ligne === '}') ouverte = null;
          else if (ligne.startsWith('<<') || /[{}]/.test(ligne)) return nonGere(ligne);
          else membre(ouverte, ligne);
          continue;
        }
        const refus = lire([ligne], [
          [RE_DIRECTION, (x) => { m.direction = x[1]; }],
          [new RegExp(String.raw`^class\s+(${ID})(?:\s*\["([^"]*)"\])?\s*(\{\s*\}?)?$`, 'u'), (x) => {
            const classe = c.noter(x[1], x[2] !== undefined ? { texte: dec(x[2]) } : {});
            if (x[3] && !x[3].includes('}')) ouverte = classe;
          }],
          [RE_RELATION, (x) => { c.noter(x[1]); c.noter(x[5]); m.relations.push({ de: x[1], type: x[3], vers: x[5], texte: dec(x[6]), carteDe: dec(x[2]), carteVers: dec(x[4]) }); }],
          [new RegExp(String.raw`^(${ID})\s*:\s*([^<{}].*)$`, 'u'), (x) => { membre(c.noter(x[1]), x[2]); }],
        ]);
        if (refus) return refus;
      }
      if (ouverte) return NON('accolade non fermée');
      m.classes = c.liste();
      return { ok: true, modele: m };
    },
  };

  // ───────────────────────── États ─────────────────────────
  const BORNE = '[*]';
  const etats = {
    id: 'etats', nom: 'États et transitions', entete: /^stateDiagram(?:-v2)?$/,
    reglages: [{ cle: 'direction', libelle: 'Sens', genre: 'choix', choix: DIRECTIONS }],
    listes: [
      { cle: 'etats', titre: 'États', ajouter: 'État', prefixe: 'E', nouveau: (m) => ({ texte: `État ${m.etats.length + 1}` }), champs: [{ cle: 'texte', libelle: 'Nom de l’état', genre: 'texte' }] },
      { cle: 'transitions', titre: 'Transitions', ajouter: 'Transition', nouveau: (m) => (m.etats.length ? { de: m.etats.at(-1).id, vers: BORNE, texte: '' } : null), champs: [
        { cle: 'de', libelle: 'Départ', genre: 'ref', vers: 'etats', extra: [[BORNE, '● Début']] }, { cle: 'vers', libelle: 'Arrivée', genre: 'ref', vers: 'etats', extra: [[BORNE, '◉ Fin']] }, { cle: 'texte', libelle: 'Texte', genre: 'texte' }] },
    ],
    exemple: () => ({ mot: 'stateDiagram-v2', direction: '', etats: [{ id: 'E1', texte: 'En attente' }, { id: 'E2', texte: 'En cours' }],
      transitions: [{ de: BORNE, vers: 'E1', texte: '' }, { de: 'E1', vers: 'E2', texte: 'démarrer' }, { de: 'E2', vers: BORNE, texte: 'terminer' }] }),
    generer: (m) => [m.mot, ...ligneSens(m),
      ...m.etats.map((e) => (uneLigne(e.texte) && e.texte !== e.id ? `  state "${enc(e.texte)}" as ${e.id}` : `  ${e.id}`)),
      ...m.transitions.map((t) => `  ${t.de} --> ${t.vers}${suiteTexte(t.texte)}`)],
    analyser(lignes, mot) {
      const e = registre({});
      const m = { mot, direction: '', etats: null, transitions: [] };
      const decrits = new Set();
      // Mermaid affiche toutes les descriptions d'un état ; ici, il n'a qu'un nom.
      const decrire = (id, texte) => {
        if (decrits.has(id)) return NON(`état décrit plusieurs fois : ${id}`);
        decrits.add(id);
        e.noter(id, { texte: dec(texte) });
        return null;
      };
      const refus = lire(lignes, [
        [RE_DIRECTION, (x) => { m.direction = x[1]; }],
        [new RegExp(String.raw`^state\s+"([^"]*)"\s+as\s+(${ID})$`, 'u'), (x) => decrire(x[2], x[1])],
        [new RegExp(String.raw`^(\[\*\]|${ID})\s*-->\s*(\[\*\]|${ID})(?:\s*:\s*(.+))?$`, 'u'), (x) => {
          for (const id of [x[1], x[2]]) if (id !== BORNE) e.noter(id);
          m.transitions.push({ de: x[1], vers: x[2], texte: dec(x[3]) });
        }],
        [new RegExp(String.raw`^(?!note\b|state\b|end\b)(${ID})(?:\s*:\s*(.+))?$`, 'u'), (x) => {
          if (x[2]) return decrire(x[1], x[2]);
          e.noter(x[1]);
          return null;
        }],
      ]);
      m.etats = e.liste();
      return refus || { ok: true, modele: m };
    },
  };

  // ───────────────────────── Gantt ─────────────────────────
  const ETATS_TACHE = [['', 'À faire'], ['active', 'En cours'], ['done', 'Terminée'], ['crit', 'Critique'], ['crit,active', 'Critique, en cours'], ['crit,done', 'Critique, terminée'], ['milestone', 'Jalon']];
  const UNITES = [['h', 'heures'], ['d', 'jours'], ['w', 'semaines'], ['M', 'mois']];
  const RE_DATE = /^\d{4}-\d{2}-\d{2}$/;
  const RE_DUREE = /^(\d+(?:\.\d+)?)([hdwM])$/;
  const RE_ID_TACHE = /^\w+$/; // Mermaid ne sait pas suivre (`after`) un identifiant accentué
  const DUREE_MAX = 99999;
  const JOUR_MS = 86400000;
  const enJours = (d) => Date.UTC(...d.split('-').map((x, i) => Number(x) - (i === 1 ? 1 : 0))) / JOUR_MS;
  function aujourdhui() {
    const d = new Date();
    return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
  }

  // « crit, a1, after b1, 5d » -> champs d'une tâche, ou un refus.
  function lireTache(texte, precedente) {
    const jetons = texte.split(',').map((x) => x.trim());
    const marques = [];
    while (['crit', 'milestone', 'active', 'done'].includes(jetons[0])) marques.push(jetons.shift());
    const etat = ['crit', 'milestone', 'active', 'done'].filter((x) => marques.includes(x)).join(',');
    if (!ETATS_TACHE.some(([v]) => v === etat) || jetons.length < 1 || jetons.length > 3) return null;
    const fin = jetons.pop();
    const depart = jetons.pop();
    const id = jetons.pop() || '';
    const t = { id, etat, debut: '', apres: '', duree: 0, unite: 'd' };
    if (id && !RE_ID_TACHE.test(id)) return null;
    if (depart === undefined) {
      if (!precedente) return NON('la première tâche n’a pas de date de début');
      t.apres = precedente;
    } else if (RE_DATE.test(depart)) t.debut = depart;
    else {
      const apres = /^after\s+(\w+)$/.exec(depart);
      if (!apres) return null;
      t.apres = apres[1];
    }
    const duree = RE_DUREE.exec(fin);
    if (duree) { t.duree = Number(duree[1]); t.unite = duree[2]; return t; }
    if (!RE_DATE.test(fin) || !t.debut) return null;
    t.duree = enJours(fin) - enJours(t.debut);
    return t.duree >= 0 ? t : null;
  }

  function idTacheLibre(taches) {
    let i = taches.length + 1;
    while (taches.some((t) => t.id === `t${i}`)) i += 1;
    return `t${i}`;
  }

  // Départ d'une tâche : après une autre, ou à une date.
  function depart(t) {
    if (t.apres) return `after ${t.apres}`;
    return RE_DATE.test(t.debut) ? t.debut : aujourdhui();
  }

  function ligneTache(t) {
    const champs = [t.etat, t.id, depart(t), nombre(t.duree, 0, DUREE_MAX, 1) + t.unite].filter(Boolean);
    return `  ${encDebut(ouPoints(t.nom), COUPE)} :${champs.join(', ')}`;
  }

  const gantt = {
    id: 'gantt', nom: 'Gantt (planning)', entete: /^gantt$/,
    reglages: [TITRE, { cle: 'axe', libelle: 'Dates affichées', genre: 'choix', choix: [['', 'Année-mois-jour'], ['%d/%m', 'Jour/mois'], ['%d %b', 'Jour et mois abrégé'], ['%m/%Y', 'Mois/année'], ['S%V', 'Numéro de semaine']] }],
    listes: [{ cle: 'taches', titre: 'Tâches', ajouter: 'Tâche', prefixe: 't',
      nouveau: (m) => ({ section: m.taches.at(-1)?.section || '', nom: `Tâche ${m.taches.length + 1}`, etat: '', debut: m.taches.length ? '' : aujourdhui(), apres: m.taches.at(-1)?.id || '', duree: 3, unite: 'd' }),
      champs: [SECTION, { cle: 'nom', libelle: 'Tâche', genre: 'texte' }, { cle: 'etat', libelle: 'État', genre: 'choix', choix: ETATS_TACHE },
        { cle: 'apres', libelle: 'Commence', genre: 'ref', vers: 'taches', facultatif: true, extra: [['', 'à la date :']], avant: 'après : ' }, { cle: 'debut', libelle: 'Date de début', genre: 'date', si: (t) => !t.apres },
        { cle: 'duree', libelle: 'Durée', genre: 'nombre', min: 0, max: DUREE_MAX, pas: 1 }, { cle: 'unite', libelle: 'Unité', genre: 'choix', choix: UNITES }] }],
    exemple: () => ({ titre: 'Planning', axe: '%d/%m', taches: [
      { id: 't1', section: 'Préparation', nom: 'Cadrage', etat: 'done', debut: aujourdhui(), apres: '', duree: 5, unite: 'd' },
      { id: 't2', section: 'Préparation', nom: 'Maquette', etat: 'active', debut: '', apres: 't1', duree: 1, unite: 'w' },
      { id: 't3', section: 'Réalisation', nom: 'Développement', etat: '', debut: '', apres: 't2', duree: 2, unite: 'w' }] }),
    generer: (m) => ['gantt', ...ligneTitre(m), '  dateFormat YYYY-MM-DD', ...(m.axe ? [`  axisFormat ${m.axe}`] : []),
      ...parSection(m.taches, ligneTache)],
    analyser(lignes) {
      const m = { titre: '', axe: '', taches: [] };
      const sections = suiviSections(m.taches);
      let format = '';
      const refus = lire(lignes, [
        motifTitre(m),
        [/^dateFormat\s+(\S.*)$/, (x) => { format = x[1].trim(); }],
        [/^axisFormat\s+(\S.*)$/, (x) => { m.axe = x[1].trim(); }],
        sections.motif,
        [/^(?!(?:excludes|includes|todayMarker|tickInterval|weekday|weekend|click|inclusiveEndDates|topAxis|displayMode)\b)([^:]+):(.+)$/i, (x, ligne) => {
          if (format !== 'YYYY-MM-DD') return NON('format de date non géré : ' + (format || 'absent'));
          const t = lireTache(x[2], m.taches.at(-1)?.id);
          if (!t) return nonGere(ligne);
          if (t.ok === false) return t;
          m.taches.push({ id: t.id || idTacheLibre(m.taches), section: sections.nom, nom: dec(x[1]), etat: t.etat, debut: t.debut, apres: t.apres, duree: t.duree, unite: t.unite });
          return null;
        }],
      ]);
      if (refus || sections.fin()) return refus || sections.fin();
      // Un identifiant attribué ici peut être celui, écrit plus bas, d'une autre tâche.
      if (new Set(m.taches.map((t) => t.id)).size !== m.taches.length) return NON('identifiants de tâches en double');
      if (m.taches.some((t) => t.apres && !m.taches.some((u) => u.id === t.apres))) return NON('une tâche en suit une autre qui n’existe pas');
      return { ok: true, modele: m };
    },
    // Une tâche part d'une date ou d'une autre tâche. Celle qui suivait une tâche retirée en reprend le départ.
    normaliser(m, retiree) {
      for (const t of m.taches) {
        if (t.apres) t.debut = '';
        else if (!RE_DATE.test(t.debut)) { t.apres = retiree?.apres || ''; t.debut = retiree?.debut || (t.apres ? '' : aujourdhui()); }
      }
    },
  };

  // ───────────────────────── Entités et relations ─────────────────────────
  const CARTES_DE = [['||', 'exactement un'], ['|o', 'zéro ou un'], ['}|', 'un ou plusieurs'], ['}o', 'zéro ou plusieurs']];
  const CARTES_VERS = [['||', 'exactement un'], ['o|', 'zéro ou un'], ['|{', 'un ou plusieurs'], ['o{', 'zéro ou plusieurs']];
  const ID_ENTITE = String.raw`[\p{L}_][\p{L}\p{N}_]*(?:-(?!-)[\p{L}\p{N}_]+)*`;
  const RE_TYPE_ET_NOM = /^[\p{L}_][\p{L}\p{N}_()[\]-]*\s+\*?[\p{L}_][\p{L}\p{N}_()[\]-]*/u;
  const CLES = new Set(['PK', 'FK', 'UK']);
  // « type nom », puis au besoin des clés (PK, FK, UK) et un commentaire entre guillemets.
  function estAttribut(ligne) {
    const tete = RE_TYPE_ET_NOM.exec(ligne);
    if (!tete) return false;
    const reste = ligne.slice(tete[0].length);
    const guillemet = reste.indexOf('"');
    if (guillemet >= 0 && (!/\s/.test(reste.charAt(guillemet - 1)) || reste.indexOf('"', guillemet + 1) !== reste.length - 1)) return false;
    const cles = (guillemet >= 0 ? reste.slice(0, guillemet) : reste).trim().replace(/^,/, '');
    return !cles || cles.split(',').every((c) => c.trim().split(/\s+/).every((cle) => CLES.has(cle)));
  }
  // « nom » seul -> « string nom » ; « int âge du client » -> « int âge_du_client ».
  function attribut(ligne) {
    if (estAttribut(ligne)) return ligne;
    const mots = ligne.replace(/["{}]/g, '').split(/\s+/).map((x) => x.replace(/[^\p{L}\p{N}_()[\]-]/gu, '_')).filter(Boolean);
    if (!mots.length) return null;
    const propres = mots.map((x) => (/^[\p{L}_]/u.test(x) ? x : `_${x}`));
    return propres.length === 1 ? `string ${propres[0]}` : `${propres[0]} ${propres.slice(1).join('_')}`;
  }

  const entites = {
    id: 'entites', nom: 'Entités et relations (base de données)', entete: /^erDiagram$/,
    reglages: [{ cle: 'direction', libelle: 'Sens', genre: 'choix', choix: DIRECTIONS }],
    listes: [
      { cle: 'entites', titre: 'Entités', ajouter: 'Entité', prefixe: 'T', nouveau: (m) => ({ texte: `Entité ${m.entites.length + 1}`, attributs: '' }), champs: [
        { cle: 'texte', libelle: 'Nom de l’entité', genre: 'texte' }, { cle: 'attributs', libelle: 'Attributs, un par ligne : int id PK, string nom', genre: 'lignes' }] },
      { cle: 'relations', titre: 'Relations', ajouter: 'Relation', nouveau: (m) => (m.entites.length ? { de: m.entites[0].id, carteDe: '||', trait: '--', carteVers: 'o{', vers: (m.entites[1] || m.entites[0]).id, texte: '' } : null), champs: [
        { cle: 'de', libelle: 'Départ', genre: 'ref', vers: 'entites' }, { cle: 'carteDe', libelle: 'Nombre au départ', genre: 'choix', choix: CARTES_DE }, { cle: 'trait', libelle: 'Trait', genre: 'choix', choix: [['--', 'plein'], ['..', 'pointillé']] },
        { cle: 'carteVers', libelle: 'Nombre à l’arrivée', genre: 'choix', choix: CARTES_VERS }, { cle: 'vers', libelle: 'Arrivée', genre: 'ref', vers: 'entites' }, { cle: 'texte', libelle: 'Texte', genre: 'texte' }] },
    ],
    exemple: () => ({ direction: '', entites: [{ id: 'CLIENT', texte: 'CLIENT', attributs: 'int id PK\nstring nom' }, { id: 'COMMANDE', texte: 'COMMANDE', attributs: 'int id PK\nint client_id FK' }],
      relations: [{ de: 'CLIENT', carteDe: '||', trait: '--', carteVers: 'o{', vers: 'COMMANDE', texte: 'passe' }] }),
    generer(m) {
      const s = ['erDiagram', ...ligneSens(m)];
      for (const e of m.entites) {
        const attributs = lignesDe(e.attributs).map(attribut).filter(Boolean).map((l) => `    ${l}`);
        const tete = `  ${e.id}${nomAffiche(e)}`;
        s.push(...(attributs.length ? [`${tete} {`, ...attributs, '  }'] : [tete]));
      }
      for (const r of m.relations) {
        const texte = /^[A-Za-z]+$/.test(r.texte) ? r.texte : `"${enc(r.texte)}"`;
        s.push(`  ${r.de} ${r.carteDe}${r.trait}${r.carteVers} ${r.vers} : ${texte}`);
      }
      return s;
    },
    analyser(lignes) {
      const e = registre({ attributs: '' });
      const m = { direction: '', entites: null, relations: [] };
      let ouverte = null;
      for (const brute of lignes) {
        const ligne = brute.trim();
        if (!ligne) continue;
        if (ouverte) {
          if (ligne === '}') ouverte = null;
          else if (estAttribut(ligne)) ouverte.attributs = [...lignesDe(ouverte.attributs), ligne].join('\n');
          else return nonGere(ligne);
          continue;
        }
        const refus = lire([ligne], [
          [RE_DIRECTION, (x) => { m.direction = x[1]; }],
          [new RegExp(String.raw`^(${ID_ENTITE})\s*(\|\||\|o|\}\||\}o)(--|\.\.)(\|\||o\||\|\{|o\{)\s*(${ID_ENTITE})\s*:\s*(.*)$`, 'u'), (x) => {
            e.noter(x[1]); e.noter(x[5]);
            m.relations.push({ de: x[1], carteDe: x[2], trait: x[3], carteVers: x[4], vers: x[5], texte: sansGuillemets(x[6]) });
          }],
          [new RegExp(String.raw`^(${ID_ENTITE})(?:\s*\[(?:"([^"]*)"|(${ID}))\])?\s*(\{\s*\}?)?$`, 'u'), (x) => {
            const nom = x[2] ?? x[3];
            const entite = e.noter(x[1], nom !== undefined ? { texte: dec(nom) } : {});
            if (x[4] && !x[4].includes('}')) ouverte = entite;
          }],
        ]);
        if (refus) return refus;
      }
      if (ouverte) return NON('accolade non fermée');
      m.entites = e.liste();
      return { ok: true, modele: m };
    },
  };

  // ───────────────────────── Parcours utilisateur ─────────────────────────
  const acteursPropres = (t) => uneLigne(t).split(',').map((x) => x.trim()).filter(Boolean);
  const parcours = {
    id: 'parcours', nom: 'Parcours utilisateur', entete: /^journey$/, dieseCommente: true,
    reglages: [TITRE],
    listes: [{ cle: 'etapes', titre: 'Étapes', ajouter: 'Étape', nouveau: (m) => ({ section: m.etapes.at(-1)?.section || '', nom: `Étape ${m.etapes.length + 1}`, note: 3, acteurs: m.etapes.at(-1)?.acteurs || '' }), champs: [
      SECTION, { cle: 'nom', libelle: 'Étape', genre: 'texte' }, { cle: 'note', libelle: 'Satisfaction', genre: 'choix', nombre: true, choix: [[1, '1 — très mauvais'], [2, '2 — mauvais'], [3, '3 — moyen'], [4, '4 — bon'], [5, '5 — excellent']] },
      { cle: 'acteurs', libelle: 'Acteurs, séparés par des virgules', genre: 'texte' }] }],
    exemple: () => ({ titre: 'Parcours client', etapes: [{ section: 'Avant', nom: 'Chercher un produit', note: 3, acteurs: 'Client' }, { section: 'Avant', nom: 'Commander', note: 4, acteurs: 'Client' }, { section: 'Après', nom: 'Recevoir le colis', note: 5, acteurs: 'Client, Livreur' }] }),
    generer: (m) => ['journey', ...ligneTitre(m),
      ...parSection(m.etapes, (e) => {
        const acteurs = acteursPropres(e.acteurs).map((x) => enc(x, COUPE)).join(', ');
        return `    ${encDebut(ouPoints(e.nom), COUPE)}: ${nombre(e.note, 1, 5, 3)}${acteurs && ': ' + acteurs}`;
      })],
    analyser(lignes) {
      const m = { titre: '', etapes: [] };
      const sections = suiviSections(m.etapes);
      const refus = lire(lignes, [
        motifTitre(m),
        sections.motif,
        [/^([^:]+):\s*([0-5])\s*(?::([^:]*))?$/, (x) => { m.etapes.push({ section: sections.nom, nom: dec(x[1]), note: Number(x[2]), acteurs: acteursPropres(dec(x[3])).join(', ') }); }],
      ]);
      return refus || sections.fin() || { ok: true, modele: m };
    },
  };

  // ───────────────────────── Camembert ─────────────────────────
  const VALEUR_MAX = 1e15;
  const camembert = {
    id: 'camembert', nom: 'Camembert', entete: /^pie(?:\s+(showData))?(?:\s+title\s+(\S.*))?$/,
    reglages: [TITRE, { cle: 'valeurs', libelle: 'Valeurs dans la légende', genre: 'choix', choix: [['', 'Non'], ['oui', 'Oui']] }],
    listes: [{ cle: 'parts', titre: 'Parts', ajouter: 'Part', nouveau: (m) => ({ nom: `Part ${m.parts.length + 1}`, valeur: 10 }), champs: [{ cle: 'nom', libelle: 'Nom de la part', genre: 'texte' }, { cle: 'valeur', libelle: 'Valeur', genre: 'nombre', min: 0, max: VALEUR_MAX, pas: 'any' }] }],
    exemple: () => ({ titre: 'Répartition', valeurs: 'oui', parts: [{ nom: 'Développement', valeur: 50 }, { nom: 'Tests', valeur: 30 }, { nom: 'Documentation', valeur: 20 }] }),
    generer: (m) => [`pie${m.valeurs ? ' showData' : ''}${uneLigne(m.titre) && ' title ' + enc(m.titre)}`, ...m.parts.map((p) => `  "${enc(ouPoints(p.nom))}" : ${nombre(p.valeur, 0, VALEUR_MAX, 0)}`)],
    analyser(lignes, mot, entete) {
      const m = { titre: dec(entete[2]), valeurs: entete[1] ? 'oui' : '', parts: [] };
      const refus = lire(lignes, [
        motifTitre(m),
        [/^showData$/, () => { m.valeurs = 'oui'; }],
        [/^"([^"]*)"\s*:\s*(\d+(?:\.\d+)?)$/, (x) => { m.parts.push({ nom: dec(x[1]), valeur: Number(x[2]) }); }],
      ]);
      return refus || { ok: true, modele: m };
    },
  };

  // ───────────────────────── Frise chronologique ─────────────────────────
  const frise = {
    id: 'frise', nom: 'Frise chronologique', entete: /^timeline$/, dieseCommente: true,
    reglages: [TITRE],
    listes: [{ cle: 'periodes', titre: 'Périodes', ajouter: 'Période', nouveau: (m) => ({ section: m.periodes.at(-1)?.section || '', periode: `Période ${m.periodes.length + 1}`, evenements: 'Évènement' }), champs: [
      SECTION, { cle: 'periode', libelle: 'Date ou période', genre: 'texte' }, { cle: 'evenements', libelle: 'Évènements, un par ligne', genre: 'lignes' }] }],
    exemple: () => ({ titre: 'Histoire du projet', periodes: [{ section: '', periode: '2024', evenements: 'Première idée' }, { section: '', periode: '2025', evenements: 'Première version\nPremiers utilisateurs' }, { section: '', periode: '2026', evenements: 'Version 2' }] }),
    generer: (m) => ['timeline', ...ligneTitre(m),
      ...parSection(m.periodes, (p) => `  ${encDebut(ouPoints(p.periode), COUPE)}${lignesDe(p.evenements).map(suiteTexte).join('')}`)],
    analyser(lignes) {
      const m = { titre: '', periodes: [] };
      const sections = suiviSections(m.periodes);
      const couper = (t) => t.split(/:(?=\s|$)/).map(dec).filter(Boolean).join('\n');
      const refus = lire(lignes, [
        motifTitre(m),
        sections.motif,
        [/^:\s+(\S.*)$/, (x, ligne) => {
          const p = m.periodes.at(-1);
          if (!p) return nonGere(ligne);
          p.evenements = [p.evenements, couper(x[1])].filter(Boolean).join('\n');
          return null;
        }],
        [/^([^:]+)(?::\s+(\S.*))?$/, (x) => { m.periodes.push({ section: sections.nom, periode: dec(x[1]), evenements: couper(x[2] || '') }); }],
      ]);
      return refus || sections.fin() || { ok: true, modele: m };
    },
  };

  // ───────────────────────── Quadrant ─────────────────────────
  const motQuadrant = (t) => (/^[A-Za-z0-9]+(?: [A-Za-z0-9]+)*$/.test(uneLigne(t)) ? uneLigne(t) : `"${enc(t) || ' '}"`);
  const TEXTE_QUADRANT = String.raw`("[^"]*"|[^":[\]]+?)`;
  const QUARTS = [['q2', 'En haut à gauche'], ['q1', 'En haut à droite'], ['q3', 'En bas à gauche'], ['q4', 'En bas à droite']];
  const quadrant = {
    id: 'quadrant', nom: 'Quadrant (matrice de priorités)', entete: /^quadrantChart$/,
    reglages: [TITRE, { cle: 'gauche', libelle: 'Axe horizontal, à gauche', genre: 'texte' }, { cle: 'droite', libelle: 'Axe horizontal, à droite', genre: 'texte' }, { cle: 'bas', libelle: 'Axe vertical, en bas', genre: 'texte' }, { cle: 'haut', libelle: 'Axe vertical, en haut', genre: 'texte' },
      ...QUARTS.map(([cle, libelle]) => ({ cle, libelle, genre: 'texte' }))],
    listes: [{ cle: 'points', titre: 'Points', ajouter: 'Point', nouveau: (m) => ({ nom: `Point ${m.points.length + 1}`, x: 0.5, y: 0.5 }), champs: [{ cle: 'nom', libelle: 'Nom du point', genre: 'texte' },
      { cle: 'x', libelle: 'Droite (0 à 1)', genre: 'nombre', min: 0, max: 1, pas: 0.05 }, { cle: 'y', libelle: 'Haut (0 à 1)', genre: 'nombre', min: 0, max: 1, pas: 0.05 }] }],
    exemple: () => ({ titre: 'Priorités', gauche: 'Facile', droite: 'Difficile', bas: 'Peu utile', haut: 'Très utile', q1: 'À planifier', q2: 'À faire tout de suite', q3: 'Si le temps le permet', q4: 'À éviter', points: [{ nom: 'Idée A', x: 0.25, y: 0.8 }, { nom: 'Idée B', x: 0.7, y: 0.6 }] }),
    generer(m) {
      const s = ['quadrantChart', ...ligneTitre(m)];
      for (const [axe, a, b] of [['x-axis', m.gauche, m.droite], ['y-axis', m.bas, m.haut]]) {
        if (uneLigne(a) || uneLigne(b)) s.push(`  ${axe} ${motQuadrant(a)}${uneLigne(b) && ' --> ' + motQuadrant(b)}`);
      }
      for (const i of [1, 2, 3, 4]) {
        const nom = m['q' + i];
        if (uneLigne(nom)) s.push(`  quadrant-${i} ${motQuadrant(nom)}`);
      }
      return [...s, ...m.points.map((p) => `  ${motQuadrant(ouPoints(p.nom))}: [${nombre(p.x, 0, 1, 0.5)}, ${nombre(p.y, 0, 1, 0.5)}]`)];
    },
    analyser(lignes) {
      const m = { titre: '', gauche: '', droite: '', bas: '', haut: '', q1: '', q2: '', q3: '', q4: '', points: [] };
      const axe = (a, b) => (x) => { m[a] = sansGuillemets(x[1]); m[b] = sansGuillemets(x[2]); };
      const refus = lire(lignes, [
        motifTitre(m),
        [new RegExp(String.raw`^x-axis\s+${TEXTE_QUADRANT}(?:\s*-->\s*${TEXTE_QUADRANT})?$`), axe('gauche', 'droite')],
        [new RegExp(String.raw`^y-axis\s+${TEXTE_QUADRANT}(?:\s*-->\s*${TEXTE_QUADRANT})?$`), axe('bas', 'haut')],
        [new RegExp(String.raw`^quadrant-([1-4])\s+${TEXTE_QUADRANT}$`), (x) => { m[`q${x[1]}`] = sansGuillemets(x[2]); }],
        [new RegExp(String.raw`^${TEXTE_QUADRANT}\s*:\s*\[\s*(0(?:\.\d+)?|1(?:\.0+)?)\s*,\s*(0(?:\.\d+)?|1(?:\.0+)?)\s*\]$`), (x) => { m.points.push({ nom: sansGuillemets(x[1]), x: Number(x[2]), y: Number(x[3]) }); }],
      ]);
      return refus || { ok: true, modele: m };
    },
  };

  // ───────────────────────── Carte mentale ─────────────────────────
  const FORMES_IDEE = [['simple', 'Simple'], ['rectangle', 'Rectangle'], ['arrondi', 'Arrondi'], ['cercle', 'Cercle']];
  const BORDS = { rectangle: ['[', ']'], arrondi: ['(', ')'], cercle: ['((', '))'] };
  // La première idée est la racine ; une autre est au plus un cran sous celle du dessus.
  function niveaux(idees) {
    let precedent = 0;
    return idees.map((e, i) => { precedent = i ? Math.max(1, Math.min(Number(e.niveau) || 1, precedent + 1)) : 0; return precedent; });
  }
  const texteBorde = (t) => (/^[\p{L}\p{N} '’_-]+$/u.test(uneLigne(t)) ? uneLigne(t) : `"${enc(t)}"`);

  const RE_IDEE_BORDEE = /^[^()[\]{}:]*(?:(\(\()(.+)\)\)|(\[)(.+)\]|(\()(.+)\))$/;
  function formeDe(bordee) {
    if (bordee[1]) return 'cercle';
    return bordee[3] ? 'rectangle' : 'arrondi';
  }
  // Texte et forme d'une ligne ; null si elle porte autre chose (icône, classe, forme non gérée).
  function lireIdee(ligne) {
    const bordee = RE_IDEE_BORDEE.exec(ligne);
    const brut = bordee ? bordee[2] ?? bordee[4] ?? bordee[6] : ligne;
    if (ligne.startsWith('::')) return null;
    if (!bordee) return /[()[\]{}`]/.test(brut) ? null : { texte: dec(brut), forme: 'simple' }; // ses guillemets s'affichent
    const entreGuillemets = /^"[^"]*"$/.test(brut.trim());
    if (!entreGuillemets && /[()[\]{}`"]/.test(brut)) return null;
    return { texte: sansGuillemets(brut), forme: formeDe(bordee) };
  }

  const mindmap = {
    id: 'mindmap', nom: 'Carte mentale', entete: /^mindmap$/,
    reglages: [],
    listes: [{ cle: 'idees', titre: 'Idées', ajouter: 'Idée', nouveau: (m) => ({ texte: m.idees.length ? 'Nouvelle idée' : 'Sujet', niveau: m.idees.length ? Math.max(1, m.idees.at(-1).niveau) : 0, forme: m.idees.length ? 'simple' : 'cercle' }), champs: [
      { cle: 'niveau', libelle: 'Niveau', genre: 'niveau' }, { cle: 'texte', libelle: 'Idée', genre: 'texte' }, { cle: 'forme', libelle: 'Forme', genre: 'choix', choix: FORMES_IDEE }] }],
    exemple: () => ({ idees: [{ texte: 'Projet', niveau: 0, forme: 'cercle' }, { texte: 'Objectifs', niveau: 1, forme: 'simple' }, { texte: 'Gagner du temps', niveau: 2, forme: 'simple' }, { texte: 'Équipe', niveau: 1, forme: 'simple' }, { texte: 'Budget', niveau: 1, forme: 'simple' }] }),
    normaliser(m) { niveaux(m.idees).forEach((n, i) => { m.idees[i].niveau = n; }); },
    generer(m) {
      const n = niveaux(m.idees);
      return ['mindmap', ...m.idees.map((e, i) => {
        const bords = BORDS[e.forme];
        const texte = ouPoints(e.texte);
        return '  '.repeat(n[i] + 1) + (bords ? bords[0] + texteBorde(texte) + bords[1] : enc(texte, NU));
      })];
    },
    analyser(lignes) {
      const m = { idees: [] };
      const pile = []; // retraits des ancêtres
      for (const brute of lignes) {
        const ligne = brute.trim();
        if (!ligne) continue;
        const retrait = brute.length - brute.trimStart().length;
        while (pile.length && pile.at(-1) >= retrait) pile.pop();
        if (m.idees.length && !pile.length) return NON('une carte mentale n’a qu’une racine');
        const idee = lireIdee(ligne);
        if (!idee) return nonGere(ligne);
        m.idees.push({ texte: idee.texte, niveau: pile.length, forme: idee.forme });
        pile.push(retrait);
      }
      return { ok: true, modele: m };
    },
  };

  // ───────────────────────── Commun ─────────────────────────
  const TYPES = [classes, etats, gantt, entites, parcours, camembert, frise, quadrant, mindmap];
  const typeDe = (modele) => TYPES.find((t) => t.id === modele.type);
  const listeDe = (modele, cle) => typeDe(modele).listes.find((l) => l.cle === cle);

  const modeleVide = (id) => { const t = TYPES.find((x) => x.id === id); return { type: id, ...t.exemple() }; };
  const generer = (modele) => typeDe(modele).generer(modele).join('\n');
  const estVide = (modele) => !modele[typeDe(modele).listes[0].cle].length;

  // Ce qu'aucun type ne sait réécrire : titre d'accessibilité, classe de style, entité HTML ou Mermaid (`#lt;`).
  function estIntruse(ligne) {
    if (/^\s*acc(?:Title|Descr)\b/i.test(ligne) || /#(?!quot;|\d+;)\w+;|&#?\w+;/.test(ligne)) return true;
    return !/^\s*title\b/.test(ligne) && ligne.replace(/"[^"]*"/g, '').includes(':::');
  }

  // Une valeur que les champs de saisie n'admettent pas serait rabotée à la réécriture.
  function valeurHorsLimites(modele) {
    const refusee = (c, v) => (c.genre === 'nombre' && (v < c.min || v > c.max)) || (c.nombre && !c.choix.some(([admise]) => admise === v));
    for (const l of typeDe(modele).listes) {
      for (const c of l.champs) {
        const e = modele[l.cle].find((x) => refusee(c, x[c.cle]));
        if (e) return NON(`valeur hors limites : ${c.libelle.toLowerCase()} ${e[c.cle]}`);
      }
    }
    return null;
  }

  function analyser(source) {
    const lignes = String(source).replaceAll('\r', '').split('\n');
    if (lignes.some((l) => /^\s*%%\{/.test(l)) || lignes.find((l) => l.trim())?.trim() === '---') return NON('réglages propres au diagramme (thème, configuration)');
    if (lignes.some((l) => /^\s*%%/.test(l))) return NON('commentaire (%%) qui serait perdu');
    const intruse = lignes.find(estIntruse);
    if (intruse) return nonGere(intruse);
    const k = lignes.findIndex((l) => l.trim());
    if (k < 0) return NON('diagramme vide');
    const entete = lignes[k].trim();
    for (const t of TYPES) {
      const m = t.entete.exec(entete);
      if (!m) continue;
      const remarque = t.dieseCommente && lignes.find((l) => /#(?!quot;|\d+;)/.test(l)); // « # » : remarque pour Mermaid
      if (remarque) return nonGere(remarque);
      const lu = t.analyser(lignes.slice(k + 1), entete, m);
      if (!lu.ok) return lu;
      const modele = { type: t.id, ...lu.modele };
      return valeurHorsLimites(modele) || { ok: true, modele };
    }
    return NON(`type de diagramme non géré : ${entete.split(/\s/)[0]}`);
  }

  // Ajoute un élément à une liste ; null si la liste a besoin d'une autre, encore vide.
  function ajouter(modele, cle) {
    const l = listeDe(modele, cle);
    let element = l.nouveau(modele);
    if (!element) return null;
    if (l.prefixe) {
      let n = modele[cle].length + 1;
      while (modele[cle].some((e) => e.id === l.prefixe + n)) n += 1;
      element = { id: l.prefixe + n, ...element };
    }
    modele[cle].push(element);
    normaliser(modele);
    return element;
  }

  function normaliser(modele, retire) { typeDe(modele).normaliser?.(modele, retire); }

  // Donne une valeur saisie (texte d'un champ de formulaire) à un réglage du diagramme ou à un élément.
  function regler(modele, cible, champ, valeur) {
    cible[champ.cle] = champ.genre === 'nombre' || champ.genre === 'niveau' || champ.nombre ? nombre(valeur, champ.min ?? 0, champ.max ?? VALEUR_MAX, champ.min ?? 0) : valeur;
    normaliser(modele);
  }

  const nomDe = (e) => uneLigne(e.texte) || uneLigne(e.nom) || e.id;

  // Ce qu'un champ « ref » d'un élément peut désigner : [valeur, libellé]. Une tâche ne peut suivre ni
  // elle-même ni une tâche qui la suit déjà.
  function references(modele, champ, element) {
    let possibles = modele[champ.vers];
    if (champ.facultatif) {
      const suit = (e, vus = new Set()) => {
        if (e === element) return true;
        const avant = !vus.has(e.id) && possibles.find((x) => x.id === e[champ.cle]);
        return !!avant && suit(avant, vus.add(e.id));
      };
      const tous = possibles;
      possibles = tous.filter((e) => !suit(e));
    }
    return [...(champ.extra || []), ...possibles.map((e) => [e.id, (champ.avant || '') + nomDe(e)])];
  }

  // Un élément cité vient de disparaître : la mention facultative s'efface, l'élément qui en dépend disparaît.
  function oublier(modele, liste, champ, id) {
    if (!champ.facultatif) { modele[liste] = modele[liste].filter((e) => e[champ.cle] !== id); return; }
    for (const e of modele[liste]) if (e[champ.cle] === id) e[champ.cle] = '';
  }

  // Retire un élément, et ce qui n'a plus de sens sans lui.
  function supprimer(modele, cle, index) {
    const [retire] = modele[cle].splice(index, 1);
    if (!retire) return;
    for (const l of typeDe(modele).listes) {
      for (const c of l.champs) if (c.genre === 'ref' && c.vers === cle) oublier(modele, l.cle, c, retire.id);
    }
    normaliser(modele, retire);
  }

  function deplacer(modele, cle, index, pas) {
    const l = modele[cle];
    const cible = index + pas;
    if (!l[index] || !l[cible]) return;
    [l[index], l[cible]] = [l[cible], l[index]];
    normaliser(modele);
  }

  return { TYPES, typeDe, modeleVide, generer, analyser, estVide, ajouter, supprimer, deplacer, regler, references };
});
