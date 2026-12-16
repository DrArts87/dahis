// Tests van app/js/icpc.js: het ICPC-naslagbestand strikt inlezen, zoeken,
// en als document bewaren. Alleen een verzonnen tabel (CLAUDE.md §4).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseNaslag, IcpcTable, NaslagError, icpcDocument, icpcFromDocument, ICPC_KEY } from '../app/js/icpc.js';
import { TEST_NASLAG, testNaslagText } from './helpers/kluis.mjs';

test('geldig bestand: versie, codes en eigen toevoegingen', () => {
  const t = new IcpcTable(parseNaslag(testNaslagText()));
  assert.equal(t.version, 99);
  assert.equal(t.published, '2026-01');
  assert.equal(t.count, 5);
  assert.equal(t.additionCount, 1);
  assert.deepEqual(t.lookup('r96'), { code: 'R96', title: 'Proefklacht luchtweg', addition: false });
  assert.equal(t.lookup('A45').addition, true);
  assert.equal(t.lookup('Z99'), null);
});

test('ongeldige bestanden worden geweigerd', () => {
  const bad = [
    'geen json',
    testNaslagText({ format: 'iets anders' }),
    testNaslagText({ format_version: 2 }),
    testNaslagText({ table_number: 25 }),
    testNaslagText({ version: 0 }),
    testNaslagText({ published: 'april' }),
    testNaslagText({ entries: [] }),
    testNaslagText({ entries: [['C01', 'Hoofdstuk C bestaat niet']] }),
    testNaslagText({ entries: [['A1', 'Te kort']] }),
    testNaslagText({ entries: [['A01', '']] }),
    testNaslagText({ entries: [['A01', 'regel\neinde']] }),
    testNaslagText({ entries: [['A01', 'een'], ['A01', 'twee']] }),
    testNaslagText({ additions: [['R96', 'dubbel met de tabel']] }),
    testNaslagText({ entries: [['A01', 'x', 'te veel']] }),
  ];
  for (const text of bad) assert.throws(() => parseNaslag(text), NaslagError, text.slice(0, 60));
});

test('zoeken: eerst op code, dan begin van de titel, dan een woord, dan elders', () => {
  const t = new IcpcTable(parseNaslag(testNaslagText()));
  assert.deepEqual(t.search('r96').map((r) => r.code), ['R96', 'R96.02']);
  assert.deepEqual(t.search('proefklacht').map((r) => r.code), ['A01', 'A01.01', 'R96', 'K77.01', 'R96.02']);
  assert.deepEqual(t.search('PROEFVERRICHTING').map((r) => r.code), ['A45']);
  assert.deepEqual(t.search(''), []);
  assert.equal(t.search('proef', 2).length, 2);
});

test('document: de tekst wordt bij het lezen opnieuw gecontroleerd', () => {
  const doc = icpcDocument(testNaslagText(), 1234);
  assert.deepEqual(Object.keys(doc).sort(), ['format', 'kind', 'loaded_at', 'text']);
  assert.equal(doc.kind, ICPC_KEY);
  const loaded = icpcFromDocument(structuredClone(doc));
  assert.equal(loaded.table.count, TEST_NASLAG.entries.length);
  assert.equal(loaded.loadedAt, 1234);
  assert.equal(icpcFromDocument(icpcDocument('{}', 1)), null);
  assert.equal(icpcFromDocument(null), null);
  assert.equal(icpcFromDocument({ text: 5 }), null);
  assert.equal(icpcFromDocument(Object.assign(doc, { loaded_at: 'gisteren' })).loadedAt, null);
});

