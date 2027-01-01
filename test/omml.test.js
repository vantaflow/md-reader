// Formules KaTeX vers équations Word (OMML) : de vraies sorties de KaTeX, converties sans Electron.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const katex = require('katex');
const { lireXml, trouver } = require('./outils/xml.js');
const omml = require('../renderer/lib/omml.js');

const math = (tex, displayMode = true) => trouver(lireXml(katex.renderToString(tex, { output: 'mathml', displayMode })), 'math');
const xml = (tex) => omml.versXml(omml.convertir(math(tex)));
// Sans les propriétés de police, pour lire la structure.
const structure = (tex) => xml(tex).replace(/<w:rPr>.*?<\/w:rPr>/g, '').replace(/<m:rPr>.*?<\/m:rPr>/g, '')
  .replace(/<m:r><m:t xml:space="preserve">([^<]*)<\/m:t><\/m:r>/g, '$1').replace(/<\/?m:oMath>/g, '');
const texte = (tex) => xml(tex).replace(/<[^>]+>/g, '');

test('fraction, exposant, indice, les deux ensemble', () => {
  assert.equal(structure('\\frac{a}{b}'), '<m:f><m:num>a</m:num><m:den>b</m:den></m:f>');
  assert.equal(structure('x^2'), '<m:sSup><m:e>x</m:e><m:sup>2</m:sup></m:sSup>');
  assert.equal(structure('x_i'), '<m:sSub><m:e>x</m:e><m:sub>i</m:sub></m:sSub>');
  assert.equal(structure('x_i^2'), '<m:sSubSup><m:e>x</m:e><m:sub>i</m:sub><m:sup>2</m:sup></m:sSubSup>');
});

test('racines : carrée sans degré, nième avec degré', () => {
  assert.equal(structure('\\sqrt{x}'), '<m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg/><m:e>x</m:e></m:rad>');
  assert.equal(structure('\\sqrt[3]{x}'), '<m:rad><m:deg>3</m:deg><m:e>x</m:e></m:rad>');
});

test('somme et intégrale : bornes et terme sommé, arrêt à la relation', () => {
  assert.equal(structure('\\sum_{i=0}^{n} x_i = y'),
    '<m:nary><m:naryPr><m:chr m:val="∑"/><m:limLoc m:val="undOvr"/></m:naryPr><m:sub>i=0</m:sub><m:sup>n</m:sup><m:e><m:sSub><m:e>x</m:e><m:sub>i</m:sub></m:sSub></m:e></m:nary>=y');
  const integrale = structure('\\int_0^1 f(x)\\,dx');
  assert.match(integrale, /^<m:nary><m:naryPr><m:chr m:val="∫"\/><m:limLoc m:val="subSup"\/><\/m:naryPr><m:sub>0<\/m:sub><m:sup>1<\/m:sup><m:e>f\(x\).dx<\/m:e><\/m:nary>$/);
});

test('somme sans borne ou avec une seule borne : la borne absente est cachée', () => {
  assert.match(structure('\\sum x'), /<m:subHide m:val="1"\/><m:supHide m:val="1"\/><\/m:naryPr><m:sub\/><m:sup\/><m:e>x<\/m:e>/);
  assert.match(structure('\\sum_{k} x'), /<m:supHide m:val="1"\/><\/m:naryPr><m:sub>k<\/m:sub><m:sup\/>/);
});

test('une somme entre parenthèses ne prend pas la parenthèse fermante', () => {
  assert.match(structure('(\\sum_i x_i) + 1'), /^\(<m:nary>.*<m:e><m:sSub>.*<\/m:sSub><\/m:e><\/m:nary>\)\+1$/);
  assert.match(structure('\\sum_i f(i)'), /<m:e>f\(i\)<\/m:e><\/m:nary>$/);
  assert.match(structure('(\\sum_i x_i)^2'), /<\/m:nary><m:sSup><m:e>\)<\/m:e><m:sup>2<\/m:sup><\/m:sSup>$/);
});

test('un opérateur sans terme ne laisse pas de case vide', () => {
  assert.match(xml('\\sum_{i}'), /<m:e><m:r>.*\u200b.*<\/m:r><\/m:e><\/m:nary>/);
  assert.match(xml('{}^2'), /<m:sSup><m:e><m:r>.*\u200b/);
});

test('délimiteurs extensibles, matrice et cas', () => {
  assert.equal(structure('\\left[ \\frac12 \\right)'),
    '<m:d><m:dPr><m:begChr m:val="["/><m:endChr m:val=")"/></m:dPr><m:e><m:f><m:num>1</m:num><m:den>2</m:den></m:f></m:e></m:d>');
  const matrice = structure('\\begin{pmatrix}a&b\\\\c&d\\end{pmatrix}');
  assert.match(matrice, /^<m:d><m:dPr><m:begChr m:val="\("\/><m:endChr m:val="\)"\/><\/m:dPr><m:e><m:m>/);
  assert.match(matrice, /<m:mr><m:e>a<\/m:e><m:e>b<\/m:e><\/m:mr><m:mr><m:e>c<\/m:e><m:e>d<\/m:e><\/m:mr><\/m:m>/);
  const cas = structure('\\begin{cases}1&x>0\\\\0&\\text{sinon}\\end{cases}');
  assert.match(cas, /<m:begChr m:val="{"\/><m:endChr m:val=""\/>/);
  assert.match(cas, /<m:mcJc m:val="left"\/>/);
  assert.match(cas, /<m:e>x&gt;0<\/m:e>/);
});

