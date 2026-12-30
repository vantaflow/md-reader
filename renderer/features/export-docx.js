// Export Word (.docx) : construit un rendu HTML détaché du document actif (pas
// l'aperçu paginé), le convertit avec renderer/docx-src.js (window.mdrDocx) et
// l'enregistre via l'IPC `file:export-docx` (dialogue d'enregistrement côté
// processus principal). Commande de palette `export:docx`, menu Fichier.
(() => {
  const r = () => window.mdr.rendu;

  // Rendu détaché : même analyseur que l'aperçu, images relatives résolues
  // depuis le dossier du document, diagrammes rendus depuis leur code.
  async function rendreDetache() {
    const racine = r().rendreMarkdown(r().sansFrontMatter(r().sourceActive()));
    await window.mdr.renduImages.diagrammesEnSvg(racine);
    return racine;
  }

  async function lireOctets(url) {
    if (!/^file:/i.test(url)) return null;
    const image = await window.api.lireImage(url);
    return image && image.octets ? image : null;
  }

  async function construire() {
    const reglages = window.mdr.reglages;
    const champEnTete = document.getElementById('pdf-header-text');
    // Styles du document (front-matter) et mise en page : mêmes réglages que le PDF.
    const page = {
      format: reglages.get('pdfFormat'), paysage: reglages.get('pdfPaysage'),
      margeHautMm: reglages.get('margeA4Haut'), margeBasMm: reglages.get('margeA4Bas'), margeCotesMm: reglages.get('margeA4Cotes'),
      enTete: champEnTete ? champEnTete.value : '', pied: reglages.get('pdfPied'), numeros: reglages.get('pdfNumerosPage'),
    };
    const style = window.mdr.styleDoc ? window.mdr.styleDoc.pourWord() : null;
    return window.mdrDocx.creerDocx(await rendreDetache(), { lireOctets, titre: r().nomDocument(), style, page });
  }

  async function exporter() {
    try {
      const octets = await construire();
      const sortie = await window.api.exportDocx({ octets, defaultName: r().nomDocument() });
      if (sortie) r().annoncer('Word : ' + sortie.split(/[\\/]/).pop());
      return sortie;
    } catch (e) {
      r().annoncer('Export Word impossible : ' + (e && e.message ? e.message : e));
      return null;
    }
  }

  window.commands.register({ id: 'export:docx', titre: 'Exporter en Word (.docx)', executer: exporter });
  window.mdr = window.mdr || {};
  window.mdr.exportDocx = { construire, exporter };
})();
