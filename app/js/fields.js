// Gedeelde regels voor invoer en opgeslagen velden
// (docs/plans/2026-12-13-invoerregels.md).
//
// Eén plek per regel: wat een geldig teken is, hoe tekst wordt opgeschoond,
// wat een geldige datum, getal of verwijzing is, en hoe een formulier zijn
// beginwaarden en invoer samenstelt. De modules (patient.js, prescriber.js,
// dossier.js, medication.js) houden alleen hun eigen velden, grenzen en
// teksten. Een lezer geeft {value} of {error: <code>} met een vaste code
// ('text', 'date', 'ref', 'number', 'decimalComma', 'whole'); de module
// zet die om in haar eigen tekstsleutel.
//
// Bewust anders (met een test die het verschil vastlegt): de lezer van het
// CBG-bestand in medicines.js (tab en regeleinde horen bij het bestand) en
// de titels van de ICPC-naslag in naslag.js (alleen trimmen).
//
// Alleen verzonnen voorbeelden in code, tests en documentatie (CLAUDE.md §1).
import { uuidOf } from './crypto.js';

// --- Objecten -------------------------------------------------------------------------

// Eigen veld van een object (niet uit het prototype), anders undefined.
export function own(src, key) {
  return src !== null && typeof src === 'object' && Object.prototype.hasOwnProperty.call(src, key) ? src[key] : undefined;
}

export function hasOwn(src, key) {
  return src !== null && typeof src === 'object' && Object.prototype.hasOwnProperty.call(src, key);
}