test('équations alignées : un tableau d’équations aligné sur le signe', () => {
  const s = structure('\\begin{aligned}a&=b\\\\c&=d+e\\end{aligned}');
  assert.match(s, /^<m:eqArr><m:e>a&amp;.?=b<\/m:e><m:e>c&amp;.?=d\+e<\/m:e><\/m:eqArr>$/);
});

test('accents, barres et accolades', () => {
  assert.equal(structure('\\hat{x}'), '<m:acc><m:accPr><m:chr m:val="\u0302"/></m:accPr><m:e>x</m:e></m:acc>');
  assert.match(structure('\\vec{v}'), /<m:chr m:val="\u20d7"\/>/);
  assert.equal(structure('\\overline{AB}'), '<m:bar><m:barPr><m:pos m:val="top"/></m:barPr><m:e>AB</m:e></m:bar>');
  assert.equal(structure('\\underline{A}'), '<m:bar><m:barPr><m:pos m:val="bot"/></m:barPr><m:e>A</m:e></m:bar>');
  assert.match(structure('\\underbrace{x+y}_{n}'), /^<m:limLow><m:e><m:groupChr><m:groupChrPr><m:chr m:val="⏟"\/><m:pos m:val="bot"\/><m:vertJc m:val="top"\/><\/m:groupChrPr><m:e>x\+y<\/m:e><\/m:groupChr><\/m:e><m:lim>n<\/m:lim><\/m:limLow>$/);
});

test('limite et fonctions : nom droit, espace avant l’argument', () => {
  const s = xml('\\lim_{x\\to 0} \\sin x');
  assert.match(s, /<m:limLow><m:e><m:r><m:rPr><m:sty m:val="p"\/><\/m:rPr>.*?lim/);
  assert.equal(texte('\\sin x'), 'sin\u2009x');
  assert.equal(texte('\\sin(x)'), 'sin(x)');
  assert.doesNotMatch(s, /\u2061/);
});

test('texte, lettres ajourées, calligraphiques, gothiques, grasses, droites', () => {
  assert.match(xml('\\text{si } x'), /<m:rPr><m:nor\/><\/m:rPr>.*?si\s/);
  assert.match(xml('\\mathbb{R}'), /<m:scr m:val="double-struck"\/><m:sty m:val="p"\/>/);
  assert.match(xml('\\mathcal{L}'), /<m:scr m:val="script"\/>/);
  assert.match(xml('\\mathfrak{g}'), /<m:scr m:val="fraktur"\/>/);
  assert.match(xml('\\mathbf{v}'), /<m:sty m:val="b"\/>/);
  assert.match(xml('\\mathrm{d}'), /<m:sty m:val="p"\/>/);
});

test('coefficient binomial : fraction sans barre', () => {
  assert.match(structure('\\binom{n}{k}'), /<m:begChr m:val="\("\/>.*<m:f><m:fPr><m:type m:val="noBar"\/><\/m:fPr><m:num>n<\/m:num><m:den>k<\/m:den><\/m:f>/);
});

test('encadré, barré, fantôme et couleur', () => {
  assert.match(structure('\\boxed{x}'), /^<m:borderBox><m:e>x<\/m:e><\/m:borderBox>$/);
  assert.match(structure('\\cancel{x}'), /<m:borderBoxPr>.*<m:strikeBLTR m:val="1"\/><\/m:borderBoxPr>/);
  assert.match(structure('a\\phantom{b}c'), /<m:phant><m:phantPr><m:show m:val="0"\/><\/m:phantPr><m:e>b<\/m:e><\/m:phant>/);
  assert.match(xml('\\color{#ff0000}{x}'), /<w:color w:val="FF0000"\/>/);
});

test('numéro d’équation gardé, texte échappé, aucun contenu perdu', () => {
  assert.match(texte('x \\tag{7}'), /^x.*\(7\)$/);
  assert.match(xml('a < b'), />&lt;</);
  assert.equal(texte('a+b-c\\cdot d').replace('−', '-'), 'a+b-c⋅d');
});

test('chaque construction donne un XML équilibré', () => {
  for (const tex of ['\\overset{!}{=}', '\\underset{x}{\\max}', '\\xrightarrow[b]{a}', '\\iint_D f', '\\prod_{i=1}^n i', '\\left. \\frac{a}{b} \\right|_{0}',
    '\\left( a \\middle| b \\right)', '\\begin{bmatrix}1\\\\2\\end{bmatrix}', '\\dfrac{\\partial f}{\\partial x}', "f'(x)", '\\bigcup_{i} A_i', '\\not= \\ldots \\quad x',
    '\\begin{array}{c|c}a&b\\\\\\hline c&d\\end{array}', '\\operatorname{rang}(A)', '\\big( x \\big)', '\\smash{x} \\mathring{A}', '\\substack{a\\\\b}', '']) {
    const s = xml(tex);
    assert.doesNotThrow(() => lireXml(s), tex);
    assert.match(s, /^<m:oMath[ >/]/, tex);
    assert.doesNotMatch(s, /undefined|null|NaN|\[object/, tex);
  }
});

test('parenthèses agrandies à la main : de simples signes, pas des délimiteurs', () => {
  assert.equal(texte('\\bigl( x \\bigr) + \\bigl( y \\bigr)'), '(x)+(y)');
  assert.doesNotMatch(xml('\\bigl( x \\bigr) + \\Bigl[ y \\Bigr]'), /<m:d>/);
  assert.match(structure('\\left( \\bigl[ x \\bigr] \\right)'), /^<m:d><m:dPr><m:begChr m:val="\("\/><m:endChr m:val="\)"\/><\/m:dPr><m:e>\[x\]<\/m:e><\/m:d>$/);
});
