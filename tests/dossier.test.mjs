// Tests van app/js/dossier.js (E3): velden en regels per soort, strikt
// inlezen, samenvoegen met het bewaarde gegeven en de volgorde in het dossier.
// Alleen verzonnen gegevens; geen inhoud van NHG-Tabel 24 (CLAUDE.md §4).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MED_KIND, OTHER_KIND, EPISODE_KIND, validateItem, readItem, mergeInput, itemsOf, isOpen, overviewOf, retentionUntil,
  DOSSIER_FIELDS, FLAGS, OVERVIEW_ITEM_FIELDS, overviewNameData, OVERVIEW_PERSONAL, OVERVIEW_PERSONAL_COVERS,
} from '../app/js/dossier.js';
import { PATIENT_FIELDS, MULTIPLE_BIRTH, displayName } from '../app/js/patient.js';

const PID = '11111111-2222-4333-8444-555555555555';
const OTHER_PID = '11111111-2222-4333-8444-666666666666';
const CTX = { today: '2026-11-28' };

const MED = Object.freeze({
  patient_id: PID, agent: ' Testmiddel  A ', reaction: 'Proefreactie', severity: '3', source: 'Proefbron',
  start_date: '03-02-2019', attention: true,
});
const EPISODE = Object.freeze({
  patient_id: PID, name: 'Eigen proefomschrijving', icpc_code: 'r96', icpc_title: 'Proefklacht luchtweg',
  icpc_version: 99, start_date: '2026-11-28', onset_date: '2005-01-01', attention: true,
});

test('medicatie-overgevoeligheid: genormaliseerd, alleen ingevulde velden en vlag true', () => {
  const r = validateItem(MED_KIND, MED, CTX);
  assert.deepEqual(r.data, {
    patient_id: PID, agent: 'Testmiddel A', reaction: 'Proefreactie', severity: '3', source: 'Proefbron',
    start_date: '2019-02-03', attention: true,
  });
  const plain = validateItem(OTHER_KIND, { patient_id: PID, agent: 'Proefallergeen', start_date: '2022-07-10', attention: 'true' }, CTX);
  assert.deepEqual(plain.data, { patient_id: PID, agent: 'Proefallergeen', start_date: '2022-07-10' }, 'alleen true telt');
  assert.equal(validateItem(OTHER_KIND, Object.assign({}, MED), CTX).data.source, 'Proefbron', 'bron ook bij overig (#70)');
});

test('verplichte velden, ernst, datums en einddatum na begindatum', () => {
  assert.deepEqual(validateItem(MED_KIND, { patient_id: PID }, CTX).errors, { agent: 'dossier.error.required', start_date: 'dossier.error.required' });
  assert.equal(validateItem(MED_KIND, Object.assign({}, MED, { severity: '4' }), CTX).errors.severity, 'dossier.error.choice');
  assert.equal(validateItem(MED_KIND, Object.assign({}, MED, { start_date: '2026-11-29' }), CTX).errors.start_date, 'dossier.error.date', 'niet in de toekomst');
  assert.equal(validateItem(MED_KIND, Object.assign({}, MED, { start_date: '1899-12-31' }), CTX).errors.start_date, 'dossier.error.date');
  assert.equal(validateItem(MED_KIND, Object.assign({}, MED, { start_date: '2019-02-30' }), CTX).errors.start_date, 'dossier.error.date');
  assert.equal(validateItem(MED_KIND, Object.assign({}, MED, { end_date: '2018-01-01' }), CTX).errors.end_date, 'dossier.error.endBeforeStart');
  assert.equal(validateItem(MED_KIND, Object.assign({}, MED, { patient_id: 'geen-uuid' }), CTX).errors.patient_id, 'dossier.error.unknown');
  assert.equal(validateItem(MED_KIND, Object.assign({}, MED, { agent: 'x'.repeat(101) }), CTX).errors.agent, 'dossier.error.text');
  assert.equal(validateItem(MED_KIND, Object.assign({}, MED, { reaction: 'regel einde' }), CTX).errors.reaction, 'dossier.error.text');
});

test('episode: ICPC-code verplicht (besluit 10), titel en tabelversie mee (besluit 9)', () => {
  const r = validateItem(EPISODE_KIND, EPISODE, CTX);
  assert.deepEqual(r.data, {
    patient_id: PID, name: 'Eigen proefomschrijving', icpc_code: 'R96', icpc_title: 'Proefklacht luchtweg',
    icpc_version: 99, start_date: '2026-11-28', onset_date: '2005-01-01', attention: true,
  });
  const without = Object.assign({}, EPISODE);
  delete without.icpc_code;
  assert.equal(validateItem(EPISODE_KIND, without, CTX).errors.icpc_code, 'dossier.error.required');
  assert.equal(validateItem(EPISODE_KIND, Object.assign({}, EPISODE, { icpc_code: 'C01' }), CTX).errors.icpc_code, 'dossier.error.icpc');
  assert.equal(validateItem(EPISODE_KIND, Object.assign({}, EPISODE, { icpc_version: 0 }), CTX).errors.icpc_version, 'dossier.error.icpc');
  assert.equal(validateItem(EPISODE_KIND, Object.assign({}, EPISODE, { name: '' }), CTX).errors.name, 'dossier.error.required');
  assert.equal(validateItem(EPISODE_KIND, Object.assign({}, EPISODE, { icpc_addition: true }), CTX).data.icpc_addition, true);
});

