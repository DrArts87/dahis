// Tests van app/js/fields.js (plan docs/plans/2026-12-13-invoerregels.md,
// groep A): de gedeelde invoerregels, en dat de modules ze echt delen.
// Alleen verzonnen waarden.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as F from '../app/js/fields.js';
import { checkField as patientField } from '../app/js/patient.js';
import { validateItem, MED_KIND } from '../app/js/dossier.js';

const TODAY = '2026-12-13';
const PATIENT_ID = '00000000-0000-4000-8000-000000000001';

test('own, hasOwn en isDataObject: alleen eigen velden', () => {
  const proto = { erft: 1 };
  const o = Object.create(proto);
  o.eigen = 2;
  assert.equal(F.own(o, 'eigen'), 2);
  assert.equal(F.own(o, 'erft'), undefined);
  assert.equal(F.own(null, 'x'), undefined);
  assert.equal(F.hasOwn(o, 'erft'), false);
  assert.equal(F.isDataObject({}), true);
  assert.equal(F.isDataObject([]), false);
  assert.equal(F.isDataObject(null), false);
});

test('CONTROL: stuurtekens, DEL, C1 en regel- en alineascheiding', () => {
  for (const c of ['\u0000', '\t', '\n', '\r', '\u001f', '\u007f', '\u0085', '\u009f', ' ', ' ']) {
    assert.ok(F.CONTROL.test(c), JSON.stringify(c));
  }
  for (const c of [' ', 'a', 'é', ' ', '€', '¡']) assert.ok(!F.CONTROL.test(c), JSON.stringify(c));
});

test('readText: opschonen, leeg, te lang en stuurtekens', () => {
  assert.deepEqual(F.readText('  Proef   tekst  ', 20), { value: 'Proef tekst' });
  assert.deepEqual(F.readText('é', 5), { value: 'é' }, 'NFC');
  assert.deepEqual(F.readText(undefined, 5), { value: '' });
  assert.deepEqual(F.readText('   ', 5), { value: '' });
  assert.deepEqual(F.readText('abcdef', 5), { error: 'text' });
  assert.deepEqual(F.readText('a\nb', 5), { error: 'text' });
  assert.deepEqual(F.readText(5, 5), { error: 'text' });
});

test('fold: zonder accenten, hoofdletters en dubbele witruimte', () => {
  assert.equal(F.fold('  Één  Twee '), 'een twee');
  assert.equal(F.fold(null), '');
});

test('datums: kalender, 1900, vandaag, dd-mm-jjjj', () => {
  assert.equal(F.isCalendarDate('2024-02-29'), true);
  assert.equal(F.isCalendarDate('2023-02-29'), false);
  assert.equal(F.isCalendarDate(['2024-02-29']), false, 'een lijst met één datum is geen datum');
  assert.equal(F.isCalendarDate({ toString: null }), false, 'een object zonder tekstvorm geeft geen fout');
  assert.equal(F.isDateInRange({ toString: null }), false);
  assert.equal(F.isoDate('1-2-2020'), '2020-02-01');
  assert.equal(F.formatDate('2020-02-01'), '01-02-2020');
  assert.equal(F.formatDate('geen'), '');
  assert.deepEqual(F.readDate('01-02-2020', { today: TODAY }), { value: '2020-02-01' });
  assert.deepEqual(F.readDate('1899-12-31'), { error: 'date' });
  assert.deepEqual(F.readDate(F.EARLIEST_DATE), { value: F.EARLIEST_DATE });
  assert.deepEqual(F.readDate('2026-12-14', { today: TODAY }), { error: 'date' });
  assert.deepEqual(F.readDate('2026-12-14'), { value: '2026-12-14' }, 'zonder today mag de toekomst');
  assert.deepEqual(F.readDate(''), { value: '' });
  assert.equal(F.addDays('2024-02-28', 2), '2024-03-01');
  assert.equal(F.addDays('2024-01-01', -1), '2023-12-31');
  assert.equal(F.daysBetween('2027-03-01', '2028-09-15'), 564, 'over een schrikkeldag heen');
  assert.equal(F.daysBetween('2027-03-15', '2027-03-01'), -14);
  assert.equal(F.daysBetween('2027-03-31', '2027-03-31'), 0);
});

