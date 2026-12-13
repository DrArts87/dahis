// Tests van app/js/wetlijsten.js (F1): welke werkzame stof hoort bij Opiumwet
// lijst I, de tien van lijst II (art. 8 lid 1 Opiumwetbesluit) of de 23
// stoffen van Regeling Gmw art. 6.11. Besluit O2: gelijk, of alleen de
// uitgang anders (zout, watergehalte); een voorvoegsel telt niet.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  OPIUM_LIST_I, OPIUM_LIST_II_ART3, REASON_REQUIRED, ART8_2A, namesOf, fold, sameSubstance, otherEnding,
  opiumMatch, reasonMatch, isArt82a,
} from '../app/js/wetlijsten.js';

test('lijsten: aantallen en spelling zoals in de wet', () => {
  assert.equal(OPIUM_LIST_I.length, 259);
  assert.equal(OPIUM_LIST_II_ART3.length, 10);
  assert.ok(OPIUM_LIST_II_ART3.includes('gluthethimide'));
  assert.equal(REASON_REQUIRED.length, 23);
  assert.ok(REASON_REQUIRED.includes('ribafutine'));
  assert.equal(ART8_2A.length, 8);
  assert.ok(OPIUM_LIST_I.includes('codeïne') && OPIUM_LIST_I.includes('heroïne, diamorfine'));
});

test('namen van een regel: komma, haakjes en andere benamingen', () => {
  assert.deepEqual(namesOf('heroïne, diamorfine'), ['heroine', 'diamorfine']);
  assert.deepEqual(namesOf('2-MMC (2-methylmethcathinon)'), ['2-mmc', '2-methylmethcathinon']);
  assert.deepEqual(namesOf('3-CMC (3-chloormethcathinon, clofedron)'), ['3-cmc', '3-chloormethcathinon', 'clofedron']);
  assert.equal(fold('  Codeïne  Fosfaat '), 'codeine fosfaat');
});

test('gelijk of alleen de uitgang anders telt; een andere uitgang niet', () => {
  assert.ok(sameSubstance('oxycodon', 'oxycodon'));
  assert.ok(sameSubstance('oxycodonhydrochloride', 'oxycodon'));
  assert.ok(sameSubstance('morfinesulfaat 5-water', 'morfine'));
  assert.ok(sameSubstance('tapentadol x-fosfaat', 'tapentadol'));
  assert.ok(sameSubstance('opium, tinctuur (ethanol-water)', 'opium'));
  assert.ok(!sameSubstance('domperidon', 'dom'));
  assert.ok(otherEnding('domperidon', 'dom'));
  assert.ok(!sameSubstance('esketaminehydrochloride', 'ketamine'));
});

test('de hele rest na de naam moet een uitgang zijn, geen extra tekst (review PR #98, R2)', () => {
  // Toegestaan: zout of ester, los of vast, met "x-", een watergehalte en een
  // omschrijving na een komma.
  for (const [s, n] of [
    ['alfentanil hydrochloride-1-water', 'alfentanil'], ['alfentanilhydrochloride 0-water', 'alfentanil'],
    ['fenytoine natrium', 'fenytoine'], ['methotrexaat dinatrium', 'methotrexaat'],
    ['tacrolimus 1-water', 'tacrolimus'], ['valaciclovirhydrochloride x-water', 'valaciclovir'],
    ['minocycline hydrochloride 2-water', 'minocycline'], ['codeinediwaterstoffosfaat 0,5-water', 'codeine'],
  ]) assert.ok(sameSubstance(s, n), s);
  // Niet toegestaan: een zout gevolgd door meer tekst, of andere tekst na een
  // spatie of streepje (verzonnen samengestelde namen).
  for (const [s, n] of [
    ['morfinesulfaatglucuronide', 'morfine'], ['morfine glucuronide', 'morfine'], ['morfine-3-glucuronide', 'morfine'],
    ['oxycodonhydrochloride proefstof', 'oxycodon'], ['codeine-n-oxide', 'codeine'], ['fentanyl analoog', 'fentanyl'],
    ['tacrolimus 1-water extra', 'tacrolimus'],
    // Na een komma alleen een vaste omschrijving (herreview R2).
    ['teststof, andere stof', 'teststof'], ['opium, andere stof', 'opium'], ['opium, tinctuurproef', 'opium'],
  ]) assert.ok(!sameSubstance(s, n), s);
  assert.ok(sameSubstance('opium, tinctuur', 'opium'));
  assert.ok(sameSubstance('opium, tinctuur (ethanol-water 33-67 v,v)(1 = 10-13)', 'opium'));
  assert.equal(opiumMatch('MORFINE GLUCURONIDE'), null);
  assert.equal(reasonMatch('METHOTREXAAT PROEFSTOF'), null);
});

