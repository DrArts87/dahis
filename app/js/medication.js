// Medicatie van een patiënt (fase 3, taak F2: docs/plans/2026-12-13-f2-gegevensmodel.md).
//
// Twee soorten records met `patient_id` in de versleutelde inhoud (M1):
// - `med_agreement`: medicatieafspraak (NHG HIS-Referentiemodel). Wijzigen en
//   staken zijn een nieuwe afspraak die met `previous_id` naar haar voorganger
//   wijst; een oude afspraak wordt nooit overschreven (P3). Alle afspraken van
//   één middel hebben dezelfde `treatment_id` (de medicamenteuze behandeling).
// - `dispense_request`: verstrekkingsverzoek, het recept bij een afspraak.
//
// Codestelsels in de app, met tabelversie in het record:
// - NHG-Tabel 54 *Reden stoppen of wijzigen van voorschrift*, versie 5
//   (juni 2024); de sortering is de code (besluit U9).
// - NHG-Tabel 25 *Gebruiksvoorschrift*, versie 12, deel *Eenheden
//   gebruiksadvies*: code, eenheid in de G-Standaard en de hoeveelheid in die
//   eenheid (besluit P5). Alleen de gegevens, in verwerkte vorm.
// De omschrijvingen staan in i18n/nl.js.
//
// De app rekent alleen de hoeveelheid uit (dosering × duur, niet afgerond,
// besluit V2), nooit de dosis: geen doseeradvies of medicatiebewaking (MDR).
// Alleen verzonnen voorbeelden in code, tests en documentatie (CLAUDE.md §1).
import { t } from './i18n.js';
import { isCalendarDate } from './dossier.js';
import { uuidOf } from './crypto.js';

export const AGREEMENT_KIND = 'med_agreement';
export const REQUEST_KIND = 'dispense_request';
export const MEDICATION_KINDS = Object.freeze([AGREEMENT_KIND, REQUEST_KIND]);
export const MEDICATION_SCHEMA = 1;

const k = (key) => key;

// --- NHG-Tabel 54 -------------------------------------------------------------------

export const STOP_REASON_VERSION = 5;
// Code 17 'overig' vraagt een toelichting (besluit P7).
export const STOP_REASON_OTHER = '17';

// Per tabelversie: code -> {text, note}; `note` is de toelichting uit de tabel.
export const STOP_REASONS = Object.freeze({
  5: Object.freeze({
    1: Object.freeze({ text: k('med.reason.5.1'), note: k('med.reason.5.1.note') }),
    2: Object.freeze({ text: k('med.reason.5.2'), note: k('med.reason.5.2.note') }),
    3: Object.freeze({ text: k('med.reason.5.3') }),
    4: Object.freeze({ text: k('med.reason.5.4') }),
    5: Object.freeze({ text: k('med.reason.5.5'), note: k('med.reason.5.5.note') }),
    6: Object.freeze({ text: k('med.reason.5.6') }),
    7: Object.freeze({ text: k('med.reason.5.7') }),
    8: Object.freeze({ text: k('med.reason.5.8') }),
    9: Object.freeze({ text: k('med.reason.5.9'), note: k('med.reason.5.9.note') }),
    10: Object.freeze({ text: k('med.reason.5.10') }),
    11: Object.freeze({ text: k('med.reason.5.11') }),
    12: Object.freeze({ text: k('med.reason.5.12'), note: k('med.reason.5.12.note') }),
    13: Object.freeze({ text: k('med.reason.5.13'), note: k('med.reason.5.13.note') }),
    14: Object.freeze({ text: k('med.reason.5.14'), note: k('med.reason.5.14.note') }),
    15: Object.freeze({ text: k('med.reason.5.15'), note: k('med.reason.5.15.note') }),
    16: Object.freeze({ text: k('med.reason.5.16') }),
    17: Object.freeze({ text: k('med.reason.5.17') }),
  }),
});

// Codes van een tabelversie, in de volgorde van de tabel.
export function reasonCodes(version = STOP_REASON_VERSION) {
  const table = STOP_REASONS[version];
  return table ? Object.keys(table).sort((a, b) => Number(a) - Number(b)) : [];
}

// Omschrijving van een code (in de tabelversie van het record), of null.
export function reasonText(code, version) {
  const table = STOP_REASONS[version];
  const entry = table && Object.prototype.hasOwnProperty.call(table, code) ? table[code] : null;
  return entry ? t(entry.text) : null;
}

// --- NHG-Tabel 25, eenheden ----------------------------------------------------------

export const UNIT_VERSION = 12;
// Restgroep (besluit P5): een eenheid die er niet bij staat, wordt `SK` stuk
// met een toelichting.
export const UNIT_OTHER = 'SK';

// code: [eenheid G-Standaard, hoeveelheid in die eenheid, tekst, meervoud].
// Zonder G-Standaardeenheid of hoeveelheid (null) rekent de app geen
// hoeveelheid uit. Meervoud is een eigen toevoeging (niet uit de tabel).
function unit(gstd, factor, one, many) {
  return Object.freeze({ gstd, factor, one, many: many || one });
}