test('readRef: uuid of leeg', () => {
  assert.deepEqual(F.readRef(' ' + PATIENT_ID + ' '), { value: PATIENT_ID });
  assert.deepEqual(F.readRef(''), { value: '' });
  assert.deepEqual(F.readRef(null), { value: '' });
  assert.deepEqual(F.readRef('geen-uuid'), { error: 'ref' });
  assert.deepEqual(F.readRef(5), { error: 'ref' });
});

test('readAmount en formatAmount: komma, drie decimalen, heen en terug', () => {
  assert.deepEqual(F.readAmount('1,5', 100), { value: 1.5 });
  assert.deepEqual(F.readAmount('1.000', 10000), { error: 'decimalComma' });
  assert.deepEqual(F.readAmount('1,2345', 100), { error: 'number' });
  assert.deepEqual(F.readAmount('0', 100), { error: 'number' });
  assert.deepEqual(F.readAmount(1e-10, 100), { error: 'number' });
  assert.deepEqual(F.readAmount('', 100), { value: null });
  for (const n of [0.001, 0.5, 1, 2.25, 12.125, 999.999]) {
    assert.deepEqual(F.readAmount(F.formatAmount(n), 1000), { value: n }, String(n));
  }
});

test('readWhole en readVersion', () => {
  assert.deepEqual(F.readWhole('12', 1, 99), { value: 12 });
  assert.deepEqual(F.readWhole('0', 1, 99), { error: 'whole' });
  assert.deepEqual(F.readWhole('1,5', 1, 99), { error: 'whole' });
  assert.deepEqual(F.readWhole(null, 1, 99), { value: null });
  assert.equal(F.readVersion('12'), 12);
  assert.equal(F.readVersion(12), 12);
  assert.equal(F.readVersion('0'), null);
  assert.equal(F.readVersion(1000), null);
});

test('checkSpec: volgorde opschonen, leeg, stuurteken, normalize, check, waarschuwing', () => {
  const spec = { max: 4, error: 'fout', normalize: (v) => v.toUpperCase(), check: (v) => /^[A-Z]+$/.test(v), warn: (v) => (v === 'XX' ? 'let op' : null) };
  assert.deepEqual(F.checkSpec(spec, ' ab '), { value: 'AB' });
  assert.deepEqual(F.checkSpec(spec, ''), { value: '' });
  assert.deepEqual(F.checkSpec(spec, null), { value: '' });
  assert.deepEqual(F.checkSpec(spec, 'a\tb'), { error: 'fout' });
  assert.deepEqual(F.checkSpec(spec, 'abcde'), { error: 'fout' });
  assert.deepEqual(F.checkSpec(spec, 'a1'), { error: 'fout' });
  assert.deepEqual(F.checkSpec(spec, 'xx'), { value: 'XX', warning: 'let op' });
  assert.deepEqual(F.checkSpec(spec, 3), { error: 'fout' });
});

test('postcode, telefoon en e-mail', () => {
  const pc = Object.assign({ error: 'e' }, F.postcodeRule());
  assert.deepEqual(F.checkSpec(pc, '1234ab'), { value: '1234 AB' });
  assert.deepEqual(F.checkSpec(pc, '1234 SS'), { error: 'e' });
  assert.deepEqual(F.checkSpec(pc, '0123 AB'), { error: 'e' });
  const ph = Object.assign({ error: 'e' }, F.phoneRule());
  assert.deepEqual(F.checkSpec(ph, '+31 6 00000000'), { value: '+31 6 00000000' });
  assert.deepEqual(F.checkSpec(ph, '06-123'), { error: 'e' });
  const em = Object.assign({ error: 'e' }, F.emailRule());
  assert.deepEqual(F.checkSpec(em, 'proef@voorbeeld.test'), { value: 'proef@voorbeeld.test' });
  assert.deepEqual(F.checkSpec(em, 'proef@voorbeeld'), { error: 'e' });
});

