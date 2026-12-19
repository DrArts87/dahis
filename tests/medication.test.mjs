// Gegevensmodel medicatie: regels per veld, NHG-Tabel 54 en de
// eenheden van NHG-Tabel 25, het gebruiksvoorschrift, de hoeveelheid en de
// effectieve periode. Alleen verzonnen gegevens (CLAUDE.md §1).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import {
  AGREEMENT_KIND, REQUEST_KIND, MAX_QUANTITY, readPrescribeCounts, withPrescribed, FORM_UNITS, unitForForm, STOP_REASON_VERSION, UNIT_VERSION, UNIT_OTHER,
  reasonCodes, reasonText, unitCodes, unitText, unitCountable,
  validateAgreement, validateRequest, readMedication, doseText, dailyAmount, quantityFor, formatAmount,
  effectivePeriods, treatmentState, currentAgreement, planSuccessor, plannedStop, sameStop, startAhead, checkDose, DOSE_PERIODS, DOSE_PERIOD_TABLE, firstRequestFor,
  focusAgreement, sameProduct, maxPerDose,
  proposedDuration, amountInWords, prescriptionBlockers, DEFAULT_DURATION_DAYS, amountWithWords, planSheets, LINES_PER_SHEET,
  lastRequestFor, repeatAgreement, prescriptionStart, lastUseDay, durationLimit, compareRequests, nextRequestSeq,
  CANCEL_TYPES, hasRequest, endActions, cancelledWithRequest,
  planShift, shiftedData, selectableStep, NEW_STEP, STOP_STEP, LATER_CHOICES, CANCEL_CHOICES, CHANGE_PLACES,
  chainAfterPlan, coveredUntil, shortages, endReason, END_REASONS, lastRequestOf,
} from '../app/js/medication.js';
import { hasText, t } from '../app/js/i18n.js';
import { entry } from '../app/js/naslag.js';
import { readItem, EPISODE_KIND } from '../app/js/dossier.js';
import { patientIdOf } from '../app/js/vault.js';
import { uuidOf } from '../app/js/crypto.js';

const PATIENT = '0b3c5a3e-1f2d-4c6b-8a9e-7d1f2e3c4b5a';
const OTHER_PATIENT = '1c4d6b4f-2e3a-4d7c-9b0f-8e2a3f4d5c6b';
const TREATMENT = '2d5e7c5a-3f4b-4e8d-8c1a-9f3b4a5e6d7c';
const EPISODE = '3e6f8d6b-4a5c-4f9e-9d2b-0a4c5b6f7e8d';
const id = (n) => '4f7a9e7c-5b6d-4a0f-8e3c-' + String(n).padStart(12, '0');

const CBG_PRODUCT = Object.freeze({
  source: 'cbg', source_version: '2026-12-01', registration: 'RVG 00000',
  name: 'Proefmiddel 500 mg, tabletten', substances: ['proefstof'], form: 'Tablet', route: 'Oraal gebruik',
  atc: 'Z99ZZ99', atc_name: 'proefstof', strength: '500 mg',
});
const FREE_PRODUCT = Object.freeze({ source: 'free', name: 'Verzonnen magistrale zalf', form: 'zalf' });
const DOSE = Object.freeze({ type: 'frequency', amount: 1, unit: 'T', times: 2, per: 'day' });

function agreement(changes = {}) {
  return Object.assign({
    patient_id: PATIENT, treatment_id: TREATMENT, episode_id: EPISODE, product: CBG_PRODUCT, dose: DOSE,
    agreement_date: '2026-12-13', start_date: '2026-12-13',
  }, changes);
}

const TODAY = '2026-12-13';

// --- NHG-Tabel 54 en 25 ---------------------------------------------------------------------

test('NHG-Tabel 54 versie 5: codes 1 tot en met 17, elk met een tekst; de sortering is de code', () => {
  assert.equal(STOP_REASON_VERSION, 5);
  assert.deepEqual(reasonCodes(), Array.from({ length: 17 }, (_, i) => String(i + 1)));
  for (const code of reasonCodes()) {
    const e = entry('stop_reason', code, 5);
    assert.ok(e.text, code);
    if ('note' in e) assert.ok(e.note, code + ' toelichting');
  }
  assert.equal(reasonText('17', 5), 'overig');
  assert.equal(reasonText('18', 5), null);
  assert.equal(reasonText('1', 4), null, 'onbekende tabelversie');
  assert.deepEqual(reasonCodes(4), []);
});

test('NHG-Tabel 25 versie 12: 40 eenheden, elk met een tekst; restgroep stuk', () => {
  assert.equal(UNIT_VERSION, 12);
  const codes = unitCodes();
  assert.equal(codes.length, 40);
  for (const code of codes) {
    const u = entry('unit', code, 12);
    assert.ok(u.text && u.many, code);
    assert.ok(u.gstd === null || /^[A-Z]{1,2}$/.test(u.gstd), code);
  }
  assert.equal(UNIT_OTHER, 'SK');
  assert.equal(unitText('SK', 12), 'stuk');
  assert.equal(unitText('T', 12, true), 'tabletten');
  assert.equal(unitText('MG', 12, true), 'milligram');
  assert.equal(unitText('T', 11), null);
  assert.equal(codes[0], 'AM', 'op omschrijving, zoals de tabel');
  assert.equal(unitCountable('T', 12), true);
  assert.equal(unitCountable('FT', 12), true);
  for (const code of ['CR', 'GE', 'LO', 'O', 'SH', 'SP', 'CS', 'ZA']) assert.equal(unitCountable(code, 12), false, code);
});

test('geen document of opmaak van het NHG in de repository: alleen de gegevens', () => {
  const dir = new URL('../app/naslag/', import.meta.url);
  const files = [new URL('../app/js/medication.js', import.meta.url)]
    .concat(readdirSync(dir).map((f) => new URL(f, dir)));
  for (const file of files) assert.ok(!/inkijkexemplaar|©/i.test(readFileSync(file, 'utf8')), String(file));
});

// --- Medicatieafspraak ------------------------------------------------------------------------

test('afspraak uit de naslag: alleen ingevulde en bekende velden worden bewaard', () => {
  const r = validateAgreement(agreement({
    instructions: '  na het  eten ', note: 'proeftoelichting', extra: 'valt weg',
    product: Object.assign({}, CBG_PRODUCT, { opium: true, reason_required: false, hulpstoffen: 'valt weg' }),
  }), { today: TODAY });
  assert.deepEqual(r.data, {
    patient_id: PATIENT, treatment_id: TREATMENT, episode_id: EPISODE,
    product: Object.assign({}, CBG_PRODUCT, { opium: true }),
    dose: { type: 'frequency', amount: 1, times: 2, per: 'day', unit: 'T', unit_version: 12 },
    instructions: 'na het eten', agreement_date: '2026-12-13', start_date: '2026-12-13', note: 'proeftoelichting',
  });
});

test('afspraak met vrije tekst: naam verplicht, geen velden van de naslag', () => {
  const r = validateAgreement(agreement({
    product: Object.assign({ registration: 'RVG 00000', atc: 'Z99', substances: ['x'], opium: true }, FREE_PRODUCT),
    dose: { type: 'frequency', amount: 1, unit: 'ZA', times: 2, per: 'day' },
  }), { today: TODAY });
  assert.deepEqual(r.data.product, Object.assign({}, FREE_PRODUCT, { opium: true }));
  assert.deepEqual(validateAgreement(agreement({ product: { source: 'free' } })).errors, { 'product.name': 'dossier.error.required' });
  assert.deepEqual(validateAgreement(agreement({ product: { source: 'anders', name: 'x' } })).errors, { 'product.source': 'dossier.error.choice' });
  assert.deepEqual(validateAgreement(agreement({ product: undefined })).errors, { product: 'dossier.error.required' });
});

test('afspraak uit de naslag: bronversie, registratienummer en ATC worden gecontroleerd', () => {
  const bad = Object.assign({}, CBG_PRODUCT, { source_version: '', registration: '', atc: 'kapot!', substances: 'geen lijst' });
  assert.deepEqual(validateAgreement(agreement({ product: bad })).errors, {
    'product.source_version': 'dossier.error.required', 'product.registration': 'dossier.error.required',
    'product.atc': 'dossier.error.text', 'product.substances': 'dossier.error.text',
  });
  assert.equal(validateAgreement(agreement({ product: Object.assign({}, CBG_PRODUCT, { atc: 'z99' }) })).data.product.atc, 'Z99');
  assert.equal(validateAgreement(agreement({ product: Object.assign({}, CBG_PRODUCT, { name: 'x'.repeat(201) }) })).errors['product.name'], 'dossier.error.text');
});

const GENERIC_PRODUCT = Object.freeze({
  source: 'generic', source_version: '2026-12-01', name: 'Proefstof 500 mg tablet', substances: ['PROEFSTOF'],
  form: 'Tablet', route: 'Oraal gebruik', strength: '500 mg', generic_key: 'proefstof|tablet|oraal gebruik|500mg',
});

test('afspraak met een generiek middel: stof, sterkte en groep verplicht, geen registratienummer', () => {
  const r = validateAgreement(agreement({ product: Object.assign({ registration: 'RVG 00000' }, GENERIC_PRODUCT, { opium: true }) }), { today: TODAY });
  assert.deepEqual(r.data.product, Object.assign({}, GENERIC_PRODUCT, { opium: true }), 'registratienummer valt weg');
  const bare = { source: 'generic', name: 'Proefstof 500 mg tablet' };
  assert.deepEqual(validateAgreement(agreement({ product: bare })).errors, {
    'product.source_version': 'dossier.error.required', 'product.substances': 'dossier.error.required',
    'product.generic_key': 'dossier.error.required', 'product.strength': 'dossier.error.required',
  });
  const withKey = validateAgreement(agreement({ product: Object.assign({}, CBG_PRODUCT, { generic_key: GENERIC_PRODUCT.generic_key }) }));
  assert.equal(withKey.data.product.generic_key, GENERIC_PRODUCT.generic_key, 'een product uit de naslag mag de groep dragen');
  assert.equal(validateAgreement(agreement({ product: Object.assign({}, FREE_PRODUCT, { generic_key: 'x' }) })).data.product.generic_key, undefined);
});

test('afspraak: id\'s, datums en teksten', () => {
  const r = validateAgreement(agreement({
    patient_id: 'geen-uuid', treatment_id: '', episode_id: undefined, agreement_date: '2026-12-14',
    start_date: '31-02-2026', end_date: '1899-12-31', instructions: 'x'.repeat(201), note: 'a\u0007b',
  }), { today: TODAY });
  assert.deepEqual(r.errors, {
    patient_id: 'dossier.error.unknown', treatment_id: 'dossier.error.unknown', episode_id: 'dossier.error.unknown',
    instructions: 'dossier.error.text', agreement_date: 'med.error.agreementFuture', start_date: 'med.error.date',
    end_date: 'med.error.date', note: 'dossier.error.text',
  });
  assert.equal(validateAgreement(agreement({ start_date: '13-12-2026' })).data.start_date, '2026-12-13', 'dd-mm-jjjj');
  assert.equal(validateAgreement(agreement({ end_date: '2026-12-12' })).errors.end_date, 'dossier.error.endBeforeStart');
});

test('ingangsdatum mag elke datum vooruit, met een waarschuwing in dagen; afspraakdatum niet in de toekomst', () => {
  for (const start of ['2027-12-15', '2040-01-01']) assert.ok(validateAgreement(agreement({ start_date: start }), { today: TODAY }).data, start);
  // Vandaag 1 maart 2027: over 14 dagen en over 564 dagen.
  assert.deepEqual(startAhead('2027-03-15', '2027-03-01'), { date: '2027-03-15', days: 14 });
  assert.deepEqual(startAhead('2028-09-15', '2027-03-01'), { date: '2028-09-15', days: 564 });
  assert.deepEqual(startAhead('2027-03-02', '2027-03-01'), { date: '2027-03-02', days: 1 });
  assert.equal(startAhead('2027-03-01', '2027-03-01'), null, 'vandaag');
  assert.equal(startAhead('2027-02-01', '2027-03-01'), null, 'verleden');
  assert.equal(validateAgreement(agreement({ agreement_date: '2026-12-14' }), { today: TODAY }).errors.agreement_date, 'med.error.agreementFuture');
  assert.ok(validateAgreement(agreement({ agreement_date: '2026-12-14' })).data, 'zonder today geen grens (inlezen)');
});

