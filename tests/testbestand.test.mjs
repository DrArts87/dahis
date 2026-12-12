// De testbestanden van formaat 1 (formaat §14): elke versie van de app moet
// ze kunnen terugzetten, met het wachtwoord en met de herstelsleutel.
// - testbestand-formaat-1-fase-1.json: uit fase 1, alleen test_*-records, en
//   logregels zonder patient_id (van vóór app 0.8.2).
// - testbestand-formaat-1.json: fase 2, met voorschrijver, patiënten,
//   dossiergegevens, een correctie, een vernietigd dossier en een bevestigde
//   back-up; gemaakt met tests/maak_testbestand.mjs.
// Beide zijn bevroren bij het vaststellen van formaat 1 (plan E6, E6d), net
// als de testvectoren. Alleen verzonnen inhoud.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as C from '../app/js/crypto.js';
import * as V from '../app/js/vault.js';
import { readPatient } from '../app/js/patient.js';
import { readItem, DOSSIER_KINDS } from '../app/js/dossier.js';
import { readPrescriber, isComplete } from '../app/js/prescriber.js';
import { readSignature, isValidSignature } from '../app/js/signature.js';

const NOW = new Date('2026-12-13T09:00:00.000Z');
const NEW_PASSWORD = 'nieuw wachtwoord na het testbestand';

// Bevroren bij het vaststellen van formaat 1 (2026-12-12). Verandert een hash,
// dan is een bestand opnieuw gemaakt: dat mag niet. Een formaatwijziging
// krijgt een nieuw formaatnummer met een eigen testbestand (formaat §14).
const FROZEN = Object.freeze({
  'fixtures/testbestand-formaat-1-fase-1.json': '0e4fc619812e0398933f98bf59c2ae1c0517c39004e1decbcab90b8a6592547a',
  'fixtures/testbestand-formaat-1.json': 'b3b06e38b14a22316af7d093380d8fa2e9b048a0d50249a2e1931e1134b97143',
  'fixtures/vectoren.json': 'b547782686368d6d38d1d0a17a9bc563685477b13789633aa3f982ae4f3df783',
});

function raw(name) {
  return readFileSync(new URL('./' + name, import.meta.url));
}

const FILES = [
  { name: 'fase 1', fixture: JSON.parse(raw('fixtures/testbestand-formaat-1-fase-1.json').toString('utf8')) },
  { name: 'fase 2', fixture: JSON.parse(raw('fixtures/testbestand-formaat-1.json').toString('utf8')) },
];

async function openRestored(fixture, secret, newPassword) {
  const store = V.emptyStore();
  V.applyTx(store, (await V.restoreTx(C.utf8(fixture.bestand), secret, { newPassword, now: NOW })).tx);
  const { session } = await V.unlock(store, { password: newPassword || fixture.wachtwoord });
  await V.fullCheck(store, session);
  return { store, session };
}

async function assertContents(fixture, store, session) {
  for (const r of fixture.records) {
    const rec = await V.readRecord(store, session, r.id);
    if (r.deleted) assert.equal(rec.content.deleted, true, r.id);
    else assert.deepEqual(rec.content.data, r.data, r.id);
    if (r.version) assert.equal(rec.row.version, r.version);
  }
  for (const id of fixture.vernietigd || []) assert.equal(await V.readRecord(store, session, id), null, 'vernietigd ' + id);
}

test('testbestanden van formaat 1 zijn bevroren, net als de testvectoren', () => {
  for (const [name, hash] of Object.entries(FROZEN)) {
    assert.equal(createHash('sha256').update(raw(name)).digest('hex'), hash, name);
  }
});