test('strikt inlezen: ongeldige velden vallen weg; zonder patient_id geen gegeven', () => {
  const stored = validateItem(EPISODE_KIND, EPISODE, CTX).data;
  assert.deepEqual(readItem(EPISODE_KIND, stored), stored);
  const expected = Object.assign({}, stored);
  delete expected.attention;
  assert.deepEqual(readItem(EPISODE_KIND, Object.assign({}, stored, { onbekend: 'x', severity: '3', attention: 'ja' })), expected);
  assert.equal(readItem(EPISODE_KIND, Object.assign({}, stored, { patient_id: 1 })), null);
  assert.equal(readItem(EPISODE_KIND, null), null);
  assert.equal(readItem('onbekend', stored), null);
  const badEnd = readItem(MED_KIND, Object.assign({}, validateItem(MED_KIND, MED, CTX).data, { end_date: '2000-01-01' }));
  assert.equal(badEnd.end_date, undefined, 'einddatum vóór begindatum telt niet');
});

test('samenvoegen: velden op het scherm gaan voor, bewaarde blijven staan', () => {
  const saved = validateItem(EPISODE_KIND, Object.assign({}, EPISODE, { end_date: '2026-11-28' }), CTX).data;
  const merged = mergeInput(EPISODE_KIND, { inputs: { name: 'Nieuwe proefomschrijving', attention: false }, saved });
  assert.equal(merged.name, 'Nieuwe proefomschrijving');
  assert.equal(merged.end_date, '2026-11-28');
  assert.equal(merged.icpc_version, 99);
  assert.equal(merged.attention, false);
  assert.equal(merged.icpc_addition, false);
  assert.deepEqual(validateItem(EPISODE_KIND, merged, CTX).data.end_date, '2026-11-28');
});

test('volgorde: actueel op nieuwste begindatum, afgesloten op laatste einddatum; alleen deze patiënt', () => {
  const mk = (id, start, end, pid = PID, kind = MED_KIND) => ({ id, version: 1, kind, data: { patient_id: pid, agent: id, start_date: start, end_date: end } });
  const items = [
    mk('a', '2019-01-01'), mk('b', '2022-01-01'), mk('c', '2015-01-01', '2018-01-01'), mk('d', '2010-01-01', '2020-01-01'),
    mk('e', '2023-01-01', undefined, OTHER_PID), mk('f', '2024-01-01', undefined, PID, EPISODE_KIND),
  ];
  items.forEach((it) => { if (!it.data.end_date) delete it.data.end_date; });
  const { open, closed } = itemsOf(items, PID, [MED_KIND, OTHER_KIND]);
  assert.deepEqual(open.map((x) => x.id), ['b', 'a']);
  assert.deepEqual(closed.map((x) => x.id), ['d', 'c']);
  assert.equal(isOpen(items[0]), true);
  assert.equal(isOpen(items[2]), false);
});

// --- E4: dossieroverzicht en bewaartermijn ------------------------------------------

function it(id, kind, data) {
  return { id, version: 1, kind, data: Object.assign({ patient_id: 'p1', start_date: '2020-01-01' }, data) };
}

test('E4: overzicht volledig toont alles, afgesloten apart; samenvatting zoals de NHG-samenvatting', () => {
  const items = [
    it('h1', MED_KIND, { agent: 'Testmiddel A' }),
    it('h2', OTHER_KIND, { agent: 'Testallergeen B', end_date: '2021-01-01' }),
    it('e1', EPISODE_KIND, { icpc_code: 'L86', name: 'Rug', start_date: '2026-10-14' }),
    it('e2', EPISODE_KIND, { icpc_code: 'R96', name: 'Astma', start_date: '2020-05-01', attention: true }),
    it('e3', EPISODE_KIND, { icpc_code: 'L72', name: 'Fractuur', end_date: '2024-05-20', attention: true }),
    it('e4', EPISODE_KIND, { icpc_code: 'R74', name: 'Verkoudheid', end_date: '2026-01-20' }),
    Object.assign(it('x1', EPISODE_KIND, { icpc_code: 'R74', name: 'Ander' }), { data: { patient_id: 'p2', start_date: '2020-01-01' } }),
  ];
  const full = overviewOf(items, 'p1', 'full');
  assert.deepEqual(full.hyp.open.map((x) => x.id), ['h1']);
  assert.deepEqual(full.hyp.closed.map((x) => x.id), ['h2']);
  assert.deepEqual(full.eps.open.map((x) => x.id), ['e1', 'e2'], 'nieuwste begindatum eerst');
  assert.deepEqual(full.eps.closed.map((x) => x.id), ['e4', 'e3']);
  const sum = overviewOf(items, 'p1', 'summary');
  assert.deepEqual(sum.hyp.open.map((x) => x.id), ['h1']);
  assert.deepEqual(sum.hyp.closed, [], 'geen afgesloten overgevoeligheden');
  assert.deepEqual(sum.eps.open.map((x) => x.id), ['e2', 'e1'], 'attentievlag eerst');
  assert.deepEqual(sum.eps.closed.map((x) => x.id), ['e3'], 'afgesloten alleen met attentievlag');
  assert.deepEqual(overviewOf([], 'p1', 'summary'), { hyp: { open: [], closed: [] }, eps: { open: [], closed: [] } });
});