export const UNITS = Object.freeze({
  12: Object.freeze({
    AM: unit('ST', 1, k('med.unit.12.AM'), k('med.unit.12.AM.many')),
    AV: unit('DO', 1, k('med.unit.12.AV'), k('med.unit.12.AV.many')),
    BR: unit('ST', 1, k('med.unit.12.BR'), k('med.unit.12.BR.many')),
    C: unit('ST', 1, k('med.unit.12.C'), k('med.unit.12.C.many')),
    CM: unit('CM', 1, k('med.unit.12.CM')),
    CR: unit(null, null, k('med.unit.12.CR')),
    DO: unit('DO', 1, k('med.unit.12.DO'), k('med.unit.12.DO.many')),
    D: unit('ST', 1, k('med.unit.12.D'), k('med.unit.12.D.many')),
    DR: unit('DR', 1, k('med.unit.12.DR'), k('med.unit.12.DR.many')),
    EH: unit('E', 1, k('med.unit.12.EH'), k('med.unit.12.EH.many')),
    FT: unit('G', 0.5, k('med.unit.12.FT'), k('med.unit.12.FT.many')),
    GZ: unit('ST', 1, k('med.unit.12.GZ'), k('med.unit.12.GZ.many')),
    GE: unit(null, null, k('med.unit.12.GE')),
    GR: unit('G', 1, k('med.unit.12.GR')),
    I: unit('DO', 1, k('med.unit.12.I'), k('med.unit.12.I.many')),
    IJ: unit('ST', 1, k('med.unit.12.IJ'), k('med.unit.12.IJ.many')),
    IU: unit('ST', 1, k('med.unit.12.IU'), k('med.unit.12.IU.many')),
    KW: unit('ST', 1, k('med.unit.12.KW')),
    KL: unit('ST', 1, k('med.unit.12.KL'), k('med.unit.12.KL.many')),
    KO: unit('ST', 1, k('med.unit.12.KO'), k('med.unit.12.KO.many')),
    LO: unit(null, null, k('med.unit.12.LO')),
    UG: unit('UG', 1, k('med.unit.12.UG')),
    MG: unit('MG', 1, k('med.unit.12.MG')),
    ML: unit('ML', 1, k('med.unit.12.ML')),
    OG: unit('DR', 1, k('med.unit.12.OG'), k('med.unit.12.OG.many')),
    O: unit(null, null, k('med.unit.12.O')),
    OV: unit('ST', 1, k('med.unit.12.OV'), k('med.unit.12.OV.many')),
    PL: unit('ST', 1, k('med.unit.12.PL'), k('med.unit.12.PL.many')),
    PB: unit('DO', 1, k('med.unit.12.PB'), k('med.unit.12.PB.many')),
    PF: unit('DO', 1, k('med.unit.12.PF'), k('med.unit.12.PF.many')),
    SA: unit('ST', 1, k('med.unit.12.SA'), k('med.unit.12.SA.many')),
    SH: unit(null, null, k('med.unit.12.SH')),
    SP: unit('DO', null, k('med.unit.12.SP')),
    CS: unit(null, null, k('med.unit.12.CS')),
    SK: unit('ST', 1, k('med.unit.12.SK'), k('med.unit.12.SK.many')),
    T: unit('ST', 1, k('med.unit.12.T'), k('med.unit.12.T.many')),
    VU: unit('DO', 1, k('med.unit.12.VU'), k('med.unit.12.VU.many')),
    Z: unit('ST', 1, k('med.unit.12.Z'), k('med.unit.12.Z.many')),
    ZA: unit(null, null, k('med.unit.12.ZA')),
    S: unit('ST', 1, k('med.unit.12.S'), k('med.unit.12.S.many')),
  }),
});

function unitOf(code, version) {
  const table = UNITS[version];
  return table && typeof code === 'string' && Object.prototype.hasOwnProperty.call(table, code) ? table[code] : null;
}

// Codes van een tabelversie, op omschrijving (zoals de tabel).
export function unitCodes(version = UNIT_VERSION) {
  const table = UNITS[version];
  if (!table) return [];
  return Object.keys(table).sort((a, b) => t(table[a].one).localeCompare(t(table[b].one), 'nl'));
}

// Tekst van een eenheid; `many` voor het meervoud.
export function unitText(code, version, many = false) {
  const u = unitOf(code, version);
  return u ? t(many ? u.many : u.one) : null;
}

// Rekent de app met deze eenheid (G-Standaardeenheid en hoeveelheid bekend)?
export function unitCountable(code, version) {
  const u = unitOf(code, version);
  return !!(u && u.gstd && u.factor);
}

// --- Velden ---------------------------------------------------------------------------

const CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/;
const EARLIEST = '1900-01-01';
const ATC_RE = /^[A-Z](?:\d{2}(?:[A-Z](?:[A-Z](?:\d{2})?)?)?)?$/;
export const MAX_AMOUNT = 10000;
export const MAX_QUANTITY = 100000;
export const MAX_TIMES = 24;
export const MAX_DURATION_DAYS = 366;
// Ingangsdatum hooguit een jaar vooruit (besluit P4).
export const MAX_START_AHEAD_DAYS = 366;
const MAX_SUBSTANCES = 20;
export const DOSE_TYPES = Object.freeze(['frequency', 'dayparts']);
export const DOSE_PERIODS = Object.freeze(['day', 'week']);
export const DAYPARTS = Object.freeze(['morning', 'noon', 'evening', 'night']);
export const PRODUCT_SOURCES = Object.freeze(['cbg', 'free']);

const ERR = Object.freeze({
  required: k('dossier.error.required'),
  text: k('dossier.error.text'),
  choice: k('dossier.error.choice'),
  date: k('dossier.error.date'),
  unknown: k('dossier.error.unknown'),
  endBeforeStart: k('dossier.error.endBeforeStart'),
  number: k('med.error.number'),
  decimalComma: k('med.error.decimalComma'),
  unitMismatch: k('med.error.unitMismatch'),
  whole: k('med.error.whole'),
  startAhead: k('med.error.startAhead'),
  maxPerDay: k('med.error.maxPerDay'),
  maxNotAsNeeded: k('med.error.maxNotAsNeeded'),
  dayparts: k('med.error.dayparts'),
  unit: k('med.error.unit'),
  reasonRequired: k('med.error.reasonRequired'),
  reasonNotAllowed: k('med.error.reasonNotAllowed'),
  reasonText: k('med.error.reasonText'),
  notWhenStopped: k('med.error.notWhenStopped'),
  stopNeedsPrevious: k('med.error.stopNeedsPrevious'),
  previous: k('med.error.previous'),
  previousStopped: k('med.error.previousStopped'),
  previousTaken: k('med.error.previousTaken'),
  beforePrevious: k('med.error.beforePrevious'),
  agreement: k('med.error.agreement'),
  agreementStopped: k('med.error.agreementStopped'),
  agreementUnreadable: k('med.error.agreementUnreadable'),
});

function own(src, key) {
  return src && typeof src === 'object' && Object.prototype.hasOwnProperty.call(src, key) ? src[key] : undefined;
}

function isObject(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

// Tekst: getrimd, NFC, enkele spaties. {value} ('' = leeg) of {error}.
function readText(raw, max) {
  if (raw === undefined || raw === null) return { value: '' };
  if (typeof raw !== 'string') return { error: ERR.text };
  const v = raw.normalize('NFC').trim().replace(/ {2,}/g, ' ');
  if (v === '') return { value: '' };
  if (CONTROL.test(v) || v.length > max) return { error: ERR.text };
  return { value: v };
}

// Datum: jjjj-mm-dd, of dd-mm-jjjj uit een formulier.
function readDate(raw) {
  const r = readText(raw, 10);
  if (r.error || r.value === '') return r.error ? { error: ERR.date } : r;
  const m = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(r.value);
  const v = m ? m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0') : r.value;
  if (!isCalendarDate(v) || v < EARLIEST) return { error: ERR.date };
  return { value: v };
}

// Een verwijzing naar een record: dezelfde regel als de kluis (uuidOf, review
// PR #100, R3). {value} ('' = leeg) of {error}.
function readUuid(raw) {
  if (raw === undefined || raw === null || (typeof raw === 'string' && raw.trim() === '')) return { value: '' };
  const id = uuidOf(raw);
  return id ? { value: id } : { error: ERR.unknown };
}

// Getal > 0 met hooguit drie decimalen, tot `max`. {value: number} (null =
// leeg) of {error}. Tekst uit een formulier heeft alleen de komma als
// decimaalteken: een punt wordt geweigerd, zodat "1.000" (duizend als
// scheidingsteken) nooit stil 1 wordt (review PR #100, rekenpunt 1).
// Opgeslagen waarden zijn getallen (type number).
function readAmount(raw, max) {
  if (raw === undefined || raw === null || raw === '') return { value: null };
  let v = raw;
  if (typeof v === 'string') {
    const t = v.trim();
    if (t === '') return { value: null };
    if (t.includes('.')) return { error: ERR.decimalComma };
    if (!/^\d{1,6}(?:,\d{1,3})?$/.test(t)) return { error: ERR.number };
    v = Number(t.replace(',', '.'));
  }
  if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0 || v > max) return { error: ERR.number };
  const milli = Math.round(v * 1000);
  if (Math.abs(milli - v * 1000) > 1e-6) return { error: ERR.number };
  // De afgeronde waarde opnieuw tegen de grenzen: 1e-10 wordt anders 0
  // (review PR #100, R5).
  if (milli < 1 || milli > max * 1000) return { error: ERR.number };
  return { value: milli / 1000 };
}