test('dosering: frequentie, dagdelen, zo nodig met maximum, halve tabletten', () => {
  const dose = (d) => validateAgreement(agreement({ dose: d }));
  // Alleen de komma als decimaalteken.
  for (const typed of ['1.000', '1.5', '0.5', '1.000,5']) {
    assert.deepEqual(dose({ type: 'frequency', amount: typed, times: 1, per: 'day', unit: 'MG' }).errors, { 'dose.amount': 'med.error.decimalComma' }, typed);
  }
  assert.equal(dose({ type: 'frequency', amount: '1000', times: 1, per: 'day', unit: 'MG' }).data.dose.amount, 1000);
  assert.equal(dose({ type: 'frequency', amount: '1 000', times: 1, per: 'day', unit: 'MG' }).errors['dose.amount'], 'med.error.number');
  assert.equal(dose({ type: 'frequency', amount: 1.5, times: 1, per: 'day', unit: 'MG' }).data.dose.amount, 1.5, 'opgeslagen getal');
  assert.equal(validateRequest({ quantity: '2.5' }).errors.quantity, 'med.error.decimalComma');
  assert.deepEqual(dose({ type: 'frequency', amount: '0,5', times: '3', per: 'day', unit: 'T' }).data.dose,
    { type: 'frequency', amount: 0.5, times: 3, per: 'day', unit: 'T', unit_version: 12 });
  assert.deepEqual(dose({ type: 'dayparts', morning: 1, evening: '1', noon: '', unit: 'C', amount: 9, times: 9 }).data.dose,
    { type: 'dayparts', morning: 1, evening: 1, unit: 'C', unit_version: 12 }, 'velden van de andere soort vallen weg');
  assert.deepEqual(dose({ type: 'dayparts', unit: 'C' }).errors, { 'dose.dayparts': 'med.error.dayparts' });
  assert.deepEqual(dose({ type: 'frequency', amount: 1, times: 3, per: 'day', unit: 'T', as_needed: true }).data.dose,
    { type: 'frequency', amount: 1, times: 3, per: 'day', unit: 'T', unit_version: 12, as_needed: true }, 'zo nodig zonder apart maximum');
  assert.deepEqual(dose({ type: 'frequency', amount: 1, times: 3, per: 'day', unit: 'T', as_needed: true, show_max: true }).data.dose,
    { type: 'frequency', amount: 1, times: 3, per: 'day', unit: 'T', unit_version: 12, as_needed: true, show_max: true });
  assert.deepEqual(dose({ type: 'frequency', amount: 1, times: 3, per: 'day', unit: 'T', show_max: true }).data.dose,
    { type: 'frequency', amount: 1, times: 3, per: 'day', unit: 'T', unit_version: 12 }, 'ten hoogste alleen bij zo nodig');
  assert.deepEqual(dose({ type: 'frequency', amount: 1, times: 3, per: 'day', unit: 'T', as_needed: true, show_max: 'true' }).data.dose,
    { type: 'frequency', amount: 1, times: 3, per: 'day', unit: 'T', unit_version: 12, as_needed: true }, 'alleen true telt');
  assert.deepEqual(dose({ type: 'frequency', amount: 0.0005, times: 0, per: 'maand', unit: 'XX' }).errors, {
    'dose.amount': 'med.error.number', 'dose.times': 'med.error.whole', 'dose.per': 'dossier.error.choice', 'dose.unit': 'med.error.unit',
  });
  assert.equal(dose({ type: 'frequency', amount: -1, times: 1, per: 'day', unit: 'T' }).errors['dose.amount'], 'med.error.number');
  assert.equal(dose({ type: 'frequency', amount: 1, times: 1, per: 'day', unit: 'T', unit_version: 11 }).errors['dose.unit'], 'med.error.unit');
  assert.equal(dose({ type: 'frequency', amount: 1, times: 25, per: 'day', unit: 'T' }).errors['dose.times'], 'med.error.whole');
  assert.equal(dose({ type: 'onbekend' }).errors['dose.type'], 'dossier.error.choice');
  assert.equal(dose(undefined).errors.dose, 'dossier.error.required');
});

test('wijzigen en staken vragen een reden uit Tabel 54; overig vraagt een toelichting', () => {
  const change = agreement({ previous_id: id(1), reason_code: '4' });
  assert.deepEqual([validateAgreement(change).data.reason_code, validateAgreement(change).data.reason_version], ['4', 5]);
  assert.equal(validateAgreement(agreement({ previous_id: id(1) })).errors.reason_code, 'med.error.reasonRequired');
  assert.equal(validateAgreement(agreement({ reason_code: '4' })).errors.reason_code, 'med.error.reasonNotAllowed', 'eerste afspraak');
  assert.equal(validateAgreement(agreement({ reason_text: 'x' })).errors.reason_text, 'med.error.reasonNotAllowed');
  assert.equal(validateAgreement(agreement({ previous_id: id(1), reason_code: '18' })).errors.reason_code, 'dossier.error.choice');
  assert.equal(validateAgreement(agreement({ previous_id: id(1), reason_code: '4', reason_version: 4 })).errors.reason_code, 'dossier.error.choice');
  assert.equal(validateAgreement(agreement({ previous_id: id(1), reason_code: 17 })).errors.reason_text, 'med.error.reasonText');
  assert.equal(validateAgreement(agreement({ previous_id: id(1), reason_code: '17', reason_text: 'verzonnen reden' })).data.reason_text, 'verzonnen reden');
  assert.equal(validateAgreement(agreement({ previous_id: id(1), reason_code: '10', reason_text: 'optioneel' })).data.reason_text, 'optioneel');
});

test('staken: geen dosering en geen einddatum, wel een voorganger en een reden', () => {
  const stop = agreement({ dose: undefined, stopped: true, previous_id: id(1), reason_code: '1' });
  assert.deepEqual(Object.keys(validateAgreement(stop).data).sort(), [
    'agreement_date', 'episode_id', 'patient_id', 'previous_id', 'product', 'reason_code', 'reason_version', 'start_date', 'stopped', 'treatment_id',
  ]);
  assert.deepEqual(validateAgreement(Object.assign({}, stop, { dose: DOSE, end_date: '2026-12-20' })).errors,
    { dose: 'med.error.notWhenStopped', end_date: 'med.error.notWhenStopped' });
  assert.deepEqual(validateAgreement(agreement({ dose: undefined, stopped: true })).errors,
    { previous_id: 'med.error.stopNeedsPrevious', reason_code: 'med.error.reasonRequired' });
});

test('de voorganger hoort bij dezelfde patiënt en behandeling, is niet gestopt en begint niet later', () => {
  const prev = { id: id(1), data: validateAgreement(agreement({ start_date: '2026-12-10', agreement_date: '2026-12-10' })).data };
  const next = agreement({ previous_id: id(1), reason_code: '5' });
  assert.ok(validateAgreement(next, { previous: prev }).data);
  assert.equal(validateAgreement(next, { previous: null }).errors.previous_id, 'med.error.previous', 'onbekend');
  assert.equal(validateAgreement(next, { previous: { id: id(1), data: Object.assign({}, prev.data, { patient_id: OTHER_PATIENT }) } }).errors.previous_id, 'med.error.previous');
  assert.equal(validateAgreement(next, { previous: { id: id(1), data: Object.assign({}, prev.data, { treatment_id: EPISODE }) } }).errors.previous_id, 'med.error.previous');
  assert.equal(validateAgreement(next, { previous: { id: id(1), data: Object.assign({}, prev.data, { stopped: true }) } }).errors.previous_id, 'med.error.previousStopped');
  assert.equal(validateAgreement(Object.assign({}, next, { start_date: '2026-12-09' }), { previous: prev }).errors.start_date, 'med.error.beforePrevious');
  assert.ok(validateAgreement(Object.assign({}, next, { start_date: '2026-12-10' }), { previous: prev }).data, 'zelfde dag mag');
  assert.equal(validateAgreement(next, { previous: prev, successorOf: (x) => x === id(1) }).errors.previous_id, 'med.error.previousTaken');
});

// --- Verstrekkingsverzoek ---------------------------------------------------------------------

test('verzoek: velden, eenheid uit Tabel 25 en de afspraak', () => {
  const input = { patient_id: PATIENT, treatment_id: TREATMENT, agreement_id: id(1), request_date: '2026-12-13', quantity: '28', unit: 'C', duration_days: '14', pharmacy_note: 'proef' };
  assert.deepEqual(validateRequest(input, { today: TODAY }).data, {
    patient_id: PATIENT, treatment_id: TREATMENT, agreement_id: id(1), request_date: '2026-12-13',
    quantity: 28, unit: 'C', unit_version: 12, duration_days: 14, pharmacy_note: 'proef',
  });
  assert.deepEqual(validateRequest({}).errors, {
    patient_id: 'dossier.error.unknown', treatment_id: 'dossier.error.unknown', agreement_id: 'dossier.error.unknown',
    request_date: 'dossier.error.required', quantity: 'dossier.error.required', unit: 'dossier.error.required',
  });
  const bad = Object.assign({}, input, { request_date: '2026-12-14', quantity: 0, unit: 'XX', duration_days: 367, pharmacy_note: 'x'.repeat(201) });
  assert.deepEqual(validateRequest(bad, { today: TODAY }).errors, {
    request_date: 'med.error.requestFuture', quantity: 'med.error.number', unit: 'med.error.unit',
    duration_days: 'med.error.whole', pharmacy_note: 'dossier.error.text',
  });
  const a = { id: id(1), data: validateAgreement(agreement({ dose: Object.assign({}, DOSE, { unit: 'C' }) })).data };
  assert.ok(validateRequest(input, { agreement: a }).data);
  assert.equal(validateRequest(input, { agreement: { id: id(2), data: a.data } }).errors.agreement_id, 'med.error.agreement');
  assert.equal(validateRequest(input, { agreement: { id: id(1), data: Object.assign({}, a.data, { stopped: true }) } }).errors.agreement_id, 'med.error.agreementStopped');
  // Geen verzoek bij een onleesbare afspraak of zonder geldige dosering.
  assert.equal(validateRequest(input, { agreement: { id: id(1), valid: false, data: { patient_id: PATIENT, treatment_id: TREATMENT } } }).errors.agreement_id, 'med.error.agreementUnreadable');
  assert.equal(validateRequest(input, { agreement: { id: id(1), data: { patient_id: PATIENT, treatment_id: TREATMENT } } }).errors.agreement_id, 'med.error.agreementUnreadable');
  assert.equal(validateRequest(input, { agreement: { id: id(1), data: Object.assign({}, a.data, { dose: Object.assign({}, a.data.dose, { unit: 'XX' }) }) } }).errors.agreement_id, 'med.error.agreementUnreadable');
  assert.ok(validateRequest(input, { agreement: Object.assign({ valid: true }, a) }).data);
  // De afspraak zelf moet geldig zijn, ook zonder vlag valid.
  const only = (data) => validateRequest(input, { agreement: { id: id(1), data: Object.assign({ patient_id: PATIENT, treatment_id: TREATMENT }, data) } }).errors.agreement_id;
  assert.equal(only({ dose: { unit: 'C', unit_version: 12 } }), 'med.error.agreementUnreadable', 'alleen een eenheid');
  assert.equal(only(Object.assign({}, a.data, { dose: Object.assign({}, a.data.dose, { amount: undefined }) })), 'med.error.agreementUnreadable', 'dosering zonder aantal');
  assert.equal(only(Object.assign({}, a.data, { product: undefined })), 'med.error.agreementUnreadable', 'zonder product');
  assert.equal(only(Object.assign({}, a.data, { episode_id: 'x' })), 'med.error.agreementUnreadable', 'ongeldige episode');
  // Dezelfde eenheid als de dosering.
  assert.deepEqual(validateRequest(Object.assign({}, input, { unit: 'T' }), { agreement: a }).errors, { unit: 'med.error.unitMismatch' });
  assert.ok(validateRequest(Object.assign({}, input, { unit: 'T' })).data, 'zonder afspraak geen vergelijking (inlezen)');
});

test('verzoek voor een recept: apotheek, reden op het recept en hele stuks', () => {
  const base = { patient_id: PATIENT, treatment_id: TREATMENT, agreement_id: id(1), request_date: TODAY, quantity: '21', unit: 'T' };
  const r = validateRequest(Object.assign({}, base, { pharmacy: ' Testapotheek, Teststad ', reason_on_prescription: true }), { today: TODAY });
  assert.equal(r.data.pharmacy, 'Testapotheek, Teststad');
  assert.equal(r.data.reason_on_prescription, true);
  assert.equal(validateRequest(Object.assign({}, base, { reason_on_prescription: 'true' })).data.reason_on_prescription, undefined, 'alleen true telt');
  assert.equal(validateRequest(Object.assign({}, base, { pharmacy: 'x'.repeat(101) })).errors.pharmacy, 'dossier.error.text', 'zo lang als bij de patiënt');
  assert.equal(validateRequest(Object.assign({}, base, { quantity: '22,5' }), { today: TODAY }).errors.quantity, 'med.error.whole', 'nieuw: hele stuks');
  assert.equal(validateRequest(Object.assign({}, base, { quantity: 22.5 })).data.quantity, 22.5, 'opgeslagen met decimalen: leesbaar');
  // De 23 stoffen: de reden staat verplicht op het recept.
  const product = Object.assign({}, CBG_PRODUCT, { reason_required: true });
  const listed = { id: id(1), data: validateAgreement(agreement({ product })).data };
  assert.equal(listed.data.product.reason_required, true);
  assert.equal(validateRequest(base, { agreement: listed }).errors.reason_on_prescription, 'med.error.reasonOnPrescription');
  assert.ok(validateRequest(Object.assign({}, base, { reason_on_prescription: true }), { agreement: listed }).data);
  const plain = { id: id(1), data: validateAgreement(agreement()).data };
  assert.ok(validateRequest(base, { agreement: plain }).data, 'een gewoon middel: reden niet verplicht');
});

