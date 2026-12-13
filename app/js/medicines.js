// Naslag geneesmiddelen (fase 3, plan F1): het open databestand van het CBG
// (metadata.csv van de Geneesmiddeleninformatiebank), door de gebruiker zelf
// gedownload en ingeladen (besluit N1).
//
// - parseCbgCsv: het bestand strikt lezen; een andere kopregel of een regel
//   met een ander aantal velden wordt geweigerd (MedicineError).
// - deriveProduct: sterkte uit de productnaam en de kenmerken
//   Opiumwetrecept (art. 3) en Reden verplicht (art. 6.11) uit de werkzame
//   stoffen (wetlijsten.js). Afgeleid, niet gegarandeerd: de arts controleert.
// - MedicineTable: zoeken op productnaam en werkzame stof, in het geheugen.
// - MedicineStore: een eigen IndexedDB-database 'dahis-naslag', buiten de
//   kluis en de back-up (besluit N1b). Bevat geen patiëntgegevens. Alles
//   wissen wist ook deze database.
//
// Homeopathische middelen (RVH) worden niet opgenomen (besluit N3).
import {
  LISTS_VERSION, fold, opiumMatch, reasonMatch, isArt82a, ART8_2A_MAX_MG, ART8_2A_MAX_PERCENT,
} from './wetlijsten.js';

export const MEDICINE_DB = 'dahis-naslag';
export const MEDICINE_DB_VERSION = 1;
const OBJECT_STORE = 'naslag';
const DOC_KEY = 'medication';
export const NASLAG_FORMAT_VERSION = 1;
export const MAX_CSV_CHARS = 64 * 1024 * 1024;
const MAX_PRODUCTS = 100000;

// De 27 velden van metadata.csv, in deze volgorde (gecontroleerd 2026-12-12).
export const CBG_COLUMNS = Object.freeze([
  'REGISTRATIENUMMER', 'SOORT', 'PRODUCTNAAM', 'INSCHRIJVINGSDATUM', 'HANDELSVERGUNNINGHOUDER',
  'AFLEVERSTATUS', 'FARMACEUTISCHEVORM', 'POTENTIE', 'PROCEDURENUMMER', 'TOEDIENINGSWEG',
  'AANVULLENDEMONITORING', 'SMPC_FILENAAM', 'BIJSLUITER_FILENAAM', 'PAR_FILENAAM', 'SPAR_FILENAAM',
  'ARMM_FILENAAM', 'SMPC_WIJZIG_DATUM', 'BIJSLUITER_WIJZIG_DATUM', 'ATC', 'WERKZAMESTOFFEN',
  'HULPSTOFFEN', 'PRODUCTDETAIL_LINK', 'NIEUWS_LINKS', 'NIEUWS_LINK_DATUMS', 'REFERENTIE',
  'SMPC_VORIGE_VERSIE', 'SMPC_VORIGE_VORIGE_VERSIE',
]);
const COL = Object.freeze(Object.fromEntries(CBG_COLUMNS.map((c, i) => [c, i])));
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u2028\u2029]/;

export class MedicineError extends Error {
  // code: 'empty', 'size', 'header', 'row', 'none', 'storage'
  constructor(code, detail) {
    super(code + (detail ? ': ' + detail : ''));
    this.name = 'MedicineError';
    this.code = code;
    this.detail = detail || '';
  }
}

function clean(value) {
  return value.replace(/\$SEMICOLON\$/g, ';').replace(/\s+/g, ' ').trim();
}

// Lijst gescheiden door '#', zonder lege en dubbele namen (het CBG noemt een
// stof soms twee keer, bijvoorbeeld bij twee zouten).
function list(value) {
  return [...new Set(value.split('#').map(clean).filter(Boolean))];
}

const MONTHS = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12 };

// '2020/04/20' of '07-OCT-26' naar '2020-04-20'; anders null.
export function cbgDate(value) {
  const v = String(value || '').trim();
  let m = /^(\d{4})\/(\d{2})\/(\d{2})$/.exec(v);
  if (m) return m[1] + '-' + m[2] + '-' + m[3];
  m = /^(\d{2})-([A-Z]{3})-(\d{2})$/.exec(v.toUpperCase());
  if (m && MONTHS[m[2]]) return '20' + m[3] + '-' + String(MONTHS[m[2]]).padStart(2, '0') + '-' + m[1];
  return null;
}