// Geheel getal min..max. {value: number} (null = leeg) of {error}.
function readWhole(raw, min, max) {
  if (raw === undefined || raw === null || raw === '') return { value: null };
  let v = raw;
  if (typeof v === 'string') {
    const s = v.trim();
    if (s === '') return { value: null };
    if (!/^\d{1,4}$/.test(s)) return { error: ERR.whole };
    v = Number(s);
  }
  if (!Number.isSafeInteger(v) || v < min || v > max) return { error: ERR.whole };
  return { value: v };
}

function readVersion(raw) {
  if (typeof raw === 'string' && /^[1-9]\d{0,2}$/.test(raw.trim())) return Number(raw.trim());
  return Number.isSafeInteger(raw) && raw > 0 && raw < 1000 ? raw : null;
}

function addDays(date, days) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

// Verzamelt waarden en fouten per veld (pad met punten: 'dose.amount').
class Collector {
  constructor() { this.errors = {}; }
  fail(path, error) { if (!this.errors[path]) this.errors[path] = error; }
  text(out, src, field, max, { required = false, path = field } = {}) {
    const r = readText(own(src, field), max);
    if (r.error) this.fail(path, r.error);
    else if (r.value === '' && required) this.fail(path, ERR.required);
    else if (r.value !== '') out[field] = r.value;
  }
  uuid(out, src, field, { required = false, path = field } = {}) {
    const r = readUuid(own(src, field));
    if (r.error) this.fail(path, r.error);
    else if (r.value === '' && required) this.fail(path, ERR.unknown);
    else if (r.value !== '') out[field] = r.value;
  }
  date(out, src, field, { required = false, path = field } = {}) {
    const r = readDate(own(src, field));
    if (r.error) this.fail(path, r.error);
    else if (r.value === '' && required) this.fail(path, ERR.required);
    else if (r.value !== '') out[field] = r.value;
  }
  amount(out, src, field, max, { required = false, path = field } = {}) {
    const r = readAmount(own(src, field), max);
    if (r.error) this.fail(path, r.error);
    else if (r.value === null && required) this.fail(path, ERR.required);
    else if (r.value !== null) out[field] = r.value;
  }
  whole(out, src, field, min, max, { required = false, path = field } = {}) {
    const r = readWhole(own(src, field), min, max);
    if (r.error) this.fail(path, r.error);
    else if (r.value === null && required) this.fail(path, ERR.required);
    else if (r.value !== null) out[field] = r.value;
  }
  // Eenheid uit NHG-Tabel 25 met tabelversie (standaard de huidige).
  unit(out, src, { path = 'unit' } = {}) {
    const code = readText(own(src, 'unit'), 4);
    const given = own(src, 'unit_version');
    const version = given === undefined || given === null || given === '' ? UNIT_VERSION : readVersion(given);
    if (code.error) { this.fail(path, ERR.unit); return; }
    if (code.value === '') { this.fail(path, ERR.required); return; }
    if (version === null || !unitOf(code.value, version)) { this.fail(path, ERR.unit); return; }
    out.unit = code.value;
    out.unit_version = version;
  }
  done(data) {
    return Object.keys(this.errors).length ? { errors: this.errors } : { data };
  }
}

// --- Product (momentopname, besluit P1) ------------------------------------------------

function readProduct(c, src) {
  if (!isObject(src)) { c.fail('product', ERR.required); return null; }
  const out = {};
  const source = own(src, 'source');
  if (!PRODUCT_SOURCES.includes(source)) { c.fail('product.source', ERR.choice); return null; }
  out.source = source;
  if (source === 'cbg') {
    c.date(out, src, 'source_version', { required: true, path: 'product.source_version' });
    c.text(out, src, 'registration', 40, { required: true, path: 'product.registration' });
  }
  c.text(out, src, 'name', 200, { required: true, path: 'product.name' });
  if (source === 'cbg') {
    const subs = own(src, 'substances');
    if (subs !== undefined && subs !== null) {
      if (!Array.isArray(subs) || subs.length > MAX_SUBSTANCES) c.fail('product.substances', ERR.text);
      else {
        const list = [];
        for (const s of subs) {
          const r = readText(s, 200);
          if (r.error) { c.fail('product.substances', ERR.text); break; }
          if (r.value !== '' && !list.includes(r.value)) list.push(r.value);
        }
        if (list.length) out.substances = list;
      }
    }
  }
  c.text(out, src, 'form', 100, { path: 'product.form' });
  c.text(out, src, 'route', 100, { path: 'product.route' });
  if (source === 'cbg') {
    const atc = readText(own(src, 'atc'), 7);
    if (atc.error || (atc.value !== '' && !ATC_RE.test(atc.value.toUpperCase()))) c.fail('product.atc', ERR.text);
    else if (atc.value !== '') out.atc = atc.value.toUpperCase();
    c.text(out, src, 'atc_name', 200, { path: 'product.atc_name' });
  }
  c.text(out, src, 'strength', 100, { path: 'product.strength' });
  if (own(src, 'opium') === true) out.opium = true;
  if (own(src, 'reason_required') === true) out.reason_required = true;
  return out;
}

