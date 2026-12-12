// Maakt tests/fixtures/testbestand-formaat-1.json: een back-up van formaat 1
// (formaat §14) met verzonnen gegevens van fase 2, een bekend testwachtwoord
// en de herstelsleutel die erbij hoort. Elke versie van de app moet dit
// bestand kunnen terugzetten (tests/testbestand.test.mjs, tests/browser.mjs).
//
// Het bestand is bevroren bij het vaststellen van formaat 1 (plan E6, E6d):
// een test controleert de SHA-256. Alleen opnieuw draaien bij een bewuste
// formaatwijziging, en dan voor een nieuw bestand van het nieuwe formaat
// naast dit bestand; dit bestand blijft. Het oudere testbestand uit fase 1
// (testbestand-formaat-1-fase-1.json, zonder patiënten en met logregels
// zonder patient_id) is gemaakt met een eerdere versie van dit script en
// blijft ook.
//
// Alleen verzonnen gegevens; de BSN haalt de 11-proef niet (CLAUDE.md §5).
// Het bestand staat als tekst in JSON, want .dahis-bestanden weigert
// tools/privacy_check.py terecht.
//
// Het script weigert een bestaand uitvoerbestand te overschrijven (#87).
//
// Gebruik:  node tests/maak_testbestand.mjs
import { refuseIfExists, writeNew } from './helpers/bevroren.mjs';
import * as V from '../app/js/vault.js';
import { TEST_ITERATIONS, TEST_PRESCRIBER, TEST_SIGNATURE, TEST_BSN_FAILING } from './helpers/kluis.mjs';

const OUT = new URL('./fixtures/testbestand-formaat-1.json', import.meta.url);
refuseIfExists(OUT);

const PASSWORD = 'testbestand formaat een fase twee';
const NOW = new Date('2026-12-12T12:00:00.000Z');
const ICPC = { icpc_version: 7 };

async function write(store, session, factory) {
  let tx;
  while ((tx = await V.nextPrelude(store, session, { now: NOW }))) V.applyTx(store, tx);
  tx = await factory();
  V.applyTx(store, tx);
  return tx;
}

const store = V.emptyStore();
const created = await V.createInstallation({ password: PASSWORD, now: NOW, iterations: TEST_ITERATIONS });
V.applyTx(store, created.tx);
const { session } = await V.unlock(store, { password: PASSWORD });
await write(store, session, () => V.unlockTx(store, session, { now: NOW }));

const records = [];
async function put(items) {
  const tx = await write(store, session, () => V.putRecordsTx(store, session, { items, now: NOW }));
  return tx.putRecords.map((r, i) => {
    const entry = { id: r.id, kind: items[i].kind, version: r.version, data: items[i].data };
    const old = records.find((x) => x.id === r.id);
    if (old) Object.assign(old, entry); else records.push(entry);
    return r.id;
  });
}

await put([{ kind: 'settings', data: { 'lock.awayMinutes': 5 } }]);
await put([{ kind: 'prescriber', data: Object.assign({}, TEST_PRESCRIBER) }, { kind: 'signature', data: Object.assign({}, TEST_SIGNATURE) }]);

const patientA = { family_name: 'Testpersoon', initials: 'A.B.', name_usage: 'N', sex: 'V', birth_date: '1980-03-12', relation: 'self', bsn: TEST_BSN_FAILING, number: 'DH000001' };
const patientB = { family_name: 'Proefpersoon', family_prefix: 'van', initials: 'C.', name_usage: 'N', sex: 'M', birth_date: '2015-07-01', relation: 'family', number: 'DH000002', multiple_birth: true };
const patientC = { family_name: 'Wegwerp', initials: 'D.', name_usage: 'N', sex: 'O', birth_date: '1990-01-01', relation: 'acquaintance', number: 'DH000003' };
const [idA, counter] = await put([{ kind: 'patient', data: patientA }, { kind: 'patient_counter', data: { last: 1 } }]);
const [idB] = await put([{ kind: 'patient', data: patientB }, { id: counter, kind: 'patient_counter', data: { last: 2 } }]);
const [idC] = await put([{ kind: 'patient', data: patientC }, { id: counter, kind: 'patient_counter', data: { last: 3 } }]);