test('voorgestelde verstrekkingsduur: vaste duur, standaard of het vorige recept, nooit voorbij de einddatum', () => {
  const ag = (start, end) => ({ start_date: start, end_date: end });
  assert.equal(proposedDuration(ag('2027-03-01', '2027-03-07'), '2027-03-01'), 7, 'een week, tot en met de einddatum');
  assert.equal(proposedDuration(ag('2027-03-01'), '2027-03-01'), DEFAULT_DURATION_DAYS);
  assert.equal(DEFAULT_DURATION_DAYS, 30);
  assert.equal(proposedDuration(ag('2027-03-10', '2027-03-16'), '2027-03-01'), 7, 'begint later: telt vanaf de ingangsdatum');
  assert.equal(proposedDuration(ag('2027-03-01', '2027-03-07'), '2027-03-05'), 3, 'loopt al: tot de einddatum');
  assert.equal(proposedDuration(ag('2027-01-01'), '2027-03-01', 90), 90, 'het vorige recept');
  assert.equal(proposedDuration(ag('2027-01-01', '2027-03-31'), '2027-03-01', 90), 31, 'het vorige recept, begrensd');
  assert.equal(proposedDuration(ag('2027-01-01', '2027-02-01'), '2027-03-01'), null, 'voorbij');
  assert.equal(proposedDuration(ag('2027-01-01', '2028-12-31'), '2027-01-01'), 366, 'hooguit het maximum');
  assert.equal(proposedDuration({}, '2027-03-01'), null);
});

test('verstrekkingsduur: nooit voorbij de laatste gebruiksdag, ook niet bij een geplande staking', () => {
  const a = (n, start, extra = {}) => ({ id: id(n), valid: true, data: validateAgreement(agreement(Object.assign({ start_date: start, agreement_date: start }, extra))).data });
  const short = a(1, '2027-03-15', { end_date: '2027-03-18' });
  const [shortGroup] = effectivePeriods([short]);
  assert.equal(lastUseDay(shortGroup, short), '2027-03-18');
  assert.equal(durationLimit(short.data, '2027-03-15', '2027-03-18'), 4);
  assert.equal(proposedDuration(short.data, '2027-03-15'), 4);
  const first = a(2, '2027-01-01');
  const stop = { id: id(3), valid: true, data: { patient_id: first.data.patient_id, treatment_id: first.data.treatment_id, previous_id: id(2), start_date: '2027-03-05', stopped: true } };
  const [group] = effectivePeriods([first, stop]);
  assert.equal(lastUseDay(group, first), '2027-03-04', 'de dag vóór de staking');
  assert.equal(durationLimit(first.data, '2027-03-01', lastUseDay(group, first)), 4);
  assert.equal(proposedDuration(first.data, '2027-03-01', 30, lastUseDay(group, first)), 4, 'herhalen met 30 dagen: begrensd');
  assert.deepEqual(prescriptionStart(first.data, '2027-03-01', null, '2027-03-04'), { days: 4, quantity: 8 }, 'de hoeveelheid rekent mee (2 per dag)');
  assert.equal(lastUseDay(null, first), null, 'zonder keten de einddatum (hier geen)');
  assert.equal(durationLimit(first.data, '2027-03-01', null), 366, 'onbepaald: het maximum');
  assert.equal(durationLimit(first.data, '2027-03-06', '2027-03-04'), 0, 'voorbij');
  const base = { patient_id: PATIENT, treatment_id: TREATMENT, agreement_id: id(1), request_date: '2027-03-01', quantity: 30, unit: 'T', unit_version: 12, duration_days: 30 };
  assert.equal(validateRequest(base, { maxDays: 4 }).errors.duration_days, 'med.error.durationPastEnd');
  assert.ok(validateRequest(Object.assign({}, base, { duration_days: 4 }), { maxDays: 4 }).data);
  assert.ok(validateRequest(base).data, 'zonder grens: alleen het maximum');
});

test('volgorde van verzoeken: datum, dan volgnummer; de volgorde in het geheugen telt niet', () => {
  const req = (n, date, seq) => ({ id: id(n), kind: REQUEST_KIND, data: Object.assign({ patient_id: PATIENT, request_date: date }, seq ? { request_seq: seq } : {}) });
  const list = [req(9, '2027-03-01', 2), req(1, '2027-03-01', 3), req(5, '2027-02-01', 1), req(7, '2027-03-01')];
  const order = (items) => items.slice().sort(compareRequests).map((r) => r.id);
  assert.deepEqual(order(list), [id(5), id(7), id(9), id(1)], 'zonder volgnummer eerst');
  assert.deepEqual(order(list.slice().reverse()), order(list));
  assert.equal(nextRequestSeq(PATIENT, list), 4);
  assert.equal(nextRequestSeq(OTHER_PATIENT, list), 1);
  const base = { patient_id: PATIENT, treatment_id: TREATMENT, agreement_id: id(1), request_date: '2027-03-01', quantity: 30, unit: 'T', unit_version: 12, duration_days: 30 };
  assert.equal(validateRequest(Object.assign({}, base, { request_seq: 3 })).data.request_seq, 3);
  assert.equal(validateRequest(Object.assign({}, base, { request_seq: 0 })).errors.request_seq, 'med.error.whole');
  assert.equal(validateRequest(base).data.request_seq, undefined, 'oude verzoeken zonder volgnummer blijven leesbaar');
});

test('herhalen: het laatste verzoek van de behandeling, en de afspraak die het recept krijgt', () => {
  const req = (n, date, extra = {}) => Object.assign({ id: id(n), kind: REQUEST_KIND, valid: true, data: { treatment_id: TREATMENT, request_date: date } }, extra);
  const later = (n, seq) => req(n, '2027-02-10', { data: { treatment_id: TREATMENT, request_date: '2027-02-10', request_seq: seq } });
  const items = [req(1, '2027-01-03'), later(3, 7), later(2, 8), req(4, '2027-03-01', { valid: false }),
    { id: id(5), kind: REQUEST_KIND, data: { treatment_id: 'ander', request_date: '2027-04-01' } }, { id: id(6), kind: AGREEMENT_KIND, data: { treatment_id: TREATMENT } }];
  assert.equal(lastRequestFor(TREATMENT, items).id, id(2), 'laatste datum; bij gelijke datum het hoogste volgnummer');
  assert.equal(lastRequestFor('geen', items), null);
  const a = (n, start, extra = {}) => ({ id: id(n), valid: true, data: validateAgreement(agreement(Object.assign({ start_date: start, agreement_date: start }, extra))).data });
  const [active] = effectivePeriods([a(10, '2027-01-01')]);
  assert.equal(repeatAgreement(active, '2027-03-01').id, id(10), 'actueel');
  const [planned] = effectivePeriods([a(11, '2027-04-01')]);
  assert.equal(repeatAgreement(planned, '2027-03-01').id, id(11), 'gepland');
  const [ended] = effectivePeriods([a(12, '2027-01-01', { end_date: '2027-01-31' })]);
  assert.equal(repeatAgreement(ended, '2027-03-01'), null, 'beëindigd');
});

test('beginwaarden: zonder vorig recept als het eerste recept, met vorig recept diens duur', () => {
  const fixed = { start_date: '2027-01-01', dose: { type: 'frequency', amount: 1, times: 1, per: 'day', unit: 'T', unit_version: 12 } };
  const asNeeded = Object.assign({}, fixed, { dose: Object.assign({}, fixed.dose, { times: 3, as_needed: true }) });
  const prev = (quantity, days) => ({ data: { quantity, duration_days: days } });
  assert.deepEqual(prescriptionStart(fixed, '2027-03-01'), { days: 30, quantity: 30 });
  assert.deepEqual(prescriptionStart(fixed, '2027-03-01', prev(60, 60)), { days: 60, quantity: 60 });
  assert.deepEqual(prescriptionStart(asNeeded, '2027-03-01'), { days: 30, quantity: '' }, 'zo nodig: leeg');
  assert.deepEqual(prescriptionStart(asNeeded, '2027-03-01', prev(30, 45)), { days: 45, quantity: 30 }, 'zo nodig: de vorige hoeveelheid');
  assert.deepEqual(prescriptionStart(Object.assign({}, fixed, { end_date: '2027-03-10' }), '2027-03-01', prev(90, 90)), { days: 10, quantity: 10 },
    'begrensd tot de einddatum');
});

test('hoeveelheid in letters, zoals op het Opiumwetrecept', () => {
  const cases = {
    1: 'één', 7: 'zeven', 12: 'twaalf', 20: 'twintig', 21: 'eenentwintig', 22: 'tweeëntwintig', 23: 'drieëntwintig',
    30: 'dertig', 48: 'achtenveertig', 99: 'negenennegentig', 100: 'honderd', 101: 'honderdeen', 120: 'honderdtwintig',
    122: 'honderdtweeëntwintig', 200: 'tweehonderd', 999: 'negenhonderdnegenennegentig', 1000: 'duizend',
    1001: 'duizend één', 2001: 'tweeduizend één', 1250: 'duizend tweehonderdvijftig', 2500: 'tweeduizend vijfhonderd', 12000: 'twaalfduizend',
    100000: 'honderdduizend',
  };
  for (const [n, words] of Object.entries(cases)) assert.equal(amountInWords(Number(n)), words, n);
  for (const bad of [0, -1, 1.5, 100001, '20', null]) assert.equal(amountInWords(bad), null, String(bad));
  for (let n = 1; n <= MAX_QUANTITY; n += 7) assert.match(amountInWords(n), /^[a-zëé ]+$/, String(n));
});

test('recept geblokkeerd: de verplichte gegevens van patiënt en voorschrijver die ontbreken', () => {
  const patient = {
    family_name: 'Proef', given_names: 'Anna Bea', birth_date: '1970-01-01', address: 'Teststraat 1', postcode: '1234 AB', city: 'Teststad',
  };
  const prescriber = {
    name: 'A. Voorbeeld', profession: 'huisarts', big: '00000000000', agb: '00000000', practice: 'vrij gevestigd',
    address: 'Proeflaan 2', postcode: '1234 AB', city: 'Teststad', phone: '0100000000', email: 'proef@example.org',
  };
  assert.deepEqual(prescriptionBlockers(patient, prescriber), { patient: [], prescriber: [] });
  const without = (o, ...keys) => Object.fromEntries(Object.entries(o).filter(([key]) => !keys.includes(key)));
  assert.deepEqual(prescriptionBlockers(without(patient, 'address', 'city'), prescriber).patient, ['address', 'city']);
  assert.deepEqual(prescriptionBlockers(without(patient, 'given_names'), prescriber).patient, ['initials'], 'voorletters uit de voornamen');
  assert.deepEqual(prescriptionBlockers(Object.assign(without(patient, 'given_names'), { initials: 'A.' }), prescriber).patient, []);
  assert.deepEqual(prescriptionBlockers(without(patient, 'family_name'), prescriber).patient, ['family_name']);
  assert.deepEqual(prescriptionBlockers(patient, without(prescriber, 'big', 'phone')).prescriber, ['big', 'phone']);
  assert.deepEqual(prescriptionBlockers(null, null), {
    patient: ['family_name', 'initials', 'birth_date', 'address', 'postcode', 'city'],
    prescriber: ['name', 'profession', 'big', 'agb', 'practice', 'address', 'postcode', 'city', 'phone', 'email'],
  });
});

test('inlezen: geldig, onleesbaar met alleen de id\'s, of niet bij een patiënt', () => {
  const data = validateAgreement(agreement()).data;
  assert.deepEqual(readMedication(AGREEMENT_KIND, data), { data, valid: true });
  const later = Object.assign({}, data, { dose: Object.assign({}, data.dose, { unit: 'NW', unit_version: 13 }), nieuw_veld: 1 });
  assert.deepEqual(readMedication(AGREEMENT_KIND, later), {
    data: { patient_id: PATIENT, treatment_id: TREATMENT, episode_id: EPISODE }, valid: false,
  });
  assert.deepEqual(readMedication(AGREEMENT_KIND, Object.assign({}, data, { nieuw_veld: 1 })), { data, valid: true }, 'onbekend veld valt weg');
  assert.equal(readMedication(AGREEMENT_KIND, Object.assign({}, data, { patient_id: 'x' })), null);
  assert.equal(readMedication(REQUEST_KIND, { patient_id: PATIENT }).valid, false);
  assert.equal(readMedication('episode', data), null);
  assert.ok(readMedication(AGREEMENT_KIND, Object.assign({}, data, { agreement_date: '2099-01-01' })).valid, 'geen datumgrens bij inlezen');
});

// --- Gebruiksvoorschrift en hoeveelheid ------------------------------------------------------

const d = (dose) => validateAgreement(agreement({ dose })).data.dose;

test('gebruiksvoorschrift als zin, per soort dosering', () => {
  assert.equal(doseText(d({ type: 'frequency', amount: 1, times: 2, per: 'day', unit: 'T' })), '2 maal daags 1 tablet');
  assert.equal(doseText(d({ type: 'frequency', amount: 2, times: 3, per: 'day', unit: 'T' })), '3 maal daags 2 tabletten');
  assert.equal(doseText(d({ type: 'frequency', amount: 0.5, times: 1, per: 'day', unit: 'T' })), '1 maal daags 0,5 tablet');
  assert.equal(doseText(d({ type: 'frequency', amount: 1, times: 1, per: 'week', unit: 'C' })), '1 maal per week 1 capsule');
  assert.equal(doseText(d({ type: 'dayparts', morning: 1, evening: 1, unit: 'T' })), '1-0-1-0 tablet');
  assert.equal(doseText(d({ type: 'dayparts', morning: 1.5, night: 0.25, unit: 'ML' })), '1,5-0-0-0,25 milliliter');
  assert.equal(doseText(d({ type: 'frequency', amount: 1, times: 3, per: 'day', unit: 'T', as_needed: true })),
    'zo nodig 3 maal daags 1 tablet');
  assert.equal(doseText(d({ type: 'frequency', amount: 1, times: 3, per: 'day', unit: 'T', as_needed: true }), { short: true }),
    'z.n. 3 maal daags 1 tablet');
  assert.equal(doseText(d({ type: 'frequency', amount: 2, times: 4, per: 'day', unit: 'PF', as_needed: true, show_max: true })),
    'zo nodig 4 maal daags 2 pufjes, ten hoogste 8 pufjes per dag');
  assert.equal(doseText(undefined), '');
  assert.equal(doseText({ type: 'frequency', amount: 1, times: 1, per: 'day', unit: 'XX', unit_version: 12 }), '');});

