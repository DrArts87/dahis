// De naslag: de enige ingang voor tabellen die niet in de kluis horen.
//
// - Meegeleverd (app/naslag/*.js): NHG-tabellen en de wettelijke lijsten,
//   één bestand per tabelversie. De service worker controleert ze met de
//   rest van de app-code. Een oude versie blijft staan, want records
//   bewaren de versie waarin hun code is vastgelegd.
// - Ingeladen door de gebruiker: de ICPC (icpc.js) en de geneesmiddelen
//   van het CBG (medicines.js), in de IndexedDB-database 'dahis-naslag',
//   één document per soort. Buiten de kluis en de back-up; geen
//   patiëntgegevens. Alles wissen wist de hele database.
//
// Een tabelbestand is een JavaScript-module met alleen data: na
// `export default ` staat geldige JSON. De CSP staat geen fetch en geen
// JSON-modules toe; zo kan ook Python (tools/, tests/) het bestand lezen.

import { request, deleteDatabase } from './io.js';
import sex5 from '../naslag/nhg-04-v5.js';
import nameUsage5 from '../naslag/nhg-42-v5.js';
import severity1 from '../naslag/nhg-55-v1.js';
import unit12 from '../naslag/nhg-25-v12.js';
import stopReason5 from '../naslag/nhg-54-v5.js';
import lists2 from '../naslag/wetlijsten-v2.js';

function deepFreeze(value) {
  if (value && typeof value === 'object') {
    for (const v of Object.values(value)) deepFreeze(v);
    Object.freeze(value);
  }
  return value;
}

// Soort → {versie: tabel}.
const SHIPPED = deepFreeze({
  sex: { 5: sex5 },
  name_usage: { 5: nameUsage5 },
  severity: { 1: severity1 },
  unit: { 12: unit12 },
  stop_reason: { 5: stopReason5 },
  wetlijsten: { 2: lists2 },
});

// De versie die de app nu gebruikt bij nieuwe invoer.
export const CURRENT = Object.freeze({
  sex: 5, name_usage: 5, severity: 1, unit: 12, stop_reason: 5, wetlijsten: 2,
});

export const SHIPPED_KINDS = Object.freeze(Object.keys(SHIPPED));

// De hele tabel, of null bij een onbekende soort of versie.
export function table(kind, version = CURRENT[kind]) {
  const versions = Object.prototype.hasOwnProperty.call(SHIPPED, kind) ? SHIPPED[kind] : null;
  return versions && Object.prototype.hasOwnProperty.call(versions, version) ? versions[version] : null;
}

export function versions(kind) {
  return Object.prototype.hasOwnProperty.call(SHIPPED, kind) ? Object.keys(SHIPPED[kind]).map(Number) : [];
}

const indexes = new Map();
function index(kind, version) {
  const tbl = table(kind, version);
  if (!tbl || !Array.isArray(tbl.codes)) return null;
  if (!indexes.has(tbl)) indexes.set(tbl, new Map(tbl.codes.map((e) => [e.code, e])));
  return indexes.get(tbl);
}

// Codes in de volgorde van de tabel; leeg bij een onbekende versie.
export function codes(kind, version = CURRENT[kind]) {
  const tbl = table(kind, version);
  return tbl && Array.isArray(tbl.codes) ? tbl.codes.map((e) => e.code) : [];
}

// De regel van een code ({code, text, …}), of null.
export function entry(kind, code, version = CURRENT[kind]) {
  const idx = index(kind, version);
  return idx && typeof code === 'string' && idx.has(code) ? idx.get(code) : null;
}

// De omschrijving zoals in de tabel, of null.
export function text(kind, code, version = CURRENT[kind]) {
  const e = entry(kind, code, version);
  return e ? e.text : null;
}

// --- Opslag 'dahis-naslag' ------------------------------------------------------------

export const NASLAG_DB = 'dahis-naslag';
// Eén object store met een document per soort. Een nieuwe soort is een nieuwe
// sleutel; de versie van de database blijft 1.
export const NASLAG_DB_VERSION = 1;
const OBJECT_STORE = 'naslag';

export class NaslagStoreError extends Error {
  constructor(detail) {
    super('Naslag niet beschikbaar: ' + detail);
    this.name = 'NaslagStoreError';
    this.code = 'storage';
    this.detail = detail;
  }
}

export class NaslagStore {
  constructor({ indexedDB = globalThis.indexedDB, name = NASLAG_DB } = {}) {
    this.indexedDB = indexedDB || null;
    this.name = name;   // alleen tests kiezen een andere naam
  }

  open() {
    if (!this.indexedDB) return Promise.reject(new NaslagStoreError('geen IndexedDB'));
    return new Promise((resolve, reject) => {
      const req = this.indexedDB.open(this.name, NASLAG_DB_VERSION);
      req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(OBJECT_STORE)) req.result.createObjectStore(OBJECT_STORE); };
      req.onsuccess = () => { const db = req.result; db.onversionchange = () => db.close(); resolve(db); };
      req.onerror = () => reject(new NaslagStoreError(req.error ? req.error.name : ''));
      req.onblocked = () => reject(new NaslagStoreError('blocked'));
    });
  }

  // Het bewaarde document van deze soort, of null. De verbinding gaat meteen
  // weer dicht. De soort controleert zelf of het document klopt.
  async load(kind) {
    if (!this.indexedDB) return null;
    const db = await this.open();
    try {
      const doc = await request(db.transaction(OBJECT_STORE, 'readonly').objectStore(OBJECT_STORE).get(kind));
      return doc === undefined ? null : doc;
    } finally {
      db.close();
    }
  }

  // Vervangt het document in één transactie; mislukt het, dan blijft het oude.
  async save(kind, doc) {
    const db = await this.open();
    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction(OBJECT_STORE, 'readwrite');
        tx.objectStore(OBJECT_STORE).put(doc, kind);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(new NaslagStoreError(tx.error ? tx.error.name : ''));
        tx.onabort = () => reject(new NaslagStoreError(tx.error ? tx.error.name : 'abort'));
      });
    } finally {
      db.close();
    }
  }

  // Wist de hele database. Slaagt pas als IndexedDB het wissen bevestigt.
  // Houdt een andere verbinding de database open, dan meldt onBlocked dat;
  // het verzoek blijft staan en slaagt zodra die verbinding sluit.
  async clear({ onBlocked = null } = {}) {
    if (!this.indexedDB) return;
    await deleteDatabase(this.indexedDB, this.name, {
      onBlocked, error: (cause) => new NaslagStoreError(cause ? cause.name : ''),
    });
  }
}