// Afleverstatus naar korte codes: UR, UA, UAD, AV (in volgorde, zonder dubbele).
export function statusCodes(status) {
  const out = [];
  for (const part of status.split(';')) {
    const p = part.trim().toLowerCase();
    let code = null;
    if (p.startsWith('uitsluitend recept')) code = 'UR';
    else if (p.startsWith('uitsluitend apotheek of drogist')) code = 'UAD';
    else if (p.startsWith('uitsluitend apotheek')) code = 'UA';
    else if (p.startsWith('algemene verkoop')) code = 'AV';
    if (code && !out.includes(code)) out.push(code);
  }
  return out;
}

// --- Sterkte uit de productnaam --------------------------------------------------

const UNIT = '(microgram|nanogram|mcg|µg|mg|mmol|ml|g|i\\.e\\.|ie|eenheden|e|%)';
// Een getal begint niet midden in een ander getal. Een punt gevolgd door
// groepen van precies drie cijfers is een duizendtal ("10.000 eenheden"),
// behalve na een voorloopnul ("0.125 mg" is een decimaal getal, R5);
// elke andere punt of komma is een decimaalteken ("0.5 mg", "0,5 mg"). Een
// getal dat daarna nog met een punt of komma doorloopt ("10.000,5"), wordt
// niet gelezen (review PR #98, R1).
const NUMBER = '([1-9]\\d{0,2}(?:\\.\\d{3})+|\\d+(?:[.,]\\d+)?)(?!\\d|[.,]\\d)';
const NUM = '(?<![\\d.,])' + NUMBER;
const PER = '(?:\\s*\\/\\s*(?:' + NUMBER + ')?\\s*(ml|g|dosis|l)(?![a-z]))?';
const STRENGTH_RE = new RegExp(NUM + '\\s*' + UNIT + '(?![a-zµ])' + PER, 'gi');

export function numberOf(text) {
  if (/^[1-9]\d{0,2}(?:\.\d{3})+$/.test(text)) return Number(text.replace(/\./g, ''));
  return Number(text.replace(',', '.'));
}

function unitName(u) {
  const x = u.toLowerCase();
  if (x === 'mcg' || x === 'µg') return 'microgram';
  if (x === 'i.e.' || x === 'ie') return 'IE';
  if (x === 'e') return 'E';
  return x;
}

// Sterktes in de productnaam: [{value, unit, per, perValue}] en de tekst van
// de eerste tot en met de laatste sterkte ("500 mg/30 mg"), of null.
export function parseStrength(name) {
  const parts = [];
  let first = null;
  let last = null;
  for (const m of String(name || '').matchAll(STRENGTH_RE)) {
    const value = numberOf(m[1]);
    if (!Number.isFinite(value)) continue;
    parts.push({
      value, unit: unitName(m[2]),
      per: m[4] ? m[4].toLowerCase() : null,
      perValue: m[3] ? numberOf(m[3]) : (m[4] ? 1 : null),
    });
    if (first === null) first = m.index;
    last = m.index + m[0].length;
  }
  if (!parts.length) return { text: null, parts };
  return { text: String(name).slice(first, last).replace(/\s+/g, ' ').trim(), parts };
}

function toMg(part) {
  if (part.unit === 'mg') return part.value;
  if (part.unit === 'g') return part.value * 1000;
  if (part.unit === 'microgram') return part.value / 1000;
  return null;
}

