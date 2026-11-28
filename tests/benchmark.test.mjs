// Tests van app/js/benchmark.js (meting van de controles, taak 6), met
// kleine aantallen. Alleen nepinhoud.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../app/js/crypto.js';
import * as V from '../app/js/vault.js';
import { buildBenchStore, measureChecks, measureBackup, BENCH_KIND } from '../app/js/benchmark.js';

test('nep-opslag doorstaat beide controles en heeft de gevraagde omvang', async () => {
  const { store, session } = await buildBenchStore({ auditRows: 40, recordVersions: 7 });
  assert.equal(store.audit.length, 40);
  assert.equal(store.records.length, 7);
  assert.ok(store.records.every((r) => r.kind === BENCH_KIND));
  await V.fullCheck(store, session);
  await V.quickCheck(store, session);
  const page = await V.readAuditPage(store, session, { limit: 6 });
  assert.deepEqual([...new Set(page.entries.map((e) => e.action))].sort(), ['unlock', 'update', 'view']);
});

test('nep-opslag: een gewijzigde oudere regel valt alleen bij de volledige controle op', async () => {
  const { store, session } = await buildBenchStore({ auditRows: 20, recordVersions: 3 });
  const row = store.audit.find((r) => r.seq === 5);
  row.ct = row.ct.slice();
  row.ct[0] ^= 1;
  await V.quickCheck(store, session);
  await assert.rejects(V.fullCheck(store, session), (e) => e instanceof C.IntegrityError && e.code === 'chain');
});

test('measureChecks geeft drie duren in ms', async () => {
  let t = 0;
  const r = await measureChecks({ auditRows: 10, recordVersions: 2, timer: () => (t += 5) });
  assert.deepEqual(r, { buildMs: 5, fullMs: 5, quickMs: 5 });
});

test('measureBackup maakt en opent een kleine nep-back-up; te groot geeft een fout in plaats van een crash', async () => {
  const r = await measureBackup({ targetBytes: 300 * 1024 });
  assert.equal(r.error, undefined);
  assert.ok(r.bytes > 100 * 1024 && r.bytes < 600 * 1024, String(r.bytes));
  for (const k of ['buildMs', 'writeMs', 'readMs']) assert.equal(typeof r[k], 'number');
  const tooBig = await measureBackup({ targetBytes: 0, timer: () => { throw new RangeError('nep'); } });
  assert.deepEqual(tooBig, { error: 'RangeError' });
});

test('E2: meting patiënten op een nep-opslag', async () => {
  const { measurePatients } = await import('../app/js/benchmark.js');
  const r = await measurePatients({ count: 20 });
  for (const key of ['buildMs', 'readMs', 'createMs']) assert.ok(Number.isInteger(r[key]) && r[key] >= 0, key);
});