test('gebruiksvoorschrift: een onvolledige dosering geeft geen zin', () => {
  const freq = (extra) => Object.assign({ type: 'frequency', amount: 1, times: 1, per: 'day', unit: 'T', unit_version: 12 }, extra);
  assert.equal(doseText(freq({})), '1 maal daags 1 tablet');
  for (const extra of [{ times: null }, { amount: null }, { times: 0 }, { amount: 0 }, { times: 1.5 }, { amount: NaN }, { times: undefined }]) {
    assert.equal(doseText(freq(extra)), '', JSON.stringify(extra));
  }
  assert.equal(doseText({ type: 'dayparts', unit: 'T', unit_version: 12 }), '');
  assert.equal(doseText({ type: 'dayparts', morning: 0, unit: 'T', unit_version: 12 }), '');
  assert.equal(doseText({ type: 'dayparts', morning: null, evening: 1, unit: 'T', unit_version: 12 }), '0-0-1-0 tablet');
});

test('hoeveelheid = dosering × duur, naar boven afgerond op hele stuks; zo nodig zonder voorzet', () => {
  assert.equal(quantityFor(d({ type: 'frequency', amount: 1, times: 3, per: 'day', unit: 'T' }), 7), 21, '3 maal daags 1 voor een week');
  assert.equal(quantityFor(d({ type: 'frequency', amount: 1, times: 2, per: 'day', unit: 'T' }), 14), 28);
  assert.equal(quantityFor(d({ type: 'frequency', amount: 0.5, times: 3, per: 'day', unit: 'T' }), 15), 23, 'halve tabletten: naar boven');
  assert.equal(quantityFor(d({ type: 'frequency', amount: 1, times: 1, per: 'week', unit: 'C' }), 28), 4);
  assert.equal(quantityFor(d({ type: 'frequency', amount: 1, times: 1, per: 'week', unit: 'C' }), 10), 2, 'een breuk: naar boven');
  assert.equal(quantityFor(d({ type: 'dayparts', morning: 1, noon: 0.5, evening: 1, unit: 'T' }), 30), 75);
  assert.equal(quantityFor(d({ type: 'frequency', amount: 1, times: 3, per: 'day', unit: 'T', as_needed: true }), 10), null, 'zo nodig: de arts vult in');
  assert.equal(quantityFor(d({ type: 'frequency', amount: 0.1, times: 3, per: 'day', unit: 'ML' }), 7), 3, 'milliliter: ook hele eenheden');
  assert.equal(quantityFor(d({ type: 'frequency', amount: 0.1, times: 10, per: 'day', unit: 'ML' }), 7), 7, 'geen afrondingsruis naar boven');
  assert.equal(dailyAmount(d({ type: 'frequency', amount: 1, times: 2, per: 'week', unit: 'T' })), 2 / 7);
  assert.equal(dailyAmount(d({ type: 'dayparts', morning: 1, evening: 2, unit: 'T' })), 3);
});

test('tijdseenheden: een selectie uit NHG-Tabel 25 met de memocode, in zinnen en hoeveelheden', () => {
  assert.deepEqual(Object.fromEntries(DOSE_PERIODS.map((per) => [per, DOSE_PERIOD_TABLE[per].code])),
    { day: 'D', other_day: 'O', week: 'W', two_weeks: 'WT', month: 'M', three_months: 'MD', year: 'J' });
  const text = (per) => doseText(d({ type: 'frequency', amount: 1, times: 1, per, unit: 'T' }));
  assert.deepEqual(DOSE_PERIODS.map(text), [
    '1 maal daags 1 tablet', '1 maal om de dag 1 tablet', '1 maal per week 1 tablet', '1 maal per 2 weken 1 tablet',
    '1 maal per maand 1 tablet', '1 maal per 3 maanden 1 tablet', '1 maal per jaar 1 tablet',
  ]);
  assert.equal(quantityFor(d({ type: 'frequency', amount: 1, times: 1, per: 'other_day', unit: 'T' }), 14), 7);
  assert.equal(quantityFor(d({ type: 'frequency', amount: 1, times: 1, per: 'two_weeks', unit: 'T' }), 28), 2);
  for (const per of ['month', 'three_months', 'year']) {
    assert.equal(quantityFor(d({ type: 'frequency', amount: 1, times: 1, per, unit: 'T' }), 90), null, per + ': de arts vult zelf in');
    assert.equal(dailyAmount(d({ type: 'frequency', amount: 1, times: 1, per, unit: 'T' })), null, per);
  }
  assert.ok(validateAgreement(agreement({ dose: { type: 'frequency', amount: 1, times: 1, per: 'month', unit: 'T' } })).data);
  assert.equal(validateAgreement(agreement({ dose: { type: 'frequency', amount: 1, times: 1, per: 'fortnight', unit: 'T' } })).errors['dose.per'], 'dossier.error.choice');
});

test('geen hoeveelheid bij staken, een eenheid zonder factor of een ongeldige duur', () => {
  assert.equal(quantityFor(undefined, 14), null, 'staken: geen dosering');
  assert.equal(quantityFor(d({ type: 'frequency', amount: 1, times: 2, per: 'day', unit: 'ZA' }), 14), null);
  assert.equal(quantityFor(d({ type: 'frequency', amount: 1, times: 2, per: 'day', unit: 'SP' }), 14), null, 'spray zonder factor');
  assert.equal(quantityFor(d({ type: 'frequency', amount: 1, times: 2, per: 'day', unit: 'T' }), 0), null);
  assert.equal(quantityFor(d({ type: 'frequency', amount: 1, times: 2, per: 'day', unit: 'T' }), 367), null);
  assert.equal(quantityFor(d({ type: 'frequency', amount: 1, times: 2, per: 'day', unit: 'T' }), 1.5), null);
});

test('geen voorzet die het verstrekkingsverzoek weigert', () => {
  assert.equal(quantityFor(d({ type: 'frequency', amount: 0.001, times: 1, per: 'week', unit: 'T' }), 1), 1, 'kleinste uitkomst: één stuk');
  assert.equal(quantityFor(d({ type: 'frequency', amount: 10000, times: 24, per: 'day', unit: 'T' }), 366), null, 'boven het maximum');
  assert.equal(quantityFor(d({ type: 'frequency', amount: 10000, times: 10, per: 'day', unit: 'T' }), 1), MAX_QUANTITY, 'precies het maximum');
  assert.equal(quantityFor(d({ type: 'frequency', amount: 10000, times: 10, per: 'day', unit: 'T' }), 2), null);
  // Elke voorzet past in een verstrekkingsverzoek.
  const request = (quantity) => validateRequest({ patient_id: PATIENT, treatment_id: TREATMENT, agreement_id: id(1), request_date: TODAY, quantity, unit: 'T' }, { today: TODAY });
  for (const amount of [0.001, 0.5, 1, 2.5, 10000]) {
    for (const times of [1, 3, 24]) {
      for (const per of ['day', 'week']) {
        for (const days of [1, 6, 7, 30, 366]) {
          const q = quantityFor(d({ type: 'frequency', amount, times, per, unit: 'T' }), days);
          if (q !== null) assert.ok(request(q).data, [amount, times, per, days, q].join(' '));
        }
      }
    }
  }
});

// --- Effectieve periode ------------------------------------------------------------------------

function a(n, changes) {
  return { id: id(n), valid: true, data: validateAgreement(agreement(changes)).data };
}

test('starten, wijzigen en staken: elke afspraak geldt tot de dag vóór haar opvolger', () => {
  const list = [
    a(3, { previous_id: id(2), stopped: true, dose: undefined, start_date: '2026-03-01', agreement_date: '2026-03-01', reason_code: '8' }),
    a(1, { start_date: '2026-01-01', agreement_date: '2026-01-01' }),
    a(2, { previous_id: id(1), start_date: '2026-02-01', agreement_date: '2026-02-01', reason_code: '4' }),
  ];
  const [g] = effectivePeriods(list);
  assert.equal(g.problem, null);
  assert.deepEqual(g.chain.map((e) => [e.id, e.from, e.to, e.stopped]), [
    [id(1), '2026-01-01', '2026-01-31', false],
    [id(2), '2026-02-01', '2026-02-28', false],
    [id(3), '2026-03-01', null, true],
  ]);
  assert.equal(treatmentState(g, '2025-12-31'), 'planned');
  assert.equal(treatmentState(g, '2026-01-15'), 'active');
  assert.equal(currentAgreement(g, '2026-01-31').id, id(1));
  assert.equal(currentAgreement(g, '2026-02-01').id, id(2));
  assert.equal(treatmentState(g, '2026-03-01'), 'stopped');
  assert.equal(currentAgreement(g, '2026-03-01'), null);
});

test('ingangsdatum in de toekomst, einddatum vóór de opvolger, en een correctie verandert de keten niet', () => {
  const first = a(1, { start_date: '2026-01-01', agreement_date: '2026-01-01', end_date: '2026-01-10' });
  const next = a(2, { previous_id: id(1), start_date: '2027-01-01', reason_code: '10' });
  const [g] = effectivePeriods([first, next]);
  assert.deepEqual(g.chain.map((e) => [e.from, e.to]), [['2026-01-01', '2026-01-10'], ['2027-01-01', null]]);
  assert.equal(treatmentState(g, '2026-01-05'), 'active');
  assert.equal(treatmentState(g, TODAY), 'planned', 'tussen einddatum en de afspraak in de toekomst');
  assert.equal(currentAgreement(g, TODAY), null);
  assert.equal(treatmentState(g, '2027-06-01'), 'active');
  // Correctie (nieuwe versie van afspraak 1, zelfde id): zelfde keten.
  const corrected = a(1, { start_date: '2026-01-02', agreement_date: '2026-01-01', end_date: '2026-01-10' });
  assert.deepEqual(effectivePeriods([next, corrected])[0].chain.map((e) => e.id), [id(1), id(2)]);
  // Afgelopen: alleen een einddatum in het verleden.
  const [ended] = effectivePeriods([first]);
  assert.equal(treatmentState(ended, TODAY), 'ended');
});

// Annuleren: vandaag 1 maart 2027; afspraak 1 loopt sinds januari.
const MAR1 = '2027-03-01';
const running = () => a(1, { start_date: '2027-01-03', agreement_date: '2027-01-03' });
const plannedChange = (changes = {}) => a(2, Object.assign({ previous_id: id(1), start_date: '2027-03-15', agreement_date: MAR1, reason_code: '4', dose: { type: 'frequency', amount: 1, unit: 'T', times: 2, per: 'day' } }, changes));

test('geannuleerd: veld cancelled blijft bewaard; niet als voorganger en niet bij een recept', () => {
  assert.equal(validateAgreement(agreement({ cancelled: true })).data.cancelled, true);
  assert.equal(validateAgreement(agreement({ cancelled: 'ja' })).data.cancelled, undefined, 'alleen true telt');
  const prev = { id: id(1), data: validateAgreement(agreement({ cancelled: true })).data };
  assert.equal(validateAgreement(agreement({ previous_id: id(1), reason_code: '4' }), { previous: prev }).errors.previous_id, 'med.error.previousCancelled');
  const r = validateRequest({ patient_id: PATIENT, treatment_id: TREATMENT, agreement_id: id(1), request_date: TODAY, quantity: 1, unit: 'T' }, { agreement: prev });
  assert.equal(r.errors.agreement_id, 'med.error.agreementCancelled');
});

test('cancel_type: annulled of erased, alleen bij een geannuleerde afspraak; zonder het veld blijft een oud record geldig', () => {
  assert.deepEqual([...CANCEL_TYPES], ['annulled', 'erased']);
  for (const type of CANCEL_TYPES) assert.equal(validateAgreement(agreement({ cancelled: true, cancel_type: type })).data.cancel_type, type);
  assert.equal(validateAgreement(agreement({ cancelled: true, cancel_type: 'weg' })).errors.cancel_type, 'dossier.error.choice');
  assert.equal(validateAgreement(agreement({ cancelled: true })).data.cancel_type, undefined, 'oud record: geannuleerd');
  assert.equal(validateAgreement(agreement({ cancel_type: 'erased' })).data.cancel_type, undefined, 'zonder cancelled telt het niet');
});

test('endActions: gepland → annuleren; ingegaan met recept → stoppen; zonder recept → stoppen of schrappen', () => {
  const [g] = effectivePeriods([running(), plannedChange()]);
  const [now, later] = g.chain;
  assert.deepEqual(endActions(later, MAR1, false), ['annul']);
  assert.deepEqual(endActions(later, MAR1, true), ['annul'], 'ook met recept: wat niet is ingegaan, wordt geannuleerd');
  assert.deepEqual(endActions(now, MAR1, true), ['stop']);
  assert.deepEqual(endActions(now, MAR1, false), ['stop', 'erase']);
  assert.deepEqual(endActions(later, '2027-03-15', false), ['stop', 'erase'], 'op de ingangsdatum is ze ingegaan');
  assert.deepEqual(endActions(null, MAR1, false), []);
});