// --- Dosering (besluit V1) ---------------------------------------------------------------

function readDose(c, src) {
  if (!isObject(src)) { c.fail('dose', ERR.required); return null; }
  const out = {};
  const type = own(src, 'type');
  if (!DOSE_TYPES.includes(type)) { c.fail('dose.type', ERR.choice); return null; }
  out.type = type;
  if (type === 'frequency') {
    c.amount(out, src, 'amount', MAX_AMOUNT, { required: true, path: 'dose.amount' });
    c.whole(out, src, 'times', 1, MAX_TIMES, { required: true, path: 'dose.times' });
    const per = own(src, 'per');
    if (!DOSE_PERIODS.includes(per)) c.fail('dose.per', ERR.choice);
    else out.per = per;
  } else {
    for (const part of DAYPARTS) c.amount(out, src, part, MAX_AMOUNT, { path: 'dose.' + part });
    const partErrors = DAYPARTS.some((p) => c.errors['dose.' + p]);
    if (!partErrors && !DAYPARTS.some((p) => out[p] !== undefined)) c.fail('dose.dayparts', ERR.dayparts);
  }
  c.unit(out, src, { path: 'dose.unit' });
  const asNeeded = own(src, 'as_needed') === true;
  if (asNeeded) {
    out.as_needed = true;
    c.amount(out, src, 'max_per_day', MAX_AMOUNT, { required: true, path: 'dose.max_per_day' });
    if (c.errors['dose.max_per_day'] === ERR.required) c.errors['dose.max_per_day'] = ERR.maxPerDay;
    // Samenhang van de invoer, geen medisch maximum: één gift (bij dagdelen
    // elk ingevuld dagdeel) past binnen het eigen maximum per dag (review
    // PR #100, R1).
    const gifts = type === 'frequency' ? [out.amount] : DAYPARTS.map((p) => out[p]);
    if (out.max_per_day !== undefined && gifts.some((g) => g !== undefined && g > out.max_per_day)) {
      c.fail('dose.max_per_day', ERR.maxPerDay);
    }
  } else {
    const max = own(src, 'max_per_day');
    if (max !== undefined && max !== null && max !== '') c.fail('dose.max_per_day', ERR.maxNotAsNeeded);
  }
  // Velden van de andere soort dosering vallen weg (alleen de eigen worden gelezen).
  return out;
}

// --- Medicatieafspraak -------------------------------------------------------------------

// Uitkomst {data} of {errors} (pad -> tekstsleutel). `data` bevat alleen
// ingevulde velden; onbekende velden vallen weg.
// ctx:
// - today (jjjj-mm-dd): afspraakdatum niet later, ingangsdatum hooguit een
//   jaar later (P4);
// - previous: {id, data} van de voorganger als `previous_id` is ingevuld:
//   zelfde patiënt en behandeling, niet gestaakt, en de opvolger begint niet
//   eerder (P3, P4);
// - successorOf(id): geeft true als de voorganger al een opvolger heeft
//   (anders dan het record zelf, bij een correctie).
export function validateAgreement(input, ctx = {}) {
  const src = isObject(input) ? input : {};
  const c = new Collector();
  const out = {};
  c.uuid(out, src, 'patient_id', { required: true });
  c.uuid(out, src, 'treatment_id', { required: true });
  c.uuid(out, src, 'previous_id');
  c.uuid(out, src, 'episode_id', { required: true });
  const product = readProduct(c, own(src, 'product'));
  if (product) out.product = product;
  const stopped = own(src, 'stopped') === true;
  const doseIn = own(src, 'dose');
  if (stopped) {
    if (doseIn !== undefined && doseIn !== null) c.fail('dose', ERR.notWhenStopped);
  } else {
    const dose = readDose(c, doseIn);
    if (dose) out.dose = dose;
  }
  c.text(out, src, 'instructions', 200);
  c.date(out, src, 'agreement_date', { required: true });
  c.date(out, src, 'start_date', { required: true });
  c.date(out, src, 'end_date');
  if (stopped) {
    out.stopped = true;
    if (out.end_date !== undefined) { c.fail('end_date', ERR.notWhenStopped); delete out.end_date; }
    if (!out.previous_id && !c.errors.previous_id) c.fail('previous_id', ERR.stopNeedsPrevious);
  }
  if (ctx.today) {
    if (out.agreement_date && out.agreement_date > ctx.today) c.fail('agreement_date', ERR.date);
    if (out.start_date && out.start_date > addDays(ctx.today, MAX_START_AHEAD_DAYS)) c.fail('start_date', ERR.startAhead);
  }
  if (out.end_date && out.start_date && out.end_date < out.start_date) c.fail('end_date', ERR.endBeforeStart);
  // Reden van wijzigen of stoppen (NHG-Tabel 54, P6, P7).
  const needsReason = !!out.previous_id || stopped;
  const code = readText(own(src, 'reason_code') === undefined || own(src, 'reason_code') === null
    ? '' : String(own(src, 'reason_code')), 3);
  const givenVersion = own(src, 'reason_version');
  const version = givenVersion === undefined || givenVersion === null || givenVersion === ''
    ? STOP_REASON_VERSION : readVersion(givenVersion);
  const reasonIn = readText(own(src, 'reason_text'), 200);
  if (code.error) c.fail('reason_code', ERR.choice);
  else if (code.value === '') {
    if (needsReason) c.fail('reason_code', ERR.reasonRequired);
  } else if (!needsReason) {
    c.fail('reason_code', ERR.reasonNotAllowed);
  } else if (version === null || !STOP_REASONS[version] || !Object.prototype.hasOwnProperty.call(STOP_REASONS[version], code.value)) {
    c.fail('reason_code', ERR.choice);
  } else {
    out.reason_code = code.value;
    out.reason_version = version;
  }
  if (reasonIn.error) c.fail('reason_text', ERR.text);
  else if (reasonIn.value !== '') {
    if (!needsReason) c.fail('reason_text', ERR.reasonNotAllowed);
    else out.reason_text = reasonIn.value;
  } else if (out.reason_code === STOP_REASON_OTHER) {
    c.fail('reason_text', ERR.reasonText);
  }
  c.text(out, src, 'note', 500);
  // De keten (P3): de voorganger hoort bij dezelfde patiënt en behandeling.
  if (out.previous_id && ctx.previous !== undefined) {
    const prev = ctx.previous;
    if (!prev || prev.id !== out.previous_id || !isObject(prev.data)
      || prev.data.patient_id !== out.patient_id || prev.data.treatment_id !== out.treatment_id) {
      c.fail('previous_id', ERR.previous);
    } else if (prev.data.stopped === true) {
      c.fail('previous_id', ERR.previousStopped);
    } else if (out.start_date && prev.data.start_date && out.start_date < prev.data.start_date) {
      c.fail('start_date', ERR.beforePrevious);
    }
  }
  if (out.previous_id && typeof ctx.successorOf === 'function' && ctx.successorOf(out.previous_id)) {
    c.fail('previous_id', ERR.previousTaken);
  }
  return c.done(out);
}