// De sterkte van één werkzame stof per doseringseenheid in mg, of null als
// dat niet zeker uit de naam volgt. Bij een combinatie moeten de namen voor
// de eerste sterkte ("Paracetamol/codeïne ... 500 mg/30 mg") even veel delen
// hebben als er sterktes zijn.
export function doseMgOf(product, substanceFolded) {
  const parts = product.strengths || [];
  if (!parts.length || parts.some((p) => p.per || p.unit === '%')) return null;
  if (product.substances.length === 1 && parts.length === 1) return toMg(parts[0]);
  const name = String(product.name || '');
  const head = name.slice(0, name.search(/\d/));
  const pieces = head.split('/').map((p) => fold(p));
  if (pieces.length !== parts.length) return null;
  const stem = substanceFolded.slice(0, 6);
  const at = pieces.findIndex((p) => p.split(' ').some((w) => w.startsWith(stem)));
  return at < 0 ? null : toMg(parts[at]);
}

function percentOf(product) {
  const parts = product.strengths || [];
  return parts.length === 1 && parts[0].unit === '%' ? parts[0].value : null;
}

// Opiumwetrecept (art. 3): een stof van lijst I of een van de tien van lijst
// II, tenzij de uitzondering van art. 8 lid 2 onder a zeker van toepassing is
// (besluit O1). Als ander bestanddeel telt alleen een andere werkzame stof
// (besluit O1b, 2026-12-13: 'active'); 'any' (ook hulpstoffen) is alleen voor
// tests.
export const ART8_OTHER_INGREDIENTS = 'active';

export function opiumAssessment(product, others = ART8_OTHER_INGREDIENTS) {
  const matches = product.substances.map(opiumMatch).filter(Boolean);
  if (!matches.length) return { opium: false, matches, exempt: false };
  if (!matches.every(isArt82a)) return { opium: true, matches, exempt: false };
  const otherActive = product.substances.length > matches.length;
  const hasOther = otherActive || (others === 'any' && product.excipients.length > 0);
  if (!hasOther) return { opium: true, matches, exempt: false };
  const perUnit = matches.every((m) => {
    const mg = doseMgOf(product, m.matched);
    return mg !== null && mg <= ART8_2A_MAX_MG;
  });
  const pct = percentOf(product);
  const undivided = pct !== null && pct <= ART8_2A_MAX_PERCENT;
  const exempt = perUnit || undivided;
  return { opium: !exempt, matches, exempt };
}

export function reasonAssessment(product) {
  const matches = product.substances.map(reasonMatch).filter(Boolean);
  return { reason: matches.length > 0, matches };
}

// Afgeleide velden; opnieuw te berekenen uit de bewaarde velden (bij een
// nieuwe versie van de wetlijsten).
export function derive(product) {
  const strength = parseStrength(product.name);
  const p = Object.assign({}, product, { strength: strength.text, strengths: strength.parts });
  const opium = opiumAssessment(p);
  p.opium = opium.opium;
  p.opiumExempt = opium.exempt;
  p.reason = reasonAssessment(p).reason;
  const subs = p.substances.map(fold);
  p.group = subs.slice().sort().join('+') + '|' + fold(p.form) + '|' + fold(p.strength || '').replace(/\s/g, '');
  // Ook de ATC-code en -naam, zodat zoeken op de code werkt (review PR #98, R3).
  p.find = fold(p.name) + '\n' + subs.join(' ') + '\n' + fold(p.atc) + ' ' + fold(p.atcName);
  return p;
}

// --- Het CSV-bestand ----------------------------------------------------------------

