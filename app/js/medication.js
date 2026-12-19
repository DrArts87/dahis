// Medicatie van een patiënt (docs/plans/2026-12-13-f2-gegevensmodel.md).
//
// Twee soorten records met `patient_id` in de versleutelde inhoud:
// - `med_agreement`: medicatieafspraak (NHG HIS-Referentiemodel). Wijzigen en
//   staken zijn een nieuwe afspraak die met `previous_id` naar haar voorganger
// wijst; een oude afspraak wordt nooit overschreven. Alle afspraken van
//   één middel hebben dezelfde `treatment_id` (de medicamenteuze behandeling).
// - `dispense_request`: verstrekkingsverzoek, het recept bij een afspraak.
//
// Codestelsels in de app, met tabelversie in het record:
// - NHG-Tabel 54 *Reden stoppen of wijzigen van voorschrift*, versie 5
//   (juni 2024); de sortering is de code (besluit U9).
// - NHG-Tabel 25 *Gebruiksvoorschrift*, versie 12, deel *Eenheden
//   gebruiksadvies*: code, eenheid in de G-Standaard en de hoeveelheid in die
// eenheid. Alleen de gegevens, in verwerkte vorm.
// De omschrijvingen staan in i18n/nl.js.
//
// De app rekent alleen de hoeveelheid uit (dosering × duur, naar boven
// afgerond op hele stuks), nooit de dosis: geen doseeradvies of medicatiebewaking (MDR).
// Alleen verzonnen voorbeelden in code, tests en documentatie (CLAUDE.md §1).
import { t } from './i18n.js';
import { CURRENT, codes, entry, text as naslagText } from './naslag.js';
import {
  own, isDataObject as isObject, readText, readDate, readRef, readAmount, readWhole, readVersion, addDays, daysBetween, formatAmount,
  isDateInRange,
} from './fields.js';
import { PATIENT_FIELDS, surname, initialsOf } from './patient.js';
import { PRESCRIBER_KEYS } from './prescriber.js';

// Gedeeld (fields.js); hier ook te importeren.
export { formatAmount };

export const AGREEMENT_KIND = 'med_agreement';
export const REQUEST_KIND = 'dispense_request';
export const MEDICATION_KINDS = Object.freeze([AGREEMENT_KIND, REQUEST_KIND]);
export const MEDICATION_SCHEMA = 1;

const k = (key) => key;

// --- NHG-Tabel 54 en 25 (naslag.js) -----------------------------------------------

export const STOP_REASON_VERSION = CURRENT.stop_reason;
// Code 17 'overig' vraagt een toelichting.
export const STOP_REASON_OTHER = '17';

// Codes van een tabelversie, in de volgorde van de tabel.
export function reasonCodes(version = STOP_REASON_VERSION) {
  return codes('stop_reason', version);
}

// Omschrijving van een code (in de tabelversie van het record), of null.
export function reasonText(code, version) {
  return naslagText('stop_reason', code, version);
}

export const UNIT_VERSION = CURRENT.unit;
// Restgroep: een eenheid die er niet bij staat, wordt `SK` stuk
// met een toelichting.
export const UNIT_OTHER = 'SK';

// Codes van een tabelversie, op omschrijving (zoals de tabel).
export function unitCodes(version = UNIT_VERSION) {
  const list = codes('unit', version);
  return list.sort((a, b) => unitText(a, version).localeCompare(unitText(b, version), 'nl'));
}

// Tekst van een eenheid; `many` voor het meervoud (een eigen toevoeging, niet
// uit de tabel).
export function unitText(code, version, many = false) {
  const u = entry('unit', code, version);
  return u ? (many ? u.many : u.text) : null;
}

// Rekent de app met deze eenheid? Zonder G-Standaardeenheid of hoeveelheid
// in de tabel rekent de app geen hoeveelheid uit.
export function unitCountable(code, version) {
  const u = entry('unit', code, version);
  return Boolean(u && u.gstd && u.factor);
}

// Voorgevulde doseereenheid uit de farmaceutische vorm van de naslag. Alleen
// vormen met één voor de hand liggende eenheid; bij inhalatie, injectie of
// poeder hangt de eenheid van het middel af, ook als de vorm een ander woord
// uit de lijst bevat (inhalatiepoeder in capsule, gel voor injectie): dan
// blijft het vak leeg. Strooipoeder is de afgesproken uitzondering. De
// eerste treffer wint: een bruistablet is geen tablet, een oogdruppel geen
// druppel.
export const FORM_NO_UNIT = Object.freeze(['inhalat', 'injectie', 'poeder']);
export const FORM_UNITS = Object.freeze([
  ['strooipoeder', 'CS'], ['bruistablet', 'BR'], ['oogdruppel', 'OG'], ['druppel', 'DR'], ['tablet', 'T'], ['capsule', 'C'],
  ['dragee', 'D'], ['zetpil', 'S'], ['ovule', 'OV'], ['klysma', 'KL'], ['pleister', 'PL'], ['kauwgom', 'KW'],
  ['zalf', 'ZA'], ['crème', 'CR'], ['creme', 'CR'], ['gel', 'GE'], ['lotion', 'LO'], ['shampoo', 'SH'],
  ['drank', 'ML'], ['stroop', 'ML'], ['neusspray', 'VU'],
]);

export function unitForForm(form, version = UNIT_VERSION) {
  if (typeof form !== 'string') return null;
  const lower = form.toLowerCase();
  const first = FORM_UNITS.find(([word]) => lower.includes(word));
  const hit = first && first[0] === 'strooipoeder' ? first
    : FORM_NO_UNIT.some((word) => lower.includes(word)) ? null : first;
  return hit && unitText(hit[1], version) ? hit[1] : null;
}

// --- Velden ---------------------------------------------------------------------------

const ATC_RE = /^[A-Z](?:\d{2}(?:[A-Z](?:[A-Z](?:\d{2})?)?)?)?$/;
export const MAX_AMOUNT = 10000;
export const MAX_QUANTITY = 100000;
export const MAX_TIMES = 24;
export const MAX_DURATION_DAYS = 366;
// Verstrekkingsduur bij een afspraak zonder einddatum en zonder vorig recept.
export const DEFAULT_DURATION_DAYS = 30;
// De apotheek op het verzoek is een momentopname van die van de patiënt.
const MAX_PHARMACY = PATIENT_FIELDS.find((f) => f.field === 'pharmacy').max;
const MAX_SUBSTANCES = 20;
export const DOSE_TYPES = Object.freeze(['frequency', 'dayparts']);
// Tijdseenheden van de frequentie: een selectie uit NHG-Tabel 25 versie 12
// (Tijdseenheden), met de memocode uit die tabel. `days` is de lengte voor
// de hoeveelheid; bij een maand of jaar is die niet vast, en vult de arts
// de hoeveelheid zelf in.
export const DOSE_PERIOD_TABLE = Object.freeze({
  day: Object.freeze({ code: 'D', days: 1, text: k('med.dose.per.day') }),
  other_day: Object.freeze({ code: 'O', days: 2, text: k('med.dose.per.other_day') }),
  week: Object.freeze({ code: 'W', days: 7, text: k('med.dose.per.week') }),
  two_weeks: Object.freeze({ code: 'WT', days: 14, text: k('med.dose.per.two_weeks') }),
  month: Object.freeze({ code: 'M', days: null, text: k('med.dose.per.month') }),
  three_months: Object.freeze({ code: 'MD', days: null, text: k('med.dose.per.three_months') }),
  year: Object.freeze({ code: 'J', days: null, text: k('med.dose.per.year') }),
});
export const DOSE_PERIODS = Object.freeze(Object.keys(DOSE_PERIOD_TABLE));
export const DAYPARTS = Object.freeze(['morning', 'noon', 'evening', 'night']);
export const PRODUCT_SOURCES = Object.freeze(['cbg', 'generic', 'free']);
// Hoe een afspraak uit de keten ging (MP9): annulled = geannuleerd voordat
// ze inging, erased = geschrapt na het ingaan, zonder recept (een
// vergissing). Een record van vóór dit veld is annulled.
export const CANCEL_TYPES = Object.freeze(['annulled', 'erased']);

