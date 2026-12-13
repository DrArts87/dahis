// Gegevens van de voorschrijver (stap D2, docs/plans/2026-11-26-d2-voorschrijver.md).
//
// Eén record van kind 'prescriber' in de versleutelde kluis, met inhoud
// {schema: 1, data: {veld: tekst}}. Het gaat mee in de back-up; een wijziging
// staat in het auditlog als create of update, zonder de waarden. Alle velden
// zijn verplicht (besluit gebruiker 2026-11-26). De wettelijke eisen aan een
// recept worden in fase 3 nagelopen; schema 1 kan dan met een versie groeien.
//
// Alleen verzonnen voorbeelden in code, tests en documentatie (CLAUDE.md §1).
import {
  hasOwn, isDataObject, checkSpec, readStored, formStart, textRule, postcodeRule, phoneRule, emailRule,
} from './fields.js';

export const PRESCRIBER_KIND = 'prescriber';
export const PRESCRIBER_SCHEMA = 1;

function text(max) {
  return textRule(max).check;
}

// Velden in de volgorde van het formulier (`field` = sleutel in data). `check` krijgt de getrimde
// tekst (na `normalize`); `error` is de tekstsleutel bij een fout.
export const PRESCRIBER_FIELDS = Object.freeze([
  Object.freeze({ field: 'name', max: 100, check: text(100), error: 'prescriber.error.text' }),
  Object.freeze({ field: 'profession', max: 60, check: text(60), error: 'prescriber.error.text' }),
  // BIG-nummer: 11 cijfers; er is geen openbare controle met een rekenregel.
  Object.freeze({ field: 'big', max: 11, check: (v) => /^\d{11}$/.test(v), error: 'prescriber.error.big' }),
  Object.freeze({ field: 'agb', max: 8, check: (v) => /^\d{8}$/.test(v), error: 'prescriber.error.agb' }),
  Object.freeze({ field: 'practice', max: 100, check: text(100), error: 'prescriber.error.text', default: 'vrij gevestigd' }),
  Object.freeze({ field: 'address', max: 100, check: text(100), error: 'prescriber.error.text' }),
  Object.freeze(Object.assign({ field: 'postcode', error: 'prescriber.error.postcode' }, postcodeRule())),
  Object.freeze({ field: 'city', max: 60, check: text(60), error: 'prescriber.error.text' }),
  Object.freeze(Object.assign({ field: 'phone', error: 'prescriber.error.phone' }, phoneRule())),
  Object.freeze(Object.assign({ field: 'email', error: 'prescriber.error.email' }, emailRule())),
]);

// Kenmerken van de invoervelden. Bewust zonder maxlength: de browser zou
// een te lange (geplakte) waarde stil afkappen, waarna de controle een
// afgekort BIG-nummer kon goedkeuren (review PR #39, P1). De controle ziet
// altijd de volledige invoer en weigert wat te lang is.
export const PRESCRIBER_INPUT = Object.freeze({
  name: Object.freeze({ autocomplete: 'name', autocapitalize: 'words' }),
  profession: Object.freeze({ autocapitalize: 'none' }),
  big: Object.freeze({ inputmode: 'numeric' }),
  agb: Object.freeze({ inputmode: 'numeric' }),
  practice: Object.freeze({ autocapitalize: 'none' }),
  address: Object.freeze({ autocomplete: 'street-address', autocapitalize: 'words' }),
  postcode: Object.freeze({ autocomplete: 'postal-code', autocapitalize: 'characters' }),
  city: Object.freeze({ autocomplete: 'address-level2', autocapitalize: 'words' }),
  phone: Object.freeze({ type: 'tel', autocomplete: 'tel', inputmode: 'tel' }),
  email: Object.freeze({ type: 'email', autocomplete: 'email', autocapitalize: 'none' }),
});

export const PRESCRIBER_KEYS = Object.freeze(PRESCRIBER_FIELDS.map((f) => f.field));

function fieldOf(key) {
  return PRESCRIBER_FIELDS.find((f) => f.field === key);
}

// Eén veld: getrimd en genormaliseerd, of een fout. Leeg is een fout: alle
// velden zijn verplicht.
export function checkField(key, raw) {
  const f = fieldOf(key);
  if (!f) return { error: 'prescriber.error.unknown' };
  if (typeof raw !== 'string') return { error: 'prescriber.error.required' };
  const r = checkSpec(f, raw);
  return r.value === '' ? { error: 'prescriber.error.required' } : r;
}

// Invoer van het formulier: {data} als alles klopt, anders {errors} per veld.
// Onbekende velden doen niet mee.
export function validatePrescriber(input) {
  const data = {};
  const errors = {};
  const src = input && typeof input === 'object' ? input : {};
  for (const key of PRESCRIBER_KEYS) {
    const r = checkField(key, hasOwn(src, key) ? src[key] : undefined);
    if (r.error) errors[key] = r.error;
    else data[key] = r.value;
  }
  return Object.keys(errors).length ? { errors } : { data };
}

// Opgeslagen data strikt inlezen: alleen geldige velden blijven. Een veld dat
// niet (meer) klopt, ontbreekt; dan is de registratie niet compleet.
export function readPrescriber(data) {
  if (!isDataObject(data)) return {};
  return readStored(PRESCRIBER_FIELDS, data, (f, raw) => checkField(f.field, raw));
}

export function isComplete(data) {
  return Boolean(data) && PRESCRIBER_KEYS.every((key) => typeof data[key] === 'string' && data[key] !== '');
}

// Beginwaarden voor het formulier: de bewaarde waarden, anders de standaard
// (praktijknaam "vrij gevestigd"), anders leeg.
export function formValues(data) {
  return formStart(PRESCRIBER_FIELDS, data);
}