test('hasRequest: één regel voor corrigeren en schrappen', () => {
  const req = { id: 'r1', kind: REQUEST_KIND, data: { agreement_id: id(1), request_date: MAR1 } };
  assert.equal(hasRequest(id(1), [req]), true);
  assert.equal(hasRequest(id(2), [req]), false);
  assert.equal(hasRequest(id(1), [req]), firstRequestFor(id(1), [req]) !== null);
});

test('cancelledWithRequest: alleen een geannuleerde afspraak met recept blijft zichtbaar', () => {
  const [g] = effectivePeriods([running(), plannedChange({ cancelled: true, cancel_type: 'annulled' })]);
  assert.deepEqual(cancelledWithRequest(g, []), []);
  const req = { id: 'r1', kind: REQUEST_KIND, data: { agreement_id: id(2), request_date: MAR1 } };
  assert.deepEqual(cancelledWithRequest(g, [req]).map((c) => c.id), [id(2)]);
  assert.deepEqual(cancelledWithRequest(null, [req]), []);
});

test('stoppen vóór een geplande wijziging: de wijziging wordt geannuleerd, op 5 en 15 maart gestopt', () => {
  const [g0] = effectivePeriods([running(), plannedChange()]);
  const plan = planSuccessor(g0, '2027-03-05', MAR1);
  assert.equal(plan.error, null);
  assert.equal(plan.previous.id, id(1));
  assert.deepEqual(plan.cancel.map((e) => e.id), [id(2)]);
  const stop = a(3, { previous_id: id(1), stopped: true, dose: undefined, start_date: '2027-03-05', agreement_date: MAR1, reason_code: '8' });
  const [g] = effectivePeriods([running(), plannedChange({ cancelled: true }), stop]);
  assert.equal(g.problem, null);
  assert.deepEqual(g.chain.map((e) => [e.id, e.from, e.to]), [[id(1), '2027-01-03', '2027-03-04'], [id(3), '2027-03-05', null]]);
  assert.deepEqual(g.cancelled.map((e) => e.id), [id(2)]);
  assert.equal(treatmentState(g, MAR1), 'active');
  assert.equal(treatmentState(g, '2027-03-05'), 'stopped');
  assert.equal(treatmentState(g, '2027-03-15'), 'stopped');
  assert.equal(currentAgreement(g, '2027-03-15'), null);
});

test('wijzigen vóór een geplande wijziging: op 5 maart de nieuwe dosering, de geplande wordt geannuleerd', () => {
  const [g0] = effectivePeriods([running(), plannedChange()]);
  assert.deepEqual(planSuccessor(g0, '2027-03-05', MAR1).cancel.map((e) => e.id), [id(2)]);
  const change = a(3, { previous_id: id(1), start_date: '2027-03-05', agreement_date: MAR1, reason_code: '4' });
  const [g] = effectivePeriods([running(), plannedChange({ cancelled: true }), change]);
  assert.equal(currentAgreement(g, '2027-03-05').id, id(3));
  assert.equal(currentAgreement(g, '2027-03-20').id, id(3));
});

test('een geannuleerde afspraak telt nergens mee, ook niet als gepland', () => {
  const [g] = effectivePeriods([running(), plannedChange({ cancelled: true })]);
  assert.deepEqual(g.chain.map((e) => [e.id, e.to]), [[id(1), null]], 'geen einde door de vervallen opvolger');
  assert.equal(currentAgreement(g, '2027-03-20').id, id(1));
  // Een eerste afspraak die vervalt voordat ze ingaat: de behandeling is vervallen.
  const [only] = effectivePeriods([a(1, { start_date: '2027-03-15', agreement_date: MAR1, cancelled: true })]);
  assert.equal(only.problem, null);
  assert.equal(treatmentState(only, MAR1), 'cancelled');
  assert.equal(currentAgreement(only, '2027-03-20'), null);
  // Een afspraak die op een vervallen afspraak volgt, is niet te volgen.
  const after = a(3, { previous_id: id(2), start_date: '2027-04-01', agreement_date: MAR1, reason_code: '4' });
  const [bad] = effectivePeriods([running(), plannedChange({ cancelled: true }), after]);
  assert.equal(bad.problem, 'after_cancelled');
  assert.equal(treatmentState(bad, MAR1), 'problem');
});

test('planSuccessor: voorganger op de ingangsdatum, alles daarna vervalt; ingegane afspraken niet', () => {
  const third = a(3, { previous_id: id(2), start_date: '2027-04-01', agreement_date: MAR1, reason_code: '4' });
  const [g] = effectivePeriods([running(), plannedChange(), third]);
  const ids = (p) => [p.previous && p.previous.id, p.cancel.map((e) => e.id), p.error];
  assert.deepEqual(ids(planSuccessor(g, '2027-03-20', MAR1)), [id(2), [id(3)], null], 'tussen twee geplande');
  assert.deepEqual(ids(planSuccessor(g, '2027-04-10', MAR1)), [id(3), [], null], 'na de laatste');
  assert.deepEqual(ids(planSuccessor(g, '2027-03-15', MAR1)), [id(1), [id(2), id(3)], null], 'op de datum van een geplande: die vervalt');
  // Op 20 maart is afspraak 2 al ingegaan: terug naar 10 maart zou haar laten vervallen.
  assert.deepEqual(ids(planSuccessor(g, '2027-03-10', '2027-03-20')), [null, [], 'med.error.cancelStarted']);
  const stop = a(4, { previous_id: id(3), stopped: true, dose: undefined, start_date: '2027-05-01', agreement_date: MAR1, reason_code: '8' });
  const [withStop] = effectivePeriods([running(), plannedChange(), third, stop]);
  assert.deepEqual(ids(planSuccessor(withStop, '2027-04-20', MAR1)), [id(3), [id(4)], null], 'een geplande stop vervalt ook');
  assert.deepEqual(ids(planSuccessor(withStop, '2027-06-01', MAR1)), [null, [], 'med.error.previousStopped']);
  assert.equal(planSuccessor(null, MAR1, MAR1).error, 'med.error.previous');
});

test('planSuccessor bij stoppen: een geplande stop vervangen door een latere of eerdere', () => {
  const third = a(3, { previous_id: id(2), start_date: '2027-04-01', agreement_date: MAR1, reason_code: '4' });
  const stop = a(4, { previous_id: id(3), stopped: true, dose: undefined, start_date: '2027-05-01', agreement_date: MAR1, reason_code: '8' });
  const [g] = effectivePeriods([running(), plannedChange(), third, stop]);
  const ids = (p) => [p.previous && p.previous.id, p.cancel.map((e) => e.id), p.error];
  assert.equal(plannedStop(g, MAR1).id, id(4));
  assert.deepEqual(ids(planSuccessor(g, '2027-06-01', MAR1, { stopping: true })), [id(3), [id(4)], null], 'later');
  assert.deepEqual(ids(planSuccessor(g, '2027-05-01', MAR1, { stopping: true })), [id(3), [id(4)], null], 'dezelfde datum');
  assert.deepEqual(ids(planSuccessor(g, '2027-04-20', MAR1, { stopping: true })), [id(3), [id(4)], null], 'eerder');
  assert.deepEqual(ids(planSuccessor(g, '2027-03-20', MAR1, { stopping: true })), [id(2), [id(3), id(4)], null], 'vóór een geplande wijziging');
  // Een staking die al is ingegaan, is geen geplande stop meer.
  assert.equal(plannedStop(g, '2027-05-01'), null);
  assert.deepEqual(ids(planSuccessor(g, '2027-06-01', '2027-05-01', { stopping: true })), [null, [], 'med.error.previousStopped']);
  const [noStop] = effectivePeriods([running(), plannedChange()]);
  assert.equal(plannedStop(noStop, MAR1), null);
});

test('sameStop: dezelfde datum en reden als de geplande stop, spaties tellen niet', () => {
  const stop = { from: '2027-05-01', data: { reason_code: '8', reason_text: 'proeftoelichting' } };
  assert.equal(sameStop(stop, '2027-05-01', { reason_code: '8', reason_text: ' proeftoelichting ' }), true);
  assert.equal(sameStop(stop, '2027-05-02', { reason_code: '8', reason_text: 'proeftoelichting' }), false, 'andere datum');
  assert.equal(sameStop(stop, '2027-05-01', { reason_code: '5', reason_text: 'proeftoelichting' }), false, 'andere reden');
  assert.equal(sameStop(stop, '2027-05-01', { reason_code: '8', reason_text: '' }), false, 'andere toelichting');
  assert.equal(sameStop(null, '2027-05-01', { reason_code: '8' }), false, 'geen geplande stop');
});

test('planSuccessor: een wijziging die vandaag ingaat, is de voorganger van een stop op dezelfde dag', () => {
  const later = a(3, { previous_id: id(2), start_date: '2027-03-25', agreement_date: MAR1, reason_code: '4' });
  const [g] = effectivePeriods([running(), plannedChange(), later]);
  const ids = (p) => [p.previous && p.previous.id, p.cancel.map((e) => e.id), p.error];
  assert.deepEqual(ids(planSuccessor(g, '2027-03-15', '2027-03-15')), [id(2), [id(3)], null], 'op 15 maart is de wijziging ingegaan');
  assert.deepEqual(ids(planSuccessor(g, '2027-03-15', '2027-03-14')), [id(1), [id(2), id(3)], null], 'op 14 maart nog gepland: die vervalt');
  const stop = a(4, { previous_id: id(2), stopped: true, dose: undefined, start_date: '2027-03-15', agreement_date: '2027-03-15', reason_code: '8' });
  const cancelled = a(3, { previous_id: id(2), start_date: '2027-03-25', agreement_date: MAR1, reason_code: '4', cancelled: true });
  const [after] = effectivePeriods([running(), plannedChange(), cancelled, stop]);
  assert.equal(after.problem, null);
  assert.deepEqual(after.chain.map((e) => [e.id, e.from, e.to]), [[id(1), '2027-01-03', '2027-03-14'], [id(2), '2027-03-15', '2027-03-14'], [id(4), '2027-03-15', null]]);
  assert.equal(treatmentState(after, '2027-03-15'), 'stopped');
  assert.deepEqual(after.cancelled.map((e) => e.id), [id(3)]);
});

test('focusAgreement: vandaag, anders de eerstvolgende geplande, anders de laatste die niet gestopt is', () => {
  const first = a(1, { start_date: '2027-03-15', agreement_date: MAR1 });
  const next = a(2, { previous_id: id(1), start_date: '2027-03-25', agreement_date: MAR1, reason_code: '4' });
  const [planned] = effectivePeriods([first, next]);
  assert.equal(focusAgreement(planned, MAR1).id, id(1), 'nog niet begonnen: de eerstvolgende, niet de laatste');
  assert.equal(focusAgreement(planned, '2027-03-20').id, id(1));
  assert.equal(focusAgreement(planned, '2027-03-25').id, id(2));
  const stop = a(3, { previous_id: id(2), stopped: true, dose: undefined, start_date: '2027-04-01', agreement_date: MAR1, reason_code: '8' });
  const [stopped] = effectivePeriods([first, next, stop]);
  assert.equal(focusAgreement(stopped, '2027-04-10').id, id(2), 'gestopt: de laatste die gold');
  const [ended] = effectivePeriods([a(1, { start_date: '2027-01-01', agreement_date: '2027-01-01', end_date: '2027-02-01' })]);
  assert.equal(focusAgreement(ended, MAR1).id, id(1));
  assert.equal(focusAgreement(null, MAR1), null);
});

test('sameProduct: dezelfde velden en waarden, in welke volgorde ook', () => {
  assert.equal(sameProduct({ source: 'free', name: 'Proefmiddel B' }, { name: 'Proefmiddel B', source: 'free' }), true);
  assert.equal(sameProduct({ source: 'free', name: 'Proefmiddel B' }, { source: 'free', name: 'Proefmiddel C' }), false);
  assert.equal(sameProduct({ source: 'free', name: 'B', opium: true }, { source: 'free', name: 'B' }), false);
});

test('sameProduct: een generiek middel en een product uit dezelfde groep zijn hetzelfde middel', () => {
  const cbg = Object.assign({}, CBG_PRODUCT, { generic_key: GENERIC_PRODUCT.generic_key });
  assert.equal(sameProduct(GENERIC_PRODUCT, cbg), true);
  assert.equal(sameProduct(cbg, Object.assign({}, cbg, { registration: 'RVG 11111', name: 'Proefmiddel Beta 500 mg' })), true);
  assert.equal(sameProduct(GENERIC_PRODUCT, Object.assign({}, GENERIC_PRODUCT, { generic_key: 'proefstof|tablet|oraal gebruik|1000mg' })), false);
  assert.equal(sameProduct(GENERIC_PRODUCT, CBG_PRODUCT), false, 'product zonder groep (van vóór F4b): niet hetzelfde');
  assert.equal(sameProduct({ source: 'free', name: 'A', generic_key: 'k' }, { source: 'free', name: 'B', generic_key: 'k' }), false, 'vrije tekst alleen exact');
});

test('vervangen op de eigen ingangsdatum: de oude afspraak geldt geen dag', () => {
  const [g] = effectivePeriods([
    a(1, { start_date: '2026-12-13' }),
    a(2, { previous_id: id(1), start_date: '2026-12-13', reason_code: '12' }),
  ]);
  assert.deepEqual(g.chain.map((e) => [e.from, e.to]), [['2026-12-13', '2026-12-12'], ['2026-12-13', null]]);
  assert.equal(currentAgreement(g, TODAY).id, id(2));
});