const ERR = Object.freeze({
  required: k('dossier.error.required'),
  text: k('dossier.error.text'),
  choice: k('dossier.error.choice'),
  date: k('med.error.date'),
  agreementFuture: k('med.error.agreementFuture'),
  requestFuture: k('med.error.requestFuture'),
  unknown: k('dossier.error.unknown'),
  endBeforeStart: k('dossier.error.endBeforeStart'),
  number: k('med.error.number'),
  decimalComma: k('med.error.decimalComma'),
  unitMismatch: k('med.error.unitMismatch'),
  whole: k('med.error.whole'),
  durationPastEnd: k('med.error.durationPastEnd'),
  dayparts: k('med.error.dayparts'),
  unit: k('med.error.unit'),
  reasonRequired: k('med.error.reasonRequired'),
  reasonOnPrescription: k('med.error.reasonOnPrescription'),
  reasonNotAllowed: k('med.error.reasonNotAllowed'),
  reasonText: k('med.error.reasonText'),
  notWhenStopped: k('med.error.notWhenStopped'),
  stopNeedsPrevious: k('med.error.stopNeedsPrevious'),
  previous: k('med.error.previous'),
  previousStopped: k('med.error.previousStopped'),
  previousTaken: k('med.error.previousTaken'),
  previousCancelled: k('med.error.previousCancelled'),
  beforePrevious: k('med.error.beforePrevious'),
  beforeToday: k('med.error.beforeToday'),
  stepAfterPrevious: k('med.error.stepAfterPrevious'),
  choosePlace: k('med.error.choosePlace'),
  chooseLater: k('med.error.chooseLater'),
  agreement: k('med.error.agreement'),
  agreementStopped: k('med.error.agreementStopped'),
  agreementCancelled: k('med.error.agreementCancelled'),
  cancelStarted: k('med.error.cancelStarted'),
  agreementUnreadable: k('med.error.agreementUnreadable'),
  // Bij het opslaan in de controller: episode, keten na de wijziging,
  // bevestigen van te annuleren afspraken, corrigeren na een recept.
  episode: k('med.error.episode'),
  chain: k('med.error.chain'),
  confirmCancel: k('med.error.confirmCancel'),
  correctBlocked: k('med.error.correctBlocked'),
  productPrescribed: k('med.error.productPrescribed'),
});
export { ERR as MED_ERR };

// Alle foutteksten van de controles, voor de schermen.
export const MED_ERRORS = Object.freeze(Object.values(ERR));

// Foutcode uit fields.js -> tekstsleutel.
const CODE_ERR = Object.freeze({
  text: ERR.text, date: ERR.date, ref: ERR.unknown, number: ERR.number, decimalComma: ERR.decimalComma, whole: ERR.whole,
});

// Verzamelt waarden en fouten per veld (pad met punten: 'dose.amount').
class Collector {
  constructor() { this.errors = {}; }
  fail(path, error) { if (!this.errors[path]) this.errors[path] = error; }
  // Uitkomst van een lezer uit fields.js: fout, verplicht maar leeg, of de
  // waarde in `out`. `empty` is de lege waarde van die lezer ('' of null).
  take(out, field, r, { required, path, empty = '', missing = ERR.required }) {
    if (r.error) this.fail(path, CODE_ERR[r.error]);
    else if (r.value === empty && required) this.fail(path, missing);
    else if (r.value !== empty) out[field] = r.value;
  }
  text(out, src, field, max, { required = false, path = field } = {}) {
    this.take(out, field, readText(own(src, field), max), { required, path });
  }
  uuid(out, src, field, { required = false, path = field } = {}) {
    this.take(out, field, readRef(own(src, field)), { required, path, missing: ERR.unknown });
  }
  date(out, src, field, { required = false, path = field } = {}) {
    this.take(out, field, readDate(own(src, field)), { required, path });
  }
  amount(out, src, field, max, { required = false, path = field } = {}) {
    this.take(out, field, readAmount(own(src, field), max), { required, path, empty: null });
  }
  whole(out, src, field, min, max, { required = false, path = field } = {}) {
    this.take(out, field, readWhole(own(src, field), min, max), { required, path, empty: null });
  }
  // Eenheid uit NHG-Tabel 25 met tabelversie (standaard de huidige).
  unit(out, src, { path = 'unit' } = {}) {
    const code = readText(own(src, 'unit'), 4);
    const given = own(src, 'unit_version');
    const version = given === undefined || given === null || given === '' ? UNIT_VERSION : readVersion(given);
    if (code.error) { this.fail(path, ERR.unit); return; }
    if (code.value === '') { this.fail(path, ERR.required); return; }
    if (version === null || !entry('unit', code.value, version)) { this.fail(path, ERR.unit); return; }
    out.unit = code.value;
    out.unit_version = version;
  }
  done(data) {
    return Object.keys(this.errors).length ? { errors: this.errors } : { data };
  }
}

// --- Product (momentopname) ------------------------------------------------

// Een middel uit de naslag: een product (cbg) of een generiek middel
// (generic, stof, sterkte en vorm zonder fabrikant); anders vrije tekst.
function readProduct(c, src) {
  if (!isObject(src)) { c.fail('product', ERR.required); return null; }
  const out = {};
  const source = own(src, 'source');
  if (!PRODUCT_SOURCES.includes(source)) { c.fail('product.source', ERR.choice); return null; }
  out.source = source;
  const naslag = source !== 'free';
  if (naslag) c.date(out, src, 'source_version', { required: true, path: 'product.source_version' });
  if (source === 'cbg') c.text(out, src, 'registration', 40, { required: true, path: 'product.registration' });
  c.text(out, src, 'name', 200, { required: true, path: 'product.name' });
  if (naslag) {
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
    if (source === 'generic' && !out.substances && !c.errors['product.substances']) c.fail('product.substances', ERR.required);
  }
  c.text(out, src, 'form', 100, { path: 'product.form' });
  c.text(out, src, 'route', 100, { path: 'product.route' });
  if (naslag) {
    const atc = readText(own(src, 'atc'), 7);
    if (atc.error || (atc.value !== '' && !ATC_RE.test(atc.value.toUpperCase()))) c.fail('product.atc', ERR.text);
    else if (atc.value !== '') out.atc = atc.value.toUpperCase();
    c.text(out, src, 'atc_name', 200, { path: 'product.atc_name' });
    c.text(out, src, 'generic_key', 600, { required: source === 'generic', path: 'product.generic_key' });
  }
  c.text(out, src, 'strength', 100, { required: source === 'generic', path: 'product.strength' });
  if (own(src, 'opium') === true) out.opium = true;
  if (own(src, 'reason_required') === true) out.reason_required = true;
  return out;
}

