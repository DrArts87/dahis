// Tests van app/js/medicines.js (F1): het CBG-bestand strikt lezen, sterkte
// en kenmerken afleiden, zoeken. Alleen een verzonnen bestand.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseCbgCsv, buildDocument, refreshDocument, validDocument, MedicineTable, MedicineError, parseStrength,
  doseMgOf, opiumAssessment, cbgDate, statusCodes, sha256Hex, CBG_COLUMNS, MedicineStore, derive,
} from '../app/js/medicines.js';
import { LISTS_VERSION } from '../app/js/wetlijsten.js';
import { TEST_PRODUCTS, testCsv, testCsvRow, MemoryMedicineStore } from './helpers/geneesmiddelen.mjs';

function doc() {
  return buildDocument(testCsv(), { loadedAt: 1234, sha256: 'ab' });
}
function byName(d, start) {
  return d.products.find((p) => p.name.startsWith(start));
}

test('inlezen: velden, stand, RVH weggelaten, dubbele regel één keer', () => {
  const extra = [testCsvRow(TEST_PRODUCTS[0])];
  const r = parseCbgCsv(testCsv({ extra }));
  assert.equal(r.products.length, TEST_PRODUCTS.length - 1);
  assert.equal(r.skipped, 1);
  assert.equal(r.duplicates, 1);
  assert.equal(r.stand, '2026-12-08');
  const p = r.products[0];
  assert.equal(p.reg, '900001//00001');
  assert.equal(p.kind, 'RVG');
  assert.equal(p.atc, 'N02AA05');
  assert.equal(p.atcName, 'Oxycodone');
  assert.deepEqual(p.substances, ['OXYCODONHYDROCHLORIDE']);
  assert.deepEqual(p.excipients, ['LACTOSE', 'MAGNESIUMSTEARAAT']);
  assert.equal(p.holder, 'Proefhouder B.V.');
  assert.equal(p.monitoring, false);
  assert.deepEqual(r.products.find((x) => x.name.startsWith('Proefvalproaat')).substances, ['NATRIUMVALPROAAT', 'VALPROÏNEZUUR'], 'dubbele stof één keer');
  const eu = r.products.filter((x) => x.reg === 'EU/1/99/999');
  assert.equal(eu.length, 2, 'EU-nummer met twee sterktes: twee producten');
  assert.equal(eu[0].kind, 'EU');
  assert.ok(r.products.some((x) => x.status.includes('apotheek; Uitsluitend')), '$SEMICOLON$ wordt ;');
});

test('BOM, CRLF en een veld over twee regels', () => {
  const row = testCsvRow(TEST_PRODUCTS[0]);
  const cut = row.indexOf('|Tablet met');
  const text = '﻿' + CBG_COLUMNS.join('|') + '\r\n' + row.slice(0, cut) + '\r\n' + row.slice(cut) + '\r\n';
  const r = parseCbgCsv(text);
  assert.equal(r.products.length, 1);
  assert.equal(r.products[0].form, 'Tablet met verlengde afgifte');
});

test('ongeldige bestanden worden geweigerd met de reden', () => {
  const code = (fn) => { try { fn(); } catch (err) { assert.ok(err instanceof MedicineError); return err.code + ':' + err.detail; } return 'geen fout'; };
  assert.equal(code(() => parseCbgCsv('')), 'empty:');
  assert.equal(code(() => parseCbgCsv('a|b\n1|2\n')), 'header:REGISTRATIENUMMER');
  const swapped = CBG_COLUMNS.slice(); [swapped[2], swapped[3]] = [swapped[3], swapped[2]];
  assert.equal(code(() => parseCbgCsv(testCsv({ header: swapped.join('|') }))), 'header:PRODUCTNAAM');
  assert.equal(code(() => parseCbgCsv(testCsv({ header: CBG_COLUMNS.join('|') + '|EXTRA' }))), 'header:28');
  assert.equal(code(() => parseCbgCsv(testCsv({ extra: [testCsvRow(TEST_PRODUCTS[1]) + '|teveel'] }))), 'row:' + (TEST_PRODUCTS.length + 2));
  assert.equal(code(() => parseCbgCsv(testCsv({ rows: [] }))), 'none:');
  assert.equal(code(() => parseCbgCsv(testCsv({ rows: [TEST_PRODUCTS[12]] }))), 'none:', 'alleen RVH');
  const noName = TEST_PRODUCTS[0].slice(); noName[2] = '';
  assert.equal(code(() => parseCbgCsv(testCsv({ rows: [noName] }))), 'row:2');
  const control = TEST_PRODUCTS[0].slice(); control[2] = 'Naam\u0007';
  assert.equal(code(() => parseCbgCsv(testCsv({ rows: [control] }))), 'row:2');
});