// #87: de scripts overschrijven een bevroren bestand niet, maar weigeren
// vooraf met een melding; het bestand blijft byte voor byte gelijk.
for (const [script, name] of [['maak_testbestand.mjs', 'fixtures/testbestand-formaat-1.json'], ['maak_vectoren.mjs', 'fixtures/vectoren.json']]) {
  test(script + ' weigert het bevroren ' + name + ' te overschrijven', () => {
    const res = spawnSync(process.execPath, [fileURLToPath(new URL('./' + script, import.meta.url))], { encoding: 'utf8' });
    assert.equal(res.status, 1, res.stderr);
    assert.match(res.stderr, /Geweigerd: .* bestaat al en is bevroren/);
    assert.equal(createHash('sha256').update(raw(name)).digest('hex'), FROZEN[name]);
  });
}

for (const { name, fixture } of FILES) {
  test('testbestand formaat 1 (' + name + '): samenvatting klopt', async () => {
    assert.equal(fixture.formaat, 1);
    const summary = await V.checkBackupFile(C.utf8(fixture.bestand), { password: fixture.wachtwoord });
    assert.equal(summary.createdAt, fixture.gemaakt);
    assert.equal(summary.audit, fixture.logregels);
  });

  test('testbestand formaat 1 (' + name + '): terugzetten met het wachtwoord', async () => {
    const { store, session } = await openRestored(fixture, { password: fixture.wachtwoord });
    await assertContents(fixture, store, session);
  });

  test('testbestand formaat 1 (' + name + '): terugzetten met de herstelsleutel en een nieuw wachtwoord', async () => {
    const { store, session } = await openRestored(fixture, { recoveryKey: fixture.herstelsleutel }, NEW_PASSWORD);
    await assertContents(fixture, store, session);
    await assert.rejects(V.unlock(store, { password: fixture.wachtwoord }), C.WrongSecretError);
  });

  test('testbestand formaat 1 (' + name + '): geen testwaarde leesbaar in het bestand', () => {
    for (const r of fixture.records) {
      for (const v of Object.values(r.data || {})) {
        if (typeof v === 'string' && v.length >= 8) assert.equal(fixture.bestand.includes(v), false, v);
      }
    }
    assert.equal(fixture.bestand.includes('Verzonnen'), false);
  });
}

test('testbestand formaat 1 (fase 2): gegevens geldig voor de app, en het log zoals bij 0.8.2', async () => {
  const fixture = FILES[1].fixture;
  for (const r of fixture.records) {
    if (r.kind === 'patient') assert.deepEqual(readPatient(r.data), r.data);
    if (DOSSIER_KINDS.includes(r.kind)) assert.deepEqual(readItem(r.kind, r.data), r.data);
    if (r.kind === 'prescriber') assert.equal(isComplete(readPrescriber(r.data)), true);
    if (r.kind === 'signature') assert.equal(isValidSignature(readSignature(r.data)), true);
  }
  const { store, session } = await openRestored(fixture, { password: fixture.wachtwoord });
  const entries = [];
  let before = null;
  do {
    const page = await V.readAuditPage(store, session, before === null ? {} : { before });
    entries.push(...page.entries);
    before = page.next;
  } while (before !== null);
  const [destroyedPatient] = fixture.vernietigd;
  const destroys = entries.filter((e) => e.action === 'destroy');
  assert.equal(destroys.length, fixture.vernietigd.length);
  for (const e of destroys) assert.equal(e.patient_id, destroyedPatient, 'koppeling na vernietigen (R3)');
  assert.ok(entries.some((e) => e.action === 'update' && e.detail === 'correction'));
  assert.ok(entries.some((e) => e.action === 'verify_backup' && e.detail === 'confirmed'));
  assert.ok(entries.some((e) => e.action === 'import'), 'teruggezet');
  // De bevestiging van het oude toestel telt na terugzetten niet (R2).
  assert.equal(await V.lastConfirmedBackup(store, session), null);
});

test('testbestand formaat 1 (fase 1): logregels van vóór 0.8.2 lezen als patient_id null', async () => {
  const { store, session } = await openRestored(FILES[0].fixture, { password: FILES[0].fixture.wachtwoord });
  const page = await V.readAuditPage(store, session, { limit: 1000 });
  assert.ok(page.entries.length > 0);
  for (const e of page.entries) assert.equal(e.patient_id, null);
});