test('Opiumwet: zouten tellen, voorvoegsels niet (O2)', () => {
  const yes = ['OXYCODONHYDROCHLORIDE', 'FENTANYL', 'FENTANYLDIWATERSTOFCITRAAT', 'MORFINEHYDROCHLORIDE 3-WATER',
    'METHYLFENIDAATHYDROCHLORIDE', 'DEXAMFETAMINESULFAAT', 'DIAMORFINE HYDROCHLORIDE', 'TAPENTADOLTARTRAAT',
    'BUPRENORFINEHYDROCHLORIDE', 'FLUNITRAZEPAM', 'CODEINEDIWATERSTOFFOSFAAT 0,5-WATER', 'OPIUM, TINCTUUR (X)'];
  for (const s of yes) assert.ok(opiumMatch(s), s);
  const no = ['ESKETAMINEHYDROCHLORIDE', 'LISDEXAMFETAMINEDIMESILAAT', 'APOMORFINEHYDROCHLORIDEHEMIHYDRAAT',
    'TRAMADOLHYDROCHLORIDE', 'DOMPERIDON', 'DOCETAXEL 3-WATER', 'IPRATROPIUMBROMIDE 1-WATER', 'DIAZEPAM', 'OXAZEPAM', ''];
  for (const s of no) assert.equal(opiumMatch(s), null, s);
  assert.equal(opiumMatch('METHYLFENIDAATHYDROCHLORIDE').matched, 'methylfenidaat');
  assert.equal(opiumMatch('BUPRENORFINE').list, 'II');
});

test('Sativex: cannabis sativa telt als hennep (besluit 2026-12-13)', () => {
  const m = opiumMatch('CANNABIS SATIVA BLAD EN BLOEM EXTRACT, CHEMOTYPE TETRAHYDROCANNABIOL (THC)');
  assert.equal(m.name, 'hennep');
  assert.equal(m.alias, true);
  // Plantmateriaal: elk preparaat na een spatie of komma, maar geen langere naam.
  assert.ok(opiumMatch('CANNABIS SATIVA'));
  assert.equal(opiumMatch('CANNABIS SATIVAPROEF'), null);
});

test('GHB: natriumhydroxybutyraat telt als stof van lijst I (besluit O6)', () => {
  const m = opiumMatch('NATRIUMHYDROXYBUTYRAAT');
  assert.equal(m.name, 'GHB');
  assert.equal(m.list, 'I');
  assert.ok(!isArt82a(m));
});

test('art. 8 lid 2 onder a: alleen de codeïnegroep', () => {
  assert.ok(isArt82a(opiumMatch('CODEINEDIWATERSTOFFOSFAAT 0,5-WATER')));
  assert.ok(isArt82a(opiumMatch('DIHYDROCODEINE')));
  assert.ok(!isArt82a(opiumMatch('OXYCODONHYDROCHLORIDE')));
  assert.ok(!isArt82a(null));
});

test('art. 6.11: zouten, aliassen (O3, O5) en geen andere stof', () => {
  for (const s of ['METHOTREXAAT DINATRIUM', 'TACROLIMUS 1-WATER', 'FENYTOÏNE NATRIUM', 'METRONIDAZOLBENZOAAT',
    'VALACICLOVIRHYDROCHLORIDE X-WATER', 'CHLOROQUINEDIFOSFAAT', 'LITHIUMCARBONAAT', 'VALPROÏNEZUUR']) assert.ok(reasonMatch(s), s);
  assert.equal(reasonMatch('NATRIUMVALPROAAT').name, 'valproïnezuur');
  assert.equal(reasonMatch('RIFABUTINE').name, 'ribafutine');
  for (const s of ['HYDROXYCHLOROQUINESULFAAT', 'LITHIUM CARBONICUM', 'PARACETAMOL']) assert.equal(reasonMatch(s), null, s);
});