test('datums en afleverstatus', () => {
  assert.equal(cbgDate('2020/04/20'), '2020-04-20');
  assert.equal(cbgDate('07-OCT-26'), '2026-10-07');
  assert.equal(cbgDate('31-XYZ-26'), null);
  assert.equal(cbgDate(''), null);
  assert.deepEqual(statusCodes('Uitsluitend recept'), ['UR']);
  assert.deepEqual(statusCodes('Uitsluitend apotheek; Uitsluitend apotheek of drogist; Algemene verkoop - UA meer dan 50'), ['UA', 'UAD', 'AV']);
  assert.deepEqual(statusCodes('Algemene verkoop [conform voorwaarden]'), ['AV']);
});

test('sterkte uit de productnaam', () => {
  assert.equal(parseStrength('Proefmiddel 10 mg, tabletten').text, '10 mg');
  assert.deepEqual(parseStrength('Proef 500 mg/30 mg, tabletten').parts.map((p) => [p.value, p.unit, p.per]), [[500, 'mg', null], [30, 'mg', null]]);
  assert.equal(parseStrength('Proef 500mg/30mg tabletten').text, '500mg/30mg');
  assert.deepEqual(parseStrength('Proef 0,5 mg/2 ml injectie').parts[0], { value: 0.5, unit: 'mg', per: 'ml', perValue: 2 });
  assert.deepEqual(parseStrength('Proef 50 mg/g zalf').parts[0], { value: 50, unit: 'mg', per: 'g', perValue: 1 });
  assert.equal(parseStrength('Proef 92mcg/55mcg inhalatiepoeder').parts[0].unit, 'microgram');
  assert.equal(parseStrength('Proef 1% gel').parts[0].unit, '%');
  assert.equal(parseStrength('Proef 75 IE/0,125 ml').parts[0].unit, 'IE');
  assert.equal(parseStrength('Proefzalf zonder sterkte, zalf').text, null);
  assert.equal(parseStrength('Proef 10 Grazax').text, null, 'geen eenheid midden in een woord');
});

test('sterkte: punt als decimaalteken of duizendtal (review PR #98, R1)', () => {
  const v = (name) => parseStrength(name).parts.map((p) => p.value);
  assert.deepEqual(v('Proefmiddel 0.5 mg, capsules'), [0.5], 'niet 5 mg: niet alleen het laatste cijferdeel');
  // Na een voorloopnul is de punt een decimaalteken (review PR #98, R5).
  assert.deepEqual(v('Proefmiddel 0.125 mg'), [0.125], 'niet 125 mg');
  assert.deepEqual(v('Proefpil 0.075 mg/0.020 mg tabletten'), [0.075, 0.02]);
  assert.deepEqual(v('Proefmiddel 1.200 microgram, tabletten'), [1200], 'duizendtal (B1)');
  assert.deepEqual(v('Proefmiddel 2.5 mg/1000 mg, tabletten'), [2.5, 1000]);
  assert.deepEqual(v('Proefmiddel 75 mg/18.75 mg/200 mg'), [75, 18.75, 200]);
  assert.deepEqual(v('Proefmiddel 7.5%, concentraat'), [7.5]);
  assert.deepEqual(v('Proefmiddel 10.000 eenheden, capsules'), [10000], 'duizendtal, niet 0 of 10');
  assert.deepEqual(v('Proefmiddel 25.000 IE, drank'), [25000]);
  assert.deepEqual(v('Proefmiddel 1.250.000 IE'), [1250000]);
  assert.deepEqual(parseStrength('Proefmiddel 9.500 IE/ 1 ml oplossing').parts[0], { value: 9500, unit: 'IE', per: 'ml', perValue: 1 });
  assert.deepEqual(parseStrength('Proefmiddel 7.600 IE/ 0,8 ml oplossing').parts[0], { value: 7600, unit: 'IE', per: 'ml', perValue: 0.8 });
  assert.deepEqual(v('Proefmiddel 10.000,5 mg'), [], 'onherkende notatie: geen sterkte');
  assert.deepEqual(v('Proefvaccin LP.8.1 30 microgram/dosis'), [30], 'geen getal midden in een ander getal');
  assert.equal(doseMgOf(derive({ name: 'Proefmiddel Codeïne 0.5 mg, tabletten', form: 'Tablet', substances: ['CODEINE'], excipients: [] })), 0.5);
});