test('E4: bewaartermijn is 20 jaar na de laatste wijziging (WGBO 7:454)', () => {
  assert.equal(retentionUntil(['2026-11-25T12:00:00.000Z', '2026-11-28T21:41:00.000Z', '2025-01-01T00:00:00.000Z']), '2046-11-28');
  assert.equal(retentionUntil(['2024-02-29T10:00:00.000Z']), '2044-02-29');
  assert.equal(retentionUntil(['2028-02-29T10:00:00.000Z']), '2048-02-29');
  assert.equal(retentionUntil(['2027-02-28T10:00:00.000Z']), '2047-02-28');
  assert.equal(retentionUntil(['2032-02-29T10:00:00.000Z']), '2052-02-29');
  assert.equal(retentionUntil(['2036-02-29T10:00:00.000Z']), '2056-02-29');
  assert.equal(retentionUntil(['2040-02-29T10:00:00.000Z']), '2060-02-29');
  assert.equal(retentionUntil(['2080-02-29T10:00:00.000Z']), '2100-02-28', '2100 is geen schrikkeljaar');
  assert.equal(retentionUntil([]), null);
  assert.equal(retentionUntil(['geen datum', undefined]), null);
});

test('review PR #74 R2: volledig dossier toont elk opgeslagen veld; samenvatting volgens de besloten tabel', () => {
  const stored = (kind) => DOSSIER_FIELDS[kind].map((f) => f.field).filter((f) => f !== 'patient_id').concat(FLAGS[kind]);
  for (const kind of [MED_KIND, OTHER_KIND]) assert.deepEqual(stored(kind).filter((f) => !OVERVIEW_ITEM_FIELDS.hyp.full.includes(f)), [], kind);
  assert.deepEqual(stored(EPISODE_KIND).filter((f) => !OVERVIEW_ITEM_FIELDS.episode.full.includes(f)), []);
  const covered = OVERVIEW_PERSONAL.full.flatMap((key) => OVERVIEW_PERSONAL_COVERS[key]);
  const personal = PATIENT_FIELDS.map((f) => f.field).concat(['number', MULTIPLE_BIRTH]);
  assert.deepEqual(personal.filter((f) => !covered.includes(f)), [], 'alle persoonsgegevens in het volledig dossier');
  // Samenvatting (tabel 2026-11-29): zonder bron en einddatum bij overgevoeligheden;
  // episodes alleen code, omschrijving, begin, einde, vlag; persoonsgegevens zonder
  // naamgebruik, pseudoniem, roepnaam, meerling, relatie en e-mail.
  assert.deepEqual(OVERVIEW_ITEM_FIELDS.hyp.summary, ['agent', 'reaction', 'severity', 'start_date', 'attention']);
  assert.deepEqual(OVERVIEW_ITEM_FIELDS.episode.summary, ['icpc_code', 'name', 'start_date', 'end_date', 'attention']);
  for (const left of ['name_usage', 'pseudonym', 'call_name', 'multiple_birth', 'relation', 'email']) {
    assert.ok(!OVERVIEW_PERSONAL.summary.includes(left), left);
  }
  for (const key of OVERVIEW_PERSONAL.summary) assert.ok(OVERVIEW_PERSONAL.full.includes(key), key);
});

test('review PR #74 R4: kop van de samenvatting zonder pseudoniem; volledig dossier volgt het naamgebruik', () => {
  const d = { family_name: 'Proefnaam', initials: 'A.', name_usage: 'P', pseudonym: 'Schuilnaamtest' };
  assert.equal(displayName(overviewNameData(d, 'full')), 'Schuilnaamtest');
  assert.equal(displayName(overviewNameData(d, 'summary')), 'Proefnaam, A.');
  assert.equal(d.pseudonym, 'Schuilnaamtest', 'origineel ongewijzigd');
  const e = { family_name: 'Proefnaam', initials: 'A.', name_usage: 'E', partner_name: 'Partnertest' };
  assert.equal(displayName(overviewNameData(e, 'summary')), displayName(e), 'ander naamgebruik blijft');
});
