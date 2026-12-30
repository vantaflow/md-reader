// Rechercher et remplacer dans la page du mode Document (Cmd/Ctrl+F). En mode code, l'éditeur garde sa propre
// recherche. La recherche elle-même est dans renderer/document/recherche.js.
(() => {
  function el(tag, classe, texte) {
    const e = document.createElement(tag);
    if (classe) e.className = classe;
    if (texte !== undefined) e.textContent = texte;
    return e;
  }
  const doc = () => window.mdr.document;
  const recherche = () => doc().controleur().recherche;

  let barre = null;
  let refs = null;

  function bouton(id, libelle, titre, action) {
    const b = el('button', 'ruban-btn', libelle);
    b.type = 'button'; b.id = 'rd-' + id; b.title = titre; b.setAttribute('aria-label', titre);
    b.addEventListener('click', action);
    return b;
  }
  function champ(id, indication) {
    const c = el('input'); c.type = 'text'; c.id = 'rd-' + id; c.placeholder = indication; c.setAttribute('aria-label', indication); c.spellcheck = false;
    return c;
  }
  function option(id, libelle) {
    const l = el('label'); const c = el('input'); c.type = 'checkbox'; c.id = 'rd-' + id;
    c.addEventListener('change', lancer);
    l.append(c, libelle);
    return { l, c };
  }

  const afficher = ({ total, courante, incomplet }) => {
    const sansResultat = !!refs.texte.value && !total;
    const auMoins = incomplet ? ' et plus' : '';
    refs.compte.textContent = total ? `${courante} / ${total}${auMoins}` : '';
    if (sansResultat) refs.compte.textContent = 'Aucun résultat';
    refs.compte.classList.toggle('vide', sansResultat);
    for (const b of refs.siTrouve) b.disabled = !total;
  };
  const parametres = () => ({ recherche: refs.texte.value, casse: refs.casse.checked, motEntier: refs.mot.checked });
  function lancer() { afficher(recherche().chercher(parametres())); }
  // Un autre document (ou une autre version) vient d'arriver dans la page : le compte se refait, sans rien déplacer.
  function actualiser() { if (barre && !barre.hidden) afficher(recherche().chercher(parametres(), { montrer: false })); }
  const avancer = (pas) => afficher(recherche().avancer(pas));
  const remplacer = () => afficher(recherche().remplacer(refs.par.value));
  function remplacerTout() {
    const n = recherche().remplacerTout(refs.par.value);
    lancer();
    refs.compte.textContent = `${n} remplacement${n > 1 ? 's' : ''}`;
    refs.compte.classList.remove('vide');
  }

  function construire() {
    barre = el('div');
    barre.id = 'recherche-document';
    barre.setAttribute('role', 'search');
    barre.hidden = true;
    const texte = champ('texte', 'Rechercher dans la page');
    const par = champ('par', 'Remplacer par');
    const casse = option('casse', 'Respecter la casse');
    const mot = option('mot', 'Mot entier');
    const compte = el('span', 'rd-compte');
    compte.id = 'rd-compte';
    compte.setAttribute('role', 'status');
    const precedent = bouton('precedent', '↑', 'Précédent (Maj+Entrée)', () => avancer(-1));
    const suivant = bouton('suivant', '↓', 'Suivant (Entrée)', () => avancer(1));
    const un = bouton('remplacer', 'Remplacer', 'Remplacer ce résultat et passer au suivant', remplacer);
    const tout = bouton('tout', 'Tout', 'Tout remplacer', remplacerTout);
    const haut = el('span', 'rd-actions');
    haut.append(precedent, suivant, bouton('fermer', '✕', 'Fermer (Échap)', fermer));
    const bas = el('span', 'rd-actions');
    bas.append(un, tout);
    const options = el('div', 'rd-options');
    options.append(casse.l, mot.l, compte);
    barre.append(texte, haut, par, bas, options);
    refs = { texte, par, casse: casse.c, mot: mot.c, compte, siTrouve: [precedent, suivant, un, tout] };
    texte.addEventListener('input', lancer);
    barre.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fermer(); } else if (e.key === 'Enter' && e.target === texte) { e.preventDefault(); avancer(e.shiftKey ? -1 : 1); } else if (e.key === 'Enter' && e.target === par) { e.preventDefault(); remplacer(); }
    });
    const zone = document.getElementById('document-zone');
    zone.parentElement.insertBefore(barre, zone);
  }

  function ouvrir() {
    if (!doc()?.actif()) return false;
    if (!barre) construire();
    barre.hidden = false;
    barre.style.top = document.getElementById('document-zone').offsetTop + 'px'; // sous le ruban, quelle que soit sa hauteur
    const choisi = recherche().selection();
    if (choisi && !choisi.includes('\n')) refs.texte.value = choisi;
    refs.texte.focus();
    refs.texte.select();
    lancer();
    return true;
  }

  function fermer() {
    if (!barre || barre.hidden) return;
    barre.hidden = true;
    recherche().fermer();
  }

  document.addEventListener('keydown', (e) => {
    if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'f') return;
    if (document.querySelector('.modal:not(.hidden)')) return;
    if (ouvrir()) { e.preventDefault(); e.stopPropagation(); }
  }, true);

  window.commands.register({ id: 'document:rechercher', titre: 'Rechercher et remplacer dans la page (mode Document)', executer: ouvrir });
  window.mdr.rechercheDocument = { ouvrir, fermer, actualiser };
})();
