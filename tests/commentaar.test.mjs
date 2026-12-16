// Commentaar legt het waarom uit; PR-nummers, issues, review-ID's en
// taakcodes horen in het plan, de PR of het commitbericht (CLAUDE.md §2).
// Oude verwijzingen staan per bestand in ALLOWED en mogen alleen afnemen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const REFERENCE = /(\/\/|^\s*\/?\*).*?(#\d+|\breview\b|\bPR\b|\b[RPWIEDB]\d+\b)/i;

// Bij opschonen het getal verlagen; een nieuw bestand staat hier niet en heeft er dus 0.
const ALLOWED = Object.freeze({
  'js/app.js': 8,
  'js/benchmark.js': 1,
  'js/controller.js': 32,
  'js/controller/data.js': 12,
  'js/controller/dossier.js': 13,
  'js/controller/patients.js': 11,
  'js/controller/prescriber.js': 1,
  'js/controller/shared.js': 3,
  'js/controller/unlock.js': 9,
  'js/crypto.js': 5,
  'js/dom.js': 5,
  'js/dossier.js': 9,
  'js/fields.js': 5,
  'js/medication.js': 14,
  'js/patient.js': 8,
  'js/patientstore.js': 7,
  'js/prescriber.js': 2,
  'js/settings.js': 2,
  'js/signature.js': 1,
  'js/store.js': 3,
  'js/update.js': 1,
  'js/vault.js': 15,
  'js/views/common.js': 14,
  'js/views/context.js': 7,
  'js/views/dossier.js': 11,
  'js/views/more.js': 8,
  'js/views/patients.js': 9,
  'js/views/prescriber.js': 10,
  'js/views/unlock.js': 3,
  'sw.js': 4,
});

function count(path) {
  return readFileSync(path, 'utf8').split('\n').filter((line) => REFERENCE.test(line)).length;
}

function sources() {
  const dir = new URL('../app/js/', import.meta.url);
  const files = readdirSync(dir, { recursive: true }).filter((f) => f.endsWith('.js') && !f.startsWith('i18n/'))
    .sort().map((f) => ['js/' + f, new URL(f, dir)]);
  return files.concat([['sw.js', new URL('../app/sw.js', import.meta.url)]]);
}

test('geen nieuwe verwijzingen naar PR, issue of review in het commentaar van app/', () => {
  for (const [name, url] of sources()) {
    const found = count(url);
    const allowed = ALLOWED[name] || 0;
    assert.ok(found <= allowed, name + ': ' + found + ' verwijzingen, toegestaan ' + allowed);
    assert.equal(found, allowed, name + ': minder verwijzingen dan in ALLOWED; verlaag het getal naar ' + found);
  }
});

test('de controle herkent verwijzingen en laat gewone tekst staan', () => {
  for (const line of ['// zie #12', '  // (review PR #74, R3)', ' * besluit B1', 'x(); // W4']) assert.ok(REFERENCE.test(line), line);
  for (const line of ['const R2 = 1;', "// regel 'view' bij een patiënt", 'el.id = "#main";', '// RGB-kleur']) assert.ok(!REFERENCE.test(line), line);
});
