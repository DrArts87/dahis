// Bevroren testbestanden (formaat §14, #87): de scripts die ze maken,
// overschrijven nooit een bestaand bestand. Een nieuw formaat krijgt een
// nieuw bestand onder een nieuwe naam, naast het bevroren bestand.
import { existsSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

function weiger(url) {
  console.error('Geweigerd: ' + fileURLToPath(url) + ' bestaat al en is bevroren (formaat §14).\n' +
    'Een nieuw formaat krijgt een nieuw bestand onder een nieuwe naam; dit bestand blijft.');
  process.exit(1);
}

// Vooraf, zodat het script niet eerst alles uitrekent.
export function refuseIfExists(url) {
  if (existsSync(url)) weiger(url);
}

// Schrijft alleen een nieuw bestand ('wx'); bestaat het inmiddels, dan weigeren.
export function writeNew(url, text) {
  try {
    writeFileSync(url, text, { flag: 'wx' });
  } catch (e) {
    if (e && e.code === 'EEXIST') weiger(url);
    throw e;
  }
}