test('Opiumwetrecept: lijst I en hennep wel, voorvoegsels niet (O2)', () => {
  const d = doc();
  assert.equal(byName(d, 'Proefmiddel Oxy').opium, true);
  assert.equal(byName(d, 'Proefspray hennep').opium, true);
  assert.equal(byName(d, 'Proefketamine').opium, false);
  assert.equal(byName(d, 'Proefamfetamine').opium, false);
  assert.equal(byName(d, 'Proefperidon').opium, false);
});

test('art. 8 lid 2 onder a (O1): combinatie tot 100 mg vrij, anders kenmerk', () => {
  const d = doc();
  const combo = byName(d, 'Proefparacetamol/codeïne Test');
  assert.equal(combo.opium, false);
  assert.equal(combo.opiumExempt, true);
  assert.equal(doseMgOf(combo, 'codeine'), 30);
  const big = byName(d, 'Proefparacetamol/codeïne Groot');
  assert.equal(big.opium, true, 'meer dan 100 mg');
  assert.equal(byName(d, 'Proefmiddel Codeïne').opium, true, 'alleen codeïne: geen andere werkzame stof');
  assert.equal(byName(d, 'Proefstroop').opium, true, 'onverdeeld zonder percentage: kenmerk');
  // Andere lezing, niet gekozen (besluit O1b: alleen werkzame stoffen tellen):
  // hulpstoffen als ander bestanddeel.
  assert.equal(opiumAssessment(byName(d, 'Proefmiddel Codeïne'), 'any').opium, false);
  assert.equal(opiumAssessment(byName(d, 'Proefstroop'), 'any').opium, true);
});

test('art. 8 lid 2 onder a: twijfel in de naam geeft het kenmerk', () => {
  const p = (name, subs) => derive({ name, form: 'Tablet', substances: subs, excipients: [] });
  assert.equal(p('Proef/codeïne/extra 500 mg/30 mg', ['CODEINEDIWATERSTOFFOSFAAT', 'PARACETAMOL']).opium, true, 'namen en sterktes tellen niet gelijk');
  assert.equal(p('Proef codeïne 1 %, drank', ['CODEINEDIWATERSTOFFOSFAAT', 'GLYCEROL']).opium, false, 'onverdeeld tot 2,5 %');
  assert.equal(p('Proef codeïne 3 %, drank', ['CODEINEDIWATERSTOFFOSFAAT', 'GLYCEROL']).opium, true);
  assert.equal(p('Proef/oxycodon 500 mg/5 mg', ['OXYCODONHYDROCHLORIDE', 'PARACETAMOL']).opium, true, 'geen stof van art. 8 lid 2');
  assert.equal(p('Proef codeïne/morfine 10 mg/10 mg', ['CODEINEDIWATERSTOFFOSFAAT', 'MORFINESULFAAT']).opium, true);
});

test('reden verplicht (art. 6.11): ook combinatie, zout en huid', () => {
  const d = doc();
  assert.equal(byName(d, 'Proefvalproaat').reason, true);
  assert.equal(byName(d, 'Proefmetronidazol').reason, true);
  assert.equal(byName(d, 'Proefquine').reason, false);
  assert.equal(byName(d, 'Proefmiddel Oxy').reason, false);
});

