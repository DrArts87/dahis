// Tests van app/js/medicines.js: het CBG-bestand strikt lezen, sterkte
// en kenmerken afleiden, zoeken. Alleen een verzonnen bestand.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseCbgCsv, buildDocument, refreshDocument, validDocument, MedicineTable, MedicineError, parseStrength,
  doseMgOf, opiumAssessment, cbgDate, statusCodes, sha256Hex, CBG_COLUMNS, derive,
  strengthLabel, genericName, substancesInNameOrder, SUBSTANCE_SYNONYMS, DERIVE_VERSION, genericOf, productSnapshot, countKeyOf,
} from '../app/js/medicines.js';
import { LISTS_VERSION } from '../app/js/wetlijsten.js';
import { sameProduct } from '../app/js/medication.js';
import { TEST_PRODUCTS, testCsv, testCsvRow } from './helpers/geneesmiddelen.mjs';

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

test('sterkte: punt als decimaalteken of duizendtal', () => {
  const v = (name) => parseStrength(name).parts.map((p) => p.value);
  assert.deepEqual(v('Proefmiddel 0.5 mg, capsules'), [0.5], 'niet 5 mg: niet alleen het laatste cijferdeel');
  // Na een voorloopnul is de punt een decimaalteken.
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

test('sterkte: internationale eenheden en allergeeneenheden', () => {
  const part = (name) => parseStrength(name).parts[0];
  assert.deepEqual(part('Proeffactor 2000 IU, poeder'), { value: 2000, unit: 'IE', per: null, perValue: null });
  assert.deepEqual(part('Proefinsuline 100 internationale eenheden/ml suspensie'), { value: 100, unit: 'IE', per: 'ml', perValue: 1 });
  assert.equal(part('Proefinsuline 100 Internationale Eenheden/ml').unit, 'IE', 'hoofdletters');
  assert.deepEqual(part('Proefgras 75.000 SQ-T, lyofilisaat'), { value: 75000, unit: 'SQ-T', per: null, perValue: null });
  assert.equal(part('Proefmijt 12 SQ-HDM, lyofilisaat').unit, 'SQ-HDM');
  assert.equal(part('Proefgif 100.000 SQ-E/ml, suspensie').unit, 'SQ-E');
  assert.equal(parseStrength('Proef 10 eenheden, capsules').parts[0].unit, 'eenheden', 'gewone eenheden blijven');
  assert.equal(parseStrength('Proef 10 IUX tabletten').text, null, 'geen eenheid midden in een woord');
});

test('sterkte in één schrijfwijze', () => {
  const label = (name) => strengthLabel(parseStrength(name).parts);
  assert.equal(label('Proef 0.5mg tabletten'), '0,5 mg');
  assert.equal(label('Proef 0,5 mg tabletten'), '0,5 mg');
  assert.equal(label('Proef 500mg/30mg tabletten'), '500 mg/30 mg');
  assert.equal(label('Proef 1000 mg tabletten'), '1000 mg', 'geen punt onder de 10.000');
  assert.equal(label('Proef 75.000 SQ-T'), '75.000 SQ-T');
  assert.equal(label('Proef 50 mg/ml drank'), '50 mg/ml');
  assert.equal(label('Proef 0,5 mg/2 ml injectie'), '0,5 mg/2 ml');
  assert.equal(label('Proef 1% gel'), '1%');
  assert.equal(label('Proef 100 internationale eenheden/ml'), '100 IE/ml');
});

test('sterkte bij een combinatie: de eenheid achter het laatste getal geldt voor elk getal', () => {
  const parts = (name) => parseStrength(name).parts.map((p) => [p.value, p.unit, p.per]);
  assert.deepEqual(parts('Alfastof/Betastof Proef 50/12,5 mg, tabletten'), [[50, 'mg', null], [12.5, 'mg', null]]);
  assert.deepEqual(parts('Alfastof/Betastof Proef 0,02/0,075 mg'), [[0.02, 'mg', null], [0.075, 'mg', null]]);
  assert.deepEqual(parts('Alfastof/Betastof Proef 20/5 mg/ml oogdruppels'), [[20, 'mg', 'ml'], [5, 'mg', 'ml']], 'ook per ml');
  assert.deepEqual(parts('Alfastof/Betastof Proef 25 + 25 mg/g crème'), [[25, 'mg', 'g'], [25, 'mg', 'g']]);
  assert.deepEqual(parts('Alfastof/Betastof Proef 4 g/0,5 g poeder'), [[4, 'g', null], [0.5, 'g', null]], 'g per g is geen concentratie');
  assert.equal(parseStrength('Alfastof/Betastof Proef 50/12,5 mg, tabletten').text, '50/12,5 mg');
  assert.deepEqual(parts('Proefstof 0,5 mg/2 ml injectie'), [[0.5, 'mg', 'ml']], 'een concentratie blijft één sterkte');
  assert.deepEqual(parts('Proefstof Proef 3 mg 24+4 tabletten'), [[3, 'mg', null]], 'getallen zonder eenheid erna tellen niet');
});

test('sterkte bij een combinatie: een gedeelde noemer geldt voor de hele reeks', () => {
  const parts = (name) => parseStrength(name, { combination: true }).parts.map((p) => [p.value, p.unit, p.per, p.perValue]);
  assert.deepEqual(parts('Alfastof/Betastof Proef 0,5/2,5 mg per 2,5 ml, verneveloplossing'), [[0.5, 'mg', 'ml', 2.5], [2.5, 'mg', 'ml', 2.5]]);
  assert.deepEqual(parts('Alfastof/Betastof Proef 0,5 mg/2,5 mg per 2,5 ml'), [[0.5, 'mg', 'ml', 2.5], [2.5, 'mg', 'ml', 2.5]]);
  assert.deepEqual(parts('Proefcombi (60 mg + 7,5 mg)/ml oplossing'), [[60, 'mg', 'ml', 1], [7.5, 'mg', 'ml', 1]]);
  assert.equal(parseStrength('Proefcombi (60 mg + 7,5 mg)/ml oplossing', { combination: true }).text, '(60 mg + 7,5 mg)/ml');
  assert.deepEqual(parts('Proefcombi 1 en 5 mg/ml oogdruppels'), [[1, 'mg', 'ml', 1], [5, 'mg', 'ml', 1]]);
  assert.deepEqual(parts('Proefcombi 250 microgram / 10 microgram / dosis aërosol'), [[250, 'microgram', 'dosis', 1], [10, 'microgram', 'dosis', 1]]);
  const een = parseStrength('Proefstof 4000 IE/40 mg/0,4 ml oplossing').parts.map((p) => [p.value, p.unit, p.per]);
  assert.deepEqual(een, [[4000, 'IE', null], [40, 'mg', 'ml']], 'bij één stof geen gedeelde noemer');
});

test('sterkte bij een combinatie: de noemer telt niet als eigen sterkte, en "en" verbindt ook uitgeschreven sterktes', () => {
  const parts = (name) => parseStrength(name, { combination: true }).parts.map((p) => [p.value, p.unit, p.per, p.perValue]);
  assert.deepEqual(parts('Alfastof/Betastof Proef (30 mg)/5 ml drank'), [[30, 'mg', 'ml', 5]]);
  assert.deepEqual(parts('Alfastof/Betastof Proef (10 mg + 20 mg)/5 ml drank'), [[10, 'mg', 'ml', 5], [20, 'mg', 'ml', 5]]);
  assert.deepEqual(parts('Alfastof/Betastof Proef (10 mg en 20 mg)/ml drank'), [[10, 'mg', 'ml', 1], [20, 'mg', 'ml', 1]]);
  const p = (name) => derive({ key: name, name, form: 'Drank', route: 'Oraal gebruik', substances: ['ALFASTOF', 'BETASTOF'], excipients: [] });
  assert.equal(p('Alfastof/Betastof Proef (30 mg)/5 ml drank').genericName, null, 'één sterkte voor twee stoffen: eigen regel');
  const plus = p('Alfastof/Betastof Proef (10 mg + 20 mg)/ml drank');
  const en = p('Alfastof/Betastof Test (10 mg en 20 mg)/ml drank');
  assert.equal(plus.genericName, 'Alfastof/betastof 10 mg/ml + 20 mg/ml drank');
  const snap = (x) => { const out = productSnapshot(genericOf([x]), 'proef'); return [out.generic_key, out.name, out.strength]; };
  assert.deepEqual(snap(en), snap(plus), 'dezelfde groep, naam en sterkte in de momentopname');
  assert.equal(snap(plus)[2], '10 mg/ml + 20 mg/ml');
});

test('combinatie met een totale sterkte in de naam: alleen de sterkte per stof telt', () => {
  const p = (name) => derive({ key: name, name, form: 'Tablet', route: 'Oraal gebruik', substances: ['ALFASTOF', 'BETASTOF'], excipients: [] });
  const met = p('Alfastof/Betastof Proef 125 mg, tabletten 100/25 mg');
  assert.equal(met.genericName, 'Alfastof/betastof 100 mg/25 mg tablet');
  assert.equal(met.strength, '100/25 mg');
  assert.equal(met.group, p('Alfastof/Betastof Test 100 mg/25 mg, tabletten').group);
  assert.equal(p('Alfastof/Betastof Proef 125 mg, tabletten').genericName, null, 'alleen de totale sterkte: eigen regel');
});

test('andere namen voor een stof: in de productnaam en in de stoflijst', () => {
  const p = (name, subs) => derive({ key: name, name, form: 'Tablet', route: 'Oraal gebruik', substances: subs, excipients: [] });
  const hct = p('Proefsartan/HCT Proef 40/12,5 mg, tabletten', ['HYDROCHLOORTHIAZIDE', 'PROEFSARTAN']);
  assert.equal(hct.genericName, 'Proefsartan/hydrochloorthiazide 40 mg/12,5 mg tablet');
  assert.equal(hct.group, p('Proefsartan/Hydrochloorthiazide Test 40 mg/12,5 mg, tabletten', ['HYDROCHLOORTHIAZIDE', 'PROEFSARTAN']).group);
  const clav = p('Proefcilline/Clavulaanzuur Proef 500 mg/125 mg, tabletten', ['PROEFCILLINE 3-WATER', 'KALIUMCLAVULANAAT']);
  assert.equal(clav.genericName, 'Proefcilline 3-water/clavulaanzuur 500 mg/125 mg tablet');
  const vitc = p('Proefstof/Vitamine C Proef 500/50 mg, tabletten', ['ASCORBINEZUUR (E 300)', 'PROEFSTOF']);
  assert.equal(vitc.genericName, 'Proefstof/vitamine C 500 mg/50 mg tablet', 'de andere naam houdt haar hoofdletter');
  const alen = (form) => p('Alendroninezuur Proef 70 mg, tabletten', [form]);
  assert.equal(alen('NATRIUMALENDRONAAT 3-WATER').genericName, 'Alendroninezuur 70 mg tablet');
  assert.equal(alen('NATRIUMALENDRONAAT 3-WATER').group, alen('NATRIUMALENDRONAAT 1-WATER').group, 'twee vormen, één groep');
  assert.equal(p('Kaliumlosartan/HCT Proef 50/12,5 mg', ['HYDROCHLOORTHIAZIDE', 'LOSARTAN KALIUM']).genericName, 'Losartan/hydrochloorthiazide 50 mg/12,5 mg tablet', 'kalium noemt een voorschrijver niet');
  const vitD = p('Proefvit Vitamine D3 Proef 800 IE, tabletten', ['CHOLECALCIFEROL', 'CHOLECALCIFEROL CONCENTRAAT, POEDERVORM']);
  assert.equal(vitD.genericName, 'Vitamine D 800 IE tablet', 'twee vormen van dezelfde stof: één stof');
  assert.equal(vitD.group, p('Cholecalciferol Proef 800 IE, tabletten', ['CHOLECALCIFEROL']).group);
  assert.equal(p('Calcium/Vitamine D3 Proef 1000 mg/880 IE, kauwtabletten', ['CALCIUMCARBONAAT (E 170)', 'CHOLECALCIFEROL', 'CHOLECALCIFEROL CONCENTRAAT, POEDERVORM']).genericName,
    'Calciumcarbonaat (e 170)/vitamine D 1000 mg/880 IE tablet');
  assert.equal(p('Ergocalciferol Proef 400 IE, tabletten', ['ERGOCALCIFEROL']).genericName, 'Ergocalciferol 400 IE tablet', 'D2 blijft apart');
  assert.equal(p('Proefmix 30 100 E/ml', ['INSULINE HUMAAN', 'INSULINE ISOFAAN, HUMAAN']).genericName, null, 'een mengsel is geen tweede vorm van één stof');
  assert.equal(hct.opium, false);
  for (const s of SUBSTANCE_SYNONYMS) assert.equal(s.substances.every((x) => x === x.toLowerCase()), true, s.name);
});

test('generieke naam: stof, sterkte en vorm zonder fabrikant', () => {
  const p = (name, subs, form = 'Tablet') => derive({ key: name, name, form, substances: subs, excipients: [] });
  assert.equal(p('Proefstof Alfa 500 mg, tabletten', ['PROEFSTOF']).genericName, 'Proefstof 500 mg tablet');
  assert.equal(p('Proefstof Beta 500mg tabletten', ['PROEFSTOF']).genericName, 'Proefstof 500 mg tablet');
  assert.equal(p('Proefstof Gamma 500 mg', ['PROEFSTOF'], 'Filmomhulde tablet').genericName, 'Proefstof 500 mg filmomhulde tablet');
  const combo = p('Proefparacetamol/codeïne Test 500 mg/30 mg, tabletten', ['CODEINEFOSFAAT', 'PROEFPARACETAMOL']);
  assert.equal(combo.genericName, 'Proefparacetamol/codeinefosfaat 500 mg/30 mg tablet', 'stoffen in de volgorde van de naam');
  assert.deepEqual(substancesInNameOrder(combo), ['PROEFPARACETAMOL', 'CODEINEFOSFAAT']);
  assert.equal(p('Proefcombi 500 mg/30 mg', ['PROEFSTOF', 'ANDERESTOF']).genericName, null, 'volgorde niet zeker: geen generieke naam');
  assert.equal(p('Proefvaccin Junior, suspensie', ['PROEFSTOF'], 'Suspensie voor injectie').genericName, null, 'geen sterkte');
  const lang = p('Proefstof/anderestof/derdestof Lang 100 mg/200 mg/300 mg', ['PROEFSTOFHYDROCHLORIDEMONOHYDRAAT', 'ANDERESTOFNATRIUM', 'DERDESTOFDIHYDRAAT']);
  assert.equal(lang.genericName, 'Proefstofhydrochloridemonohydraat/anderestofnatrium/derdestofdihydraat 100 mg/200 mg/300 mg tablet');
  assert.equal(genericName({ name: 'Proef 5 mg', substances: [], strengths: [{ value: 5, unit: 'mg' }] }), null, 'zonder stof');
});

test('combinatie: elke stof met haar eigen sterkte, in de naam en in de groep', () => {
  const p = (key, name, subs) => derive({ key, name, form: 'Tablet', route: 'Oraal gebruik', substances: subs, excipients: [] });
  const a = p('1', 'Alfastof/Betastof Proef 10 mg/20 mg, tabletten', ['BETASTOF', 'ALFASTOF']);
  const b = p('2', 'Betastof/Alfastof Proef 10 mg/20 mg, tabletten', ['ALFASTOF', 'BETASTOF']);
  const c = p('3', 'Betastof/Alfastof Test 20 mg/10 mg, tabletten', ['ALFASTOF', 'BETASTOF']);
  const d = p('4', 'Alfastof/Betastof Test 10/20 mg, tabletten', ['ALFASTOF', 'BETASTOF']);
  assert.notEqual(a.group, b.group, 'alleen de stoffen omgedraaid: een ander middel');
  assert.equal(a.group, c.group, 'stof en sterkte samen omgedraaid: hetzelfde middel');
  assert.equal(a.group, d.group, '10/20 mg is 10 mg/20 mg');
  assert.equal(d.genericName, 'Alfastof/betastof 10 mg/20 mg tablet');
  const t = new MedicineTable({ products: [a, b, c, d] });
  assert.equal(t.searchGeneric('betastof').items.length, 2);
  const snap = (x) => productSnapshot(x, '2026-12-08');
  assert.equal(sameProduct(snap(a), snap(c)), true);
  assert.equal(sameProduct(snap(a), snap(b)), false);
  assert.equal(snap(d).name, 'Alfastof/Betastof Test 10/20 mg, tabletten');
  assert.equal(snap(t.generic(a.group)).name, 'Alfastof/betastof 10 mg/20 mg tablet');
  assert.equal(snap(t.generic(a.group)).strength, '10 mg/20 mg');
  const kort = p('5', 'Alfastof/Betastof Proef 20 mg, tabletten', ['ALFASTOF', 'BETASTOF']);
  assert.equal(kort.genericName, null, 'niet voor elke stof een sterkte: eigen regel onder de productnaam');
  assert.equal(kort.group.startsWith('product|'), true);
});

test('groepen: dezelfde stof, vorm en sterkte samen; zonder sterkte per product', () => {
  const p = (key, name, form = 'Tablet', subs = ['PROEFSTOF']) => derive({ key, name, form, substances: subs, excipients: [] });
  const a = p('1', 'Proefstof Alfa 500 mg, tabletten');
  const b = p('2', 'Proefstof Beta 500mg tabletten');
  assert.equal(a.group, b.group, 'schrijfwijze van de sterkte telt niet');
  assert.notEqual(a.group, p('3', 'Proefstof Alfa 1000 mg, tabletten').group, 'andere sterkte');
  assert.notEqual(a.group, p('4', 'Proefstof Alfa 500 mg', 'Filmomhulde tablet').group, 'andere vorm');
  const j1 = p('5', 'Proefvaccin Junior, suspensie', 'Suspensie voor injectie');
  const j2 = p('6', 'Proefvaccin Volwassen, suspensie', 'Suspensie voor injectie');
  assert.notEqual(j1.group, j2.group, 'zonder herkende sterkte: elk product apart');
  assert.equal(p('7', 'Proeffactor 250 IU').group === p('8', 'Proeffactor 1000 IU').group, false, 'IU onderscheidt nu sterktes');
});

test('Opiumwetrecept: lijst I en hennep wel, voorvoegsels niet', () => {
  const d = doc();
  assert.equal(byName(d, 'Proefmiddel Oxy').opium, true);
  assert.equal(byName(d, 'Proefspray hennep').opium, true);
  assert.equal(byName(d, 'Proefketamine').opium, false);
  assert.equal(byName(d, 'Proefamfetamine').opium, false);
  assert.equal(byName(d, 'Proefperidon').opium, false);
});

test('art. 8 lid 2 onder a: combinatie tot 100 mg vrij, anders kenmerk', () => {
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
  assert.equal(d.derive_version, DERIVE_VERSION);
  assert.ok(validDocument(d));
  assert.equal(refreshDocument(d), d, 'zelfde versie: niets opnieuw');
  const before = Object.assign({}, d, { products: d.products.map((p) => Object.assign({}, p, { group: 'oud', genericName: undefined })) });
  delete before.derive_version;
  const again = refreshDocument(before);
  assert.notEqual(again, before, 'document van vóór de afleidingsversie: opnieuw afgeleid');
  assert.equal(again.derive_version, DERIVE_VERSION);
  assert.ok(again.products.every((p) => p.group !== 'oud'));
  assert.equal(refreshDocument(again), again);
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
  // Op de ATC-code of -naam alleen.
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

// Verzonnen groep: drie producten van één stof en sterkte, een andere
// sterkte, een product zonder sterkte en een van een andere weg.
const GROUP_ROWS = [
  ['910001', 'RVG ', 'Proefstof Alfa 500 mg, tabletten', 'Tablet', 'Oraal gebruik', 'N99ZZ01 - Proefstof', 'PROEFSTOF', '', 'Uitsluitend recept', 'N', '2020/04/20'],
  ['910002', 'RVG ', 'Proefstof Beta 500mg tabletten', 'Tablet', 'Oraal gebruik', 'N99ZZ01 - Proefstof', 'PROEFSTOF', '', 'Uitsluitend apotheek', 'N', '2020/04/20'],
  ['910003', 'RVG ', 'Proefstof Gamma 500 mg, tabletten', 'Tablet', 'Oraal gebruik', 'N99ZZ02 - Proefstof anders', 'PROEFSTOF', '', 'Uitsluitend recept', 'Y', '2020/04/20'],
  ['910004', 'RVG ', 'Proefstof Alfa 1000 mg, tabletten', 'Tablet', 'Oraal gebruik', 'N99ZZ01 - Proefstof', 'PROEFSTOF', '', 'Uitsluitend recept', 'N', '2020/04/20'],
  ['910005', 'RVG ', 'Proefstof Junior, suspensie voor injectie', 'Suspensie voor injectie', 'Intramusculair gebruik', 'J99ZZ01 - Proefvaccin', 'PROEFSTOF', '', 'Uitsluitend recept', 'N', '2020/04/20'],
  ['910006', 'RVG ', 'Proefstof Delta 500 mg, tabletten', 'Tablet', 'Vaginaal gebruik', 'N99ZZ01 - Proefstof', 'PROEFSTOF', '', 'Uitsluitend recept', 'N', '2020/04/20'],
  ['910007', 'RVG ', 'Valproefstof 500 mg, tabletten', 'Tablet', 'Oraal gebruik', 'N99ZZ03 - Valproefstof', 'VALPROEFSTOF', '', 'Uitsluitend recept', 'N', '2020/04/20'],
];
function groupTable() {
  return new MedicineTable(buildDocument(testCsv({ rows: GROUP_ROWS }), { loadedAt: 1, sha256: null }));
}

test('generiek zoeken: één regel per stof, sterkte, vorm en weg; begint met vóór bevat', () => {
  const t = groupTable();
  const r = t.searchGeneric('proefstof');
  assert.deepEqual(r.items.map((x) => x.name), [
    'Proefstof 500 mg tablet', 'Proefstof 500 mg tablet', 'Proefstof 1000 mg tablet', 'Proefstof Junior, suspensie voor injectie',
    'Valproefstof 500 mg tablet',
  ]);
  assert.equal(r.total, 5);
  const [oraal, vaginaal] = r.items;
  assert.equal(oraal.products.length, 3);
  assert.equal(oraal.route, 'Oraal gebruik');
  assert.equal(vaginaal.route, 'Vaginaal gebruik', 'andere weg: andere regel');
  assert.equal(r.items[3].generic, undefined, 'zonder sterkte: het product zelf');
  assert.equal(r.items[4].name, 'Valproefstof 500 mg tablet', 'bevat de zoektekst: na de regels die ermee beginnen');
  assert.equal(t.search('proefstof').total, 7, 'Product: elk product');
  assert.equal(t.searchGeneric('').total, 0);
});

test('generiek middel: kenmerk als één product het heeft, ATC alleen als die gelijk is', () => {
  const t = groupTable();
  const g = t.searchGeneric('proefstof 500').items.find((x) => x.generic && x.route === 'Oraal gebruik');
  assert.equal(g.monitoring, true);
  assert.deepEqual(g.statusCodes, ['UR', 'UA']);
  assert.equal(g.atc, '', 'verschillende ATC-codes in de groep');
  assert.deepEqual(g.products.map((p) => p.name), ['Proefstof Alfa 500 mg, tabletten', 'Proefstof Beta 500mg tabletten', 'Proefstof Gamma 500 mg, tabletten']);
  const p = (name, opium, reason) => Object.assign(derive({ key: name, name, form: 'Tablet', route: 'Oraal gebruik', substances: ['PROEFSTOF'], excipients: [] }), { opium, reason });
  const mixed = genericOf([p('Proefstof A 5 mg', false, false), p('Proefstof B 5 mg', true, true)]);
  assert.equal(mixed.opium, true);
  assert.equal(mixed.reason, true);
  assert.equal(mixed.opiumExempt, false);
});

test('sleutel van de telling: uit de momentopname dezelfde groep als de regel in Generiek', () => {
  const t = groupTable();
  const rows = t.searchGeneric('proefstof').items;
  for (const row of rows) {
    const key = row.generic ? row.key : row.group;
    assert.equal(countKeyOf(productSnapshot(row, '2026-12-08')), key, row.name);
  }
  for (const p of t.search('proefstof').items) {
    assert.equal(countKeyOf(productSnapshot(p, '2026-12-08')), p.group, 'ook gekozen onder Product: ' + p.name);
  }
  assert.equal(countKeyOf({ source: 'free', name: 'Proefmiddel in vrije tekst' }), null);
  assert.equal(countKeyOf(null), null);
});

test('momentopname: generiek zonder fabrikant, product met groepssleutel', () => {
  const t = groupTable();
  const g = t.searchGeneric('proefstof 500').items[0];
  const gs = productSnapshot(g, '2026-12-08');
  assert.deepEqual(gs, {
    source: 'generic', source_version: '2026-12-08', name: 'Proefstof 500 mg tablet', substances: ['PROEFSTOF'],
    form: 'Tablet', route: 'Oraal gebruik', strength: '500 mg', generic_key: g.key,
  });
  const alfa = t.search('proefstof alfa 500').items[0];
  const ps = productSnapshot(alfa, '2026-12-08');
  assert.equal(ps.source, 'cbg');
  assert.equal(ps.generic_key, g.key, 'zelfde groep: zelfde sleutel');
  const junior = productSnapshot(t.search('junior').items[0], '2026-12-08');
  assert.equal(junior.generic_key, undefined, 'zonder generieke naam geen groepssleutel');
});