// Leest metadata.csv. Geeft {products, stand, skipped, duplicates}; gooit
// MedicineError.
export function parseCbgCsv(text) {
  if (typeof text !== 'string' || !text.length) throw new MedicineError('empty');
  if (text.length > MAX_CSV_CHARS) throw new MedicineError('size');
  const body = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const lines = body.split(/\r?\n/);
  const header = lines[0].split('|').map((h) => h.trim());
  if (header.length !== CBG_COLUMNS.length || header.some((h, i) => h !== CBG_COLUMNS[i])) {
    const at = CBG_COLUMNS.findIndex((c, i) => header[i] !== c);
    throw new MedicineError('header', at >= 0 ? CBG_COLUMNS[at] : String(header.length));
  }
  const products = [];
  const seen = new Set();
  let skipped = 0;
  let duplicates = 0;
  let stand = null;
  let i = 1;
  while (i < lines.length) {
    const start = i;
    let line = lines[i];
    i += 1;
    if (line.trim() === '' ) continue;
    // Een veld kan over meer regels lopen: aanvullen tot er 27 velden zijn.
    while (line.split('|').length < CBG_COLUMNS.length && i < lines.length) {
      line += ' ' + lines[i];
      i += 1;
    }
    const f = line.split('|');
    if (f.length !== CBG_COLUMNS.length) throw new MedicineError('row', String(start + 1));
    if (CONTROL.test(line)) throw new MedicineError('row', String(start + 1));
    const reg = clean(f[COL.REGISTRATIENUMMER]);
    const name = clean(f[COL.PRODUCTNAAM]);
    if (!reg || !name) throw new MedicineError('row', String(start + 1));
    for (const c of ['INSCHRIJVINGSDATUM', 'SMPC_WIJZIG_DATUM', 'BIJSLUITER_WIJZIG_DATUM']) {
      const d = cbgDate(f[COL[c]]);
      if (d && (!stand || d > stand)) stand = d;
    }
    const kind = clean(f[COL.SOORT]);
    if (kind === 'RVH') { skipped += 1; continue; }
    // Een EU-registratie heeft één nummer voor meer sterktes (en soms meer
    // regels per verpakking): de sleutel is registratienummer en productnaam
    // samen; een tweede regel met dezelfde sleutel telt niet opnieuw.
    const key = reg + '|' + name;
    if (seen.has(key)) { duplicates += 1; continue; }
    seen.add(key);
    if (products.length >= MAX_PRODUCTS) throw new MedicineError('size');
    const atc = clean(f[COL.ATC]);
    const dash = atc.indexOf(' - ');
    const status = clean(f[COL.AFLEVERSTATUS]);
    products.push({
      key,
      reg,
      kind: kind || 'EU',
      name,
      form: clean(f[COL.FARMACEUTISCHEVORM]),
      route: clean(f[COL.TOEDIENINGSWEG]),
      atc: dash >= 0 ? atc.slice(0, dash).trim() : atc,
      atcName: dash >= 0 ? atc.slice(dash + 3).trim() : '',
      substances: list(f[COL.WERKZAMESTOFFEN]),
      excipients: list(f[COL.HULPSTOFFEN]),
      status,
      statusCodes: statusCodes(status),
      holder: clean(f[COL.HANDELSVERGUNNINGHOUDER]),
      monitoring: clean(f[COL.AANVULLENDEMONITORING]) === 'Y',
    });
  }
  if (!products.length) throw new MedicineError('none');
  return { products, stand, skipped, duplicates };
}

// Het document dat in de naslag-database komt.
export function buildDocument(text, { loadedAt, sha256 }) {
  const parsed = parseCbgCsv(text);
  return {
    format: 'dahis-naslag', format_version: NASLAG_FORMAT_VERSION, kind: 'medication', source: 'cbg',
    stand: parsed.stand, sha256: sha256 || null, loaded_at: loadedAt, skipped: parsed.skipped,
    duplicates: parsed.duplicates,
    lists_version: LISTS_VERSION, count: parsed.products.length,
    products: parsed.products.map(derive),
  };
}

// Een bewaard document met een oudere versie van de wetlijsten opnieuw
// afleiden; anders ongewijzigd.
export function refreshDocument(doc) {
  if (doc.lists_version === LISTS_VERSION) return doc;
  return Object.assign({}, doc, { lists_version: LISTS_VERSION, products: doc.products.map(derive) });
}

export function validDocument(doc) {
  return Boolean(doc) && doc.format === 'dahis-naslag' && doc.format_version === NASLAG_FORMAT_VERSION
    && doc.kind === 'medication' && Array.isArray(doc.products) && doc.products.length > 0;
}

// --- Zoeken -----------------------------------------------------------------------------

export class MedicineTable {
  constructor(doc) {
    this.stand = doc.stand;
    this.sha256 = doc.sha256;
    this.loadedAt = doc.loaded_at;
    this.skipped = doc.skipped;
    this.count = doc.products.length;
    this.products = doc.products;
    this.byKey = new Map(doc.products.map((p) => [p.key, p]));
  }