// --- Verstrekkingsverzoek -----------------------------------------------------------------

// ctx.today begrenst de datum; ctx.agreement ({id, data, valid?}) is de
// afspraak: zelfde patiënt en behandeling, niet gestaakt, zelf geldig volgens
// validateAgreement (met dosering), en dezelfde eenheid (met tabelversie) als
// de dosering.
export function validateRequest(input, ctx = {}) {
  const src = isObject(input) ? input : {};
  const c = new Collector();
  const out = {};
  c.uuid(out, src, 'patient_id', { required: true });
  c.uuid(out, src, 'treatment_id', { required: true });
  c.uuid(out, src, 'agreement_id', { required: true });
  c.date(out, src, 'request_date', { required: true });
  if (ctx.today && out.request_date && out.request_date > ctx.today) c.fail('request_date', ERR.date);
  c.amount(out, src, 'quantity', MAX_QUANTITY, { required: true });
  c.unit(out, src);
  c.whole(out, src, 'duration_days', 1, MAX_DURATION_DAYS);
  c.text(out, src, 'pharmacy_note', 200);
  if (out.agreement_id && ctx.agreement !== undefined) {
    const a = ctx.agreement;
    if (!a || a.id !== out.agreement_id || !isObject(a.data)
      || a.data.patient_id !== out.patient_id || a.data.treatment_id !== out.treatment_id) {
      c.fail('agreement_id', ERR.agreement);
    } else if (a.data.stopped === true) {
      c.fail('agreement_id', ERR.agreementStopped);
    } else {
      // De afspraak moet zelf geldig zijn volgens dezelfde regels als bij het
      // opslaan (zonder datumgrens), met een volledige dosering; anders geen
      // verzoek, en dus ook geen eenheidscontrole die overgeslagen wordt
      // (review PR #100, R4).
      const checked = a.valid === false ? null : validateAgreement(a.data).data;
      if (!checked || !checked.dose) {
        c.fail('agreement_id', ERR.agreementUnreadable);
      } else if (out.unit && (checked.dose.unit !== out.unit || checked.dose.unit_version !== out.unit_version)) {
        // Zelfde eenheid als de dosering, zodat de hoeveelheid en de
        // berekening over hetzelfde gaan (review PR #100, rekenpunt 2).
        c.fail('unit', ERR.unitMismatch);
      }
    }
  }
  return c.done(out);
}

// --- Opgeslagen gegevens lezen ---------------------------------------------------------------

const ID_FIELDS = Object.freeze({
  [AGREEMENT_KIND]: Object.freeze(['patient_id', 'treatment_id', 'previous_id', 'episode_id']),
  [REQUEST_KIND]: Object.freeze(['patient_id', 'treatment_id', 'agreement_id']),
});

