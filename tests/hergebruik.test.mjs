// Bewaking van gedeelde code (plan docs/plans/2026-12-13-invoerregels.md):
// een regel staat op één plek. Deze tests vallen om als er weer een kopie
// ontstaat, als een bewuste afwijking verandert of als het register van
// gegevens, de afbeeldingen of de bestandshulpen uit de pas lopen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';
import { CONTROL } from '../app/js/fields.js';
import { FILE_CONTROL } from '../app/js/medicines.js';
import { hex } from '../app/js/crypto.js';
import { IMAGES } from '../app/js/dom.js';
import { PATIENT_DATA, PATIENT_DATA_STATES } from '../app/js/patientstore.js';
import { RECORD_SCHEMAS } from '../app/js/vault.js';
import { SHIPPED_KINDS, versions, table, codes } from '../app/js/naslag.js';
import nl from '../app/js/i18n/nl.js';
import { relativeImports } from './helpers/imports.mjs';
import {
  request, deleteDatabase, FileTooLargeError, isTooLarge, readChosenFile, maxUtf8Bytes,
} from '../app/js/io.js';

const JS_DIR = new URL('../app/js/', import.meta.url);
const SOURCES = readdirSync(JS_DIR, { recursive: true }).filter((f) => f.endsWith('.js') && !f.startsWith('i18n/')).sort()
  .map((name) => ({ name, text: readFileSync(new URL(name, JS_DIR), 'utf8') }));
// De schermen: app.js kiest en tekent, views/ bevat de schermen zelf.
const SCREEN_TEXT = SOURCES.filter((s) => s.name === 'app.js' || s.name.startsWith('views/')).map((s) => s.text).join('\n');
// De controller: de kern in controller.js, de delen per onderdeel in controller/.
const CONTROLLER_PARTS = SOURCES.filter((s) => s.name.startsWith('controller/'));
const CONTROLLER_TEXT = [SOURCES.find((s) => s.name === 'controller.js')].concat(CONTROLLER_PARTS).map((s) => s.text).join('\n');

