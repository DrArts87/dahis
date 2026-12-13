// Opslag en bestanden: gedeelde stukken voor IndexedDB en voor bestanden die
// de gebruiker kiest (plan invoerregels, groep R). Zonder DOM en zonder
// toestand; de kluis (store.js), de naslag geneesmiddelen (medicines.js), de
// back-up (controller.js), de handtekening (signature.js) en de naslagkaarten
// (app.js) gebruiken dezelfde regels.

// --- IndexedDB ---------------------------------------------------------------------------

// Een IDBRequest als promise.
export function request(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

// Een database wissen. Een geblokkeerd wisverzoek (een andere verbinding is
// nog open) loopt door zodra die verbinding sluit; het is dus geen fout.
// onBlocked meldt het wachten; de promise wacht op succes of een definitieve
// fout, die `error(cause)` maakt (review codebase PR #12, 1; review PR #98, R4).
export function deleteDatabase(indexedDB, name, { onBlocked = null, error }) {
  return new Promise((resolve, reject) => {
    const req = indexedDB.deleteDatabase(name);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(error(req.error));
    req.onblocked = () => { if (onBlocked) onBlocked(); };
  });
}

// --- Gekozen bestanden -------------------------------------------------------------------

// Te groot bestand: geweigerd vóór het inlezen, zodat een verkeerd gekozen
// groot bestand nooit eerst in het geheugen komt.
export class FileTooLargeError extends Error {
  constructor(maxBytes) {
    super('Bestand groter dan ' + maxBytes + ' bytes');
    this.name = 'FileTooLargeError';
  }
}

export function isTooLarge(file, maxBytes) {
  return typeof file.size === 'number' && file.size > maxBytes;
}

// Leest een gekozen bestand ({size, arrayBuffer(), text()}, zoals File) in,
// pas na de controle van de grootte: als Uint8Array, of met as = 'text' als
// tekst.
export async function readChosenFile(file, maxBytes, { as = 'bytes' } = {}) {
  if (isTooLarge(file, maxBytes)) throw new FileTooLargeError(maxBytes);
  return as === 'text' ? file.text() : new Uint8Array(await file.arrayBuffer());
}

// Hooguit zoveel bytes heeft tekst van `chars` UTF-16-tekens in UTF-8: een
// teken uit het basisvlak is hooguit 3 bytes, een paar (2 tekens) 4 bytes.
// Een bestand dat groter is, heeft dus zeker te veel tekens.
export function maxUtf8Bytes(chars) {
  return chars * 3;
}