test('een kapotte keten wordt gemeld, niet geraden', () => {
  const root = a(1, { start_date: '2026-01-01', agreement_date: '2026-01-01' });
  const problem = (list) => effectivePeriods(list)[0].problem;
  assert.equal(problem([root, a(2, { previous_id: id(9), reason_code: '4' })]), 'unknown_previous');
  assert.equal(problem([a(2, { previous_id: id(9), reason_code: '4' })]), 'unknown_previous');
  assert.equal(problem([root, a(2, { previous_id: id(1), reason_code: '4' }), a(3, { previous_id: id(1), reason_code: '4' })]), 'two_successors');
  assert.equal(problem([root, a(2, {})]), 'two_starts');
  assert.equal(problem([a(2, { previous_id: id(3), reason_code: '4' }), a(3, { previous_id: id(2), reason_code: '4' })]), 'loop');
  assert.equal(problem([root, a(2, { previous_id: id(1), stopped: true, dose: undefined, reason_code: '8' }),
    a(3, { previous_id: id(2), reason_code: '4' })]), 'after_stop');
  assert.equal(problem([root, a(2, { previous_id: id(1), start_date: '2025-12-01', agreement_date: '2025-12-01', reason_code: '4' })]), 'order');
  assert.equal(problem([root, { id: id(2), valid: false, data: { patient_id: PATIENT, treatment_id: TREATMENT } }]), 'invalid');
  const g = effectivePeriods([root, a(2, {})])[0];
  assert.deepEqual(g.chain, []);
  assert.equal(treatmentState(g, TODAY), 'problem');
  assert.equal(currentAgreement(g, TODAY), null);
});

test('effectieve periode: per behandeling, op ingangsdatum van de eerste afspraak', () => {
  const other = '5a8b0f8d-6c7e-4b1a-9f4d-1b5d6c7a8f9e';
  const groups = effectivePeriods([
    a(1, { start_date: '2026-05-01', agreement_date: '2026-05-01' }),
    a(2, { treatment_id: other, start_date: '2026-02-01', agreement_date: '2026-02-01' }),
  ]);
  assert.deepEqual(groups.map((g) => g.treatmentId), [other, TREATMENT]);
  assert.deepEqual(effectivePeriods([]), []);
});

test('teksten van de dosering hebben alle plaatshouders', () => {
  assert.ok(!t('med.dose.asNeeded', { dose: 'x', max: 1, unit: 'y' }).includes('{'));
});

// --- Overkoepelend (rekenpunt 3) ------------------------------------------------

const AMOUNTS = [0.001, 0.25, 0.5, 1, 1.5, 2, 12.345, 999.999, 10000];

test('elk getal dat de app toont, leest ze terug als hetzelfde getal', () => {
  for (const n of AMOUNTS) {
    const shown = formatAmount(n);
    assert.ok(!shown.includes('.'), shown);
    assert.equal(d({ type: 'frequency', amount: shown, times: 1, per: 'day', unit: 'T' }).amount, n, shown);
  }
  assert.equal(formatAmount(1000), '1000');
  assert.equal(formatAmount(0.5), '0,5');
});

test('het maximum volgt uit de dosering: aantal keer × per keer, of de som van de dagdelen', () => {
  assert.equal(maxPerDose(d({ type: 'frequency', amount: 2, times: 3, per: 'day', unit: 'T' })), 6);
  assert.equal(maxPerDose(d({ type: 'frequency', amount: 0.5, times: 3, per: 'day', unit: 'T' })), 1.5);
  assert.equal(maxPerDose(d({ type: 'dayparts', morning: 1, noon: 0.5, evening: 2, unit: 'T' })), 3.5);
  assert.equal(maxPerDose(d({ type: 'frequency', amount: 1, times: 1, per: 'week', unit: 'T' })), 1, 'per periode, niet per dag gedeeld');
  assert.equal(maxPerDose({ type: 'frequency', amount: 1, per: 'day', unit: 'T' }), null, 'onvolledig');
  assert.equal(maxPerDose(undefined), null);
});

test('ten hoogste: per periode bij zo nodig met vinkje, per etmaal op verzoek', () => {
  const week = d({ type: 'frequency', amount: 1, times: 2, per: 'week', unit: 'T', as_needed: true, show_max: true });
  assert.equal(doseText(week), 'zo nodig 2 maal per week 1 tablet, ten hoogste 2 tabletten per week');
  assert.equal(doseText(week, { maxPerDay: true }), 'zo nodig 2 maal per week 1 tablet, ten hoogste 2 tabletten per etmaal',
    'de hele gift van een periode kan op één dag vallen');
  assert.equal(doseText(d({ type: 'frequency', amount: 1, times: 1, per: 'other_day', unit: 'T', as_needed: true, show_max: true })),
    'zo nodig 1 maal om de dag 1 tablet, ten hoogste 1 tablet per 2 dagen');
  assert.equal(doseText(d({ type: 'dayparts', morning: 1, evening: 1, unit: 'T', as_needed: true, show_max: true })),
    'zo nodig 1-0-1-0 tablet, ten hoogste 2 tabletten per dag');
  assert.equal(doseText(d({ type: 'frequency', amount: 1, times: 3, per: 'day', unit: 'T' }), { maxPerDay: true }),
    '3 maal daags 1 tablet, ten hoogste 3 tabletten per etmaal', 'Opiumwet: ook bij een vaste dosering');
  assert.equal(doseText(d({ type: 'frequency', amount: 1, times: 3, per: 'day', unit: 'T', as_needed: true })),
    'zo nodig 3 maal daags 1 tablet', 'zonder vinkje geen maximum');
  for (const per of DOSE_PERIODS) {
    const text = doseText(d({ type: 'frequency', amount: 1, times: 1, per, unit: 'T', as_needed: true, show_max: true }));
    assert.match(text, /, ten hoogste 1 tablet per /, per);
  }
});

test('Opiumwetblad: het maximum per etmaal ook in letters', () => {
  assert.equal(doseText(d({ type: 'frequency', amount: 1, times: 4, per: 'day', unit: 'T', as_needed: true }), { maxPerDay: true, inWords: true }),
    'zo nodig 4 maal daags 1 tablet, ten hoogste 4 (vier) tabletten per etmaal');
  assert.equal(doseText(d({ type: 'frequency', amount: 0.5, times: 3, per: 'day', unit: 'T' }), { maxPerDay: true, inWords: true }),
    '3 maal daags 0,5 tablet, ten hoogste 1,5 tabletten per etmaal',
    'een gebroken getal alleen in cijfers');
  assert.equal(amountWithWords(20), '20 (twintig)');
  assert.equal(amountWithWords(1.5), '1,5');
});

test('bladen: gewone middelen samen, per zes; elk Opiumwetmiddel op een eigen blad', () => {
  const opium = (line) => line.startsWith('O');
  assert.deepEqual(planSheets(['G1', 'O1', 'G2', 'O2'], opium),
    [{ opium: false, lines: ['G1', 'G2'] }, { opium: true, lines: ['O1'] }, { opium: true, lines: ['O2'] }]);
  assert.deepEqual(planSheets(['O1'], opium), [{ opium: true, lines: ['O1'] }]);
  const many = Array.from({ length: LINES_PER_SHEET + 1 }, (_, i) => 'G' + i);
  assert.deepEqual(planSheets(many, opium).map((s) => s.lines.length), [LINES_PER_SHEET, 1]);
  assert.deepEqual(planSheets([], opium), []);
});

test('een afspraak uit een oude back-up met max_per_day blijft te lezen en rekent met de dosering', () => {
  const old = { type: 'frequency', amount: 1, times: 3, per: 'day', unit: 'T', as_needed: true, max_per_day: 4 };
  const read = validateAgreement(agreement({ dose: old }));
  assert.ok(read.data, JSON.stringify(read.errors));
  assert.equal(read.data.dose.max_per_day, undefined, 'het oude veld valt weg');
  assert.equal(doseText(read.data.dose, { maxPerDay: true }), 'zo nodig 3 maal daags 1 tablet, ten hoogste 3 tabletten per etmaal');
  const fixed = validateAgreement(agreement({ dose: { type: 'frequency', amount: 1, times: 3, per: 'day', unit: 'T', max_per_day: 6 } }));
  assert.ok(fixed.data, 'ook zonder zo nodig geen fout meer');
  assert.equal(fixed.data.dose.max_per_day, undefined);
});

test('elke geldige dosering geeft een zin, in elke eenheid van de tabel', () => {
  const doses = [];
  for (const unit of unitCodes()) {
    doses.push({ type: 'frequency', amount: 1, times: 1, per: 'day', unit });
    doses.push({ type: 'frequency', amount: 2.5, times: 3, per: 'week', unit });
    doses.push({ type: 'dayparts', morning: 0.5, night: 2, unit });
    doses.push({ type: 'frequency', amount: 1, times: 4, per: 'day', unit, as_needed: true, show_max: true });
    doses.push({ type: 'dayparts', evening: 1, unit, as_needed: true, show_max: true });
  }
  for (const input of doses) {
    const dose = d(input);
    const text = doseText(dose);
    assert.ok(text && !/[{}[\]]|undefined|NaN/.test(text), JSON.stringify(input) + ' -> ' + text);
    assert.ok(text.includes(unitText(dose.unit, dose.unit_version, false)) || text.includes(unitText(dose.unit, dose.unit_version, true)), text);
  }
});

test('elke voorzet past in een verzoek bij de eigen afspraak, in de eenheid van de dosering', () => {
  for (const unit of unitCodes()) {
    for (const dose of [
      { type: 'frequency', amount: 0.5, times: 3, per: 'day', unit },
      { type: 'frequency', amount: 1, times: 2, per: 'week', unit },
      { type: 'dayparts', morning: 1, evening: 1.5, unit },
    ]) {
      const ag = { id: id(1), data: validateAgreement(agreement({ dose })).data };
      for (const days of [1, 3, 7, 30, 90, 366]) {
        const q = quantityFor(ag.data.dose, days);
        if (!unitCountable(unit, 12)) { assert.equal(q, null, unit); continue; }
        assert.ok(q !== null, unit + ' ' + days);
        const r = validateRequest({
          patient_id: PATIENT, treatment_id: TREATMENT, agreement_id: id(1), request_date: TODAY,
          quantity: formatAmount(q), unit: ag.data.dose.unit, duration_days: days,
        }, { agreement: ag });
        assert.ok(r.data, JSON.stringify(dose) + ' ' + days + ' ' + JSON.stringify(r.errors));
        assert.equal(r.data.quantity, q);
      }
    }
  }
});

// --- Patient_id en wat de kluis koppelt ----------------------------------------------------------------

test('één regel voor het patient_id: wat een lezer aan een patiënt koppelt, vindt de kluis ook', () => {
  const variants = [PATIENT, ' ' + PATIENT, PATIENT + '\n', '\t' + PATIENT + ' ', PATIENT.toUpperCase(), PATIENT + 'x', '', '   ', 42, null, undefined, [PATIENT]];
  const episode = { name: 'Proef', icpc_code: 'R96', icpc_title: 'Proeftitel', icpc_version: 99, start_date: '2026-01-01' };
  const request = { treatment_id: TREATMENT, agreement_id: id(1), request_date: TODAY, quantity: 1, unit: 'T' };
  for (const v of variants) {
    const label = JSON.stringify(v);
    const expected = patientIdOf(AGREEMENT_KIND, id(9), { patient_id: v });
    assert.equal(uuidOf(v), expected, label);
    const read = [
      readMedication(AGREEMENT_KIND, Object.assign(agreement(), { patient_id: v })),
      readMedication(REQUEST_KIND, Object.assign({ patient_id: v }, request)),
    ];
    for (const r of read) assert.equal(r ? r.data.patient_id : null, expected, 'medicatie ' + label);
    const item = readItem(EPISODE_KIND, Object.assign({ patient_id: v }, episode));
    assert.equal(item ? item.patient_id : null, expected, 'dossier ' + label);
  }
});

test('een getal dat na afronden 0 of te groot wordt, wordt geweigerd', () => {
  const request = (quantity) => validateRequest({ patient_id: PATIENT, treatment_id: TREATMENT, agreement_id: id(1), request_date: TODAY, quantity, unit: 'T' });
  assert.equal(request(1e-10).errors.quantity, 'med.error.number');
  assert.equal(request(0.0004).errors.quantity, 'med.error.number');
  assert.equal(request(0.001).data.quantity, 0.001);
  assert.equal(request(MAX_QUANTITY).data.quantity, MAX_QUANTITY);
  assert.equal(request(MAX_QUANTITY + 1e-9).errors.quantity, 'med.error.number');
  assert.equal(validateAgreement(agreement({ dose: { type: 'frequency', amount: 1e-10, times: 1, per: 'day', unit: 'T' } })).errors['dose.amount'], 'med.error.number', 'ook bij de dosering');
});

test('corrigeren: het eerste verstrekkingsverzoek bij de afspraak houdt het tegen', () => {
  const req = (n, agreementId, date) => ({ id: 'r' + n, kind: REQUEST_KIND, data: date ? { agreement_id: agreementId, request_date: date } : { agreement_id: agreementId } });
  const other = { id: 'a9', kind: AGREEMENT_KIND, data: { agreement_id: 'a1' } };
  assert.equal(firstRequestFor('a1', []), null);
  assert.equal(firstRequestFor('a1', [other, req(1, 'a2', '2027-03-01')]), null, 'alleen verzoeken bij deze afspraak');
  assert.equal(firstRequestFor('a1', [req(1, 'a1', '2027-03-09'), req(2, 'a1', '2027-03-02'), req(3, 'a2', '2027-01-01')]).id, 'r2', 'het eerste op datum');
  assert.equal(firstRequestFor('a1', [req(1, 'a1', null)]).id, 'r1', 'een onleesbaar verzoek telt ook');
  assert.equal(firstRequestFor('a1', [req(1, 'a1', null), req(2, 'a1', '2027-03-02')]).id, 'r2', 'met datum gaat voor');
});

