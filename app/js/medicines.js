// Naslag geneesmiddelen: het open databestand van het CBG
// (metadata.csv van de Geneesmiddeleninformatiebank), door de gebruiker zelf
// gedownload en ingeladen.
//
// - parseCbgCsv: het bestand strikt lezen; een andere kopregel of een regel
//   met een ander aantal velden wordt geweigerd (MedicineError).
// - derive: sterkte uit de productnaam, de generieke naam (stof, sterkte,
//   vorm) en de kenmerken Opiumwetrecept (art. 3) en Reden verplicht
//   (art. 6.11) uit de werkzame stoffen (wetlijsten.js). Afgeleid, niet
//   gegarandeerd: de arts controleert.
// - MedicineTable: zoeken op productnaam en werkzame stof, in het geheugen.
// - Het document staat onder de sleutel MEDICATION_KEY in de opslag
//   'dahis-naslag' (naslag.js), buiten de kluis en de back-up. Bevat geen
//   patiëntgegevens.
//
// Homeopathische middelen (RVH) worden niet opgenomen.
import { hex } from './crypto.js';
import {
  LISTS_VERSION, fold, opiumMatch, reasonMatch, isArt82a, ART8_2A_MAX_MG, ART8_2A_MAX_PERCENT,
} from './wetlijsten.js';

export const MEDICATION_KEY = 'medication';
export const NASLAG_FORMAT_VERSION = 1;
// Ophogen als derive() iets anders afleidt: een ingelezen bestand wordt dan
// bij het openen opnieuw afgeleid, zonder dat de gebruiker het opnieuw kiest.
export const DERIVE_VERSION = 2;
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
// Bewust anders dan CONTROL in fields.js: het
// CBG-bestand wordt per regel gecontroleerd en bevat tabs, die clean() tot
// een spatie maakt. Alleen tab en regeleinde mogen hier extra; een test
// legt dat verschil vast.
export const FILE_CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u2028\u2029]/;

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

// Langere eenheden vóór kortere: "internationale eenheden" vóór "eenheden",
// "sq-hdm" vóór een losse "e".
const UNIT = '(internationale eenheden|microgram|nanogram|mcg|µg|mg|mmol|ml|g|i\\.e\\.|ie|iu|sq-hdm|sq-t|sq-e|eenheden|e|%)';
// Een getal begint niet midden in een ander getal. Een punt gevolgd door
// groepen van precies drie cijfers is een duizendtal ("10.000 eenheden"),
// behalve na een voorloopnul ("0.125 mg" is een decimaal getal);
// elke andere punt of komma is een decimaalteken ("0.5 mg", "0,5 mg"). Een
// getal dat daarna nog met een punt of komma doorloopt ("10.000,5"), wordt
// niet gelezen.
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
  if (x === 'i.e.' || x === 'ie' || x === 'iu' || x === 'internationale eenheden') return 'IE';
  if (x.startsWith('sq-')) return x.toUpperCase();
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

// De delen van de naam vóór het eerste getal, gescheiden door "/"
// en gevouwen (fold): "Paracetamol/codeïne Proef 500 mg/30 mg" geeft twee delen.
function namePieces(name) {
  const text = String(name || '');
  const digit = text.search(/\d/);
  return (digit < 0 ? text : text.slice(0, digit)).split('/').map((p) => fold(p));
}

// Welk deel van de naam een stof noemt: een woord dat begint met de eerste
// zes letters van de stof (zoutvormen als "fosfaat" vallen zo weg); -1 als
// geen deel dat doet.
function pieceOf(pieces, substanceFolded) {
  const stem = substanceFolded.slice(0, 6);
  return pieces.findIndex((piece) => piece.split(' ').some((w) => w.startsWith(stem)));
}

