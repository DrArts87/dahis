// Tests van app/js/naslag.js: de meegeleverde tabellen (app/naslag/) en de
// opslag 'dahis-naslag'.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import {
  table, codes, entry, text, versions, CURRENT, SHIPPED_KINDS, NaslagStore, NaslagStoreError,
} from '../app/js/naslag.js';
import { CONTROL } from '../app/js/fields.js';

const DIR = new URL('../app/naslag/', import.meta.url);
const FILES = readdirSync(DIR).filter((f) => f.endsWith('.js')).sort();
const PREFIX = 'export default ';

// Een meegeleverde tabel verandert nooit meer: records verwijzen naar haar
// versie. Een nieuwe versie is een nieuw bestand met een eigen regel hier.
const FROZEN = Object.freeze({
  'nhg-04-v5.js': '068bd0fd2be2c90b76fa3998d8d7adba9bf23eec4db6f28ce1052a72f61a19e9',
  'nhg-25-v12.js': '809b716f7a328b02a85a98b9a45eaf389758b60504bf9b5c9f32ee816ce0ae16',
  'nhg-42-v5.js': '74d2ea0e219bac77a60db93743563c7c40bb88af4323c582912010eaebfb1fcc',
  'nhg-54-v5.js': '1d8623143a2a099d9203d4112c197874a1f784a2c41e27112b86230333b2823d',
  'nhg-55-v1.js': '4c090e918925fb4f6ae2d0daf6bef7bcbad271cb60b9e45c99232721efbc526c',
  'wetlijsten-v2.js': 'e494b3383e4a7d98a9e440583999e37aa9a91978b4c9e5e98002fad53b84f06e',
});

function parsed(file) {
  const source = readFileSync(new URL(file, DIR), 'utf8');
  assert.ok(source.startsWith(PREFIX), file + ': begint met ' + PREFIX);
  return JSON.parse(source.slice(PREFIX.length));
}

test('tabelbestanden: alleen data, na `export default ` staat geldige JSON', async () => {
  for (const file of FILES) {
    const data = parsed(file);
    const mod = await import(new URL(file, DIR));
    assert.deepEqual(mod.default, data, file);
    assert.deepEqual(Object.keys(mod), ['default'], file + ': alleen een standaardexport');
  }
});

test('bevroren: elk tabelbestand heeft een vaste SHA-256', () => {
  assert.deepEqual(FILES, Object.keys(FROZEN).sort(), 'elk bestand staat in FROZEN');
  for (const file of FILES) {
    const hash = createHash('sha256').update(readFileSync(new URL(file, DIR))).digest('hex');
    assert.equal(hash, FROZEN[file], file);
  }
});

test('register: elk bestand hoort bij een soort, met tabelnummer en versie in de naam', () => {
  const seen = [];
  for (const kind of SHIPPED_KINDS) {
    assert.ok(versions(kind).includes(CURRENT[kind]), kind + ': de huidige versie is meegeleverd');
    for (const v of versions(kind)) {
      const tbl = table(kind, v);
      assert.equal(tbl.version, v, kind);
      const file = tbl.table ? 'nhg-' + String(tbl.table).padStart(2, '0') + '-v' + v + '.js' : kind + '-v' + v + '.js';
      assert.ok(FILES.includes(file), kind + ' ' + v + ': ' + file);
      seen.push(file);
    }
  }
  assert.deepEqual(seen.sort(), FILES);
});

test('NHG-tabellen: unieke codes, elk met een platte omschrijving; eigen velden benoemd', () => {
  for (const kind of SHIPPED_KINDS) {
    for (const v of versions(kind)) {
      const tbl = table(kind, v);
      if (!tbl.table) continue;
      assert.equal(typeof tbl.source, 'string', kind);
      assert.match(tbl.published, /^\d{4}-\d{2}$/, kind);
      const list = codes(kind, v);
      assert.ok(list.length > 0, kind);
      assert.equal(new Set(list).size, list.length, kind + ': unieke codes');
      for (const e of tbl.codes) {
        assert.ok(typeof e.text === 'string' && e.text.trim() === e.text && e.text.length > 0, kind + ' ' + e.code);
        assert.ok(!/[<>]/.test(e.text) && !CONTROL.test(e.text), kind + ' ' + e.code + ': platte tekst');
        for (const field of tbl.own || []) assert.ok(field in e, kind + ' ' + e.code + ': ' + field);
      }
    }
  }
});

