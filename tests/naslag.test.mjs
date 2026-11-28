// Tests van app/js/naslag.js (E3): het ICPC-naslagbestand strikt inlezen,
// zoeken en bewaren op het toestel. Alleen een verzonnen tabel (CLAUDE.md §4).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseNaslag, IcpcTable, NaslagStore, NaslagError, NASLAG_KEY } from '../app/js/naslag.js';
import { TEST_NASLAG, testNaslagText, MemoryStorage } from './helpers/kluis.mjs';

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

test('opslag op het toestel: bewaren, terugladen en wissen; ongeldig verandert niets', () => {
  const storage = new MemoryStorage();
  const store = new NaslagStore(storage);
  assert.equal(store.load(), null);
  const saved = store.save(testNaslagText(), 1234);
  assert.equal(saved.table.version, 99);
  const loaded = store.load();
  assert.equal(loaded.table.count, TEST_NASLAG.entries.length);
  assert.equal(loaded.loadedAt, 1234);
  assert.throws(() => store.save('{}', 5), NaslagError);
  assert.equal(store.load().loadedAt, 1234, 'het oude bestand blijft');
  store.clear();
  assert.equal(storage.getItem(NASLAG_KEY), null);
  assert.equal(store.load(), null);
});

test('opslag die niet werkt of beschadigd is', () => {
  const broken = { getItem() { throw new Error('geen toegang'); }, setItem() { throw new Error('vol'); }, removeItem() { throw new Error('x'); } };
  const store = new NaslagStore(broken);
  assert.equal(store.load(), null);
  assert.throws(() => store.save(testNaslagText(), 1), NaslagError);
  store.clear();
  const storage = new MemoryStorage();
  storage.setItem(NASLAG_KEY, '{"text": "kapot"}');
  assert.equal(new NaslagStore(storage).load(), null);
  assert.equal(new NaslagStore(null).load(), null);
});
