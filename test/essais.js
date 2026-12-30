// Lance tous les essais Electron (test/smoke*.js) l'un après l'autre et va jusqu'au bout : un premier échec
// ne doit pas cacher les suivants. Code 1 si l'un d'eux échoue.
// Usage : node test/essais.js [nom…], par exemple : node test/essais.js smoke-lot1
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const electron = require('electron');

const choisis = process.argv.slice(2);
const essais = fs.readdirSync(__dirname).filter((f) => /^smoke[\w-]*\.js$/.test(f)).sort((a, b) => a.localeCompare(b))
  .filter((f) => !choisis.length || choisis.includes(path.basename(f, '.js')));
if (!essais.length) {
  console.error('Aucun essai ne correspond à : ' + choisis.join(', '));
  process.exit(1);
}

const echoues = [];
for (const essai of essais) {
  console.log(`\n═══ ${essai}`);
  const { status, signal, error } = spawnSync(electron, [path.join(__dirname, essai)], { stdio: 'inherit' });
  const raison = error?.message || signal || 'code ' + status;
  if (status !== 0) echoues.push(`${essai} (${raison})`);
}
const detail = echoues.length ? ' ; en échec : ' + echoues.join(', ') : '';
console.log(`\n${essais.length - echoues.length}/${essais.length} essais réussis${detail}`);
process.exit(echoues.length ? 1 : 0);