test('readStored: alleen eigen, geldige en niet-lege velden; getallen als getal', () => {
  const fields = [
    { field: 'a', max: 5, check: () => true, error: 'e' },
    { field: 'n', max: 3, check: (v) => /^\d+$/.test(v), error: 'e', number: true },
    { field: 'leeg', max: 5, check: () => true, error: 'e' },
  ];
  const data = Object.assign(Object.create({ erft: 'x' }), { a: ' ok ', n: '12', leeg: '  ' });
  assert.deepEqual(F.readStored(fields, data, (f, raw) => F.checkSpec(f, raw)), { a: 'ok', n: 12 });
});

test('formStart en mergeForm: invoer > werkstand > bewaard', () => {
  const fields = [{ field: 'a', default: 'standaard' }, { field: 'b' }, { field: 'n', number: true }];
  assert.deepEqual(F.formStart(fields, { b: 'bewaard', n: 3 }), { a: 'standaard', b: 'bewaard', n: '' });
  const merged = F.mergeForm(fields, ['vlag', 'w'], {
    inputs: { a: 'scherm', vlag: true },
    work: { 'x-a': 'werk', 'x-b': 'werk', 'x-w': 'true' },
    prefix: 'x-',
    saved: { b: 'bewaard', n: 7, vlag: false, w: false },
  });
  assert.deepEqual(merged, { a: 'scherm', b: 'werk', n: 7, vlag: true, w: true });
  const noPrefix = F.mergeForm(fields, ['vlag'], { work: { a: 'genegeerd' }, saved: { a: 'bewaard', vlag: true } });
  assert.deepEqual(noPrefix, { a: 'bewaard', b: '', n: '', vlag: true });
});

test('mergeForm: een bewust leeggemaakt schermveld wint van werkstand en bewaarde waarde', () => {
  const fields = [{ field: 'a' }, { field: 'b' }];
  const merged = F.mergeForm(fields, ['vlag'], {
    inputs: { a: '', vlag: false },
    work: { 'x-a': 'werk', 'x-b': 'werk', 'x-vlag': 'true' },
    prefix: 'x-',
    saved: { a: 'bewaard', b: 'bewaard', vlag: true },
  });
  assert.deepEqual(merged, { a: '', b: 'werk', vlag: false });
});

// Dezelfde regel in elke module: een datum die fields.readDate weigert of
// aanneemt, weigert of neemt ook de patiënt (geboortedatum) en het dossier
// (begindatum) aan, met dezelfde opgeslagen waarde.
const DATES = [
  '2020-02-01', '1-2-2020', '01-02-2020', '2020-2-1', '1900-01-01', '1899-12-31', '2024-02-29', '2023-02-29',
  TODAY, '2026-12-14', '31-12-1999', '2020-13-01', '00-01-2020', ' 2020-02-01 ', '2020-02-01\n', 'gisteren', '',
];

test('zelfde datumregel in patient.js en dossier.js als in fields.js', () => {
  for (const raw of DATES) {
    const shared = F.readDate(raw, { today: TODAY });
    const p = patientField('birth_date', raw, { today: TODAY });
    const d = validateItem(MED_KIND, { patient_id: PATIENT_ID, agent: 'Testmiddel', start_date: raw }, { today: TODAY });
    if (shared.error) {
      assert.ok(p.error, 'patiënt ' + JSON.stringify(raw));
      assert.ok(d.errors && d.errors.start_date, 'dossier ' + JSON.stringify(raw));
    } else if (shared.value === '') {
      // Leeg is geen datumfout; verplicht of niet bepaalt de module zelf.
      assert.notEqual(d.errors && d.errors.start_date, 'dossier.error.date', 'dossier leeg ' + JSON.stringify(raw));
    } else {
      assert.equal(p.value, shared.value, 'patiënt ' + JSON.stringify(raw));
      assert.ok(!d.errors, 'dossier ' + JSON.stringify(raw));
      assert.equal(d.data.start_date, shared.value, 'dossier ' + JSON.stringify(raw));
    }
  }
});