// Opgeslagen data strikt inlezen, zonder datumgrens. Uitkomst:
// - null: niet bij een patiënt te plaatsen (geen geldig patient_id);
// - {data, valid: true}: volgens de regels;
// - {data, valid: false}: iets klopt niet (bijvoorbeeld een eenheid uit een
//   nieuwere tabelversie). `data` bevat dan alleen de geldige id's, zodat het
//   gegeven zichtbaar blijft als onleesbaar en meegaat bij vernietigen, in
//   plaats van stil te verdwijnen of geraden te worden.
export function readMedication(kind, data) {
  if (!ID_FIELDS[kind] || !isObject(data)) return null;
  const r = kind === AGREEMENT_KIND ? validateAgreement(data) : validateRequest(data);
  if (r.data) return { data: r.data, valid: true };
  const ids = {};
  for (const f of ID_FIELDS[kind]) {
    const v = readUuid(own(data, f));
    if (!v.error && v.value !== '') ids[f] = v.value;
  }
  if (!ids.patient_id) return null;
  return { data: ids, valid: false };
}

// --- Gebruiksvoorschrift en hoeveelheid -------------------------------------------------------

// Een aantal zoals de app het toont en terugleest: hooguit drie decimalen,
// komma als decimaalteken, geen scheidingsteken voor duizendtallen. Wat
// formatAmount geeft, leest readAmount als hetzelfde getal (getest).
export function formatAmount(n) {
  return String(Math.round(n * 1000) / 1000).replace('.', ',');
}

// De dosering als zin ("2 maal daags 1 tablet"), of '' zonder dosering.
export function doseText(dose) {
  if (!isObject(dose)) return '';
  const many = (n) => n > 1;
  let text;
  if (dose.type === 'frequency') {
    const unitName = unitText(dose.unit, dose.unit_version, many(dose.amount));
    if (!unitName) return '';
    text = t(dose.per === 'week' ? k('med.dose.perWeek') : k('med.dose.perDay'), {
      times: dose.times, amount: formatAmount(dose.amount), unit: unitName,
    });
  } else if (dose.type === 'dayparts') {
    const parts = DAYPARTS.map((p) => (dose[p] ? formatAmount(dose[p]) : '0')).join('-');
    const unitName = unitText(dose.unit, dose.unit_version, false);
    if (!unitName) return '';
    text = t('med.dose.dayparts', { parts, unit: unitName });
  } else {
    return '';
  }
  if (dose.as_needed && dose.max_per_day) {
    return t('med.dose.asNeeded', {
      dose: text, max: formatAmount(dose.max_per_day), unit: unitText(dose.unit, dose.unit_version, many(dose.max_per_day)),
    });
  }
  return text;
}

// Hoeveelheid per dag in duizendsten, als breuk {num, den}; null als het
// niet te berekenen is. Bij 'zo nodig' het maximum per dag (besluit V2).
function dailyMilli(dose) {
  if (!isObject(dose)) return null;
  const milli = (n) => Math.round(n * 1000);
  if (dose.as_needed) return Number.isFinite(dose.max_per_day) ? { num: milli(dose.max_per_day), den: 1 } : null;
  if (dose.type === 'frequency') {
    if (!Number.isFinite(dose.amount) || !Number.isSafeInteger(dose.times)) return null;
    return { num: milli(dose.amount) * dose.times, den: dose.per === 'week' ? 7 : 1 };
  }
  if (dose.type === 'dayparts') {
    const sum = DAYPARTS.reduce((s, p) => s + (Number.isFinite(dose[p]) ? milli(dose[p]) : 0), 0);
    return sum > 0 ? { num: sum, den: 1 } : null;
  }
  return null;
}

// Hoeveelheid per dag (in de eenheid van de dosering), of null.
export function dailyAmount(dose) {
  const d = dailyMilli(dose);
  return d ? d.num / d.den / 1000 : null;
}

// Hoeveelheid voor `days` dagen: dosering × duur, niet afgerond (besluit V2),
// in de eenheid van de dosering. null bij staken, zonder dosering, bij een
// eenheid zonder G-Standaardeenheid of hoeveelheid (de arts vult zelf in), of
// een ongeldige duur. Alleen bij 'per week' kan de uitkomst een breuk zijn;
// die wordt op drie decimalen weergegeven. Ook null als de uitkomst niet in
// een verstrekkingsverzoek past (0 na weergave, of meer dan MAX_QUANTITY):
// dan vult de arts de hoeveelheid zelf in (review PR #100, R2).
export function quantityFor(dose, days) {
  if (!isObject(dose) || !unitCountable(dose.unit, dose.unit_version)) return null;
  if (!Number.isSafeInteger(days) || days < 1 || days > MAX_DURATION_DAYS) return null;
  const d = dailyMilli(dose);
  if (!d) return null;
  const total = d.num * days;
  const milli = total % d.den === 0 ? total / d.den : Math.round(total / d.den);
  if (milli <= 0 || milli > MAX_QUANTITY * 1000) return null;
  return milli / 1000;
}

