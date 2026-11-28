// Naslag op het toestel: de ICPC-tabel (NHG-Tabel 24) die de gebruiker zelf
// inlaadt (plan E3, R6 herzien; CLAUDE.md §4: inzage alleen onder fair use).
//
// De tabel staat nooit in de repository, op de Pages-site of in tests; de app
// bevat alleen deze lezer. Het bestand staat in localStorage (besluit 8),
// buiten de kluis en de back-up: het bevat geen patiëntgegevens. Alles wissen
// wist het ook.
//
// Formaat 1 (docs/plans/2026-11-28-e3-dossier.md, Naslagbestand):
// {format: "dahis-naslag", format_version: 1, kind: "icpc", table_number: 24,
//  version, published?, source?, entries: [[code, titel], …],
//  additions?: [[code, titel], …], additions_note?}

import { ICPC_CODE_RE } from './dossier.js';

export const NASLAG_KEY = 'dahis.naslag.icpc';
export const MAX_NASLAG_BYTES = 1024 * 1024;
const MAX_ENTRIES = 5000;
const MAX_ADDITIONS = 500;
const MAX_TITLE = 200;
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/;

export class NaslagError extends Error {
  constructor(message) { super(message); this.name = 'NaslagError'; }
}

function fail(message) {
  throw new NaslagError(message);
}

function readList(list, seen, max, name) {
  if (list === undefined && name === 'additions') return [];
  if (!Array.isArray(list) || list.length > max) fail('Ongeldige lijst: ' + name);
  const out = [];
  for (const row of list) {
    if (!Array.isArray(row) || row.length !== 2) fail('Ongeldige regel');
    const [code, title] = row;
    if (typeof code !== 'string' || !ICPC_CODE_RE.test(code)) fail('Ongeldige code');
    if (typeof title !== 'string') fail('Ongeldige titel');
    const t = title.normalize('NFC').trim();
    if (!t || t.length > MAX_TITLE || CONTROL.test(t)) fail('Ongeldige titel');
    if (seen.has(code)) fail('Dubbele code');
    seen.add(code);
    out.push([code, t]);
  }
  return out;
}

// Strikt inlezen; een bestand dat niet klopt wordt geweigerd (NaslagError).
export function parseNaslag(textValue) {
  if (typeof textValue !== 'string' || textValue.length === 0 || textValue.length > MAX_NASLAG_BYTES) fail('Geen geldig bestand');
  let doc;
  try { doc = JSON.parse(textValue); } catch (err) { fail('Geen JSON'); }
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) fail('Geen object');
  if (doc.format !== 'dahis-naslag' || doc.format_version !== 1 || doc.kind !== 'icpc' || doc.table_number !== 24) fail('Onbekend formaat');
  if (!Number.isSafeInteger(doc.version) || doc.version < 1 || doc.version > 999) fail('Ongeldige versie');
  if (doc.published !== undefined && (typeof doc.published !== 'string' || !/^\d{4}-\d{2}$/.test(doc.published))) fail('Ongeldige datum');
  const seen = new Set();
  const entries = readList(doc.entries, seen, MAX_ENTRIES, 'entries');
  if (entries.length === 0) fail('Lege tabel');
  const additions = readList(doc.additions, seen, MAX_ADDITIONS, 'additions');
  return { version: doc.version, published: doc.published || null, entries, additions };
}

function fold(value) {
  return String(value || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

// Doorzoekbare tabel in het geheugen.
export class IcpcTable {
  constructor(parsed) {
    this.version = parsed.version;
    this.published = parsed.published;
    this.count = parsed.entries.length;
    this.additionCount = parsed.additions.length;
    this.rows = parsed.entries.map(([code, title]) => ({ code, title, addition: false }))
      .concat(parsed.additions.map(([code, title]) => ({ code, title, addition: true })))
      .sort((a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : 0));
    this.byCode = new Map(this.rows.map((r) => [r.code, r]));
    this.folded = this.rows.map((r) => fold(r.title));
  }

  lookup(code) {
    return this.byCode.get(String(code || '').toUpperCase()) || null;
  }

  // Op code (begin van de code) en op titel (begin van een woord eerst,
  // dan elders in de titel). Lege zoektekst: niets.
  search(query, limit = 20) {
    const q = fold(query);
    if (!q) return [];
    const upper = q.toUpperCase().replace(/\s/g, '');
    const byCode = [];
    const titleStart = [];
    const wordStart = [];
    const inside = [];
    this.rows.forEach((r, i) => {
      if (r.code.startsWith(upper)) { byCode.push(r); return; }
      const t = this.folded[i];
      const at = t.indexOf(q);
      if (at === 0) titleStart.push(r);
      else if (at > 0 && /[\s/(-]/.test(t[at - 1])) wordStart.push(r);
      else if (at > 0) inside.push(r);
    });
    return byCode.concat(titleStart, wordStart, inside).slice(0, limit);
  }
}

// Opslag op het toestel. `storage` is localStorage of een vervanger met
// getItem/setItem/removeItem (tests). Fouten van de opslag worden gemeld als
// "niet beschikbaar"; de kluis merkt er niets van.
export class NaslagStore {
  constructor(storage) {
    this.storage = storage || null;
  }

  // {table, loadedAt} of null.
  load() {
    let raw = null;
    try { raw = this.storage ? this.storage.getItem(NASLAG_KEY) : null; } catch (err) { raw = null; }
    if (!raw) return null;
    try {
      const wrapped = JSON.parse(raw);
      if (!wrapped || typeof wrapped.text !== 'string') return null;
      const loadedAt = Number.isSafeInteger(wrapped.loaded_at) ? wrapped.loaded_at : null;
      return { table: new IcpcTable(parseNaslag(wrapped.text)), loadedAt };
    } catch (err) {
      return null;
    }
  }

  // Controleert en bewaart; geeft {table, loadedAt} of gooit NaslagError.
  save(textValue, loadedAt) {
    const table = new IcpcTable(parseNaslag(textValue));
    if (!this.storage) throw new NaslagError('Opslag niet beschikbaar');
    try {
      this.storage.setItem(NASLAG_KEY, JSON.stringify({ loaded_at: loadedAt, text: textValue }));
    } catch (err) {
      throw new NaslagError('Opslag vol of niet beschikbaar');
    }
    return { table, loadedAt };
  }

  clear() {
    try { if (this.storage) this.storage.removeItem(NASLAG_KEY); } catch (err) { /* niets bewaard */ }
  }
}

export function defaultStorage() {
  try { return globalThis.localStorage || null; } catch (err) { return null; }
}