test('inhoud zoals de tabellen van het NHG', () => {
  assert.deepEqual(codes('sex'), ['O', 'M', 'V', 'N']);
  assert.deepEqual(codes('name_usage'), ['N', 'E', 'EN', 'NE', 'P']);
  assert.deepEqual(codes('severity'), ['1', '2', '3']);
  assert.deepEqual(codes('stop_reason'), Array.from({ length: 17 }, (_, i) => String(i + 1)));
  assert.equal(codes('unit').length, 40);
  assert.equal(text('sex', 'V'), 'vrouw');
  assert.equal(text('severity', '3'), 'ernstig');
  assert.equal(text('name_usage', 'NE'), 'Eigen naam gevolgd door naam echtgenoot');
  assert.equal(entry('stop_reason', '12').note, 'op eerder, foutief voorschrift');
  assert.deepEqual(entry('unit', 'T'), { code: 'T', text: 'tablet', many: 'tabletten', gstd: 'ST', factor: 1 });
  assert.deepEqual(table('unit').own, ['many']);
});

test('opvragen: onbekende soort, versie of code geeft niets', () => {
  assert.equal(table('bestaat-niet'), null);
  assert.equal(table('unit', 11), null);
  assert.deepEqual(codes('unit', 11), []);
  assert.deepEqual(versions('bestaat-niet'), []);
  assert.equal(entry('unit', 'XX'), null);
  assert.equal(entry('unit', 5), null);
  assert.equal(text('sex', 'Q'), null);
  assert.equal(text('sex', 'constructor'), null);
  assert.equal(text('stop_reason', '1', 4), null);
});

test('de tabellen zijn niet te wijzigen', () => {
  assert.throws(() => { table('sex').codes.push({ code: 'X', text: 'x' }); }, TypeError);
  assert.throws(() => { entry('unit', 'T').text = 'pil'; }, TypeError);
  const list = codes('sex');
  list.push('X');
  assert.deepEqual(codes('sex'), ['O', 'M', 'V', 'N'], 'codes() geeft een kopie');
});

// --- Opslag 'dahis-naslag' ----------------------------------------------------------------

test('opslag zonder IndexedDB: niets bewaard, geen fout bij laden of wissen', async () => {
  const s = new NaslagStore({ indexedDB: null });
  assert.equal(await s.load('medication'), null);
  await s.clear();
  await assert.rejects(() => s.save('medication', { a: 1 }), NaslagStoreError);
});

// Nagebootst deleteDatabase-verzoek: de test bepaalt wanneer IndexedDB
// blokkeert, slaagt of faalt.
function fakeIndexedDB() {
  const fake = { requests: [] };
  fake.deleteDatabase = (name) => { const req = { name }; fake.requests.push(req); return req; };
  return fake;
}

test('wissen slaagt pas als IndexedDB het bevestigt, ook na blokkeren', async () => {
  const idb = fakeIndexedDB();
  const s = new NaslagStore({ indexedDB: idb, name: 'proef-naslag' });
  let blocked = 0;
  let done = false;
  const clearing = s.clear({ onBlocked: () => { blocked += 1; } }).then(() => { done = true; });
  const req = idb.requests[0];
  assert.equal(req.name, 'proef-naslag');
  req.onblocked();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(blocked, 1);
  assert.equal(done, false, 'geblokkeerd is nog niet gewist');
  req.onsuccess();
  await clearing;
  assert.equal(done, true);
  const failing = s.clear();
  idb.requests[1].error = { name: 'UnknownError' };
  idb.requests[1].onerror();
  await assert.rejects(failing, (err) => err instanceof NaslagStoreError && err.code === 'storage');
});