test('document: bron, versie van de lijsten, opnieuw afleiden', () => {
  const d = doc();
  assert.equal(d.format, 'dahis-naslag');
  assert.equal(d.kind, 'medication');
  assert.equal(d.source, 'cbg');
  assert.equal(d.stand, '2026-12-08');
  assert.equal(d.loaded_at, 1234);
  assert.equal(d.lists_version, LISTS_VERSION);
  assert.ok(validDocument(d));
  assert.equal(refreshDocument(d), d, 'zelfde versie: niets opnieuw');
  const old = Object.assign({}, d, { lists_version: 0, products: d.products.map((p) => Object.assign({}, p, { opium: false })) });
  const fresh = refreshDocument(old);
  assert.equal(fresh.lists_version, LISTS_VERSION);
  assert.equal(byName(fresh, 'Proefmiddel Oxy').opium, true);
  assert.ok(!validDocument(null));
  assert.ok(!validDocument(Object.assign({}, d, { format_version: 2 })));
  assert.ok(!validDocument(Object.assign({}, d, { products: [] })));
});

test('zoeken: naam, woord, stof, meer woorden; leeg niets', () => {
  const t = new MedicineTable(doc());
  assert.equal(t.count, TEST_PRODUCTS.length - 1);
  assert.deepEqual(t.search(''), { total: 0, items: [] });
  const r = t.search('proefparacetamol');
  assert.equal(r.total, 2);
  assert.ok(t.search('codeine').items[0].name.startsWith('Proefmiddel Codeïne'), 'woord in de naam vóór alleen de stof');
  assert.equal(t.search('oxycodonhydro').items[0].name.startsWith('Proefmiddel Oxy'), true, 'op stof');
  assert.equal(t.search('codeïne 150').total, 1, 'alle woorden');
  // Op de ATC-code of -naam alleen (review PR #98, R3).
  assert.ok(t.search('N02AA05').items.some((p) => p.name.startsWith('Proefmiddel Oxy')));
  assert.equal(t.search('n03ag01').total, 1);
  assert.ok(t.search('follitropin').total >= 1);
  assert.equal(t.search('proef', 3).items.length, 3);
  assert.ok(t.search('proef', 3).total > 3);
  const one = t.search('Proefpen 150').items[0];
  assert.equal(t.get(one.key), one);
  assert.equal(t.get('bestaat niet'), null);
});

test('groep: zelfde stof, vorm en sterkte', () => {
  const p = (name) => derive({ name, form: 'Tablet', substances: ['PROEFSTOF'], excipients: [] });
  assert.equal(p('Merk A 10 mg tabletten').group, p('Merk B 10 mg, tabletten').group);
  assert.notEqual(p('Merk A 10 mg tabletten').group, p('Merk A 20 mg tabletten').group);
});

test('SHA-256 van het bestand', async () => {
  assert.equal(await sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(await sha256Hex('abc', null), null);
});

test('opslag zonder IndexedDB: niets bewaard, geen fout bij laden of wissen', async () => {
  const s = new MedicineStore({ indexedDB: null });
  assert.equal(await s.load(), null);
  await s.clear();
  await assert.rejects(() => s.save(doc()), MedicineError);
});

// Nagebootst deleteDatabase-verzoek: de test bepaalt wanneer IndexedDB
// blokkeert, slaagt of faalt.
function fakeIndexedDB() {
  const fake = { requests: [] };
  fake.deleteDatabase = (name) => { const req = { name }; fake.requests.push(req); return req; };
  return fake;
}

test('wissen slaagt pas als IndexedDB het bevestigt, ook na blokkeren (review PR #98, R4)', async () => {
  const idb = fakeIndexedDB();
  const s = new MedicineStore({ indexedDB: idb, name: 'proef-naslag' });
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
  // Een fout wordt doorgegeven.
  const failing = s.clear();
  idb.requests[1].error = { name: 'UnknownError' };
  idb.requests[1].onerror();
  await assert.rejects(failing, (err) => err instanceof MedicineError && err.code === 'storage');
});

test('opslag in het geheugen: bewaren en terugladen', async () => {
  const s = new MemoryMedicineStore();
  await s.save(doc());
  const back = await s.load();
  assert.equal(back.products.length, TEST_PRODUCTS.length - 1);
  await s.clear();
  assert.equal(await s.load(), null);
});