// Een object (geen array, geen null): de vorm van `data` in een record.
// Ruimer dan crypto.isPlainObject, dat voor het formaat ook het prototype
// controleert; daarom een andere naam.
export function isDataObject(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

// --- Tekst ------------------------------------------------------------------------------

// Geen stuurtekens (C0, DEL, C1) en geen regel- of alineascheiding in een veld.
export const CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/;

// NFC, witruimte eromheen weg, twee of meer spaties worden één.
export function cleanText(s) {
  return s.normalize('NFC').trim().replace(/ {2,}/g, ' ');
}

// Tekst van hooguit `max` tekens. Leeg (ook null of undefined) geeft
// {value: ''}; geen tekst, een stuurteken of te lang geeft {error: 'text'}.
export function readText(raw, max) {
  if (raw === undefined || raw === null) return { value: '' };
  if (typeof raw !== 'string') return { error: 'text' };
  const v = cleanText(raw);
  if (v === '') return { value: '' };
  if (CONTROL.test(v) || v.length > max) return { error: 'text' };
  return { value: v };
}

// Zonder hoofdletters, accenten en dubbele witruimte; voor vergelijken en
// zoeken (patiënten, ICPC-naslag, geneesmiddelen, wetlijsten).
export function fold(value) {
  return String(value || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

// --- Datum ------------------------------------------------------------------------------

export const EARLIEST_DATE = '1900-01-01';

// Bestaat de datum jjjj-mm-dd in de kalender?
export function isCalendarDate(v) {
  // Geen omzetting naar tekst: een object uit de opslag kan daarbij een fout
  // geven, en een lijst met één datum zou als datum doorgaan.
  if (typeof v !== 'string') return false;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

// d-m-jjjj en dd-mm-jjjj (zoals getypt) naar jjjj-mm-dd; anders ongewijzigd.
export function isoDate(v) {
  const m = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(v);
  return m ? m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0') : v;
}

// jjjj-mm-dd naar dd-mm-jjjj (weergave); '' als het geen datum is.
export function formatDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  return m ? m[3] + '-' + m[2] + '-' + m[1] : '';
}

// Kalenderdatum, niet vóór 1900 en, als `today` (jjjj-mm-dd) gegeven is,
// niet later dan vandaag.
export function isDateInRange(v, today) {
  return isCalendarDate(v) && v >= EARLIEST_DATE && (!today || v <= today);
}

// Datum uit een formulier of de opslag. {value} ('' = leeg) of {error: 'date'}.
export function readDate(raw, { today = null } = {}) {
  const r = readText(raw, 10);
  if (r.error) return { error: 'date' };
  if (r.value === '') return r;
  const v = isoDate(r.value);
  return isDateInRange(v, today) ? { value: v } : { error: 'date' };
}

// jjjj-mm-dd plus `days` dagen (ook negatief).
export function addDays(date, days) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

// Aantal dagen van `from` tot `to` (jjjj-mm-dd); negatief als `to` eerder is.
export function daysBetween(from, to) {
  const utc = (date) => { const [y, m, d] = date.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((utc(to) - utc(from)) / 86400000);
}

// --- Verwijzing -------------------------------------------------------------------------

// Een verwijzing naar een record (patient_id, previous_id, …): dezelfde regel
// als de kluis bij vernietigen (uuidOf).
// {value} ('' = leeg) of {error: 'ref'}.
export function readRef(raw) {
  if (raw === undefined || raw === null || (typeof raw === 'string' && raw.trim() === '')) return { value: '' };
  const id = uuidOf(raw);
  return id ? { value: id } : { error: 'ref' };
}

// --- Getallen ---------------------------------------------------------------------------

// Getal > 0 met hooguit drie decimalen, tot `max`. {value: number} (null =
// leeg) of {error}. Tekst uit een formulier heeft alleen de komma als
// decimaalteken: een punt geeft 'decimalComma', zodat "1.000" (duizend met
// scheidingsteken) nooit stil 1 wordt.
// Opgeslagen waarden zijn getallen (type number).
export function readAmount(raw, max) {
  if (raw === undefined || raw === null || raw === '') return { value: null };
  let v = raw;
  if (typeof v === 'string') {
    const s = v.trim();
    if (s === '') return { value: null };
    if (s.includes('.')) return { error: 'decimalComma' };
    if (!/^\d{1,6}(?:,\d{1,3})?$/.test(s)) return { error: 'number' };
    v = Number(s.replace(',', '.'));
  }
  if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0 || v > max) return { error: 'number' };
  const milli = Math.round(v * 1000);
  if (Math.abs(milli - v * 1000) > 1e-6) return { error: 'number' };
  // De afgeronde waarde opnieuw tegen de grenzen: 1e-10 wordt anders 0.
  if (milli < 1 || milli > max * 1000) return { error: 'number' };
  return { value: milli / 1000 };
}

// Een aantal zoals de app het toont en terugleest: hooguit drie decimalen,
// komma als decimaalteken, geen scheidingsteken voor duizendtallen. Wat
// formatAmount geeft, leest readAmount als hetzelfde getal (getest).
export function formatAmount(n) {
  return String(Math.round(n * 1000) / 1000).replace('.', ',');
}

// Geheel getal min..max. {value: number} (null = leeg) of {error: 'whole'}.
export function readWhole(raw, min, max) {
  if (raw === undefined || raw === null || raw === '') return { value: null };
  let v = raw;
  if (typeof v === 'string') {
    const s = v.trim();
    if (s === '') return { value: null };
    if (!/^\d{1,4}$/.test(s)) return { error: 'whole' };
    v = Number(s);
  }
  if (!Number.isSafeInteger(v) || v < min || v > max) return { error: 'whole' };
  return { value: v };
}

// Versie van een tabel (NHG-Tabel 24, 25, 54): 1–999.
export const VERSION_TEXT_RE = /^[1-9]\d{0,2}$/;

// Tabelversie als getal, of null.
export function readVersion(raw) {
  if (typeof raw === 'string' && VERSION_TEXT_RE.test(raw.trim())) return Number(raw.trim());
  return Number.isSafeInteger(raw) && raw > 0 && raw < 1000 ? raw : null;
}

// --- Velden uit een veldtabel -------------------------------------------------------------

// Een veld uit een veldtabel ({field, max, check, normalize?, warn?, error}):
// opschonen → leeg → stuurtekens → normalize → lengte en check. Geeft
// {value} ('' = leeg, eventueel met warning) of {error: f.error}. `ctx`
// gaat mee naar check (bijv. ctx.today). De module beslist zelf wat een
// leeg of verplicht veld betekent.
export function checkSpec(f, raw, ctx = {}) {
  if (raw === undefined || raw === null) raw = '';
  if (typeof raw !== 'string') return { error: f.error };
  let v = cleanText(raw);
  if (v === '') return { value: '' };
  if (CONTROL.test(v)) return { error: f.error };
  if (f.normalize) v = f.normalize(v);
  if (v.length > f.max || !f.check(v, ctx)) return { error: f.error };
  const warning = f.warn ? f.warn(v) : null;
  return warning ? { value: v, warning } : { value: v };
}

// Opgeslagen waarde: getalvelden (`number: true`) als getal.
export function storedValue(f, v) {
  return f.number ? Number(v) : v;
}

// Opgeslagen data strikt inlezen: alleen velden die er zelf in staan en
// geldig en niet leeg zijn. `check(f, raw)` geeft {value} of {error}.
export function readStored(fields, data, check) {
  const out = {};
  for (const f of fields) {
    if (!hasOwn(data, f.field)) continue;
    const r = check(f, data[f.field]);
    if (!r.error && r.value !== '') out[f.field] = storedValue(f, r.value);
  }
  return out;
}

// Regels voor een veldtabel: {max, check} plus eventueel normalize.
export function textRule(max) {
  return { max, check: (v) => v.length <= max };
}

// Datum dd-mm-jjjj of jjjj-mm-dd, opgeslagen als jjjj-mm-dd; ctx.today begrenst.
export function dateRule() {
  return { max: 10, normalize: isoDate, check: (v, ctx) => isDateInRange(v, ctx.today) };
}

// Nederlandse postcode "1234 AB" (zonder SA, SD en SS).
export function postcodeRule() {
  return {
    max: 7,
    normalize: (v) => {
      const m = /^([1-9]\d{3})\s*([a-zA-Z]{2})$/.exec(v);
      return m ? m[1] + ' ' + m[2].toUpperCase() : v;
    },
    check: (v) => /^[1-9]\d{3} [A-Z]{2}$/.test(v) && !/^\d{4} (SA|SD|SS)$/.test(v),
  };
}

// Telefoonnummer: minstens 10 cijfers; alleen cijfers, spaties, - en een + vooraan.
export function phoneRule() {
  return { max: 20, check: (v) => /^\+?[0-9][0-9 -]*$/.test(v) && v.replace(/\D/g, '').length >= 10 && v.length <= 20 };
}

export function emailRule() {
  return { max: 100, check: (v) => v.length <= 100 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) };
}

// --- Formulieren --------------------------------------------------------------------------

// Beginwaarden van een formulier: de bewaarde tekst, anders de standaard
// van het veld (f.default), anders leeg.
export function formStart(fields, data) {
  const out = {};
  for (const f of fields) out[f.field] = data && typeof data[f.field] === 'string' ? data[f.field] : (f.default || '');
  return out;
}

// Invoer van een formulier samenstellen. Bron per veld:
// 1. het invoerveld op het scherm (`inputs`, alleen velden die er staan);
// 2. anders de werkstand (`work`, sleutels `prefix` + veld; alleen met prefix);
// 3. anders de bewaarde waarde (`saved`) bij wijzigen.
// Zo blijven velden die niet op het scherm staan, bewaard. Vlaggen (`flags`)
// zijn true of false; in de werkstand staan ze als 'true'/'false'.
export function mergeForm(fields, flags, { inputs = {}, work = {}, prefix = '', saved = null } = {}) {
  const out = {};
  const keep = saved || {};
  for (const f of fields) {
    const key = f.field;
    if (hasOwn(inputs, key)) out[key] = inputs[key];
    else if (prefix && hasOwn(work, prefix + key)) out[key] = work[prefix + key];
    else out[key] = savedText(f, keep[key]);
  }
  for (const flag of flags) {
    if (hasOwn(inputs, flag)) out[flag] = inputs[flag] === true;
    else if (prefix && hasOwn(work, prefix + flag)) out[flag] = work[prefix + flag] === 'true';
    else out[flag] = keep[flag] === true;
  }
  return out;
}

// Bewaarde waarde in een formulier: tekst blijft tekst, een getalveld houdt
// zijn getal; iets anders (alleen mogelijk bij ongeldige opslag) wordt leeg.
function savedText(f, v) {
  if (typeof v === 'string') return v;
  if (f.number && typeof v === 'number') return v;
  return '';
}
