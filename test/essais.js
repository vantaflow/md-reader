// Lance tous les essais Electron (test/smoke*.js) l'un après l'autre et va jusqu'au bout : un premier échec
// ne doit pas cacher les suivants. Code 1 si l'un d'eux échoue.
// Usage : node test/essais.js [nom…], par exemple : node test/essais.js smoke-lot1
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const electron = require('electron');

const choisis = process.argv.slice(2);
const essais = fs.readdirSync(__dirname).filter((f) => /^smoke[\w-]*\.js$/.test(f)).sort()
  .filter((f) => !choisis.length || choisis.includes(path.basename(f, '.js')));
if (!essais.length) {
  console.error('Aucun essai ne correspond à : ' + choisis.join(', '));
  process.exit(1);
}

const echoues = [];
for (const essai of essais) {
  console.log(`\n═══ ${essai}`);
  const { status, signal, error } = spawnSync(electron, [path.join(__dirname, essai)], { stdio: 'inherit' });
  if (status !== 0) echoues.push(`${essai} (${error ? error.message : signal || `code ${status}`})`);
}
console.log(`\n${essais.length - echoues.length}/${essais.length} essais réussis${echoues.length ? ' ; en échec : ' + echoues.join(', ') : ''}`);
process.exit(echoues.length ? 1 : 0);