// De sterkte van één werkzame stof per doseringseenheid in mg, of null als
// dat niet zeker uit de naam volgt. Bij een combinatie moeten de namen voor
// de eerste sterkte ("Paracetamol/codeïne ... 500 mg/30 mg") even veel delen
// hebben als er sterktes zijn.
export function doseMgOf(product, substanceFolded) {
  const parts = product.strengths || [];
  if (!parts.length || parts.some((p) => p.per || p.unit === '%')) return null;
  if (product.substances.length === 1 && parts.length === 1) return toMg(parts[0]);
  const pieces = namePieces(product.name);
  if (pieces.length !== parts.length) return null;
  const at = pieceOf(pieces, substanceFolded);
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

// Een getal zoals het in een Nederlandse sterkte staat: decimale komma,
// duizendtallen met een punt vanaf 10.000.
function strengthNumber(value) {
  const [whole, decimals] = String(value).split('.');
  const grouped = whole.length > 4 ? whole.replace(/\B(?=(\d{3})+$)/g, '.') : whole;
  return decimals ? grouped + ',' + decimals : grouped;
}

// Eén schrijfwijze voor dezelfde sterkte ("0.5mg" en "0,5 mg" worden
// "0,5 mg"), zodat producten met dezelfde sterkte één generieke regel vormen.
export function strengthLabel(parts) {
  return parts.map((p) => {
    const amount = strengthNumber(p.value) + (p.unit === '%' ? '%' : ' ' + p.unit);
    if (!p.per) return amount;
    return amount + '/' + (p.perValue === 1 ? '' : strengthNumber(p.perValue) + ' ') + p.per;
  }).join('/');
}

// De stoffen in de volgorde waarin de naam ze noemt ("Paracetamol/codeïne"),
// zodat bij een combinatie elke sterkte bij de goede stof staat. Null als de
// naam die volgorde niet zeker geeft.
export function substancesInNameOrder(product) {
  const subs = product.substances || [];
  if (subs.length < 2) return subs.slice();
  const pieces = namePieces(product.name);
  if (pieces.length !== subs.length) return null;
  const order = subs.map((sub) => pieceOf(pieces, fold(sub)));
  if (order.some((i) => i < 0) || new Set(order).size !== order.length) return null;
  return subs.map((sub, i) => [order[i], sub]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
}

function capitalized(text) {
  const lower = text.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

// Stof, sterkte en vorm zonder fabrikant ("Paracetamol 500 mg tablet"), of
// null als de sterkte niet uit de naam volgt of bij een combinatie niet aan
// de stoffen te koppelen is; zo'n product blijft een eigen regel.
export function genericName(product) {
  const parts = product.strengths || [];
  if (!parts.length || !product.substances || !product.substances.length) return null;
  const subs = substancesInNameOrder(product);
  if (!subs) return null;
  const form = String(product.form || '').toLowerCase();
  return [capitalized(subs.join('/')), strengthLabel(parts), form].filter(Boolean).join(' ');
}

// Groepssleutel van een product zonder generieke naam: het blijft een eigen
// regel, ook in de lijst Generiek.
const PRODUCT_GROUP = 'product|';

// Afgeleide velden; opnieuw te berekenen uit de bewaarde velden (bij een
// nieuwe versie van de wetlijsten of van deze afleiding, DERIVE_VERSION).
export function derive(product) {
  const strength = parseStrength(product.name);
  const p = Object.assign({}, product, { strength: strength.text, strengths: strength.parts });
  const opium = opiumAssessment(p);
  p.opium = opium.opium;
  p.opiumExempt = opium.exempt;
  p.reason = reasonAssessment(p).reason;
  const subs = p.substances.map(fold);
  p.genericName = genericName(p);
  // De toedieningsweg hoort bij de groep: dezelfde vorm kan via een andere
  // weg een ander middel zijn.
  p.group = p.genericName
    ? [subs.slice().sort().join('+'), fold(p.form), fold(p.route), fold(strengthLabel(p.strengths)).replace(/\s/g, '')].join('|')
    : PRODUCT_GROUP + p.key;
  // Ook de ATC-code en -naam, zodat zoeken op de code werkt.
  p.find = fold(p.name) + '\n' + subs.join(' ') + '\n' + fold(p.atc) + ' ' + fold(p.atcName);
  return p;
}

// Eén generiek middel uit de producten van één groep (zelfde stof, vorm,
// weg en sterkte). Een kenmerk geldt als één product het heeft: de veilige
// kant. De ATC-code alleen als alle producten dezelfde hebben.
export function genericOf(products) {
  const sorted = products.slice().sort((a, b) => (a.find < b.find ? -1 : a.find > b.find ? 1 : 0));
  const first = sorted[0];
  const same = (field) => (sorted.every((p) => p[field] === first[field]) ? first[field] : '');
  const opium = sorted.some((p) => p.opium);
  const codes = [];
  for (const p of sorted) for (const c of p.statusCodes || []) if (!codes.includes(c)) codes.push(c);
  return {
    generic: true, key: first.group, name: first.genericName, substances: first.substances.slice(),
    strength: strengthLabel(first.strengths), form: first.form, route: first.route,
    atc: same('atc'), atcName: same('atcName'),
    opium, opiumExempt: !opium && sorted.some((p) => p.opiumExempt),
    reason: sorted.some((p) => p.reason), monitoring: sorted.some((p) => p.monitoring),
    statusCodes: codes, products: sorted,
  };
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
    if (FILE_CONTROL.test(line)) throw new MedicineError('row', String(start + 1));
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
    format: 'dahis-naslag', format_version: NASLAG_FORMAT_VERSION, kind: MEDICATION_KEY, source: 'cbg',
    stand: parsed.stand, sha256: sha256 || null, loaded_at: loadedAt, skipped: parsed.skipped,
    duplicates: parsed.duplicates,
    lists_version: LISTS_VERSION, derive_version: DERIVE_VERSION, count: parsed.products.length,
    products: parsed.products.map(derive),
  };
}

// Een bewaard document met een oudere versie van de wetlijsten of van de
// afleiding opnieuw afleiden; anders ongewijzigd. Een document van vóór
// derive_version heeft het veld niet en wordt één keer opnieuw afgeleid.
export function refreshDocument(doc) {
  if (doc.lists_version === LISTS_VERSION && doc.derive_version === DERIVE_VERSION) return doc;
  return Object.assign({}, doc, {
    lists_version: LISTS_VERSION, derive_version: DERIVE_VERSION, products: doc.products.map(derive),
  });
}

export function validDocument(doc) {
  return Boolean(doc) && doc.format === 'dahis-naslag' && doc.format_version === NASLAG_FORMAT_VERSION
    && doc.kind === MEDICATION_KEY && Array.isArray(doc.products) && doc.products.length > 0;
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
    this.byGroup = new Map();
    for (const p of doc.products) {
      if (!this.byGroup.has(p.group)) this.byGroup.set(p.group, []);
      this.byGroup.get(p.group).push(p);
    }
    this.genericCache = new Map();
  }

  get(key) {
    return this.byKey.get(key) || null;
  }

  // Alle woorden van de zoektekst moeten in de naam of de stoffen staan.
  // Volgorde: naam begint ermee, een woord van de naam begint ermee, een
  // stof begint ermee, elders; daarbinnen op naam.
  ranked(query) {
    const words = fold(query).split(' ').filter(Boolean);
    if (!words.length) return [];
    const q = words[0];
    const out = [];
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
      out.push([rank, p]);
    }
    return out;
  }

  search(query, limit = 30) {
    const ranked = this.ranked(query).map(([rank, p]) => [rank, p.find, p]);
    return topOf(ranked, limit);
  }

  // Zoeken in de lijst Generiek: één regel per groep, op de beste plaats
  // van een product uit die groep; een product zonder generieke naam is
  // een eigen regel.
  searchGeneric(query, limit = 30) {
    const best = new Map();
    for (const [rank, p] of this.ranked(query)) {
      const was = best.get(p.group);
      if (!was || rank < was[0]) best.set(p.group, [rank, p]);
    }
    const ranked = [...best.values()].map(([rank, p]) => [rank, p.genericName ? fold(p.genericName) : p.find, p]);
    const top = topOf(ranked, limit);
    return { total: top.total, items: top.items.map((p) => (p.genericName ? this.generic(p.group) : p)) };
  }

  generic(group) {
    if (!this.genericCache.has(group)) this.genericCache.set(group, genericOf(this.byGroup.get(group)));
    return this.genericCache.get(group);
  }
}