const [med] = await put([{ kind: 'med_hypersensitivity', data: { patient_id: idA, agent: 'Verzonnen middel X', reaction: 'Verzonnen reactie', severity: '2', source: 'Verzonnen bron', start_date: '2020-05-01', attention: true } }]);
await put([{ kind: 'other_hypersensitivity', data: { patient_id: idA, agent: 'Verzonnen stof Y', start_date: '2019-02-03', end_date: '2021-02-03' } }]);
const [ep] = await put([{ kind: 'episode', data: Object.assign({ patient_id: idA, name: 'Verzonnen episode', icpc_code: 'A01', icpc_title: 'Verzonnen titel A01', start_date: '2022-01-10' }, ICPC) }]);
// Een correctie (detail correction) en een afgesloten gegeven: meerdere versies.
await write(store, session, () => V.putRecordsTx(store, session, {
  items: [{ id: ep, kind: 'episode', data: Object.assign({ patient_id: idA, name: 'Verzonnen episode', icpc_code: 'A01', icpc_title: 'Verzonnen titel A01', start_date: '2022-01-11' }, ICPC), detail: 'correction' }],
  now: NOW,
}));
Object.assign(records.find((r) => r.id === ep), { version: 2, data: Object.assign({ patient_id: idA, name: 'Verzonnen episode', icpc_code: 'A01', icpc_title: 'Verzonnen titel A01', start_date: '2022-01-11' }, ICPC) });
await put([{ id: med, kind: 'med_hypersensitivity', data: { patient_id: idA, agent: 'Verzonnen middel X', reaction: 'Verzonnen reactie', severity: '2', source: 'Verzonnen bron', start_date: '2020-05-01', end_date: '2024-05-01', attention: true } }]);
await put([{ kind: 'episode', data: Object.assign({ patient_id: idB, name: 'Verzonnen episode B', icpc_code: 'R74', icpc_title: 'Verzonnen titel R74', start_date: '2023-03-03', onset_date: '2023-03-01' }, ICPC) }]);

// Inzage en afdruk (regels met patient_id), en een vernietigd dossier.
await write(store, session, () => V.auditTx(store, session, [
  { action: 'view', kind: 'patient', record_id: idA, version: 1, patient_id: idA },
  { action: 'print', kind: 'patient', record_id: idA, version: 1, patient_id: idA },
], { now: NOW }));
const [epC] = await put([{ kind: 'episode', data: Object.assign({ patient_id: idC, name: 'Wordt vernietigd', icpc_code: 'A02', icpc_title: 'Verzonnen titel A02', start_date: '2021-01-01' }, ICPC) }]);
await write(store, session, () => V.destroyRecordsTx(store, session, { ids: [idC, epC], patientId: idC, now: NOW }));
const destroyed = [idC, epC];
for (const id of destroyed) records.splice(records.findIndex((r) => r.id === id), 1);

// Een eerdere back-up, gemaakt en bevestigd (regels export, verify_backup equal en confirmed).
await write(store, session, () => V.exportTx(store, session, { now: NOW }));
await V.buildBackupFile(store, session, { now: NOW, appVersion: 'testbestand' });
await write(store, session, () => V.verifyBackupTx(store, session, { detail: 'equal', now: NOW }));
await write(store, session, () => V.confirmBackupTx(store, session, { now: NOW }));

// De back-up zelf.
await write(store, session, () => V.exportTx(store, session, { now: NOW }));
const text = await V.buildBackupFile(store, session, { now: NOW, appVersion: 'testbestand' });

const fixture = {
  formaat: 1,
  beschrijving: 'Back-up van formaat 1 met verzonnen gegevens van fase 2 (formaat §14): voorschrijver, patiënten, overgevoeligheden, episodes, een correctie, een vernietigd dossier en een bevestigde back-up. Elke versie van de app moet dit bestand kunnen terugzetten. Bevroren bij het vaststellen van formaat 1; niet wijzigen.',
  wachtwoord: PASSWORD,
  herstelsleutel: created.recoveryKey,
  gemaakt: NOW.toISOString(),
  records,
  vernietigd: destroyed,
  logregels: store.audit.length,
  bestand: text,
};
writeNew(OUT, JSON.stringify(fixture, null, 2) + '\n');
console.log('testbestand-formaat-1.json:', text.length, 'bytes,', store.audit.length, 'logregels,', records.length, 'records');