// --- Dosering ---------------------------------------------------------------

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
  if (own(src, 'as_needed') === true) {
    out.as_needed = true;
    if (own(src, 'show_max') === true) out.show_max = true;
  }
  // Velden van de andere soort dosering vallen weg (alleen de eigen worden
  // gelezen). Ook `max_per_day` uit afspraken tot app 0.9.6: het maximum
  // volgt nu uit de dosering, zodat oude back-ups terug te zetten blijven.
  return out;
}

// De dosering zoals opslaan haar zou vastleggen, of null als opslaan haar
// afwijst; voor de voorvertoning, zodat die nooit meer of iets anders belooft.
export function checkDose(input) {
  const c = new Collector();
  const dose = readDose(c, input);
  return dose && !Object.keys(c.errors).length ? dose : null;
}

// --- Medicatieafspraak -------------------------------------------------------------------

// Uitkomst {data} of {errors} (pad -> tekstsleutel). `data` bevat alleen
// ingevulde velden; onbekende velden vallen weg.
// ctx:
// - today (jjjj-mm-dd): afspraakdatum niet later; de ingangsdatum mag elke
//   datum vooruit (zie startAhead voor de waarschuwing);
// - previous: {id, data} van de voorganger als `previous_id` is ingevuld:
//   zelfde patiënt en behandeling, niet gestaakt of geannuleerd, en de
//   opvolger begint niet eerder;
// - successorOf(id): geeft true als de voorganger al een opvolger heeft die
//   niet geannuleerd is (anders dan het record zelf, bij een correctie).
// `cancelled: true`: een afspraak die geannuleerd of geschrapt is
// (`cancel_type`); ze blijft bewaard, maar telt in de keten niet mee.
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
  if (own(src, 'cancelled') === true) {
    out.cancelled = true;
    const type = own(src, 'cancel_type');
    if (type !== undefined && type !== null) {
      if (CANCEL_TYPES.includes(type)) out.cancel_type = type;
      else c.fail('cancel_type', ERR.choice);
    }
  }
  if (stopped) {
    out.stopped = true;
    if (out.end_date !== undefined) { c.fail('end_date', ERR.notWhenStopped); delete out.end_date; }
    if (!out.previous_id && !c.errors.previous_id) c.fail('previous_id', ERR.stopNeedsPrevious);
  }
  if (ctx.today) {
    if (out.agreement_date && out.agreement_date > ctx.today) c.fail('agreement_date', ERR.agreementFuture);
  }
  if (out.end_date && out.start_date && out.end_date < out.start_date) c.fail('end_date', ERR.endBeforeStart);
  // Reden van wijzigen of stoppen (NHG-Tabel 54).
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
  } else if (version === null || !entry('stop_reason', code.value, version)) {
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
  // De keten: de voorganger hoort bij dezelfde patiënt en behandeling.
  if (out.previous_id && ctx.previous !== undefined) {
    const prev = ctx.previous;
    if (!prev || prev.id !== out.previous_id || !isObject(prev.data)
      || prev.data.patient_id !== out.patient_id || prev.data.treatment_id !== out.treatment_id) {
      c.fail('previous_id', ERR.previous);
    } else if (prev.data.stopped === true) {
      c.fail('previous_id', ERR.previousStopped);
    } else if (prev.data.cancelled === true) {
      c.fail('previous_id', ERR.previousCancelled);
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
// de dosering. Bij een stof waarvoor de wet de reden op het recept eist
// (`product.reason_required`), moet `reason_on_prescription` aan staan.
export function validateRequest(input, ctx = {}) {
  const src = isObject(input) ? input : {};
  const c = new Collector();
  const out = {};
  c.uuid(out, src, 'patient_id', { required: true });
  c.uuid(out, src, 'treatment_id', { required: true });
  c.uuid(out, src, 'agreement_id', { required: true });
  c.date(out, src, 'request_date', { required: true });
  c.whole(out, src, 'request_seq', 1, Number.MAX_SAFE_INTEGER);
  if (ctx.today && out.request_date && out.request_date > ctx.today) c.fail('request_date', ERR.requestFuture);
  c.amount(out, src, 'quantity', MAX_QUANTITY, { required: true });
  // Een nieuw verzoek (met ctx.today) vraagt hele stuks; opgeslagen
  // verzoeken met decimalen blijven leesbaar.
  if (ctx.today && out.quantity !== undefined && !Number.isInteger(out.quantity)) c.fail('quantity', ERR.whole);
  c.unit(out, src);
  c.whole(out, src, 'duration_days', 1, MAX_DURATION_DAYS);
  if (Number.isSafeInteger(ctx.maxDays) && out.duration_days > ctx.maxDays) c.fail('duration_days', ERR.durationPastEnd);
  c.text(out, src, 'pharmacy', MAX_PHARMACY);
  c.text(out, src, 'pharmacy_note', 200);
  if (own(src, 'reason_on_prescription') === true) out.reason_on_prescription = true;
  if (out.agreement_id && ctx.agreement !== undefined) {
    const a = ctx.agreement;
    if (!a || a.id !== out.agreement_id || !isObject(a.data)
      || a.data.patient_id !== out.patient_id || a.data.treatment_id !== out.treatment_id) {
      c.fail('agreement_id', ERR.agreement);
    } else if (a.data.stopped === true) {
      c.fail('agreement_id', ERR.agreementStopped);
    } else if (a.data.cancelled === true) {
      c.fail('agreement_id', ERR.agreementCancelled);
    } else {
      // De afspraak moet zelf geldig zijn volgens dezelfde regels als bij het
      // opslaan (zonder datumgrens), met een volledige dosering; anders geen
      // verzoek, en dus ook geen eenheidscontrole die overgeslagen wordt.
      const checked = a.valid === false ? null : validateAgreement(a.data).data;
      if (!checked || !checked.dose) {
        c.fail('agreement_id', ERR.agreementUnreadable);
      } else {
        if (out.unit && (checked.dose.unit !== out.unit || checked.dose.unit_version !== out.unit_version)) {
          // Zelfde eenheid als de dosering, zodat de hoeveelheid en de
          // berekening over hetzelfde gaan.
          c.fail('unit', ERR.unitMismatch);
        }
        if (checked.product && checked.product.reason_required && !out.reason_on_prescription) {
          c.fail('reason_on_prescription', ERR.reasonOnPrescription);
        }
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
    const v = readRef(own(data, f));
    if (!v.error && v.value !== '') ids[f] = v.value;
  }
  if (!ids.patient_id) return null;
  return { data: ids, valid: false };
}

// --- Corrigeren ---------------------------------------------------------------------

// Is er een recept (verstrekkingsverzoek) gemaakt bij deze afspraak? Eén
// regel voor alles wat dan niet meer mag: corrigeren, schrappen, verschuiven.
export function hasRequest(agreementId, items) {
  return firstRequestFor(agreementId, items) !== null;
}

// Het eerste verstrekkingsverzoek bij een afspraak, of null. Zolang er geen
// is, mag de afspraak gecorrigeerd worden; daarna niet meer: wat de apotheek
// kreeg, verandert niet stilletjes. Een verzoek dat niet te lezen is (zonder
// datum), telt ook mee.
export function firstRequestFor(agreementId, items) {
  const requests = (items || []).filter((it) => it && it.kind === REQUEST_KIND && isObject(it.data) && it.data.agreement_id === agreementId);
  if (!requests.length) return null;
  const date = (it) => it.data.request_date || '';
  return requests.slice().sort((a, b) => (date(a) && date(b) ? date(a).localeCompare(date(b)) : date(a) ? -1 : date(b) ? 1 : 0))[0];
}

// Het laatste verstrekkingsverzoek bij een afspraak (compareRequests), of null.
export function lastRequestOf(agreementId, items) {
  const requests = (items || []).filter((it) => it && it.kind === REQUEST_KIND && isObject(it.data) && it.data.agreement_id === agreementId);
  return requests.length ? requests.sort(compareRequests)[requests.length - 1] : null;
}

// Volgorde van verstrekkingsverzoeken, oudste eerst: op receptdatum, dan op
// volgnummer. De volgorde in het geheugen telt niet: na ontgrendelen worden
// records op id ingelezen. Verzoeken zonder volgnummer (vóór app 0.9.7)
// komen bij gelijke datum eerst, onderling op id.
export function compareRequests(a, b) {
  return (a.data.request_date || '').localeCompare(b.data.request_date || '')
    || (a.data.request_seq || 0) - (b.data.request_seq || 0)
    || a.id.localeCompare(b.id);
}

// Het volgnummer voor het volgende verzoek van een patiënt: één hoger dan
// het hoogste tot nu toe.
export function nextRequestSeq(patientId, items) {
  let max = 0;
  for (const it of items || []) {
    if (it && it.kind === REQUEST_KIND && isObject(it.data) && it.data.patient_id === patientId && Number.isSafeInteger(it.data.request_seq)) {
      max = Math.max(max, it.data.request_seq);
    }
  }
  return max + 1;
}

// Het laatste verstrekkingsverzoek van een behandeling (over alle afspraken
// in de keten), of null: de waarden van het vorige recept bij herhalen.
export function lastRequestFor(treatmentId, items) {
  let last = null;
  for (const it of items || []) {
    if (!it || it.kind !== REQUEST_KIND || it.valid === false || !isObject(it.data) || it.data.treatment_id !== treatmentId) continue;
    if (!last || compareRequests(it, last) > 0) last = it;
  }
  return last;
}

// De afspraak die bij herhalen een recept krijgt: van een actuele
// behandeling die van vandaag, van een geplande de eerstvolgende. null bij
// een gestopte, beëindigde of kapotte behandeling.
export function repeatAgreement(group, today) {
  const state = treatmentState(group, today);
  return state === 'active' || state === 'planned' ? focusAgreement(group, today) : null;
}

// --- Gebruiksvoorschrift en hoeveelheid -------------------------------------------------------

// De dosering als zin ("2 maal daags 1 tablet"), of '' zolang de dosering
// niet volledig is (zoals tijdens het invullen).
const positive = (n) => Number.isFinite(n) && n > 0;

function doseComplete(dose) {
  if (dose.type === 'frequency') return Number.isSafeInteger(dose.times) && dose.times > 0 && positive(dose.amount);
  if (dose.type === 'dayparts') return DAYPARTS.some((p) => positive(dose[p]));
  return false;
}

// `maxPerDay`: altijd "ten hoogste … per etmaal" erachter (Opiumwetrecept);
// anders alleen bij zo nodig met `show_max` het maximum per periode.
// `short`: "z.n." in plaats van "zo nodig", voor een korte regel.
// `inWords`: het maximum ook in letters ("4 (vier)"), zoals op het
// Opiumwetblad naast de hoeveelheid.
export function doseText(dose, { maxPerDay = false, short = false, inWords = false } = {}) {
  if (!isObject(dose)) return '';
  const many = (n) => n > 1;
  let text;
  if (!doseComplete(dose)) return '';
  if (dose.type === 'frequency') {
    const unitName = unitText(dose.unit, dose.unit_version, many(dose.amount));
    if (!unitName) return '';
    const period = DOSE_PERIOD_TABLE[dose.per];
    if (!period) return '';
    text = t(period.text, {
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
  if (dose.as_needed) text = t(short ? k('med.dose.asNeededShort') : k('med.dose.asNeeded'), { dose: text });
  const max = maxPerDay ? { amount: maxPerDose(dose), per: k('med.max.per.etmaal') }
    : dose.as_needed && dose.show_max ? { amount: maxPerDose(dose), per: MAX_PER[dose.type === 'dayparts' ? 'day' : dose.per] }
      : null;
  if (!max || !max.amount || !max.per) return text;
  return t('med.dose.max', {
    dose: text, max: inWords ? amountWithWords(max.amount) : formatAmount(max.amount),
    unit: unitText(dose.unit, dose.unit_version, many(max.amount)), per: t(max.per),
  });
}

// "20 (twintig)"; zonder letters als het geen geheel getal is.
export function amountWithWords(n) {
  const words = amountInWords(n);
  return words ? t('rx.amountWords', { n: formatAmount(n), words }) : formatAmount(n);
}

const MAX_PER = Object.freeze({
  day: k('med.max.per.day'), other_day: k('med.max.per.other_day'), week: k('med.max.per.week'), two_weeks: k('med.max.per.two_weeks'),
  month: k('med.max.per.month'), three_months: k('med.max.per.three_months'), year: k('med.max.per.year'),
});

// Het maximum dat de dosering toestaat: aantal keer × per keer, of bij
// dagdelen hun som. Per periode van de dosering; als bovengrens per etmaal
// geldt hetzelfde getal, want de hele gift van een periode kan op één dag
// vallen. null als de dosering niet volledig is.
export function maxPerDose(dose) {
  if (!isObject(dose) || !doseComplete(dose)) return null;
  const milli = (n) => Math.round(n * 1000);
  if (dose.type === 'frequency') return milli(dose.amount) * dose.times / 1000;
  return DAYPARTS.reduce((s, p) => s + (Number.isFinite(dose[p]) ? milli(dose[p]) : 0), 0) / 1000;
}

// Hoeveelheid per dag in duizendsten, als breuk {num, den}; null als het
// niet te berekenen is. Zo nodig telt als de volle dosering.
function dailyMilli(dose) {
  if (!isObject(dose)) return null;
  const milli = (n) => Math.round(n * 1000);
  if (dose.type === 'frequency') {
    const period = DOSE_PERIOD_TABLE[dose.per];
    if (!period || !period.days || !Number.isFinite(dose.amount) || !Number.isSafeInteger(dose.times)) return null;
    return { num: milli(dose.amount) * dose.times, den: period.days };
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

// Hoeveelheid voor `days` dagen: dosering × duur, naar boven afgerond op
// een geheel getal (ook bij een eenheid als milliliter: de apotheek telt in
// hele eenheden), in de eenheid van de dosering. null bij staken, zonder
// dosering, bij een eenheid zonder G-Standaardeenheid of hoeveelheid (de
// arts vult zelf in), bij een ongeldige duur, en bij zo nodig: hoeveel er
// nodig is, weet alleen de arts. Ook null als de uitkomst meer is dan
// MAX_QUANTITY: dan vult de arts de hoeveelheid zelf in.
export function quantityFor(dose, days) {
  if (!isObject(dose) || dose.as_needed || !unitCountable(dose.unit, dose.unit_version)) return null;
  if (!Number.isSafeInteger(days) || days < 1 || days > MAX_DURATION_DAYS) return null;
  const d = dailyMilli(dose);
  if (!d) return null;
  const quantity = Math.ceil((d.num * days) / (d.den * 1000));
  if (quantity <= 0 || quantity > MAX_QUANTITY) return null;
  return quantity;
}

// De laatste gebruiksdag van een afspraak in haar keten: de einddatum, of
// de dag vóór de ingangsdatum van een opvolger of geplande staking als die
// eerder valt (effectivePeriods). Zonder keten de einddatum; null is
// onbepaald.
export function lastUseDay(group, agreement) {
  const entry = group && !group.problem ? group.chain.find((e) => e.id === agreement.id) : null;
  if (entry) return entry.to;
  return isObject(agreement.data) && agreement.data.end_date ? agreement.data.end_date : null;
}

export const END_REASONS = Object.freeze(['temporary', 'stop', 'change']);

// Waarom een stap in haar keten eindigt: 'temporary' (de eigen einddatum),
// 'stop' (een geplande stop erna) of 'change' (een volgende stap); null
// zonder einde. Vallen de eigen einddatum en de dag vóór de volgende stap
// samen, dan telt de einddatum: die heeft de voorschrijver zelf gekozen.
export function endReason(group, entry) {
  if (!group || group.problem || !entry || entry.stopped || entry.to === null) return null;
  if (isObject(entry.data) && entry.data.end_date === entry.to) return 'temporary';
  const at = group.chain.findIndex((e) => e.id === entry.id);
  const next = at >= 0 ? group.chain[at + 1] : null;
  if (!next) return null;
  return next.stopped ? 'stop' : 'change';
}

// Hoeveel dagen een recept bij een afspraak hooguit mag dekken, op `today`:
// vanaf de ingangsdatum (of vandaag als de afspraak al loopt) tot en met
// `lastDay`, en nooit meer dan MAX_DURATION_DAYS. 0 als er geen dag over is.
export function durationLimit(agreement, today, lastDay) {
  if (!isObject(agreement) || !agreement.start_date) return 0;
  if (!lastDay) return MAX_DURATION_DAYS;
  const from = agreement.start_date > today ? agreement.start_date : today;
  return Math.max(0, Math.min(daysBetween(from, lastDay) + 1, MAX_DURATION_DAYS));
}

// De voorgestelde verstrekkingsduur bij een afspraak, op `today`:
// - de duur van het vorige recept als die er is (herhaalrecept);
// - anders bij een laatste gebruiksdag de dagen van de ingangsdatum tot en
//   met die dag;
// - anders DEFAULT_DURATION_DAYS.
// Nooit voorbij `lastDay` (zie durationLimit). null als er geen dag over is
// of de afspraak geen bruikbare datums heeft.
export function proposedDuration(agreement, today, previousDays = null, lastDay = agreement && agreement.end_date) {
  if (!isObject(agreement) || !agreement.start_date) return null;
  const wanted = Number.isSafeInteger(previousDays) && previousDays >= 1 ? previousDays
    : lastDay ? daysBetween(agreement.start_date, lastDay) + 1
      : DEFAULT_DURATION_DAYS;
  const days = Math.min(wanted, durationLimit(agreement, today, lastDay || null));
  return days >= 1 ? days : null;
}

// Beginwaarden op het receptscherm: de voorgestelde verstrekkingsduur en de
// hoeveelheid daarbij. Met een vorig recept (herhalen) diens duur, en bij
// zo nodig diens hoeveelheid; zonder vorig recept blijft die bij zo nodig
// leeg (de arts vult haar in). Leeg is ''.
export function prescriptionStart(agreement, today, previous = null, lastDay = agreement.end_date) {
  const prev = previous && isObject(previous.data) ? previous.data : null;
  const days = proposedDuration(agreement, today, prev ? prev.duration_days : null, lastDay);
  let quantity = null;
  if (agreement.dose && agreement.dose.as_needed) quantity = prev && Number.isSafeInteger(prev.quantity) ? prev.quantity : null;
  else if (days) quantity = quantityFor(agreement.dose, days);
  return { days: days || '', quantity: quantity === null ? '' : quantity };
}

// --- Recept ------------------------------------------------------------------------------

const ONES = ['', 'een', 'twee', 'drie', 'vier', 'vijf', 'zes', 'zeven', 'acht', 'negen',
  'tien', 'elf', 'twaalf', 'dertien', 'veertien', 'vijftien', 'zestien', 'zeventien', 'achttien', 'negentien'];
const TENS = ['', '', 'twintig', 'dertig', 'veertig', 'vijftig', 'zestig', 'zeventig', 'tachtig', 'negentig'];

function belowHundred(n) {
  if (n < 20) return ONES[n];
  const unit = n % 10;
  if (!unit) return TENS[Math.floor(n / 10)];
  // Trema als "en" op een e volgt: tweeëntwintig, drieëndertig.
  const and = ONES[unit].endsWith('e') ? 'ën' : 'en';
  return ONES[unit] + and + TENS[Math.floor(n / 10)];
}

function belowThousand(n) {
  const hundreds = Math.floor(n / 100);
  const rest = belowHundred(n % 100);
  if (!hundreds) return rest;
  return (hundreds === 1 ? '' : ONES[hundreds]) + 'honderd' + rest;
}

// Een geheel getal van 1 tot en met MAX_QUANTITY in letters, zoals de
// Opiumwet op het recept vraagt ("twintig", "honderdvijfentwintig",
// "tweeduizend vijfhonderd"); na "duizend" een spatie (Taalunie). Een los
// woord "een" krijgt accenten ("één", "duizend één"), zodat het niet als
// lidwoord te lezen is; in een samenstelling ("eenentwintig") niet. null
// voor iets anders.
export function amountInWords(n) {
  if (!Number.isSafeInteger(n) || n < 1 || n > MAX_QUANTITY) return null;
  const thousands = Math.floor(n / 1000);
  const rest = n % 1000 === 1 ? 'één' : belowThousand(n % 1000);
  if (!thousands) return rest;
  const head = (thousands === 1 ? '' : belowThousand(thousands)) + 'duizend';
  return rest ? head + ' ' + rest : head;
}

// De gegevens die op een recept verplicht zijn en ontbreken, als veldnamen
// van patiënt en voorschrijver; leeg als alles er is. Een recept zonder deze
// gegevens wordt geweigerd, daarom gaat het receptscherm dan niet open.
// `patient` en `prescriber` zijn de gelezen gegevens (readPatient,
// readPrescriber).
export function prescriptionBlockers(patient, prescriber) {
  const p = isObject(patient) ? patient : {};
  const v = isObject(prescriber) ? prescriber : {};
  const filled = (value) => typeof value === 'string' && value !== '';
  const patientMissing = [
    ['family_name', surname(p)], ['initials', initialsOf(p)], ['birth_date', p.birth_date],
    ['address', p.address], ['postcode', p.postcode], ['city', p.city],
  ].filter(([, value]) => !filled(value)).map(([field]) => field);
  return { patient: patientMissing, prescriber: PRESCRIBER_KEYS.filter((key) => !filled(v[key])) };
}

// Hoeveel middelen samen op één gewoon blad passen, met kop, patiënt en
// handtekening op hetzelfde A4. Gemeten in Chromium (afdrukweergave) met het
// slechtste geval: naam en reden van 200 tekens, zo nodig met maximum, een
// herdruk. Bij 4 viel de onderkant van het blad weg; het blad snijdt af
// (overflow: hidden) in plaats van door te lopen naar een volgende pagina.
export const LINES_PER_SHEET = 3;

// Verdeelt de regels van één recept over bladen: gewone middelen samen,
// per LINES_PER_SHEET; elk Opiumwetmiddel op een eigen blad (Opiumwetbesluit
// art. 3 lid 1). `isOpium(line)` zegt of een regel onder de Opiumwet valt.
// Uitkomst: [{opium, lines}], eerst de gewone bladen, in de volgorde van
// de regels.
export function planSheets(lines, isOpium) {
  const plain = lines.filter((line) => !isOpium(line));
  const sheets = [];
  for (let i = 0; i < plain.length; i += LINES_PER_SHEET) sheets.push({ opium: false, lines: plain.slice(i, i + LINES_PER_SHEET) });
  for (const line of lines) if (isOpium(line)) sheets.push({ opium: true, lines: [line] });
  return sheets;
}

// --- Effectieve periode ----------------------------------------------------------------

// Problemen in een keten: gemeld, niet geraden.
export const CHAIN_PROBLEMS = Object.freeze(['invalid', 'no_start', 'two_starts', 'unknown_previous', 'two_successors', 'loop', 'after_stop', 'order', 'after_cancelled']);

// Per behandeling de afspraken in volgorde, elk met de periode waarin ze
// gelden. `agreements`: [{id, data, valid?}] van één patiënt.
// Uitkomst: [{treatmentId, problem, chain: [{id, data, from, to, stopped}],
// cancelled: [{id, data}]}], gesorteerd op de ingangsdatum van de eerste
// afspraak. Vervallen afspraken staan alleen in `cancelled` (op
// ingangsdatum); een afspraak die op een geannuleerde afspraak volgt, is een
// probleem, want annuleren gaat altijd met alles wat erna gepland stond.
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
  const first = (g) => (g.chain.length ? g.chain[0].from : (g.all[0] && g.all[0].data.start_date) || '');
  out.sort((a, b) => first(a).localeCompare(first(b)) || a.treatmentId.localeCompare(b.treatmentId));
  return out.map(({ treatmentId, problem, chain, cancelled }) => ({ treatmentId, problem, chain, cancelled }));
}

function chainOf(treatmentId, list) {
  const all = list.slice().sort((a, b) => (a.data.start_date || '').localeCompare(b.data.start_date || '') || a.id.localeCompare(b.id));
  const cancelled = all.filter((a) => a.valid !== false && a.data.cancelled === true).map((a) => ({ id: a.id, data: a.data }));
  const items = all.filter((a) => !(a.valid !== false && a.data.cancelled === true));
  const fail = (problem) => ({ treatmentId, problem, chain: [], cancelled, all });
  if (all.some((a) => a.valid === false)) return fail('invalid');
  const cancelledIds = new Set(cancelled.map((a) => a.id));
  if (items.some((a) => cancelledIds.has(a.data.previous_id))) return fail('after_cancelled');
  if (!items.length) return { treatmentId, problem: null, chain: [], cancelled, all };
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
  return { treatmentId, problem: null, chain, cancelled, all };
}

// Toestand van een behandeling op `today`: 'active' (een afspraak geldt),
// 'planned' (de eerstvolgende afspraak begint later), 'stopped' (gestaakt),
// 'ended' (einddatum voorbij), 'cancelled' (alle afspraken geannuleerd
// of geschrapt) of 'problem' (keten niet te volgen).
export const TREATMENT_STATES = Object.freeze(['active', 'planned', 'stopped', 'ended', 'cancelled', 'problem']);

// Een afspraak die op haar eigen ingangsdatum is vervangen, geldt geen dag.
function lasts(entry) {
  return entry.to === null || entry.from <= entry.to;
}

function covers(entry, today) {
  return lasts(entry) && entry.from <= today && (entry.to === null || today <= entry.to);
}

export function treatmentState(group, today) {
  if (group && !group.problem && !group.chain.length && group.cancelled && group.cancelled.length) return 'cancelled';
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

// De afspraak waar overzicht, scherm en knoppen over gaan: die van `today`,
// anders de eerstvolgende geplande, anders de laatste die niet gestopt is.
// Null bij een probleem of als er geen is.
export function focusAgreement(group, today) {
  if (!group || group.problem || !group.chain.length) return null;
  const now = currentAgreement(group, today);
  if (now) return now;
  const next = group.chain.find((e) => !e.stopped && e.from > today);
  if (next) return next;
  const live = group.chain.filter((e) => !e.stopped);
  return live.length ? live[live.length - 1] : null;
}

// Hetzelfde middel: dezelfde velden met dezelfde waarden, in welke volgorde
// ook; of een generiek middel en een product uit dezelfde groep van de
// naslag (generic_key), want de behandeling hoort bij stof, sterkte, vorm
// en weg, niet bij de fabrikant. Een middel in vrije tekst alleen exact.
export function sameProduct(a, b) {
  const canon = (p) => JSON.stringify(Object.keys(p || {}).sort().map((key) => [key, p[key]]));
  if (canon(a) === canon(b)) return true;
  const key = (p) => (p && p.source !== 'free' && typeof p.generic_key === 'string' && p.generic_key) || null;
  return key(a) !== null && key(a) === key(b);
}

// De staking die na `today` ingaat, of null.
export function plannedStop(group, today) {
  if (!group || group.problem || !group.chain.length) return null;
  const last = group.chain[group.chain.length - 1];
  return last.stopped && last.from > today ? last : null;
}

// Dezelfde stopdatum en reden als de geplande staking `stop`: opslaan
// verandert dan niets. `reason` bevat reason_code en reason_text zoals in
// het formulier.
export function sameStop(stop, startDate, reason) {
  if (!stop || stop.from !== startDate) return false;
  const text = (v) => (typeof v === 'string' ? v.trim() : '');
  return text(reason.reason_code) === text(stop.data.reason_code) && text(reason.reason_text) === text(stop.data.reason_text);
}

// Waar een nieuwe afspraak (wijzigen of stoppen) per `startDate` aan hangt.
// De voorganger is de laatste afspraak die vóór `startDate` begint, of de
// eerste als er geen eerdere is; alles wat daarna gepland staat, wordt geannuleerd.
// Een afspraak die op `startDate` begint en op `today` al geldt, is de
// voorganger: ze is ingegaan en kan niet meer worden geannuleerd. Een afspraak die op
// `today` al is ingegaan, annuleert de app niet: dan `error`. Bij
// `stopping` is een geplande staking nooit de voorganger: een nieuwe
// stopdatum vervangt haar, ook als die later ligt. Uitkomst
// {previous, cancel: [entries], error}.
export function planSuccessor(group, startDate, today, { stopping = false } = {}) {
  if (!group || group.problem || !group.chain.length) return { previous: null, cancel: [], error: ERR.previous };
  const chain = group.chain;
  const end = stopping && plannedStop(group, today) ? chain.length - 1 : chain.length;
  let at = 0;
  for (let i = 1; i < end; i++) if (chain[i].from < startDate || (chain[i].from === startDate && chain[i].from <= today)) at = i;
  const previous = chain[at];
  const cancel = chain.slice(at + 1);
  if (previous.stopped) return { previous: null, cancel: [], error: ERR.previousStopped };
  if (cancel.some((e) => e.from <= today)) return { previous: null, cancel: [], error: ERR.cancelStarted };
  return { previous, cancel, error: null };
}

// De geannuleerde of geschrapte afspraken die zichtbaar blijven: die met een
// recept, zodat te zien is waar dat recept bij hoort. De rest staat alleen
// nog in het dossier log en bij Eerdere versies.
export function cancelledWithRequest(group, items) {
  return group && group.cancelled ? group.cancelled.filter((c) => hasRequest(c.id, items)) : [];
}

// De knoppen om een afspraak te beëindigen (MP9): nog niet ingegaan →
// annuleren; ingegaan met recept → stoppen; ingegaan zonder recept → stoppen
// (de patiënt gebruikte het middel) of schrappen (een vergissing).
export const END_ACTIONS = Object.freeze(['annul', 'stop', 'erase']);

export function endActions(entry, today, withRequest) {
  if (!entry) return [];
  if (entry.from > today) return ['annul'];
  return withRequest ? ['stop'] : ['stop', 'erase'];
}

// --- Kiezen in de keten -------------------------------------------------------------------

// Wat er met de stappen na een gewijzigde stap gebeurt: meeschuiven (zelfde
// afstand), laten staan (wat binnen de nieuwe stap zou beginnen, wordt
// geannuleerd) of allemaal annuleren.
export const LATER_CHOICES = Object.freeze(['shift', 'keep', 'annul']);
// Bij annuleren of schrappen van een stap: alles hierna ook annuleren (de
// behandeling stopt), de stappen hierna naar voren, of laten staan.
export const CANCEL_CHOICES = Object.freeze(['annul', 'forward', 'keep']);
// Wijzigen van een geplande stap met een latere ingangsdatum: de stap
// verplaatsen, of een nieuwe stap erna invoegen.
export const CHANGE_PLACES = Object.freeze(['replace', 'insert']);

// De stappen die je in het Verloop kunt kiezen: de lopende en de geplande,
// geen staking.
export function selectableStep(entry, today) {
  return Boolean(entry) && !entry.stopped && lasts(entry) && (entry.to === null || entry.to >= today);
}

function shiftData(data, delta) {
  if (!delta) return null;
  const out = { start_date: addDays(data.start_date, delta) };
  if (data.end_date) out.end_date = addDays(data.end_date, delta);
  return out;
}

// Een stap die de eerste wordt, heeft geen voorganger en dus ook geen reden
// van wijzigen: die reden ging over een afspraak die er niet meer is.
const AS_ROOT = Object.freeze({ previous_id: null, reason_code: null, reason_version: null, reason_text: null });

// Eén plan voor alles wat een keuze in de keten verandert, zonder te schrijven.
// `action`:
// - {type: 'change', targetId, startDate, endDate, place, later}: wijzigen
//   vanaf `startDate` (een nieuwe afspraak; bij `place` 'replace' wordt
//   de gekozen stap geannuleerd, bij 'insert' komt de nieuwe erna);
// - {type: 'cancel', targetId, later}: annuleren of schrappen van de stap.
// `withRequest(id)` zegt of er bij een afspraak een recept is; zo'n stap
// verschuift niet (alleen de voorganger mag veranderen).
// Uitkomst:
// - `previous`: de voorganger van de nieuwe afspraak (alleen bij change);
// - `cancel`: de afspraken die geannuleerd worden, de gekozen stap voorop
//   als die meegaat;
// - `updates`: [{entry, changes}] nieuwe versies van latere stappen;
//   `previous_id: NEW_STEP` staat voor de id van de nieuwe afspraak;
// - `stopAt` en `stopAfter`: bij annuleren met alles hierna en een stap
//   ervoor: de datum waarop de behandeling stopt, en de stap waarop de
//   stopafspraak volgt;
// - `places`, `choices` (beschikbare keuzes), `blocked` (de stap met recept
//   die meeschuiven of naar voren tegenhoudt), `place`, `later` (de keuze
//   die geldt) en `needs` ('place' of 'later' als er nog gekozen moet
//   worden); `error` bij een datum of keten die niet kan.
export const NEW_STEP = 'new-step';
export const STOP_STEP = 'stop-step';

export function planShift(group, action, today, { withRequest = () => false } = {}) {
  const none = (error) => ({ previous: null, cancel: [], updates: [], stopAt: null, places: [], choices: [], blocked: null, place: null, later: null, needs: null, error });
  if (!group || group.problem || !action) return none(ERR.previous);
  const chain = group.chain;
  const t = chain.findIndex((e) => e.id === action.targetId);
  const target = chain[t];
  if (t < 0 || !selectableStep(target, today)) return none(ERR.previous);
  const later = chain.slice(t + 1);
  const before = t > 0 ? chain[t - 1] : null;
  return action.type === 'cancel'
    ? cancelShift(target, before, later, action, today, withRequest, none)
    : changeShift(target, before, later, action, today, withRequest, none);
}

function changeShift(target, before, later, action, today, withRequest, none) {
  const start = action.startDate;
  if (!start) return none(ERR.required);
  if (start < today) return none(ERR.beforeToday);
  const started = target.from <= today;
  let places;
  if (started) places = ['insert'];
  else places = start > target.from ? ['replace', 'insert'] : ['replace'];
  const place = places.length === 1 ? places[0] : (places.includes(action.place) ? action.place : null);
  const base = { previous: null, cancel: [], updates: [], stopAt: null, places, choices: [], blocked: null, place, later: null, needs: null, error: null };
  if (!place) return Object.assign(base, { needs: 'place' });
  // Verplaatsen van de eerste stap: de nieuwe stap wordt de eerste
  // afspraak van de behandeling, zonder voorganger (previous null).
  const previous = place === 'replace' ? before : target;
  if (place === 'replace' && before && start <= before.from) return none(ERR.stepAfterPrevious);
  if (place === 'insert' && start < target.from) return none(ERR.beforePrevious);
  base.previous = previous;
  if (place === 'replace') base.cancel.push(target);
  if (!later.length) return base;
  const end = action.endDate || null;
  let delta = null;
  if (place === 'replace') delta = daysBetween(target.from, start);
  else if (end) delta = daysBetween(later[0].from, addDays(end, 1));
  const moving = delta ? later.filter((e) => withRequest(e.id)) : [];
  const shiftOk = delta !== null && !moving.length;
  const limit = end && end > start ? end : start;
  const inside = later.filter((e) => e.from <= limit);
  base.choices = (shiftOk ? ['shift'] : []).concat(['keep', 'annul']);
  base.blocked = delta !== null && moving.length ? moving[0] : null;
  // Alleen de dosering van een geplande stap: niets schuift en er valt
  // niets binnen de nieuwe stap, dus er is niets te kiezen.
  if (place === 'replace' && delta === 0 && !inside.length) {
    base.choices = [];
    base.updates.push({ entry: later[0], changes: { previous_id: NEW_STEP } });
    return base;
  }
  // Standaard meeschuiven; kan dat niet, dan laten staan.
  let choice = LATER_CHOICES.includes(action.later) && base.choices.includes(action.later) ? action.later : null;
  if (!choice) choice = shiftOk ? 'shift' : 'keep';
  base.later = choice;
  if (choice === 'annul') {
    base.cancel.push(...later);
    return base;
  }
  const survivors = choice === 'keep' ? later.filter((e) => e.from > limit) : later;
  if (choice === 'keep') base.cancel.push(...inside);
  for (const e of survivors) {
    const changes = Object.assign({}, choice === 'shift' ? shiftData(e.data, delta) : null);
    if (e === survivors[0]) changes.previous_id = NEW_STEP;
    if (Object.keys(changes).length) base.updates.push({ entry: e, changes });
  }
  return base;
}

function cancelShift(target, before, later, action, today, withRequest, none) {
  const base = { previous: null, cancel: [target], updates: [], stopAt: null, places: [], choices: [], blocked: null, place: null, later: null, needs: null, error: null };
  if (!later.length) return base;
  // Alleen een geplande stop hierna en geen stap ervoor: zonder de gekozen
  // stap zou de stop de eerste afspraak worden, en dat kan niet. Hij gaat
  // mee, zonder keuze.
  if (!before && later.every((e) => e.stopped)) {
    base.cancel.push(...later);
    return base;
  }
  const from = target.from > today ? target.from : today;
  const delta = daysBetween(later[0].from, from);
  const moving = delta ? later.filter((e) => withRequest(e.id)) : [];
  base.choices = ['annul'].concat(moving.length ? [] : ['forward'], ['keep']);
  base.blocked = moving.length ? moving[0] : null;
  const choice = CANCEL_CHOICES.includes(action.later) && base.choices.includes(action.later) ? action.later : null;
  if (!choice) return Object.assign(base, { needs: 'later' });
  base.later = choice;
  if (choice === 'annul') {
    base.cancel.push(...later);
    if (before) Object.assign(base, { stopAt: from, stopAfter: before });
    return base;
  }
  later.forEach((e, i) => {
    const changes = Object.assign({}, choice === 'forward' ? shiftData(e.data, delta) : null);
    if (i === 0) Object.assign(changes, before ? { previous_id: before.id } : AS_ROOT);
    if (Object.keys(changes).length) base.updates.push({ entry: e, changes });
  });
  return base;
}

// De data van een latere stap na het plan: de wijzigingen erin, met de id
// van de nieuwe afspraak voor NEW_STEP; een veld met null valt weg.
export function shiftedData(data, changes, newId) {
  const out = Object.assign({}, data);
  for (const [key, value] of Object.entries(changes)) {
    if (value === null) delete out[key];
    else out[key] = key === 'previous_id' && value === NEW_STEP ? newId : value;
  }
  return out;
}

// De keten zoals hij na `plan` wordt: geannuleerde stappen eruit, latere
// stappen met hun nieuwe datums of voorganger, de nieuwe stap (`newData`,
// met id NEW_STEP) en bij `stopAt` een stop. null als de keten niet klopt.
export function chainAfterPlan(group, plan, newData = null) {
  const cancelIds = new Set(plan.cancel.map((e) => e.id));
  const updates = new Map(plan.updates.map((u) => [u.entry.id, u.changes]));
  const list = group.chain.filter((e) => !cancelIds.has(e.id))
    .map((e) => ({ id: e.id, valid: true, data: updates.has(e.id) ? shiftedData(e.data, updates.get(e.id), NEW_STEP) : e.data }));
  if (newData) list.push({ id: NEW_STEP, valid: true, data: newData });
  if (plan.stopAt) {
    const prev = plan.stopAfter;
    list.push({ id: STOP_STEP, valid: true, data: { treatment_id: prev.data.treatment_id, previous_id: prev.id, start_date: plan.stopAt, stopped: true } });
  }
  const [after] = effectivePeriods(list);
  return after && !after.problem ? after : null;
}

// De laatste dag die een verstrekkingsverzoek dekt: vanaf de receptdatum, of
// de ingangsdatum van de afspraak als die later is, `duration_days` dagen.
export function coveredUntil(request, agreementData) {
  const d = request && isObject(request.data) ? request.data : null;
  if (!d || !d.request_date || !Number.isSafeInteger(d.duration_days)) return null;
  const start = isObject(agreementData) && agreementData.start_date > d.request_date ? agreementData.start_date : d.request_date;
  return addDays(start, d.duration_days - 1);
}

// Stappen die na een wijziging langer lopen dan voorheen én langer dan hun
// laatste recept dekt: [{entry, until}], met `entry` uit `after`. Alleen een
// melding voor de voorschrijver; de hoeveelheid of dosering wordt niet
// beoordeeld. Een stap die al open liep (zonder einde), wordt niet langer.
export function shortages(group, after, items) {
  if (!group || !after) return [];
  const out = [];
  for (const entry of after.chain) {
    const before = group.chain.find((e) => e.id === entry.id);
    if (!before || entry.stopped || !before.to || (entry.to && entry.to <= before.to)) continue;
    const until = coveredUntil(lastRequestOf(entry.id, items), entry.data);
    if (until && (!entry.to || entry.to > until)) out.push({ entry, until });
  }
  return out;
}

// Waarschuwing bij een ingangsdatum na `today`: {date, days}, anders null.
// Geen grens: alleen het aantal dagen maakt een typefout zichtbaar.
export function startAhead(startDate, today) {
  const days = daysBetween(today, startDate);
  return days > 0 ? { date: startDate, days } : null;
}

// --- Vaak voorgeschreven ----------------------------------------------------------------

// Eén record per installatie, zoals de teller van de patiëntnummers:
// {groups: {sleutel: {n, last}}}. De sleutel komt uit countKeyOf
// (medicines.js); er staat niets van een patiënt in. Bijgewerkt in dezelfde
// transactie als een nieuwe behandeling; gaat mee in de back-up.
export const PRESCRIBE_COUNT_KIND = 'prescribe_count';
export const PRESCRIBE_COUNT_SCHEMA = 1;
const COUNT_KEY_MAX = 1200;
const COUNT_MAX = 1000000;

// "__proto__" als gewone sleutel zou bij toewijzen het prototype zetten.
function isCountKey(key) {
  return typeof key === 'string' && key.length > 0 && key.length <= COUNT_KEY_MAX && key !== '__proto__';
}

function isCount(v) {
  return isObject(v) && Number.isSafeInteger(v.n) && v.n >= 1 && v.n <= COUNT_MAX && isDateInRange(v.last);
}

// De geldige tellingen uit de opslag; een ongeldige of onbekende waarde
// valt weg, een ontbrekend record geeft geen tellingen.
export function readPrescribeCounts(data) {
  const out = {};
  const groups = isObject(data) && isObject(data.groups) ? data.groups : {};
  for (const key of Object.keys(groups)) {
    if (isCountKey(key) && isCount(groups[key])) out[key] = { n: groups[key].n, last: groups[key].last };
  }
  return out;
}

// Nieuwe tellingen met één voorschrift erbij; zonder sleutel (vrije tekst)
// null: er verandert niets.
export function withPrescribed(counts, key, date) {
  if (!isCountKey(key)) return null;
  const was = own(counts, key);
  return Object.assign({}, counts, { [key]: { n: Math.min(COUNT_MAX, (was ? was.n : 0) + 1), last: date } });
}