// Patroon → het enige bestand waar het mag staan.
const SINGLE_HOME = [
  [/^export const CONTROL = |^const CONTROL = /m, 'fields.js'],
  [/function isCalendarDate\(/, 'fields.js'],
  [/function fold\(/, 'fields.js'],
  [/function own\(/, 'fields.js'],
  [/function (isObject|isDataObject)\(/, 'fields.js'],
  [/function isPlainObject\(/, 'crypto.js'],
  [/function (readDate|readText|readAmount|readWhole|readVersion|readRef|readUuid|addDays|daysBetween|formatAmount|formatDate)\(/, 'fields.js'],
  [/function (request|deleteDatabase|readChosenFile|isTooLarge)\(/, 'io.js'],
  [/function hex\(/, 'crypto.js'],
  [/function newMeta\(/, 'vault.js'],
  [/function emptyUnlocked\(/, 'controller.js'],
  [/(SCREENS|SECRET_SUBS|PATIENT_SUBS|RESTORE_PARENT|WORK_SUBS) = (Object\.freeze|new Set)\(/, 'screens.js'],
  [/function (loadedScreen|emptyLoaded)\(/, 'screens.js'],
  [/async openLoaded\(|leaveLoaded\(sub\) \{/, 'controller.js'],
  [/class NaslagStore\b|from '\.\.\/naslag\//, 'naslag.js'],
  [/function (patientFormClear|noItem|noMedForm)\(/, 'controller/shared.js'],
  [/function uuid\(/, 'vault.js'],
  [/icpcFields\(code\) \{/, 'controller/dossier.js'],
  [/function productSnapshot\(/, 'medicines.js'],
  [/function (countKeyOf|countOf)\(/, 'medicines.js'],
  [/function (readPrescribeCounts|withPrescribed|unitForForm)\(/, 'medication.js'],
  [/function (strengthLabel|genericName|substancesInNameOrder|substancePairs|activeSubstances|genericStrength|ownStrengths|groupKey|namePieces|pieceOf|genericOf)\(/, 'medicines.js'],
  [/function segmented\(/, 'views/common.js'],
  [/function firstRequestFor\(/, 'medication.js'],
  [/function (hasRequest|endActions|cancelledWithRequest|planShift|shiftedData|selectableStep|chainAfterPlan|coveredUntil|shortages|endReason|lastRequestOf)\(/, 'medication.js'],
  [/function focusAgreement\(/, 'medication.js'],
  [/function sameProduct\(/, 'medication.js'],
  [/function maxPerDose\(/, 'medication.js'],
  [/function (proposedDuration|amountInWords|prescriptionBlockers)\(/, 'medication.js'],
  [/function (amountWithWords|planSheets|lastRequestFor|repeatAgreement|prescriptionStart)\(/, 'medication.js'],
  [/function (lastUseDay|durationLimit|compareRequests|nextRequestSeq)\(/, 'medication.js'],
  [/function (signatureDrawable|signaturesDrawn)\(/, 'views/rxsheet.js'],
  [/function prescriptionSheets\(/, 'views/rxsheet.js'],
  [/function tabBar\(/, 'views/common.js'],
  [/patientRequests\(treatmentId = null\) \{/, 'controller/medication.js'],
  [/function initialsOf\(/, 'patient.js'],
];

test('een gedeelde regel staat in één bestand', () => {
  for (const [re, home] of SINGLE_HOME) {
    const found = SOURCES.filter((s) => re.test(s.text)).map((s) => s.name);
    assert.deepEqual(found, [home], String(re));
  }
});

test('geen vaste getallen of formatters naast de gedeelde', () => {
  for (const s of SOURCES) {
    assert.ok(!/\{ min: 14 \}/.test(s.text), s.name + ': minimale wachtwoordlengte uit crypto.js');
    assert.ok(!/new Intl\.NumberFormat\('nl-NL'\)\.format/.test(s.text), s.name + ': count() in views/common.js');
    assert.ok(!/const fmt = new Intl\.NumberFormat/.test(s.text), s.name + ': count() in views/common.js');
  }
  const app = SCREEN_TEXT;
  assert.equal((app.match(/new Intl\.NumberFormat\(/g) || []).length, 2, 'schermen: COUNT_FORMAT en number()');
  assert.equal((app.match(/type: 'file'/g) || []).length, 1, 'schermen: bestandskiezers via filePicker()');
  assert.equal((app.match(/new FileReader|\.arrayBuffer\(\)|\.text\(\)/g) || []).length, 0, 'schermen: bestanden via io.js');
  assert.equal((app.match(/class: 'row-btn'/g) || []).length, 1, 'schermen: regels in een lijst via rowButton()');
  assert.equal((app.match(/novalidate: true/g) || []).length, 3, 'schermen: form(), editForm() en het voorschrijversformulier (wacht op de handtekening)');
  assert.equal((app.match(/ui\.lockedMode = /g) || []).length, 1, 'schermen: setLockedMode()');
  const controller = CONTROLLER_TEXT;
  assert.equal((controller.match(/this\.say\('dossier\.invalid'\)/g) || []).length, 1, 'controller: rejectItem()');
  assert.equal((controller.match(/this\.state\.(patients|dossier)\.find\(/g) || []).length, 2, 'controller: patientById() en itemById()');
  const vault = SOURCES.find((s) => s.name === 'vault.js').text;
  assert.equal((vault.match(/'Record bestaat niet'/g) || []).length, 1, 'vault.js: existingVersions()');
});

test('de app gebruikt geen localStorage: wat bewaard blijft, staat in IndexedDB', () => {
  for (const src of SOURCES) assert.ok(!/localStorage/.test(src.text), src.name);
});

test('NFC-normalisatie alleen op de gedeelde plekken', () => {
  const found = SOURCES.filter((s) => /normalize\('NFC'\)/.test(s.text)).map((s) => s.name).sort();
  // fields.js (velden), crypto.js (wachtwoord, formaat) en icpc.js (alleen
  // trimmen van ICPC-titels, bewust anders).
  assert.deepEqual(found, ['crypto.js', 'fields.js', 'icpc.js']);
});

test('bewust anders: het CBG-bestand mag tab en regeleinde, verder hetzelfde als CONTROL', () => {
  for (let c = 0; c <= 0x3000; c++) {
    const ch = String.fromCharCode(c);
    const expected = ch === '\t' || ch === '\n' ? false : CONTROL.test(ch);
    assert.equal(FILE_CONTROL.test(ch), expected, 'U+' + c.toString(16));
  }
});

test('bewust anders: sw.js heeft een eigen hex(), gelijk aan die van crypto.js', () => {
  const source = readFileSync(new URL('../app/sw.js', import.meta.url), 'utf8');
  const m = /function hex\(buffer\) \{[\s\S]*?\n\}/.exec(source);
  assert.ok(m, 'hex() in sw.js');
  const swHex = vm.runInNewContext('(' + m[0] + ')', { Uint8Array, Array });
  const bytes = new Uint8Array(256).map((_, i) => i);
  assert.equal(swHex(bytes.buffer), hex(bytes));
  assert.equal(swHex(new ArrayBuffer(0)), hex(new Uint8Array(0)));
});

test('register: elk gegevensdeel bij een patiënt heeft het schema dat de kluis kent', () => {
  assert.ok(PATIENT_DATA.length > 0);
  const kinds = PATIENT_DATA.map((e) => e.kind);
  assert.equal(new Set(kinds).size, kinds.length, 'elk kind één keer');
  for (const e of PATIENT_DATA) {
    assert.equal(RECORD_SCHEMAS[e.kind], e.schema, e.kind);
    assert.equal(typeof e.read, 'function', e.kind);
    assert.ok(PATIENT_DATA_STATES.includes(e.state), e.kind);
  }
  assert.deepEqual([...PATIENT_DATA_STATES], ['dossier', 'medication']);
});

test('afbeeldingen: elk bestand uit IMAGES bestaat en elk bestand in img/ staat in IMAGES', () => {
  const files = readdirSync(new URL('../app/img/', import.meta.url)).sort();
  const named = Object.values(IMAGES).map((p) => p.replace(/^img\//, '')).sort();
  assert.deepEqual(named, files);
  const sw = readFileSync(new URL('../app/sw.js', import.meta.url), 'utf8');
  for (const p of Object.values(IMAGES)) assert.ok(sw.includes("'" + p + "'"), p + ' in de service worker');
});

// --- io.js ------------------------------------------------------------------------------------

function fakeRequest() {
  const req = {};
  return req;
}

test('io.request: succes en fout', async () => {
  const ok = fakeRequest();
  const p1 = request(ok);
  ok.result = 42;
  ok.onsuccess();
  assert.equal(await p1, 42);
  const bad = fakeRequest();
  const p2 = request(bad);
  bad.error = new Error('verzonnen fout');
  bad.onerror();
  await assert.rejects(p2, /verzonnen fout/);
});

test('io.deleteDatabase: geblokkeerd is geen fout; een fout gaat via error()', async () => {
  let last;
  const idb = { deleteDatabase: (name) => { last = { name }; return last; } };
  let blocked = 0;
  const p1 = deleteDatabase(idb, 'proef', { onBlocked: () => { blocked += 1; }, error: (c) => c });
  assert.equal(last.name, 'proef');
  last.onblocked();
  last.onsuccess();
  await p1;
  assert.equal(blocked, 1);
  const p2 = deleteDatabase(idb, 'proef', { error: (c) => new Error('gewrapt: ' + c.name) });
  last.error = { name: 'UnknownError' };
  last.onblocked();   // zonder onBlocked: geen fout
  last.onerror();
  await assert.rejects(p2, /gewrapt: UnknownError/);
});

test('io.readChosenFile: grootte eerst, daarna pas inlezen', async () => {
  let read = 0;
  const file = (size, text) => ({
    size,
    async arrayBuffer() { read += 1; return new TextEncoder().encode(text).buffer; },
    async text() { read += 1; return text; },
  });
  await assert.rejects(readChosenFile(file(11, 'x'), 10), (e) => e instanceof FileTooLargeError);
  assert.equal(read, 0, 'te groot: niet ingelezen');
  assert.deepEqual(await readChosenFile(file(3, 'abc'), 10), new Uint8Array([97, 98, 99]));
  assert.equal(await readChosenFile(file(3, 'abc'), 3, { as: 'text' }), 'abc');
  assert.equal(isTooLarge({ size: 5 }, 4), true);
  assert.equal(isTooLarge({}, 4), false);
});

test('io.maxUtf8Bytes: tekst met zoveel tekens past altijd', () => {
  const samples = ['a', 'é', '€', '😀', 'ab€😀'];
  for (const s of samples) {
    assert.ok(new TextEncoder().encode(s).length <= maxUtf8Bytes(s.length), s);
  }
  assert.equal(maxUtf8Bytes(10), 30);
});

// Grenzen in teksten komen uit de constanten; op het scherm verandert niets.
test('teksten met grenzen: dezelfde tekst als vóór de parameters', async () => {
  const { t } = await import('../app/js/i18n.js');
  const { MAX_BACKUP_BYTES } = await import('../app/js/crypto.js');
  const { EARLIEST_DATE } = await import('../app/js/fields.js');
  const { RETENTION_YEARS } = await import('../app/js/dossier.js');
  const limits = { mib: MAX_BACKUP_BYTES / (1024 * 1024), year: EARLIEST_DATE.slice(0, 4) };
  assert.equal(t('backup.tooLarge', limits), 'Back-up mislukt: het bestand zou groter worden dan 256 MiB.');
  assert.equal(t('backup.tooBig', limits), 'Dit bestand is groter dan 256 MiB en wordt niet ingelezen.');
  assert.equal(t('patient.error.date', limits), 'Geen geldige datum (niet in de toekomst, niet vóór 1900).');
  assert.equal(t('dossier.error.date', limits), 'Geen geldige datum (niet in de toekomst, niet vóór 1900).');
  assert.equal(t('retention.until', { date: '01-01-2046', years: RETENTION_YEARS }),
    'Ten minste tot 01-01-2046: 20 jaar na de laatste wijziging (WGBO)');
  const app = SCREEN_TEXT;
  assert.match(app, /mib: MAX_BACKUP_BYTES \/ \(1024 \* 1024\)/);
  assert.match(app, /year: EARLIEST_DATE\.slice\(0, 4\)/);
});

test('laadschermen: één ingang en één leestoken', () => {
  const controller = CONTROLLER_TEXT;
  assert.equal((controller.match(/\+\+this\.loadToken/g) || []).length, 1, 'controller: alleen openLoaded() geeft een token uit');
  assert.equal((controller.match(/this\.loadedOpen = sub;/g) || []).length, 1, 'controller: alleen openLoaded() opent een laadscherm');
  assert.ok(!/(audit|dossierLog|versions)Token/.test(controller), 'controller: geen eigen token per scherm');
  for (const src of SOURCES) {
    assert.ok(!/\bopen(Versions|DossierLog|AuditLog)\(/.test(src.text), src.name + ': een laadscherm opent via openLoaded(sub, doel)');
  }
});

test('NHG-tabellen: codes en omschrijvingen alleen in app/naslag/, via naslag.js', () => {
  for (const kind of SHIPPED_KINDS) {
    for (const v of versions(kind)) {
      if (!table(kind, v).table) continue;
      const literal = '[' + codes(kind, v).map((c) => "'" + c + "'").join(', ') + ']';
      for (const src of SOURCES) assert.ok(!src.text.includes(literal), src.name + ': codes van ' + kind);
    }
  }
  // Omschrijvingen per code hoorden vroeger in nl.js onder deze sleutels.
  const TABLE_KEYS = /^(med\.unit\.|med\.reason\.|patient\.usage\.|patient\.sex\.[OMVN]$|dossier\.severity\.[123]$)/;
  assert.deepEqual(Object.keys(nl).filter((key) => TABLE_KEYS.test(key)), []);
  for (const src of SOURCES) {
    assert.ok(!/'(med\.unit|med\.reason|patient\.usage)\./.test(src.text), src.name + ': omschrijving via naslag.js');
  }
});

// Methoden van de klasse: twee spaties inspringing, dan de naam en de haakjes.
function methodNames(text) {
  return [...text.matchAll(/^ {2}(?:async |get )?([A-Za-z_]\w*)\(.*\{/gm)].map((m) => m[1]);
}

test('controller: elke methode staat in precies één bestand', () => {
  const seen = new Map();
  for (const s of [SOURCES.find((x) => x.name === 'controller.js')].concat(CONTROLLER_PARTS)) {
    for (const name of methodNames(s.text)) {
      if (name === 'constructor') continue;
      assert.ok(!seen.has(name), name + ' staat in ' + seen.get(name) + ' en in ' + s.name);
      seen.set(name, s.name);
    }
  }
  assert.ok(seen.size > 100, 'methoden gevonden: ' + seen.size);
});

function partBoundaryViolations(text) {
  return relativeImports(text).filter((spec) => (spec.startsWith('./') && spec !== './shared.js') || spec === '../controller.js');
}

test('controller: de delen importeren elkaar niet, alleen controller/shared.js', () => {
  for (const s of CONTROLLER_PARTS) {
    assert.deepEqual(partBoundaryViolations(s.text), [], s.name + ': de kern importeert de delen, niet andersom');
  }
});

test('imports zoeken: elke schrijfwijze van een relatieve import telt', () => {
  const forms = [
    "import './patients.js';",
    'import { PatientsPart } from "./patients.js";',
    "import {\n  PatientsPart,\n} from './patients.js';",
    "export { PatientsPart } from './patients.js';",
    "const m = await import('./patients.js');",
    "import { AppController } from '../controller.js';",
    "import './shared.js'; import { PatientsPart } from './patients.js';",
  ];
  for (const form of forms) assert.equal(partBoundaryViolations(form).length, 1, form);
  assert.deepEqual(relativeImports("import { x } from './shared.js';\nimport { y } from '../fields.js';"), ['./shared.js', '../fields.js']);
  assert.deepEqual(relativeImports("import './a.js'; import { b } from './b.js'; export { c } from \"./c.js\";").sort(), ['./a.js', './b.js', './c.js']);
});

test('schermhulpen staan alleen in views/common.js', () => {
  const common = SOURCES.find((s) => s.name === 'views/common.js').text;
  const helpers = [...common.matchAll(/^export function (\w+)\(/gm)].map((m) => m[1]);
  assert.ok(helpers.length > 20, 'schermhulpen gevonden: ' + helpers.length);
  for (const s of SOURCES) {
    if (s.name === 'views/common.js') continue;
    for (const name of helpers) {
      assert.ok(!new RegExp('^(export )?function ' + name + '\\(', 'm').test(s.text), s.name + ': eigen ' + name + '()');
    }
  }
});

test('afdrukken alleen via openPrintDialog in views/common.js: eerst de regel print, dan het venster', () => {
  for (const s of SOURCES) {
    if (s.name === 'views/common.js') continue;
    assert.ok(!/\bprint\(\)/.test(s.text), s.name + ': eigen print()');
    assert.ok(!/print-ok/.test(s.text), s.name + ': eigen vrijgave voor het afdrukken');
  }
});

test('sinds of vanaf bij een begindatum alleen via sinceOrFrom in views/common.js', () => {
  for (const s of SOURCES) {
    if (s.name === 'views/common.js') continue;
    assert.ok(!s.text.includes("'date.since'"), s.name + ': eigen keuze tussen sinds en vanaf');
  }
});

test('een geplande stop herkennen alleen via plannedStop in medication.js', () => {
  for (const s of SOURCES) {
    if (s.name === 'medication.js') continue;
    assert.ok(!/stopped\s*&&[^;\n]*\.from\s*>\s*today/.test(s.text), s.name + ': eigen herkenning van een geplande stop');
    assert.ok(!/function sameStop\(/.test(s.text), s.name + ': eigen vergelijking met de geplande stop');
  }
});

test('de voorvertoning van de dosering keurt via checkDose, niet met een eigen controle', () => {
  const view = SOURCES.find((s) => s.name === 'views/medication.js');
  assert.ok(view, 'updatePreview gevonden');
  const body = view.text.slice(view.text.indexOf('function updatePreview('), view.text.indexOf('\n}\n', view.text.indexOf('function updatePreview(')));
  assert.match(body, /checkDose\(/);
  assert.doesNotMatch(body, /readAmount|readWhole/, 'geen eigen getallen lezen');
});

test('tekst binnen het vak: de afbreekregel staat één keer in app.css, op body', () => {
  const css = readFileSync(new URL('../app/css/app.css', import.meta.url), 'utf8');
  assert.equal(css.match(/overflow-wrap\s*:/g).length, 1, 'geen losse afbreekregels per lijst');
  assert.match(css, /html, body \{[^}]*overflow-wrap: anywhere;[^}]*\}/);
});