test('checkDose: wat opslaan afwijst, geeft geen dosering; anders dezelfde als bij opslaan', () => {
  const base = { type: 'frequency', amount: '2', times: '3', per: 'day', unit: 'T' };
  assert.equal(checkDose(Object.assign({}, base, { times: '' })), null, 'onvolledig');
  const ok = checkDose(Object.assign({}, base, { as_needed: true, show_max: true }));
  assert.deepEqual(ok, { type: 'frequency', amount: 2, times: 3, per: 'day', unit: 'T', unit_version: UNIT_VERSION, as_needed: true, show_max: true });
  assert.equal(doseText(ok), 'zo nodig 3 maal daags 2 tabletten, ten hoogste 6 tabletten per dag');
});

// --- Kiezen in de keten: het verzonnen afbouwschema A–D, vandaag 05-01-2027 ------------------
// A 4 maal daags 01-01 (recept), B 3 maal daags 08-01 (recept), C 2 maal daags
// 15-01, D 1 maal daags 22-01 tot en met 28-01 (einddatum).
const JAN5 = '2027-01-05';
const times = (n) => ({ type: 'frequency', amount: 1, unit: 'T', times: n, per: 'day' });
const scheme = () => [
  a(1, { start_date: '2027-01-01', agreement_date: '2027-01-01', dose: times(4) }),
  a(2, { previous_id: id(1), start_date: '2027-01-08', agreement_date: '2027-01-01', reason_code: '4', dose: times(3) }),
  a(3, { previous_id: id(2), start_date: '2027-01-15', agreement_date: '2027-01-01', reason_code: '4', dose: times(2) }),
  a(4, { previous_id: id(3), start_date: '2027-01-22', end_date: '2027-01-28', agreement_date: '2027-01-01', reason_code: '4', dose: times(1) }),
];
const prescribed = new Set([id(1), id(2)]);
const withRequest = (agreementId) => prescribed.has(agreementId);
const schemeGroup = () => effectivePeriods(scheme())[0];
const NEW_ID = id(9);

// De keten na het plan: geannuleerd, nieuwe versies en de nieuwe afspraak.
function applied(plan, newData = null) {
  const cancelIds = new Set(plan.cancel.map((e) => e.id));
  const updates = new Map(plan.updates.map((u) => [u.entry.id, u.changes]));
  const list = scheme().map((x) => {
    let data = x.data;
    if (cancelIds.has(x.id)) data = Object.assign({}, data, { cancelled: true, cancel_type: 'annulled' });
    if (updates.has(x.id)) data = shiftedData(data, updates.get(x.id), NEW_ID);
    const checked = validateAgreement(data);
    assert.ok(checked.data, 'geldige nieuwe versie van ' + x.id + ': ' + JSON.stringify(checked.errors));
    return { id: x.id, valid: true, data: checked.data };
  });
  if (newData) {
    const data = Object.assign({}, scheme()[0].data, { previous_id: plan.previous.id, reason_code: '4', agreement_date: JAN5 }, newData);
    list.push({ id: NEW_ID, valid: true, data: validateAgreement(data).data });
  }
  if (plan.stopAt) {
    list.push({ id: id(8), valid: true, data: validateAgreement(agreement({ previous_id: plan.stopAfter.id, stopped: true, dose: undefined, start_date: plan.stopAt, agreement_date: JAN5, reason_code: '8' })).data });
  }
  const [g] = effectivePeriods(list);
  assert.equal(g.problem, null, 'de keten blijft te volgen');
  return g.chain.map((e) => [e.id === NEW_ID ? 'nieuw' : 'ABCD'[Number(e.id.slice(-1)) - 1] || 'stop', e.from, e.to]);
}

const change = (changes) => Object.assign({ type: 'change', targetId: id(3), endDate: null, place: null, later: null }, changes);

test('keten: alleen de dosering van C; niets schuift en er is niets te kiezen', () => {
  const plan = planShift(schemeGroup(), change({ startDate: '2027-01-15' }), JAN5, { withRequest });
  assert.equal(plan.error, null);
  assert.deepEqual([plan.place, plan.needs, plan.choices], ['replace', null, []]);
  assert.equal(plan.previous.id, id(2));
  assert.deepEqual(plan.cancel.map((e) => e.id), [id(3)], 'C wordt technisch geannuleerd');
  assert.deepEqual(applied(plan, { start_date: '2027-01-15', dose: { type: 'frequency', amount: 0.5, unit: 'T', times: 2, per: 'day' } }), [
    ['A', '2027-01-01', '2027-01-07'], ['B', '2027-01-08', '2027-01-14'], ['nieuw', '2027-01-15', '2027-01-21'], ['D', '2027-01-22', '2027-01-28'],
  ]);
});

test('keten: de eerste geplande stap later laten ingaan kan ook verplaatsen; de nieuwe stap is dan de eerste', () => {
  const planned = [
    a(1, { start_date: '2027-03-08', agreement_date: '2027-03-01', dose: times(4) }),
    a(2, { previous_id: id(1), start_date: '2027-03-22', agreement_date: '2027-03-01', reason_code: '4', dose: times(1) }),
  ];
  const group = effectivePeriods(planned)[0];
  const first = (changes) => planShift(group, Object.assign({ type: 'change', targetId: id(1), endDate: null, place: null, later: null }, changes), '2027-03-01');
  assert.deepEqual(first({ startDate: '2027-03-15' }).places, ['replace', 'insert']);
  const moved = first({ startDate: '2027-03-15', place: 'replace' });
  assert.equal(moved.error, null);
  assert.equal(moved.previous, null, 'geen voorganger');
  assert.deepEqual(moved.cancel.map((e) => e.id), [id(1)]);
  assert.deepEqual(moved.updates.map((u) => [u.entry.id, u.changes.previous_id, u.changes.start_date]), [[id(2), NEW_STEP, '2027-03-29']], 'meeschuiven');
  const after = chainAfterPlan(group, moved, { treatment_id: planned[0].data.treatment_id, start_date: '2027-03-15', dose: times(2) });
  assert.deepEqual(after.chain.map((e) => [e.id === NEW_STEP ? 'nieuw' : e.id, e.from]), [['nieuw', '2027-03-15'], [id(2), '2027-03-29']]);
  const inserted = first({ startDate: '2027-03-15', place: 'insert' });
  assert.equal(inserted.previous.id, id(1), 'invoegen houdt de eerdere periode');
  assert.deepEqual(inserted.cancel, []);
  assert.deepEqual(first({ startDate: '2027-03-04' }).places, ['replace'], 'eerder laten ingaan: alleen verplaatsen');
});

test('keten: C later laten ingaan; eerst kiezen tussen verplaatsen en invoegen, dan meeschuiven als standaard', () => {
  const ask = planShift(schemeGroup(), change({ startDate: '2027-01-22' }), JAN5, { withRequest });
  assert.deepEqual([ask.needs, ask.places], ['place', ['replace', 'insert']], 'zonder voorkeuze');
  const plan = planShift(schemeGroup(), change({ startDate: '2027-01-22', place: 'replace' }), JAN5, { withRequest });
  assert.deepEqual([plan.choices, plan.later], [['shift', 'keep', 'annul'], 'shift']);
  assert.deepEqual(applied(plan, { start_date: '2027-01-22', dose: times(2) }), [
    ['A', '2027-01-01', '2027-01-07'], ['B', '2027-01-08', '2027-01-21'], ['nieuw', '2027-01-22', '2027-01-28'], ['D', '2027-01-29', '2027-02-04'],
  ]);
  const keep = planShift(schemeGroup(), change({ startDate: '2027-01-22', place: 'replace', later: 'keep' }), JAN5, { withRequest });
  assert.deepEqual(keep.cancel.map((e) => e.id), [id(3), id(4)], 'laten staan: D begint binnen de nieuwe stap en wordt geannuleerd');
  const annul = planShift(schemeGroup(), change({ startDate: '2027-01-22', place: 'replace', later: 'annul' }), JAN5, { withRequest });
  assert.deepEqual(annul.cancel.map((e) => e.id), [id(3), id(4)]);
});

test('keten: C eerder laten ingaan; B stopt eerder, D schuift mee', () => {
  const plan = planShift(schemeGroup(), change({ startDate: '2027-01-11' }), JAN5, { withRequest });
  assert.deepEqual([plan.place, plan.later], ['replace', 'shift']);
  assert.deepEqual(applied(plan, { start_date: '2027-01-11', dose: times(2) }), [
    ['A', '2027-01-01', '2027-01-07'], ['B', '2027-01-08', '2027-01-10'], ['nieuw', '2027-01-11', '2027-01-17'], ['D', '2027-01-18', '2027-01-24'],
  ]);
});

test('keten: niet vóór vandaag en niet vóór de dag na de start van de stap ervoor', () => {
  assert.equal(planShift(schemeGroup(), change({ startDate: '2027-01-04' }), JAN5, { withRequest }).error, 'med.error.beforeToday');
  assert.equal(planShift(schemeGroup(), change({ startDate: '2027-01-08' }), JAN5, { withRequest }).error, 'med.error.stepAfterPrevious');
  assert.equal(planShift(schemeGroup(), change({ startDate: '2027-01-09' }), JAN5, { withRequest }).error, null);
});

test('keten: een nieuwe stap na C voor 7 dagen; D schuift 7 dagen op', () => {
  const plan = planShift(schemeGroup(), change({ startDate: '2027-01-22', endDate: '2027-01-28', place: 'insert' }), JAN5, { withRequest });
  assert.equal(plan.previous.id, id(3));
  assert.deepEqual(plan.cancel, []);
  assert.equal(plan.later, 'shift');
  assert.deepEqual(applied(plan, { start_date: '2027-01-22', end_date: '2027-01-28', dose: { type: 'frequency', amount: 0.5, unit: 'T', times: 2, per: 'day' } }), [
    ['A', '2027-01-01', '2027-01-07'], ['B', '2027-01-08', '2027-01-14'], ['C', '2027-01-15', '2027-01-21'], ['nieuw', '2027-01-22', '2027-01-28'], ['D', '2027-01-29', '2027-02-04'],
  ]);
  const open = planShift(schemeGroup(), change({ startDate: '2027-01-18', place: 'insert' }), JAN5, { withRequest });
  assert.deepEqual([open.choices, open.later, open.cancel], [['keep', 'annul'], 'keep', []], 'zonder einddatum vóór D: invoegen tot D; meeschuiven kan niet, laten staan is de standaard');
});

const cancel = (later) => ({ type: 'cancel', targetId: id(3), later });

test('keten: C annuleren; de vraag over de stappen hierna heeft geen voorkeuze', () => {
  const ask = planShift(schemeGroup(), cancel(null), JAN5, { withRequest });
  assert.deepEqual([ask.needs, ask.choices], ['later', ['annul', 'forward', 'keep']]);
  const s1 = planShift(schemeGroup(), cancel('annul'), JAN5, { withRequest });
  assert.deepEqual([s1.cancel.map((e) => e.id), s1.stopAt], [[id(3), id(4)], '2027-01-15'], 'alles hierna annuleren: de behandeling stopt per 15-01');
  assert.deepEqual(applied(s1), [['A', '2027-01-01', '2027-01-07'], ['B', '2027-01-08', '2027-01-14'], ['stop', '2027-01-15', null]]);
  const s2 = planShift(schemeGroup(), cancel('forward'), JAN5, { withRequest });
  assert.deepEqual(applied(s2), [['A', '2027-01-01', '2027-01-07'], ['B', '2027-01-08', '2027-01-14'], ['D', '2027-01-15', '2027-01-21']], 'naar voren: D begint op 15-01');
  const s3 = planShift(schemeGroup(), cancel('keep'), JAN5, { withRequest });
  assert.deepEqual(applied(s3), [['A', '2027-01-01', '2027-01-07'], ['B', '2027-01-08', '2027-01-21'], ['D', '2027-01-22', '2027-01-28']], 'laten staan: B loopt tot 21-01');
});

test('keten: een stap met recept schuift niet mee, maar mag een nieuwe voorganger krijgen', () => {
  const both = new Set([id(1), id(2), id(4)]);
  const opts = { withRequest: (x) => both.has(x) };
  const w2 = planShift(schemeGroup(), change({ startDate: '2027-01-22', place: 'replace' }), JAN5, opts);
  assert.deepEqual([w2.choices, w2.blocked.id, w2.later], [['keep', 'annul'], id(4), 'keep'], 'meeschuiven kan niet; de app noemt D en kiest laten staan');
  const s2 = planShift(schemeGroup(), cancel(null), JAN5, opts);
  assert.deepEqual([s2.choices, s2.blocked.id], [['annul', 'keep'], id(4)]);
  const s3 = planShift(schemeGroup(), cancel('keep'), JAN5, opts);
  assert.deepEqual(s3.updates.map((u) => [u.entry.id, u.changes]), [[id(4), { previous_id: id(2) }]], 'alleen de voorganger verandert');
});