// Getallen in een naam op hun waarde: 500 mg vóór 1000 mg.
const BY_NAME = new Intl.Collator('nl', { numeric: true });

function topOf(ranked, limit) {
  ranked.sort((a, b) => a[0] - b[0] || BY_NAME.compare(a[1], b[1]));
  return { total: ranked.length, items: ranked.slice(0, limit).map((r) => r[2]) };
}

// SHA-256 van de tekst (bronversie van het bestand), als hex.
export async function sha256Hex(text, subtle = globalThis.crypto && globalThis.crypto.subtle) {
  if (!subtle) return null;
  const digest = await subtle.digest('SHA-256', new TextEncoder().encode(text));
  return hex(new Uint8Array(digest));
}

// Momentopname van een product of generiek middel (genericOf) uit de
// naslag voor een medicatieafspraak: de afspraak blijft leesbaar als de
// naslag later verandert of weg is. `stand` is de datum van het
// CBG-bestand. `generic_key` (de groep) maakt een generiek middel en een
// product uit dezelfde groep hetzelfde middel (sameProduct).
export function productSnapshot(p, stand) {
  const out = p.generic
    ? { source: 'generic', source_version: stand, name: p.name }
    : {
      source: 'cbg', source_version: stand, registration: [String(p.kind || '').trim(), p.reg].filter(Boolean).join(' '),
      name: p.name,
    };
  if (p.substances && p.substances.length) out.substances = p.substances.slice();
  if (p.form) out.form = p.form;
  if (p.route) out.route = p.route;
  if (p.atc) out.atc = p.atc;
  if (p.atcName) out.atc_name = p.atcName;
  if (p.strength) out.strength = p.strength;
  if (p.generic) out.generic_key = p.key;
  else if (p.genericName) out.generic_key = p.group;
  if (p.opium) out.opium = true;
  if (p.reason) out.reason_required = true;
  return out;
}