  get(key) {
    return this.byKey.get(key) || null;
  }

  // Alle woorden van de zoektekst moeten in de naam of de stoffen staan.
  // Volgorde: naam begint ermee, een woord van de naam begint ermee, een
  // stof begint ermee, elders; daarbinnen op naam.
  search(query, limit = 30) {
    const words = fold(query).split(' ').filter(Boolean);
    if (!words.length) return { total: 0, items: [] };
    const q = words[0];
    const ranked = [];
    for (const p of this.products) {
      const f = p.find;
      if (!words.every((w) => f.includes(w))) continue;
      const nl = f.indexOf('\n');
      const at = f.indexOf(q);
      let rank = 4;
      if (at === 0) rank = 0;
      else if (at > 0 && at < nl && /[\s/(-]/.test(f[at - 1])) rank = 1;
      else if (at > nl && /[\s\n]/.test(f[at - 1])) rank = 2;
      else if (at > 0 && at < nl) rank = 3;
      ranked.push([rank, p]);
    }
    ranked.sort((a, b) => a[0] - b[0] || (a[1].find < b[1].find ? -1 : a[1].find > b[1].find ? 1 : 0));
    return { total: ranked.length, items: ranked.slice(0, limit).map((r) => r[1]) };
  }
}

// --- Opslag (IndexedDB 'dahis-naslag') --------------------------------------------

function request(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export class MedicineStore {
  constructor({ indexedDB = globalThis.indexedDB, name = MEDICINE_DB } = {}) {
    this.indexedDB = indexedDB || null;
    this.name = name;   // alleen tests kiezen een andere naam
  }

  open() {
    if (!this.indexedDB) return Promise.reject(new MedicineError('storage', 'geen IndexedDB'));
    return new Promise((resolve, reject) => {
      const req = this.indexedDB.open(this.name, MEDICINE_DB_VERSION);
      req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(OBJECT_STORE)) req.result.createObjectStore(OBJECT_STORE); };
      req.onsuccess = () => { const db = req.result; db.onversionchange = () => db.close(); resolve(db); };
      req.onerror = () => reject(new MedicineError('storage', req.error ? req.error.name : ''));
      req.onblocked = () => reject(new MedicineError('storage', 'blocked'));
    });
  }

  // Het bewaarde document of null. De verbinding gaat meteen weer dicht.
  async load() {
    if (!this.indexedDB) return null;
    const db = await this.open();
    try {
      const doc = await request(db.transaction(OBJECT_STORE, 'readonly').objectStore(OBJECT_STORE).get(DOC_KEY));
      return validDocument(doc) ? doc : null;
    } finally {
      db.close();
    }
  }

  // Vervangt het document in één transactie; mislukt het, dan blijft het oude.
  async save(doc) {
    const db = await this.open();
    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction(OBJECT_STORE, 'readwrite');
        tx.objectStore(OBJECT_STORE).put(doc, DOC_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(new MedicineError('storage', tx.error ? tx.error.name : ''));
        tx.onabort = () => reject(new MedicineError('storage', tx.error ? tx.error.name : 'abort'));
      });
    } finally {
      db.close();
    }
  }

  // Slaagt pas als IndexedDB het wissen bevestigt. Houdt een andere
  // verbinding de database open, dan meldt onBlocked dat; het verzoek blijft
  // staan en slaagt zodra die verbinding sluit (review PR #98, R4).
  async clear({ onBlocked = null } = {}) {
    if (!this.indexedDB) return;
    await new Promise((resolve, reject) => {
      const req = this.indexedDB.deleteDatabase(this.name);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(new MedicineError('storage', req.error ? req.error.name : ''));
      req.onblocked = () => { if (onBlocked) onBlocked(); };
    });
  }
}

// SHA-256 van de tekst (bronversie van het bestand), als hex.
export async function sha256Hex(text, subtle = globalThis.crypto && globalThis.crypto.subtle) {
  if (!subtle) return null;
  const digest = await subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}