test('keten: de eerste stap annuleren met de stappen hierna laten staan; de volgende wordt de eerste, zonder reden', () => {
  const g = effectivePeriods([
    a(1, { start_date: '2027-01-10', agreement_date: JAN5, dose: times(4) }),
    a(2, { previous_id: id(1), start_date: '2027-01-17', agreement_date: JAN5, reason_code: '4', dose: times(3) }),
  ])[0];
  const plan = planShift(g, { type: 'cancel', targetId: id(1), later: 'keep' }, JAN5);
  assert.equal(plan.stopAt, null);
  const data = shiftedData(g.chain[1].data, plan.updates[0].changes, NEW_ID);
  assert.deepEqual([data.previous_id, data.reason_code, data.reason_version], [undefined, undefined, undefined]);
  assert.ok(validateAgreement(data).data, 'een geldige eerste afspraak');
  const s1 = planShift(g, { type: 'cancel', targetId: id(1), later: 'annul' }, JAN5);
  assert.deepEqual([s1.cancel.length, s1.stopAt], [2, null], 'zonder stap ervoor geen stopafspraak: de behandeling verdwijnt');
});

test('keten: de eerste stap annuleren met alleen een geplande stop hierna; de stop gaat mee, zonder keuze', () => {
  const g = effectivePeriods([
    a(1, { start_date: '2027-01-10', agreement_date: JAN5, dose: times(4) }),
    a(2, { previous_id: id(1), start_date: '2027-01-17', agreement_date: JAN5, reason_code: '8', stopped: true, dose: undefined }),
  ])[0];
  const plan = planShift(g, { type: 'cancel', targetId: id(1), later: null }, JAN5);
  assert.deepEqual([plan.cancel.map((e) => e.id), plan.choices, plan.needs, plan.stopAt, plan.updates], [[id(1), id(2)], [], null, null, []]);
  assert.equal(planShift(g, { type: 'cancel', targetId: id(1), later: 'keep' }, JAN5).cancel.length, 2, 'een meegegeven keuze verandert niets');
  const dosed = effectivePeriods([
    a(1, { start_date: '2027-01-10', agreement_date: JAN5, dose: times(4) }),
    a(2, { previous_id: id(1), start_date: '2027-01-17', agreement_date: JAN5, reason_code: '4', dose: times(3) }),
    a(3, { previous_id: id(2), start_date: '2027-01-24', agreement_date: JAN5, reason_code: '8', stopped: true, dose: undefined }),
  ])[0];
  const keep = planShift(dosed, { type: 'cancel', targetId: id(1), later: 'keep' }, JAN5);
  assert.deepEqual([keep.cancel.map((e) => e.id), keep.choices], [[id(1)], ['annul', 'forward', 'keep']], 'met een doseerstap hierna blijft laten staan mogelijk');
  assert.ok(chainAfterPlan(dosed, keep), 'de doseerstap wordt de eerste, de stop volgt');
});

test('keten: een ingegane stap wijzigen is altijd invoegen; alleen lopende en geplande stappen zijn te kiezen', () => {
  const g = schemeGroup();
  const plan = planShift(g, { type: 'change', targetId: id(1), startDate: '2027-01-06', endDate: null }, JAN5, { withRequest });
  assert.deepEqual([plan.places, plan.previous.id], [['insert'], id(1)]);
  assert.ok(selectableStep(g.chain[0], JAN5) && selectableStep(g.chain[3], JAN5));
  assert.equal(selectableStep(g.chain[0], '2027-01-08'), false, 'een afgelopen stap niet');
  assert.equal(planShift(g, change({ startDate: '2027-01-20' }), '2027-01-30').error, 'med.error.previous');
  assert.deepEqual([[...LATER_CHOICES], [...CANCEL_CHOICES], [...CHANGE_PLACES], NEW_STEP], [['shift', 'keep', 'annul'], ['annul', 'forward', 'keep'], ['replace', 'insert'], 'new-step']);
});

// Recepten in het schema: A en B elk voor de eigen 7 dagen, op 05-01 uitgeschreven.
const schemeRequest = (n, agreementId, days, date = JAN5) => ({
  id: 'r' + n, kind: REQUEST_KIND, data: { agreement_id: agreementId, request_date: date, duration_days: days },
});
const schemeRequests = [schemeRequest(1, id(1), 7, '2027-01-01'), schemeRequest(2, id(2), 7)];
const shortText = (plan, newData = null, items = schemeRequests) => {
  const g = schemeGroup();
  const data = newData && Object.assign({ treatment_id: scheme()[0].data.treatment_id, previous_id: plan.previous.id }, newData);
  return shortages(g, chainAfterPlan(g, plan, data), items).map(({ entry, until }) => [entry.id, until, entry.to]);
};

test('recept dekt: vanaf de receptdatum, of de ingangsdatum als die later is', () => {
  assert.equal(coveredUntil(schemeRequest(1, id(2), 7), { start_date: '2027-01-08' }), '2027-01-14');
  assert.equal(coveredUntil(schemeRequest(1, id(1), 7, '2027-01-03'), { start_date: '2027-01-01' }), '2027-01-09');
  assert.equal(coveredUntil({ id: 'x', kind: REQUEST_KIND, data: { request_date: JAN5 } }, { start_date: JAN5 }), null, 'zonder duur niets');
});

test('mogelijk tekort: alleen als een stap met recept langer gaat lopen dan dat recept dekt', () => {
  const w2 = planShift(schemeGroup(), change({ startDate: '2027-01-22', place: 'replace' }), JAN5, { withRequest });
  assert.deepEqual(shortText(w2, { start_date: '2027-01-22' }), [[id(2), '2027-01-14', '2027-01-21']], 'C later: B loopt tot 21-01, het recept dekt tot 14-01');
  const w3 = planShift(schemeGroup(), change({ startDate: '2027-01-11' }), JAN5, { withRequest });
  assert.deepEqual(shortText(w3, { start_date: '2027-01-11' }), [], 'C eerder: B wordt korter');
  const s3 = planShift(schemeGroup(), cancel('keep'), JAN5, { withRequest });
  assert.deepEqual(shortText(s3), [[id(2), '2027-01-14', '2027-01-21']], 'C annuleren en laten staan');
  assert.deepEqual(shortText(planShift(schemeGroup(), cancel('forward'), JAN5, { withRequest })), []);
  assert.deepEqual(shortText(s3, null, [schemeRequest(1, id(1), 7, '2027-01-01'), schemeRequest(2, id(2), 7), schemeRequest(3, id(2), 14)]), [],
    'het laatste recept telt: 14 dagen vanaf 08-01 dekt tot 21-01');
  assert.deepEqual(shortText(s3, null, []), [], 'zonder recept geen melding');
});

test('mogelijk tekort: een stap die open gaat lopen; een stap die al open liep niet', () => {
  const g = effectivePeriods(scheme().slice(0, 3))[0];
  const plan = planShift(g, { type: 'cancel', targetId: id(3), later: null }, JAN5, { withRequest });
  const after = chainAfterPlan(g, plan);
  assert.deepEqual(after.chain.map((e) => [e.id, e.to]), [[id(1), '2027-01-07'], [id(2), null]]);
  assert.deepEqual(shortages(g, after, schemeRequests).map((x) => [x.entry.id, x.until]), [[id(2), '2027-01-14']]);
  const open = effectivePeriods(scheme().slice(0, 2))[0];
  const none = chainAfterPlan(open, { cancel: [], updates: [], stopAt: null });
  assert.deepEqual(shortages(open, none, schemeRequests), []);
});

test('keten na een plan: de nieuwe stap en een stop krijgen een vaste id', () => {
  const s1 = planShift(schemeGroup(), cancel('annul'), JAN5, { withRequest });
  assert.deepEqual(chainAfterPlan(schemeGroup(), s1).chain.map((e) => e.id), [id(1), id(2), STOP_STEP]);
  const n1 = planShift(schemeGroup(), change({ startDate: '2027-01-22', endDate: '2027-01-28', place: 'insert' }), JAN5, { withRequest });
  const after = chainAfterPlan(schemeGroup(), n1, { treatment_id: scheme()[0].data.treatment_id, previous_id: id(3), start_date: '2027-01-22', end_date: '2027-01-28' });
  assert.deepEqual(after.chain.map((e) => [e.id, e.from]), [[id(1), '2027-01-01'], [id(2), '2027-01-08'], [id(3), '2027-01-15'], [NEW_STEP, '2027-01-22'], [id(4), '2027-01-29']]);
  assert.equal(STOP_STEP, 'stop-step');
});

test('einde van een stap: tijdelijk, stopdatum of wijziging; zonder einde niets', () => {
  const g = schemeGroup();
  assert.deepEqual(g.chain.map((e) => endReason(g, e)), ['change', 'change', 'change', 'temporary'], 'D heeft een eigen einddatum');
  const s1 = planShift(g, cancel('annul'), JAN5, { withRequest });
  const stopped = chainAfterPlan(g, s1);
  assert.deepEqual(stopped.chain.map((e) => endReason(stopped, e)), ['change', 'stop', null], 'B eindigt op de stopdatum; de stop zelf heeft geen einde');
  const open = effectivePeriods(scheme().slice(0, 1))[0];
  assert.equal(endReason(open, open.chain[0]), null, 'onbepaald');
  const same = effectivePeriods([
    a(1, { start_date: '2027-01-01', end_date: '2027-01-07', agreement_date: '2027-01-01', dose: times(4) }),
    a(2, { previous_id: id(1), start_date: '2027-01-08', agreement_date: '2027-01-01', reason_code: '4', dose: times(3) }),
  ])[0];
  assert.equal(endReason(same, same.chain[0]), 'temporary', 'eigen einddatum op de dag vóór de volgende stap: de eigen keuze telt');
  assert.deepEqual([...END_REASONS], ['temporary', 'stop', 'change']);
});

test('het laatste recept van een stap', () => {
  const items = [schemeRequest(1, id(2), 7), schemeRequest(2, id(2), 14, '2027-01-06'), schemeRequest(3, id(1), 7, '2027-01-07')];
  assert.equal(lastRequestOf(id(2), items).id, 'r2');
  assert.equal(lastRequestOf(id(3), items), null);
});

test('tellingen lezen: alleen geldige groepen; een ontbrekend record geeft geen tellingen', () => {
  assert.deepEqual(readPrescribeCounts(null), {});
  assert.deepEqual(readPrescribeCounts({ groups: [] }), {});
  const data = {
    groups: {
      'proefstof:500 mg|tablet|oraal gebruik': { n: 3, last: '2027-03-01', extra: true },
      nul: { n: 0, last: '2027-03-01' },
      half: { n: 1.5, last: '2027-03-01' },
      geendatum: { n: 1, last: '1-3-2027' },
      tekst: 'drie',
      '': { n: 1, last: '2027-03-01' },
    },
  };
  assert.deepEqual(readPrescribeCounts(data), { 'proefstof:500 mg|tablet|oraal gebruik': { n: 3, last: '2027-03-01' } });
  const proto = JSON.parse('{"groups":{"__proto__":{"n":1,"last":"2027-03-01"}}}');
  const read = readPrescribeCounts(proto);
  assert.deepEqual(Object.keys(read), []);
  assert.equal(Object.getPrototypeOf(read), Object.prototype);
});

test('tellingen ophogen: nieuwe groep vanaf 1, laatste datum bij; zonder sleutel niets', () => {
  const one = withPrescribed({}, 'proefgroep', '2027-03-01');
  assert.deepEqual(one, { proefgroep: { n: 1, last: '2027-03-01' } });
  const two = withPrescribed(one, 'proefgroep', '2027-03-02');
  assert.deepEqual(two, { proefgroep: { n: 2, last: '2027-03-02' } });
  assert.deepEqual(one, { proefgroep: { n: 1, last: '2027-03-01' } }, 'het oude object blijft gelijk');
  assert.equal(withPrescribed(one, null, '2027-03-02'), null);
  assert.equal(withPrescribed(one, '__proto__', '2027-03-02'), null);
});

test('voorgevulde eenheid: uit de vorm van de naslag, de eerste treffer wint, anders leeg', () => {
  assert.equal(unitForForm('Filmomhulde tablet'), 'T');
  assert.equal(unitForForm('Tablet met verlengde afgifte'), 'T');
  assert.equal(unitForForm('Bruistablet'), 'BR');
  assert.equal(unitForForm('Oogdruppels, oplossing'), 'OG');
  assert.equal(unitForForm('Oordruppels, oplossing'), 'DR');
  assert.equal(unitForForm('Capsule, hard'), 'C');
  assert.equal(unitForForm('Crème'), 'CR');
  assert.equal(unitForForm('Drank'), 'ML');
  assert.equal(unitForForm('Oplossing voor injectie'), null);
  assert.equal(unitForForm('Inhalatiepoeder'), null);
  assert.equal(unitForForm('Inhalatiepoeder in harde capsule'), null, 'inhalatie gaat voor capsule');
  assert.equal(unitForForm('Poeder voor drank'), null, 'poeder gaat voor drank');
  assert.equal(unitForForm('Gel voor injectie'), null, 'injectie gaat voor gel');
  assert.equal(unitForForm('Strooipoeder'), 'CS', 'strooipoeder is afgesproken');
  assert.equal(unitForForm(undefined), null);
  for (const [word, code] of FORM_UNITS) {
    assert.ok(entry('unit', code, UNIT_VERSION), word + ' → ' + code + ' staat in NHG-Tabel 25');
  }
});