// --- Effectieve periode (P3) ----------------------------------------------------------------

// Problemen in een keten: gemeld, niet geraden.
export const CHAIN_PROBLEMS = Object.freeze(['invalid', 'no_start', 'two_starts', 'unknown_previous', 'two_successors', 'loop', 'after_stop', 'order']);

// Per behandeling de afspraken in volgorde, elk met de periode waarin ze
// gelden. `agreements`: [{id, data, valid?}] van één patiënt.
// Uitkomst: [{treatmentId, problem, chain: [{id, data, from, to, stopped}]}],
// gesorteerd op de ingangsdatum van de eerste afspraak.
// Een afspraak geldt van haar start_date tot de dag vóór de start_date van
// haar opvolger, of tot haar end_date als die eerder is (to = null:
// onbepaald). Een staking (stopped) geldt vanaf haar start_date. Een
// afspraak die vervangen wordt op haar eigen ingangsdatum, geldt geen dag
// (to < from). Bij een probleem is `chain` leeg.
export function effectivePeriods(agreements) {
  const groups = new Map();
  for (const a of agreements || []) {
    if (!a || !isObject(a.data) || !a.data.treatment_id) continue;
    const key = a.data.treatment_id;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(a);
  }
  const out = [];
  for (const [treatmentId, list] of groups) out.push(chainOf(treatmentId, list));
  const first = (g) => (g.chain.length ? g.chain[0].from : (g.items[0] && g.items[0].data.start_date) || '');
  out.sort((a, b) => first(a).localeCompare(first(b)) || a.treatmentId.localeCompare(b.treatmentId));
  return out.map(({ treatmentId, problem, chain }) => ({ treatmentId, problem, chain }));
}

function chainOf(treatmentId, list) {
  const items = list.slice().sort((a, b) => (a.data.start_date || '').localeCompare(b.data.start_date || '') || a.id.localeCompare(b.id));
  const fail = (problem) => ({ treatmentId, problem, chain: [], items });
  if (items.some((a) => a.valid === false)) return fail('invalid');
  const byId = new Map(items.map((a) => [a.id, a]));
  const roots = items.filter((a) => !a.data.previous_id);
  if (roots.length === 0) return fail(items.some((a) => !byId.has(a.data.previous_id)) ? 'unknown_previous' : 'loop');
  if (roots.length > 1) return fail('two_starts');
  const next = new Map();
  for (const a of items) {
    if (!a.data.previous_id) continue;
    if (!byId.has(a.data.previous_id)) return fail('unknown_previous');
    if (next.has(a.data.previous_id)) return fail('two_successors');
    next.set(a.data.previous_id, a);
  }
  const ordered = [];
  for (let a = roots[0]; a; a = next.get(a.id)) ordered.push(a);
  if (ordered.length !== items.length) return fail('loop');
  for (let i = 1; i < ordered.length; i++) {
    if (ordered[i - 1].data.stopped) return fail('after_stop');
    if (ordered[i].data.start_date < ordered[i - 1].data.start_date) return fail('order');
  }
  const chain = ordered.map((a, i) => {
    const from = a.data.start_date;
    const stopped = a.data.stopped === true;
    let to = stopped ? null : (a.data.end_date || null);
    const succ = ordered[i + 1];
    if (succ) {
      const before = addDays(succ.data.start_date, -1);
      if (to === null || before < to) to = before;
    }
    return { id: a.id, data: a.data, from, to, stopped };
  });
  return { treatmentId, problem: null, chain, items };
}

// Toestand van een behandeling op `today`: 'active' (een afspraak geldt),
// 'planned' (de eerstvolgende afspraak begint later), 'stopped' (gestaakt),
// 'ended' (einddatum voorbij) of 'problem' (keten niet te volgen).
export const TREATMENT_STATES = Object.freeze(['active', 'planned', 'stopped', 'ended', 'problem']);

// Een afspraak die op haar eigen ingangsdatum is vervangen, geldt geen dag.
function lasts(entry) {
  return entry.to === null || entry.from <= entry.to;
}

function covers(entry, today) {
  return lasts(entry) && entry.from <= today && (entry.to === null || today <= entry.to);
}

export function treatmentState(group, today) {
  if (!group || group.problem || !group.chain.length) return 'problem';
  const now = group.chain.find((e) => covers(e, today));
  if (now) return now.stopped ? 'stopped' : 'active';
  if (group.chain.some((e) => !e.stopped && e.from > today)) return 'planned';
  return 'ended';
}

// De afspraak die op `today` geldt voor een behandeling, of null (ook bij
// een staking of een probleem).
export function currentAgreement(group, today) {
  if (!group || group.problem) return null;
  const now = group.chain.find((e) => covers(e, today));
  return now && !now.stopped ? now : null;
}
