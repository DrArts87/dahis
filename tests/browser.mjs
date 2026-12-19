// Browsertests van app/js/store.js op echte IndexedDB (tests/browser.html),
// en de medicatieschermen met de echte controller.
// Alleen verzonnen gegevens; elke test gebruikt een eigen database.
//
// Met ?alleen=hulp draaien de tests niet en staan alleen de hulpfuncties in
// window.dahisTest klaar (herladen midden in een schrijfactie, twee
// tabbladen); een stuurscript buiten de repository gebruikt die.
import * as C from '../app/js/crypto.js';
import * as V from '../app/js/vault.js';
import {
  IdbBackend, WriteQueue, StoreError, AlreadyOpenError,
  acquireLock, openStorage, storageStatus,
} from '../app/js/store.js';
import * as S from '../app/js/signature.js';
import { MedicineTable, buildDocument, countKeyOf, MEDICATION_KEY } from '../app/js/medicines.js';
import { NaslagStore } from '../app/js/naslag.js';
import { ICPC_KEY, icpcDocument, icpcFromDocument } from '../app/js/icpc.js';
import { testCsv, testCsvRow, TEST_PRODUCTS } from './helpers/geneesmiddelen.mjs';
import { testNaslagText } from './helpers/icpc.mjs';
import { AppController } from '../app/js/controller.js';
import { DOSSIER_KINDS, EPISODE_KIND, HYPERSENSITIVITY_KINDS } from '../app/js/dossier.js';
import { doseText } from '../app/js/medication.js';
import { bindViews, ui } from '../app/js/views/context.js';
import { collectInputs, restoreInputs } from '../app/js/dom.js';
import { medicationScreen } from '../app/js/views/medication.js';
import { generalScreen } from '../app/js/views/more.js';
import { prescriptionSheets, signatureDrawable, signaturesDrawn } from '../app/js/views/rxsheet.js';
import { sinceOrFrom } from '../app/js/views/common.js';
import { dossierScreen, itemFormScreen, itemScreen, overviewScreen, versionsScreen } from '../app/js/views/dossier.js';

const PASSWORD = 'correct paard batterij nietje';
const PASSWORD2 = 'een heel ander wachtwoord 2';
const SECRET_TEXT = 'Testpersoon Jansen';
const T0 = new Date('2026-11-25T12:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;
const RUN = Date.now().toString(36);
let counter = 0;

function dbName(label) {
  counter += 1;
  return 'dahis-test-' + RUN + '-' + counter + '-' + label;
}

function assert(cond, message) {
  if (!cond) throw new Error('Mislukt: ' + message);
}

async function rejects(promise, check, message) {
  try {
    await promise;
  } catch (err) {
    if (!check(err)) throw new Error('Verkeerde fout bij ' + message + ': ' + err.name + ': ' + err.message);
    return err;
  }
  throw new Error('Geen fout bij ' + message);
}

// Canonieke tekst van een opslag, om twee toestanden te vergelijken.
function canon(store) {
  const conv = (v) => {
    if (v instanceof Uint8Array) return 'b64:' + C.b64(v);
    if (Array.isArray(v)) return v.map(conv);
    if (v && typeof v === 'object') {
      const out = {};
      for (const k of Object.keys(v).sort()) out[k] = conv(v[k]);
      return out;
    }
    return v;
  };
  const records = store.records.slice().sort((a, b) => (a.id + ':' + a.version < b.id + ':' + b.version ? -1 : 1));
  const audit = store.audit.slice().sort((a, b) => a.seq - b.seq);
  return JSON.stringify(conv({ meta: store.meta, records, audit }));
}

async function dump(name) {
  const b = await IdbBackend.open(name);
  try {
    return canon(b.store);
  } finally {
    b.close();
  }
}

function clockAt(start) {
  const c = { now: new Date(start) };
  c.fn = () => new Date(c.now);
  c.advance = (ms) => { c.now = new Date(c.now.getTime() + ms); };
  return c;
}

async function install(name, clock = clockAt(T0)) {
  const backend = await IdbBackend.open(name);
  const queue = new WriteQueue(backend, { clock: clock.fn });
  const r = await V.createInstallation({ password: PASSWORD, now: clock.fn() });
  await queue.runPlain(() => r.tx);
  return { backend, queue, clock, recoveryKey: r.recoveryKey, session: r.session };
}

async function unlock(backend, queue, secret = { password: PASSWORD }) {
  const { session } = await V.unlock(backend.store, secret);
  await queue.run(session, (store, s, now) => V.unlockTx(store, s, { now }));
  return session;
}

function putRecord(queue, session, data, id) {
  return queue.run(session, (store, s, now) => V.putRecordTx(store, s, { id, kind: 'test_persoon', data, now }));
}

async function reopen(name, clock) {
  const backend = await IdbBackend.open(name);
  return { backend, queue: new WriteQueue(backend, { clock: clock.fn }) };
}

function contains(haystack, needle) {
  outer: for (let i = 0; i + needle.length <= haystack.length; i++) {
    for (let j = 0; j < needle.length; j++) if (haystack[i + j] !== needle[j]) continue outer;
    return true;
  }
  return false;
}

const abortHook = { afterWrite: (t) => t.abort() };

// --- Tests ---------------------------------------------------------------------

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

test('end-to-end: onboarding, ontgrendelen, schrijven, vergrendelen, back-up, wissen, terugzetten', async () => {
  const name = dbName('e2e');
  let { backend, queue, clock, recoveryKey } = await install(name);
  backend.close();

  ({ backend, queue } = await reopen(name, clock));
  let session = await unlock(backend, queue);
  const id = (await putRecord(queue, session, { naam: SECRET_TEXT })).putRecords[0].id;
  await putRecord(queue, session, { naam: SECRET_TEXT, v: 2 }, id);
  backend.close();                                     // vergrendelen: alles uit het geheugen

  ({ backend, queue } = await reopen(name, clock));
  session = await unlock(backend, queue);
  assert((await V.readRecord(backend.store, session, id)).content.data.v === 2, 'nieuwste versie gelezen');
  await V.fullCheck(backend.store, session);

  const raw = C.utf8(canon(backend.store));
  assert(!contains(raw, C.utf8(SECRET_TEXT)), 'testwaarde niet leesbaar in IndexedDB');

  await queue.run(session, (store, s, now) => V.exportTx(store, s, { now }));
  const file = C.utf8(await V.buildBackupFile(backend.store, session, { now: clock.fn(), appVersion: '0.1.0' }));
  assert(!contains(file, C.utf8(SECRET_TEXT)), 'testwaarde niet leesbaar in de back-up');
  backend.close();
  await IdbBackend.deleteDatabase(name);              // alles wissen
  assert((await dump(name)) === canon(V.emptyStore()), 'opslag leeg na wissen');

  // Terugzetten met het wachtwoord.
  ({ backend, queue } = await reopen(name, clock));
  await queue.runPlain(async (store, now) => (await V.restoreTx(file, { password: PASSWORD }, { now })).tx);
  backend.close();
  ({ backend, queue } = await reopen(name, clock));
  session = await unlock(backend, queue);
  assert((await V.readRecord(backend.store, session, id)).content.data.v === 2, 'record na terugzetten');
  await V.fullCheck(backend.store, session);
  backend.close();

  // Terugzetten met de herstelsleutel op een andere lege opslag, nieuw wachtwoord.
  const other = dbName('herstel');
  ({ backend, queue } = await reopen(other, clock));
  await rejects(V.restoreTx(file, { recoveryKey }, { now: clock.fn() }), (e) => e instanceof C.FormatError, 'herstel zonder nieuw wachtwoord');
  await queue.runPlain(async (store, now) => (await V.restoreTx(file, { recoveryKey }, { newPassword: PASSWORD2, now })).tx);
  backend.close();
  ({ backend, queue } = await reopen(other, clock));
  await rejects(V.unlock(backend.store, { password: PASSWORD }), (e) => e instanceof C.WrongSecretError, 'oud wachtwoord');
  session = await unlock(backend, queue, { password: PASSWORD2 });
  await V.fullCheck(backend.store, session);
  backend.close();
  await IdbBackend.deleteDatabase(name);
  await IdbBackend.deleteDatabase(other);
});

test('Web Lock: een tweede opening krijgt "Dahis is al geopend"', async () => {
  const lockName = 'dahis-test-slot-' + RUN;
  const first = await acquireLock(lockName);
  assert(first, 'eerste slot');
  assert((await acquireLock(lockName)) === null, 'tweede slot geweigerd');
  await rejects(openStorage({ name: dbName('slot'), lockName }), (e) => e instanceof AlreadyOpenError && e.message === 'Dahis is al geopend', 'openStorage');
  await first.release();
  const name = dbName('slot');
  const opened = await openStorage({ name, lockName });
  await opened.close();
  await IdbBackend.deleteDatabase(name);
});

test('append-only: een bestaande auditregel overschrijven breekt de transactie af', async () => {
  const name = dbName('append');
  const { backend, queue } = await install(name);
  const session = await unlock(backend, queue);
  const before = await dump(name);
  const tx = await V.putRecordTx(backend.store, session, { kind: 'test_persoon', data: { v: 1 }, now: T0 });
  tx.putAudit = tx.putAudit.map((a) => Object.assign({}, a, { seq: 1 }));
  await rejects(backend.commit(tx), (e) => e instanceof StoreError, 'add op bestaande seq');
  assert((await dump(name)) === before, 'opslag ongewijzigd');
  assert(canon(backend.store) === before, 'kopie in het geheugen ongewijzigd');
  backend.close();
  await IdbBackend.deleteDatabase(name);
});

test('onderbreking bij onboarding: opslag blijft leeg, nieuwe poging met nieuwe salt', async () => {
  const name = dbName('onboarding');
  const backend = await IdbBackend.open(name);
  const queue = new WriteQueue(backend);
  const first = await V.createInstallation({ password: PASSWORD, now: T0 });
  backend.testHooks = abortHook;
  await rejects(queue.runPlain(() => first.tx), (e) => e instanceof StoreError, 'afgebroken onboarding');
  backend.testHooks = null;
  assert((await dump(name)) === canon(V.emptyStore()), 'opslag leeg');
  const second = await V.createInstallation({ password: PASSWORD, now: T0 });
  await queue.runPlain(() => second.tx);
  const salt = (tx) => C.b64(tx.putMeta.write_keys[0].salt);
  assert(salt(first.tx) !== salt(second.tx), 'nieuwe salt');
  backend.close();
  const again = await reopen(name, clockAt(T0));
  const session = await unlock(again.backend, again.queue);
  await V.fullCheck(again.backend.store, session);
  again.backend.close();
  await IdbBackend.deleteDatabase(name);
});

test('onderbreking bij een schrijfactie: opslag ongewijzigd, volgende poging slaagt', async () => {
  const name = dbName('schrijven');
  let { backend, queue, clock } = await install(name);
  let session = await unlock(backend, queue);
  const before = await dump(name);
  const counter = session.counter;
  backend.testHooks = abortHook;
  await rejects(putRecord(queue, session, { v: 1 }), (e) => e instanceof StoreError, 'afgebroken schrijfactie');
  backend.testHooks = null;
  assert((await dump(name)) === before, 'opslag ongewijzigd');
  assert(canon(backend.store) === before, 'kopie in het geheugen ongewijzigd');
  assert(session.counter > counter, 'tellerplaatsen blijven verbruikt');
  await putRecord(queue, session, { v: 2 });
  backend.close();
  ({ backend, queue } = await reopen(name, clock));
  session = await unlock(backend, queue);
  assert(backend.store.records.length === 1, 'precies één record');
  await V.fullCheck(backend.store, session);
  backend.close();
  await IdbBackend.deleteDatabase(name);
});

test('onderbreking bij terugzetten: opslag blijft leeg, nieuwe poging met nieuwe salt', async () => {
  const src = dbName('bron');
  const { backend, queue, clock } = await install(src);
  const session = await unlock(backend, queue);
  await putRecord(queue, session, { v: 1 });
  await queue.run(session, (store, s, now) => V.exportTx(store, s, { now }));
  const file = C.utf8(await V.buildBackupFile(backend.store, session, { now: clock.fn() }));
  backend.close();

  const name = dbName('terugzetten');
  const target = await reopen(name, clock);
  const first = await V.restoreTx(file, { password: PASSWORD }, { now: clock.fn() });
  target.backend.testHooks = abortHook;
  await rejects(target.queue.runPlain(() => first.tx), (e) => e instanceof StoreError, 'afgebroken terugzetten');
  target.backend.testHooks = null;
  assert((await dump(name)) === canon(V.emptyStore()), 'opslag leeg');
  const second = await V.restoreTx(file, { password: PASSWORD }, { now: clock.fn() });
  await target.queue.runPlain(() => second.tx);
  const newest = (tx) => tx.putMeta.write_keys[tx.putMeta.write_keys.length - 1];
  assert(C.b64(newest(first.tx).salt) !== C.b64(newest(second.tx).salt), 'nieuwe salt');
  target.backend.close();
  const again = await reopen(name, clock);
  const s = await unlock(again.backend, again.queue);
  await V.fullCheck(again.backend.store, s);
  again.backend.close();
  await IdbBackend.deleteDatabase(src);
  await IdbBackend.deleteDatabase(name);
});

test('terugzetten op een niet-lege opslag wordt geweigerd', async () => {
  const name = dbName('nietleeg');
  const { backend, queue, clock } = await install(name);
  const session = await unlock(backend, queue);
  await queue.run(session, (store, s, now) => V.exportTx(store, s, { now }));
  const file = C.utf8(await V.buildBackupFile(backend.store, session, { now: clock.fn() }));
  const before = await dump(name);
  const { tx } = await V.restoreTx(file, { password: PASSWORD }, { now: clock.fn() });
  await rejects(backend.commit(tx), (e) => e instanceof V.ConflictError, 'niet-lege opslag');
  assert((await dump(name)) === before, 'opslag ongewijzigd');
  backend.close();
  await IdbBackend.deleteDatabase(name);
});

test('verschuldigde volledige controle met schade in IndexedDB: opslag ongewijzigd', async () => {
  const name = dbName('schade');
  let { backend, queue, clock } = await install(name);
  let session = await unlock(backend, queue);
  await putRecord(queue, session, { v: 1 });
  await putRecord(queue, session, { v: 2 });
  backend.close();
  // Oudere auditregel beschadigen; h blijft gelijk.
  const db = await new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 1);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  await new Promise((resolve, reject) => {
    const t = db.transaction('audit', 'readwrite');
    const s = t.objectStore('audit');
    const req = s.get(2);
    req.onsuccess = () => {
      const row = req.result;
      row.ct = row.ct.slice();
      row.ct[0] ^= 1;
      s.put(row);
    };
    t.oncomplete = resolve;
    t.onabort = () => reject(t.error);
  });
  db.close();
  const before = await dump(name);
  clock.advance(8 * DAY);
  ({ backend, queue } = await reopen(name, clock));
  ({ session } = await V.unlock(backend.store, { password: PASSWORD }));   // snelle controle slaagt
  await rejects(queue.run(session, (store, s, now) => V.unlockTx(store, s, { now })),
    (e) => e instanceof C.IntegrityError && e.code === 'chain', 'verschuldigde controle');
  await rejects(putRecord(queue, session, { v: 3 }), (e) => e instanceof C.IntegrityError, 'wachtrij gestopt');
  backend.close();
  assert((await dump(name)) === before, 'opslag ongewijzigd');
  await IdbBackend.deleteDatabase(name);
});

test('vervangen controlepunt (zelfde kid) in IndexedDB: verschuldigde controle weigert, opslag ongewijzigd', async () => {
  const name = dbName('controlepunt');
  const { backend, queue, clock } = await install(name);
  const session = await unlock(backend, queue);
  await putRecord(queue, session, { v: 1 });
  const older = backend.store.meta.checkpoint;          // geldig, zelfde kid
  await putRecord(queue, session, { v: 2 });
  assert(older.kid === backend.store.meta.checkpoint.kid, 'zelfde kid');
  // Buiten de sessie om het oudere controlepunt terugzetten.
  const db = await new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 1);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  await new Promise((resolve, reject) => {
    const t = db.transaction('meta', 'readwrite');
    t.objectStore('meta').put(older, 'checkpoint');
    t.oncomplete = resolve;
    t.onabort = () => reject(t.error);
  });
  db.close();
  const before = await dump(name);
  clock.advance(8 * DAY);                               // de wachtrij leest de opslag opnieuw in
  await rejects(putRecord(queue, session, { v: 3 }),
    (e) => e instanceof C.IntegrityError && e.code === 'checkpoint', 'vervangen controlepunt');
  await rejects(putRecord(queue, session, { v: 4 }), (e) => e instanceof C.IntegrityError, 'wachtrij gestopt');
  backend.close();
  assert((await dump(name)) === before, 'opslag ongewijzigd');
  await IdbBackend.deleteDatabase(name);
});

test('vernietigen verwijdert alle versies uit IndexedDB', async () => {
  const name = dbName('vernietigen');
  let { backend, queue, clock } = await install(name);
  let session = await unlock(backend, queue);
  const id = (await putRecord(queue, session, { v: 1 })).putRecords[0].id;
  await putRecord(queue, session, { v: 2 }, id);
  const keep = (await putRecord(queue, session, { v: 3 })).putRecords[0].id;
  await queue.run(session, (store, s, now) => V.destroyRecordTx(store, s, { id, now }));
  backend.close();
  ({ backend, queue } = await reopen(name, clock));
  assert(backend.store.records.every((r) => r.id === keep) && backend.store.records.length === 1, 'alleen het andere record');
  session = await unlock(backend, queue);
  await V.fullCheck(backend.store, session);
  backend.close();
  await IdbBackend.deleteDatabase(name);
});

test('logboek lezen op IndexedDB schrijft niets; onleesbare regel geeft chain', async () => {
  const name = dbName('logboek');
  const { backend, queue } = await install(name);
  const session = await unlock(backend, queue);
  await putRecord(queue, session, { v: 1 });
  const before = await dump(name);
  const page = await V.readAuditPage(backend.store, session);
  assert(page.entries[0].action === 'create' && page.next === null, 'nieuwste eerst, alles op één bladzijde');
  assert(page.entries[page.entries.length - 1].detail === 'install', 'begint bij de installatie');
  assert((await dump(name)) === before, 'opslag ongewijzigd');
  const copy = structuredClone(backend.store);
  copy.audit[0].ct = copy.audit[0].ct.slice();
  copy.audit[0].ct[0] ^= 1;
  await rejects(V.readAuditPage(copy, session), (e) => e instanceof C.IntegrityError && e.code === 'chain', 'onleesbare regel');
  backend.close();
  await IdbBackend.deleteDatabase(name);
});

test('meting van de controles in de browser (klein) raakt IndexedDB niet', async () => {
  const { measureChecks } = await import('../app/js/benchmark.js');
  const before = (await indexedDB.databases()).length;
  const r = await measureChecks({ auditRows: 200, recordVersions: 20 });
  assert(r.fullMs >= 0 && r.quickMs >= 0 && r.buildMs >= 0, 'duren');
  assert((await indexedDB.databases()).length === before, 'geen database aangemaakt');
});

test('geblokkeerd wissen wacht en slaagt zodra de andere verbinding sluit', async () => {
  const name = dbName('wissen');
  const installed = await install(name);
  installed.backend.close();
  // Een verbinding die niet vanzelf sluit bij versionchange (IdbBackend doet
  // dat wel), zoals een ander programma of een oud tabblad.
  const backend = await new Promise((resolve, reject) => {
    const req = indexedDB.open(name);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  let blocked = false;
  let settled = false;
  const deleting = IdbBackend.deleteDatabase(name, { onBlocked: () => { blocked = true; } })
    .then(() => { settled = true; });
  await new Promise((r) => setTimeout(r, 200));
  assert(blocked, 'onBlocked gemeld');
  assert(!settled, 'nog niet klaar en geen fout zolang de verbinding open is');
  backend.close();
  await deleting;
  assert(settled, 'gewist na sluiten');
  const names = (await indexedDB.databases()).map((d) => d.name);
  assert(!names.includes(name), 'database weg');
});

// --- Taak 7 -----------------------------------------------------------------------------

test('back-up gelijk aan de export op IndexedDB: verify_backup en last_backup_at duurzaam', async () => {
  const name = dbName('export');
  let { backend, queue, clock } = await install(name);
  let session = await unlock(backend, queue);
  await putRecord(queue, session, { naam: SECRET_TEXT });
  await queue.run(session, (store, s, now) => V.exportTx(store, s, { now }));
  const file = C.utf8(await V.buildBackupFile(backend.store, session, { now: clock.fn() }));
  await V.verifyExportedBackup(backend.store, session, file);
  clock.advance(1000);
  await queue.run(session, (store, s, now) => V.verifyBackupTx(store, s, { now }));
  backend.close();
  ({ backend, queue } = await reopen(name, clock));
  assert(backend.store.meta.last_backup_at === clock.fn().toISOString(), 'last_backup_at vastgelegd');
  session = await unlock(backend, queue);
  // Na herladen nog steeds gelijk aan de (vastgelegde) export.
  await V.verifyExportedBackup(backend.store, session, file);
  const other = C.utf8(await V.buildBackupFile(backend.store, session, { now: clock.fn() }));
  await rejects(V.verifyExportedBackup(backend.store, session, other), (e) => e instanceof V.BackupMismatchError, 'bestand zonder export');
  await V.fullCheck(backend.store, session);
  backend.close();
  await IdbBackend.deleteDatabase(name);
});

test('werkstand en bevestigde back-up duurzaam in IndexedDB; werkstand zonder nieuw controlepunt', async () => {
  const name = dbName('werkstand');
  let { backend, queue, clock } = await install(name);
  let session = await unlock(backend, queue);
  const content = { saved_at: clock.fn().toISOString(), tab: 'more', sub: 'about', patient_id: null, item_id: null };
  const checkpoint = backend.store.meta.checkpoint;
  const auditLength = backend.store.audit.length;
  await queue.runPlain((store) => V.workStateTx(store, session, { content }));
  assert(backend.store.meta.checkpoint === checkpoint && backend.store.audit.length === auditLength, 'controlepunt en logboek ongewijzigd');
  await queue.run(session, (store, s, now) => V.confirmBackupTx(store, s, { now }));
  backend.close();
  ({ backend, queue } = await reopen(name, clock));
  assert(backend.store.meta.backup_confirmed_at === clock.fn().toISOString(), 'backup_confirmed_at vastgelegd');
  session = await unlock(backend, queue);
  assert(JSON.stringify(await V.readWorkState(backend.store, session)) === JSON.stringify(content), 'werkstand terug');
  await V.fullCheck(backend.store, session);
  backend.close();
  await IdbBackend.deleteDatabase(name);
});

// Beide testbestanden van formaat 1: fase 1 en fase 2 (formaat §14, plan E6d).
for (const fixtureName of ['testbestand-formaat-1-fase-1.json', 'testbestand-formaat-1.json']) {
test('testbestand formaat 1 terugzetten op IndexedDB, met wachtwoord en met herstelsleutel (' + fixtureName + ')', async () => {
  const fixture = await (await fetch('fixtures/' + fixtureName)).json();
  const file = C.utf8(fixture.bestand);
  const clock = clockAt(T0);
  const routes = [
    { secret: { password: fixture.wachtwoord }, password: fixture.wachtwoord },
    { secret: { recoveryKey: fixture.herstelsleutel }, newPassword: PASSWORD2, password: PASSWORD2 },
  ];
  for (const route of routes) {
    const name = dbName('testbestand');
    let { backend, queue } = await reopen(name, clock);
    await queue.runPlain(async (store, now) => (await V.restoreTx(file, route.secret, { newPassword: route.newPassword, now })).tx);
    backend.close();
    ({ backend, queue } = await reopen(name, clock));
    const session = await unlock(backend, queue, { password: route.password });
    await V.fullCheck(backend.store, session);
    for (const r of fixture.records) {
      const rec = await V.readRecord(backend.store, session, r.id);
      assert(r.deleted ? rec.content.deleted === true : JSON.stringify(rec.content.data) === JSON.stringify(r.data), 'record ' + r.id);
    }
    for (const id of fixture.vernietigd || []) assert(await V.readRecord(backend.store, session, id) === null, 'vernietigd ' + id);
    backend.close();
    await IdbBackend.deleteDatabase(name);
  }
});
}

// --- Handtekening (0.5.2): tekenen, afbeelding, tonen op echte canvas -------------------
// Alleen een getekende krabbel uit de test zelf, nooit een echte handtekening.

function testCanvas(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  draw(ctx);
  return c;
}

function scribble(ctx, w, h, color) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(w * 0.1, h * 0.7);
  ctx.bezierCurveTo(w * 0.3, h * 0.1, w * 0.5, h * 0.9, w * 0.9, h * 0.3);
  ctx.stroke();
}

test('handtekening: een tekening wordt een geldig, bijgesneden PNG binnen de grenzen', async () => {
  const drawn = testCanvas(680, 420, (ctx) => scribble(ctx, 680, 420, '#000000'));
  const sig = await S.fromSource(drawn, 680, 420);
  assert(S.isValidSignature(sig), 'geldig');
  assert(sig.width <= S.MAX_WIDTH && sig.height <= S.MAX_HEIGHT, 'binnen de grenzen');
  assert(sig.width < 680, 'bijgesneden of verkleind');
  await rejects(S.fromSource(testCanvas(200, 100, () => {}), 200, 100), (e) => e.code === 'empty', 'leeg tekenvak');
});

test('handtekening: foto op wit papier; wit wordt transparant, te groot of geen afbeelding geweigerd', async () => {
  const photo = testCanvas(1200, 800, (ctx) => {
    ctx.fillStyle = '#f4f4f0';                 // licht papier
    ctx.fillRect(0, 0, 1200, 800);
    scribble(ctx, 1200, 800, '#1a2a6c');       // blauwe pen
  });
  const blob = await new Promise((r) => photo.toBlob(r, 'image/png'));
  const sig = await S.fromFile(new File([blob], 'foto.png', { type: 'image/png' }));
  assert(S.isValidSignature(sig), 'geldig');
  // Hoek is papier: moet transparant zijn.
  const bitmap = await createImageBitmap(new Blob([S.base64ToBytes(sig.png)], { type: 'image/png' }));
  const check = testCanvas(bitmap.width, bitmap.height, (ctx) => ctx.drawImage(bitmap, 0, 0));
  const corner = check.getContext('2d').getImageData(0, 0, 1, 1).data;
  assert(corner[3] === 0, 'papier transparant');
  await rejects(S.fromFile(new File(['tekst'], 'a.txt', { type: 'text/plain' })), (e) => e.code === 'type', 'geen afbeelding');
  await rejects(S.fromFile({ size: S.MAX_FILE_BYTES + 1, type: 'image/png' }), (e) => e.code === 'size', 'te groot');
  await rejects(S.fromFile(new File([new Uint8Array([1, 2, 3])], 'kapot.png', { type: 'image/png' })),
    (e) => e.code === 'image', 'onleesbaar');
});

test('handtekening: tonen op een canvas zonder <img> (CSP blijft img-src self)', async () => {
  const drawn = testCanvas(680, 420, (ctx) => scribble(ctx, 680, 420, '#000000'));
  const sig = await S.fromSource(drawn, 680, 420);
  const view = document.createElement('canvas');
  view.width = 340; view.height = 210;
  assert(await S.drawSignature(view, sig), 'getekend');
  const px = view.getContext('2d').getImageData(0, 0, 340, 210).data;
  let ink = 0;
  for (let i = 3; i < px.length; i += 4) if (px[i] > 0) ink++;
  assert(ink > 50, 'inkt zichtbaar');
  assert(!(await S.drawSignature(view, { type: 'image/png' })), 'ongeldige inhoud niet getekend');
});

test('naslag: één database, een document per soort; bewaren, vervangen en alles wissen', async () => {
  const name = dbName('naslag');
  const store = new NaslagStore({ name });
  assert(await store.load(MEDICATION_KEY) === null, 'leeg bij het begin');
  const doc = buildDocument(testCsv(), { loadedAt: T0.getTime(), sha256: 'ab' });
  await store.save(MEDICATION_KEY, doc);
  await store.save(ICPC_KEY, icpcDocument(testNaslagText(), T0.getTime()));
  const back = await store.load(MEDICATION_KEY);
  assert(back.products.length === TEST_PRODUCTS.length - 1, 'alle producten terug');
  const table = new MedicineTable(back);
  assert(table.search('oxycodon').items[0].opium === true, 'kenmerk bewaard');
  await store.save(MEDICATION_KEY, buildDocument(testCsv({ rows: TEST_PRODUCTS.slice(0, 2) }), { loadedAt: 2, sha256: null }));
  assert((await store.load(MEDICATION_KEY)).products.length === 2, 'vervangen');
  assert(icpcFromDocument(await store.load(ICPC_KEY)).table.version === 99, 'de ICPC blijft staan');
  await store.clear();
  assert(await store.load(MEDICATION_KEY) === null && await store.load(ICPC_KEY) === null, 'alles gewist');
  await store.clear();
});

test('opslagstatus is op te vragen', async () => {
  const s = await storageStatus();
  assert(s.supported === true && typeof s.persisted === 'boolean', 'status');
});

// --- Medicatie op het scherm: echte controller op IndexedDB ------------------------
// De routes van het medicatieoverzicht met de klok vast op 1 maart 2027. De schermen worden
// getekend in een los element; tekst en klassen zijn wat de arts ziet.

const MED_TODAY = '2027-03-01';
const MED_PRESCRIBER = Object.freeze({
  name: 'Dr. T. Testpersoon', profession: 'arts', big: '00000000000', agb: '00000000',
  practice: 'vrij gevestigd', address: 'Teststraat 1', postcode: '9999 ZZ', city: 'Teststad',
  phone: '000 000 0000', email: 'test@example.invalid',
});
const MED_PATIENT = Object.freeze({ family_name: 'Testpersoon', initials: 'C.', birth_date: '1980-03-12', relation: 'self' });
const MED_HYP = Object.freeze({ agent: 'Testmiddel A', reaction: 'Proefreactie', severity: '3', source: 'Proefbron', start_date: '2019-02-03', attention: true });
const MED_B = Object.freeze({ source: 'free', name: 'Proefmiddel B 10 mg, tabletten' });
const MED_C = Object.freeze({ source: 'free', name: 'Proefmiddel C 5 mg, tabletten' });
const MED_O = Object.freeze({ source: 'free', name: 'Proefmiddel O 5 mg, tabletten', opium: true });
const doseTimes = (times) => ({ type: 'frequency', amount: 1, times, per: 'day', unit: 'T' });

function medDevice(label) {
  const dev = { name: dbName(label), naslag: new NaslagStore({ name: dbName(label + '-naslag') }), clock: clockAt(MED_TODAY + 'T12:00:00.000Z') };
  dev.setToday = (day) => { dev.clock.now = new Date(day + 'T12:00:00.000Z'); };
  dev.controller = () => new AppController({
    openStorage: () => openStorage({ name: dev.name, lockName: dev.name, clock: dev.clock.fn }),
    deleteDatabase: (options) => IdbBackend.deleteDatabase(dev.name, options),
    reload: () => {},
    clock: dev.clock.fn,
    naslagStore: dev.naslag,
    kdfIterations: C.MIN_ITERATIONS,
    requestPersist: async () => true,
  });
  return dev;
}

// Onboarding, voorschrijver, patiënt en een open episode, via de controller.
async function medicationSession(label) {
  const dev = medDevice(label);
  await dev.naslag.save(ICPC_KEY, icpcDocument(testNaslagText(), T0.getTime()));
  let app = dev.controller();
  await app.start();
  app.goToStep('password');
  assert(await app.choosePassword(PASSWORD, PASSWORD), 'wachtwoord');
  app.goToStep('check');
  assert(await app.confirmRecoveryGroups(app.state.groups.map((g) => app.state.recoveryKey[g])), 'herstelsleutel');
  await app.lock();
  app = await medicationUnlock(dev);
  const signature = await S.fromSource(testCanvas(680, 420, (ctx) => scribble(ctx, 680, 420, '#000000')), 680, 420);
  assert(await app.savePrescriber(MED_PRESCRIBER, signature), 'voorschrijver');
  assert(await app.createPatient(MED_PATIENT), 'patiënt');
  assert(await app.openPatient(app.state.patients[0].id), 'patiënt open');
  app.showItemForm(EPISODE_KIND, 'new');
  assert(await app.saveItem({ name: 'Proefepisode', icpc_code: 'R96', start_date: '2027-01-01' }), 'episode');
  return { dev, app, episodeId: app.state.openItemId };
}

async function medicationUnlock(dev) {
  const app = dev.controller();
  await app.start();
  await app.icpcLoading;
  assert(await app.unlock({ password: PASSWORD }), 'ontgrendelen');
  bindViews(app, () => {});
  return app;
}

async function medicationCleanup(dev, app) {
  await app.lock();
  await IdbBackend.deleteDatabase(dev.name);
  await dev.naslag.clear();
}

// Het getekende scherm als element en als platte tekst.
function screenOf(view = medicationScreen) {
  const node = view();
  return { node, text: node.textContent.replace(/\s+/g, ' ') };
}

function has(screen, text, message) {
  assert(screen.text.includes(text), message + ': "' + text + '" ontbreekt');
}

function hasNot(screen, text, message) {
  assert(!screen.text.includes(text), message + ': "' + text + '" staat er onterecht');
}

function occurrences(screen, text) {
  return screen.text.split(text).length - 1;
}

function clickButton(screen, label) {
  const b = Array.from(screen.node.querySelectorAll('button')).find((x) => x.textContent.trim() === label);
  assert(b, 'knop ' + label);
  b.click();
}

function treatmentIdOf(app, name) {
  const group = app.medicationGroups().find((g) => g.chain.concat(g.cancelled).some((e) => e.data.product.name === name));
  assert(group, 'behandeling ' + name);
  return group.treatmentId;
}

async function startMed(app, inputs) {
  assert(app.showMedForm('new'), 'formulier nieuw');
  return app.saveAgreement(Object.assign({ product: MED_B, dose: doseTimes(1) }, inputs));
}

// `step`: eerst die stap kiezen in het Verloop ('last' is de laatste).
async function changeMed(app, treatmentId, mode, inputs, step = null) {
  app.showTreatment(treatmentId);
  if (step) app.chooseStep(step === 'last' ? app.treatmentGroup(treatmentId).chain.at(-1).id : step);
  assert(app.showMedForm(mode), 'formulier ' + mode);
  return app.saveAgreement(inputs);
}

test('medicatie op het scherm: overgevoeligheid, actueel, geplande wijziging en eerste afspraak later', async () => {
  const { dev, app, episodeId } = await medicationSession('med-overzicht');
  try {
    app.showItemForm(HYPERSENSITIVITY_KINDS[0], 'new');
    assert(await app.saveItem(MED_HYP), 'overgevoeligheid');
    app.showMedication();
    let s = screenOf();
    has(s, 'Er is 1 overgevoeligheid bekend', 'kader bovenaan');
    hasNot(s, 'Testmiddel A', 'dicht kader');

    assert(await startMed(app, { episode_id: episodeId, start_date: MED_TODAY }), 'starten');
    const b = treatmentIdOf(app, MED_B.name);
    s = screenOf();
    has(s, MED_B.name, 'onder Actueel');
    assert(s.node.querySelector('li.highlight'), 'gemarkeerd na opslaan');
    ui.medHypOpen = true;
    has(screenOf(), 'Testmiddel A', 'kader uitgeklapt');
    ui.medHypOpen = false;

    const once = doseText(doseTimes(1));
    const twice = doseText(doseTimes(2));
    assert(await changeMed(app, b, 'change', { dose: doseTimes(2), start_date: '2027-03-15', reason_code: '5', confirm_start: '2027-03-15' }), 'wijzigen');
    assert(await startMed(app, { product: MED_C, episode_id: episodeId, start_date: '2027-03-15', confirm_start: '2027-03-15' }), 'eerste afspraak later');
    app.showMedication();
    s = screenOf();
    has(s, once + ' · sinds 01-03-2027', 'op 1 maart de oude dosering');
    has(s, 'Gepland vanaf 15-03-2027: ' + twice, 'op 1 maart de geplande wijziging');
    has(s, MED_C.name + 'Gepland vanaf 15-03-2027' + once, 'eerste afspraak later onder Actueel');
    assert(s.node.querySelectorAll('li.planned').length === 1, 'één geplande behandeling');

    for (const day of ['2027-03-15', '2027-03-20']) {
      dev.setToday(day);
      s = screenOf();
      has(s, twice + ' · sinds 15-03-2027', day + ': nieuwe dosering');
      hasNot(s, 'Gepland vanaf', day + ': niets meer gepland');
      assert(occurrences(s, MED_C.name) === 1, day + ': de latere eerste afspraak één keer');
      assert(!s.node.querySelector('li.planned'), day + ': een gewone regel');
    }
    app.showTreatment(b);
    s = screenOf();
    has(s, 'Verloop', 'verloop');
    has(s, twice + 'vanaf 15-03-2027 · actueel', 'verloop: de wijziging');
    has(s, once + '01-03-2027 – 14-03-2027', 'verloop: de eerste afspraak');

    // Na vergrendelen en opnieuw ontgrendelen staat alles er nog, uit IndexedDB.
    await app.lock();
    const again = await medicationUnlock(dev);
    assert(await again.openPatient(again.state.patients[0].id), 'patiënt open na herladen');
    again.showMedication();
    s = screenOf();
    has(s, twice + ' · sinds 15-03-2027', 'na herladen');
    has(s, MED_C.name, 'na herladen');
    await medicationCleanup(dev, again);
  } catch (err) {
    await IdbBackend.deleteDatabase(dev.name).catch(() => undefined);
    throw err;
  }
});

test('medicatie op het scherm: ingangsdatum vooruit, nieuwe episode, stoppen en wijzigen vóór een geplande wijziging, corrigeren', async () => {
  const { dev, app, episodeId } = await medicationSession('med-routes');
  try {
    assert(app.showMedForm('new'), 'formulier nieuw');
    app.setWorkField('med-start_date', '2027-03-15');
    has(screenOf(), 'De ingangsdatum ligt in de toekomst: 15-03-2027, over 14 dagen.', 'waarschuwing 14 dagen');
    app.setWorkField('med-start_date', '2028-09-15');
    has(screenOf(), 'De ingangsdatum ligt in de toekomst: 15-09-2028, over 564 dagen.', 'waarschuwing 564 dagen');

    // Een nieuwe episode via ICPC bij een latere start: episode vanaf vandaag.
    assert(!(await startMed(app, { icpc_code: 'R96', start_date: '2027-03-15' })), 'eerst bevestigen');
    assert(await startMed(app, { icpc_code: 'R96', start_date: '2027-03-15', confirm_start: '2027-03-15' }), 'na bevestigen');
    const b = treatmentIdOf(app, MED_B.name);
    const first = app.treatmentGroup(b).chain[0];
    const episode = app.state.dossier.find((it) => it.id === first.data.episode_id);
    assert(episode.id !== episodeId && episode.data.start_date === MED_TODAY, 'nieuwe episode vanaf 01-03-2027');
    assert(first.data.start_date === '2027-03-15', 'afspraak vanaf 15-03-2027');

    // Stoppen vóór een geplande wijziging: het formulier noemt wat vervalt.
    const c = await (async () => {
      assert(await startMed(app, { product: MED_C, episode_id: episodeId, start_date: MED_TODAY }), 'tweede middel');
      return treatmentIdOf(app, MED_C.name);
    })();
    assert(await changeMed(app, c, 'change', { dose: doseTimes(3), start_date: '2027-03-15', reason_code: '5', confirm_start: '2027-03-15' }), 'wijziging gepland');
    const plannedC = app.treatmentGroup(c).chain[1].id;
    app.showTreatment(c);
    assert(app.showMedForm('stop'), 'formulier stoppen');
    app.setWorkField('med-start_date', '2027-03-05');
    let s = screenOf();
    has(s, 'Gepland vanaf 15-03-2027: ' + doseText(doseTimes(3)), 'het formulier noemt de wijziging die vervalt');
    has(s, 'De stopdatum ligt in de toekomst: 05-03-2027, over 4 dagen.', 'waarschuwing noemt de stopdatum');
    has(s, 'Ja, deze stopdatum klopt', 'bevestiging noemt de stopdatum');
    hasNot(s, 'ingangsdatum', 'het stopformulier noemt geen ingangsdatum');
    assert(!(await app.saveAgreement({ start_date: '2027-02-20', reason_code: '1' })), 'stopdatum vóór de ingang');
    has(screenOf(), 'De stopdatum ligt vóór de ingangsdatum van de afspraak.', 'de fout noemt de stopdatum');
    assert(await app.saveAgreement({ start_date: '2027-03-05', reason_code: '1', confirm_start: '2027-03-05', confirm_cancel: [plannedC] }), 'stoppen');
    s = screenOf();
    has(s, 'Overgevoeligheid vastleggen', 'aanbod na stoppen om overgevoeligheid');
    clickButton(s, 'Overgevoeligheid vastleggen');
    assert(app.state.work.sub === 'item-form' && app.state.itemForm.prefill.agent === MED_C.name, 'voorgevuld formulier');
    for (const day of ['2027-03-05', '2027-03-15']) {
      dev.setToday(day);
      app.showTreatment(c);
      s = screenOf();
      assert(s.node.querySelectorAll('li.cancelled').length === 0, day + ': de geannuleerde wijziging zonder recept staat niet in het Verloop');
      hasNot(s, '15-03-2027', day + ': de wijziging is weg');
      has(s, 'gestopt', day + ': gestopt');
      app.showMedication();
      ui.medClosedOpen = true;
      s = screenOf();
      has(s, 'gestopt 05-03-2027', day + ': onder Gestopt of afgelopen');
      ui.medClosedOpen = false;
    }
    dev.setToday(MED_TODAY);

    // Wijzigen vóór een geplande wijziging.
    app.showMedication();
    assert(await changeMed(app, b, 'change', { dose: doseTimes(2), start_date: '2027-04-01', reason_code: '5', place: 'insert', confirm_start: '2027-04-01' }), 'wijziging gepland');
    const plannedB = app.treatmentGroup(b).chain[app.treatmentGroup(b).chain.length - 1].id;
    assert(await changeMed(app, b, 'change', { dose: doseTimes(3), start_date: '2027-03-20', reason_code: '5', place: 'insert', confirm_start: '2027-03-20', later: 'annul', confirm_cancel: [plannedB] }), 'wijzigen ervoor');
    dev.setToday('2027-03-20');
    app.showTreatment(b);
    s = screenOf();
    has(s, doseText(doseTimes(3)) + 'vanaf 20-03-2027 · actueel', 'op 20 maart de nieuwe dosering');
    hasNot(s, '01-04-2027', 'de geannuleerde wijziging van 1 april is weg');

    // Corrigeren: een nieuwe versie bij Eerdere versies, niet in Verloop.
    const rows = s.node.querySelectorAll('ul.history li').length;
    const shown = app.shownAgreement();
    app.showMedForm('correct');
    assert(await app.saveAgreement({ dose: Object.assign(doseTimes(3), { amount: 2 }) }), 'corrigeren');
    s = screenOf();
    assert(s.node.querySelectorAll('ul.history li').length === rows, 'geen extra regel in Verloop');
    has(s, doseText(Object.assign(doseTimes(3), { amount: 2 })), 'de gecorrigeerde dosering');
    assert(await app.openLoaded('versions', 'agreement'), 'eerdere versies');
    assert(app.state.versions.id === shown.id, 'versies van de getoonde afspraak');
    s = screenOf(versionsScreen);
    has(s, 'gecorrigeerd', 'versie gecorrigeerd');
    await medicationCleanup(dev, app);
  } catch (err) {
    await IdbBackend.deleteDatabase(dev.name).catch(() => undefined);
    throw err;
  }
});

test('medicatie op het scherm: knoppen voor frequentie en hoeveelheid, n voor een ander getal, de weergave pas bij een volledige dosering', async () => {
  const { dev, app } = await medicationSession('med-voorvertoning');
  const box = document.createElement('div');
  box.hidden = true;
  document.body.append(box);
  const redraw = async () => { box.replaceChildren(screenOf().node); await Promise.resolve(); };
  const group = (label) => Array.from(box.querySelectorAll('.segmented')).find((g) => g.getAttribute('aria-label') === label);
  const choose = async (label, text) => {
    Array.from(group(label).querySelectorAll('button')).find((b) => b.textContent === text).click();
    await redraw();
  };
  const pressedIn = (label) => Array.from(group(label).querySelectorAll('button')).filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent).join();
  const type = (id, value) => {
    const input = box.querySelector('#' + id);
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };
  try {
    assert(app.showMedForm('new'), 'formulier nieuw');
    ui.medOther = {};
    ui.medPerOther = false;
    await redraw();
    const preview = () => box.querySelector('#med-preview').textContent;
    assert(preview() === '', 'leeg formulier: ' + preview());
    for (const label of ['Frequentie', 'Hoeveelheid', 'Weergave']) assert(box.textContent.includes(label), 'kop ' + label);
    assert(!box.textContent.includes('Op het overzicht'), 'geen voorvoegsel bij de weergave');
    assert(Array.from(group('Aantal keer').querySelectorAll('button')).map((b) => b.textContent).join() === '1,2,3,4,n', 'aantal keer 1–4 en n');
    assert(Array.from(group('Per keer').querySelectorAll('button')).map((b) => b.textContent).join() === '1,2,3,4,n', 'per keer 1–4 en n');
    assert(pressedIn('Periode') === 'daags', 'standaard daags');
    await choose('Aantal keer', '3');
    assert(preview() === '', 'alleen aantal keer: ' + preview());
    await choose('Per keer', '2');
    assert(preview() === '', 'zonder eenheid geen weergave: ' + preview());
    app.setWorkField('med-unit', 'T');
    await redraw();
    assert(preview() === '3 maal daags 2 tabletten', 'volledig: ' + preview());
    await choose('Per keer', 'n');
    const other = box.querySelector('#med-amount');
    assert(other && other.type !== 'hidden' && other.getAttribute('inputmode') === 'decimal', 'n geeft een invoerveld voor een ander getal');
    assert(pressedIn('Per keer') === 'n', 'n ingedrukt');
    type('med-amount', '1,5');
    assert(preview() === '3 maal daags 1,5 tabletten', 'n met 1,5: ' + preview());
    await choose('Periode', 'per week');
    assert(preview() === '3 maal per week 1,5 tabletten', 'per week: ' + preview());
    await choose('Periode', 'anders');
    const per = box.querySelector('#med-per');
    assert(per && per.tagName === 'SELECT' && per.value === '', 'anders geeft een keuzelijst, nog zonder keuze');
    assert(preview() === '', 'zonder periode geen weergave: ' + preview());
    const options = Array.from(per.options).map((o) => o.value);
    assert(options.join() === ',other_day,two_weeks,month,three_months,year,dayparts', 'anders: de andere perioden en dagdelen ' + options);
    assert(!Array.from(per.options).some((o) => o.textContent.includes('[')), 'elke periode heeft een tekst');
    app.setWorkField('med-per', 'month');
    await redraw();
    assert(preview() === '3 maal per maand 1,5 tabletten', 'per maand: ' + preview());
    assert(pressedIn('Periode') === 'anders', 'anders blijft ingedrukt');
    app.setWorkField('med-per', 'day');
    ui.medPerOther = false;
    ui.medOther = {};
    app.setWorkField('med-amount', '2');
    await redraw();
    assert(!box.textContent.includes('null'), 'nergens null');
    assert(!box.querySelector('#med-show_max'), 'ten hoogste alleen bij zo nodig');
    const row = box.querySelector('.as-needed');
    assert(row && row.querySelector('#med-as_needed') && row.querySelector('#med-instructions'), 'zo nodig en opmerking op één regel');
    app.setWorkField('med-as_needed', 'true');
    await redraw();
    assert(!box.querySelector('#med-max'), 'geen vak voor een maximum');
    assert(preview() === 'zo nodig 3 maal daags 2 tabletten', 'zo nodig: ' + preview());
    type('med-instructions', 'bij pijn');
    assert(preview() === 'zo nodig 3 maal daags 2 tabletten, bij pijn', 'opmerking erachter: ' + preview());
    type('med-instructions', '');
    const showMax = box.querySelector('#med-show_max');
    assert(showMax && !showMax.checked, 'vinkje ten hoogste, standaard uit');
    app.setWorkField('med-show_max', 'true');
    await redraw();
    assert(preview() === 'zo nodig 3 maal daags 2 tabletten, ten hoogste 6 tabletten per dag', 'met ten hoogste: ' + preview());
  } finally {
    ui.medOther = {};
    ui.medPerOther = false;
    box.remove();
    await medicationCleanup(dev, app);
  }
});

// Verzonnen producten voor de volgorde in Generiek: twee producten van
// Proefstof 500 mg tablet (één groep) en één van 250 mg.
const STAR_ROWS = Object.freeze([
  ['910001', 'RVG ', 'Proefstof Alfa 500 mg, tabletten', 'Tablet', 'Oraal gebruik', 'N99ZZ01 - Proefstof', 'PROEFSTOF', '', 'Uitsluitend recept', 'N', '2020/04/20'],
  ['910002', 'RVG ', 'Proefstof Beta 500 mg, tabletten', 'Tablet', 'Oraal gebruik', 'N99ZZ01 - Proefstof', 'PROEFSTOF', '', 'Uitsluitend recept', 'N', '2020/04/20'],
  ['910003', 'RVG ', 'Proefstof Alfa 250 mg, tabletten', 'Tablet', 'Oraal gebruik', 'N99ZZ01 - Proefstof', 'PROEFSTOF', '', 'Uitsluitend recept', 'N', '2020/04/20'],
]);

function medicineLines(s) {
  return Array.from(s.node.querySelectorAll('.list.medicines li')).map((li) => ({
    star: Boolean(li.querySelector('.star [role="img"]')),
    name: li.querySelector('.med-pick .name').textContent,
    li,
  }));
}

test('medicatie op het scherm: Generiek of Product, één regel, uitklappen, kiezen met een tik en Wijzigen', async () => {
  const { dev, app, episodeId } = await medicationSession('med-generiek');
  try {
    assert(await app.importMedicines(testCsv({ extra: STAR_ROWS.map(testCsvRow) })), 'naslag geneesmiddelen');
    assert(app.showMedForm('new'), 'formulier nieuw');
    ui.medicineQuery = 'proefpen';
    ui.medicineMode = 'generic';
    let s = screenOf();
    const pressed = (label) => Array.from(s.node.querySelectorAll('.segmented button')).find((b) => b.textContent === label).getAttribute('aria-pressed');
    assert(pressed('Generiek') === 'true' && pressed('Product') === 'false', 'standaard Generiek');
    let lines = medicineLines(s);
    assert(lines.map((l) => l.name).join(';') === 'Follitropine 75 IE/0,125 ml oplossing voor injectie;Follitropine 150 IE/0,25 ml oplossing voor injectie',
      'één regel per generiek middel: ' + lines.map((l) => l.name));
    hasNot(s, 'Subcutaan gebruik', 'de details staan niet op de regel');
    const more = lines[0].li.querySelector('.med-more');
    assert(more.getAttribute('aria-expanded') === 'false', 'dicht');
    more.click();
    s = screenOf();
    lines = medicineLines(s);
    assert(lines[0].li.querySelector('.med-more').getAttribute('aria-expanded') === 'true', 'open');
    has(s, 'Achtergrondinformatie', 'uitklapper');
    has(s, 'Oplossing voor injectie · Subcutaan gebruik', 'vorm en weg in de achtergrondinformatie');
    assert(!lines[0].li.querySelector('details').open, 'achtergrondinformatie dicht tot je hem opent');
    clickButton(s, 'Product');
    assert(ui.medicineMode === 'product', 'keuze Product');
    s = screenOf();
    has(s, 'Proefpen 75 IE/0,125 ml oplossing voor injectie', 'Product: de producten');
    assert(!s.node.querySelector('.list.medicines .star'), 'in Product geen ster en geen plek ervoor');
    ui.medicineQuery = 'proefstof';
    s = screenOf();
    const same = medicineLines(s).filter((l) => l.name.endsWith('500 mg, tabletten'));
    assert(same.length === 2, 'twee producten uit één groep: ' + medicineLines(s).map((l) => l.name));
    same[0].li.querySelector('.med-more').click();
    s = screenOf();
    const expanded = Array.from(s.node.querySelectorAll('.list.medicines .med-more')).filter((b) => b.getAttribute('aria-expanded') === 'true');
    assert(expanded.length === 1, 'alleen de aangetikte regel klapt uit: ' + expanded.length);
    ui.medicineOpen = null;
    ui.medicineQuery = 'proefpen';
    clickButton(s, 'Generiek');
    s = screenOf();
    medicineLines(s)[0].li.querySelector('.med-pick').click();
    s = screenOf();
    assert(!s.node.querySelector('#medicine-search'), 'na het kiezen geen zoekvak');
    assert(s.node.querySelector('#med-unit').value === '', 'bij een injectie geen voorgevulde eenheid');
    has(s, 'Follitropine 75 IE/0,125 ml oplossing voor injectie', 'het gekozen middel');
    hasNot(s, 'Gekozen', 'geen label boven het gekozen middel');
    has(s, 'Achtergrondinformatie', 'uitklapper bij het gekozen middel');
    clickButton(s, 'Wijzigen');
    s = screenOf();
    assert(s.node.querySelector('#medicine-search'), 'Wijzigen brengt het zoekvak terug');
    const product = ui.medProduct;
    assert(product.source === 'generic' && !product.registration && product.generic_key, 'momentopname zonder fabrikant: ' + JSON.stringify(product));
    assert(await app.saveAgreement({ product, dose: doseTimes(1), episode_id: episodeId, start_date: MED_TODAY }), 'opslaan');
    const saved = app.treatmentGroup(treatmentIdOf(app, product.name)).chain[0].data.product;
    assert(saved.source === 'generic' && saved.name === 'Follitropine 75 IE/0,125 ml oplossing voor injectie', 'bewaard als generiek middel');
  } finally {
    ui.medicineQuery = '';
    ui.medicineMode = 'generic';
    ui.medProduct = null;
    ui.medChange = false;
    await medicationCleanup(dev, app);
  }
});

test('medicatie op het scherm: de ster en de volgorde in Generiek volgen wat je opsloeg', async () => {
  const { dev, app, episodeId } = await medicationSession('med-ster');
  try {
    assert(await app.importMedicines(testCsv({ extra: STAR_ROWS.map(testCsvRow) })), 'naslag geneesmiddelen');
    ui.medicineMode = 'generic';
    const pickAndSave = async (name) => {
      assert(app.showMedForm('new'), 'formulier nieuw');
      ui.medProduct = null;
      ui.medicineQuery = 'proefstof';
      const line = medicineLines(screenOf()).find((l) => l.name === name);
      assert(line, 'regel ' + name);
      line.li.querySelector('.med-pick').click();
      assert(await app.saveAgreement({ product: ui.medProduct, dose: doseTimes(1), episode_id: episodeId, start_date: MED_TODAY }), 'opslaan ' + name);
    };
    assert(app.showMedForm('new'), 'formulier nieuw');
    ui.medicineQuery = 'proefstof';
    let lines = medicineLines(screenOf());
    assert(lines.map((l) => l.name).join(';') === 'Proefstof 250 mg tablet;Proefstof 500 mg tablet', 'zonder telling: de gewone volgorde ' + lines.map((l) => l.name));
    assert(lines.every((l) => !l.star), 'nog geen ster');
    assert(app.showMedForm('new'), 'opnieuw');
    ui.medicineQuery = 'proefstof';
    lines = medicineLines(screenOf());
    lines[0].li.querySelector('.med-pick').click();
    assert(screenOf().node.querySelector('#med-unit').value === 'T', 'bij een tablet de eenheid tablet voorgevuld');
    let s = screenOf();
    clickButton(s, 'Wijzigen');
    s = screenOf();
    clickButton(s, 'Niet in de naslag? Typ het middel als vrije tekst.');
    s = screenOf();
    assert(!ui.medProduct, 'vrije tekst vervangt het gekozen middel');
    assert(!s.node.textContent.includes('Proefstof 250 mg tablet'), 'de oude naam staat er niet meer');
    assert(s.node.querySelector('#med-unit').value === '', 'de voorgevulde eenheid gaat mee weg');
    assert(app.showMedForm('new'), 'opnieuw');
    ui.medFree = false;
    ui.medicineQuery = 'proefstof';
    medicineLines(screenOf()).find((l) => l.name === 'Proefstof 250 mg tablet').li.querySelector('.med-pick').click();
    app.setWorkField('med-unit', 'SK');
    ui.medUnitTouched = true;
    s = screenOf();
    clickButton(s, 'Wijzigen');
    clickButton(screenOf(), 'Niet in de naslag? Typ het middel als vrije tekst.');
    assert(screenOf().node.querySelector('#med-unit').value === 'SK', 'een zelf gekozen eenheid blijft');
    ui.medFree = false;
    ui.medUnitTouched = false;
    assert(app.prescribedCount(countKeyOf(ui.medProduct)) === 0, 'kiezen in de lijst telt niet');
    await pickAndSave('Proefstof 500 mg tablet');
    await pickAndSave('Proefstof 500 mg tablet');
    await pickAndSave('Proefstof 250 mg tablet');
    assert(app.showMedForm('new'), 'formulier nieuw');
    ui.medProduct = null;
    ui.medicineQuery = 'proefstof';
    ui.medicineMode = 'product';
    lines = medicineLines(screenOf());
    assert(lines.every((l) => !l.star), 'in Product geen ster');
    assert(lines[0].name === 'Proefstof Alfa 250 mg, tabletten', 'in Product de gewone volgorde: ' + lines.map((l) => l.name));
    ui.medicineMode = 'generic';
    lines = medicineLines(screenOf());
    assert(lines.map((l) => l.name + (l.star ? '☆' : '')).join(';') === 'Proefstof 500 mg tablet☆;Proefstof 250 mg tablet☆',
      'de vaakst voorgeschreven eerst, beide met ster: ' + lines.map((l) => l.name + (l.star ? '☆' : '')));
  } finally {
    ui.medicineQuery = '';
    ui.medicineMode = 'generic';
    ui.medProduct = null;
    ui.medChange = false;
    await medicationCleanup(dev, app);
  }
});

test('instellingen: Tellingen wissen met bevestiging; Terug laat alles staan, Wissen haalt de sterren weg', async () => {
  const { dev, app, episodeId } = await medicationSession('med-tellingen');
  const box = document.createElement('div');
  box.hidden = true;
  document.body.append(box);
  const redraw = () => box.replaceChildren(generalScreen());
  const click = (text) => Array.from(box.querySelectorAll('button')).find((b) => b.textContent.trim() === text).click();
  try {
    assert(await app.importMedicines(testCsv({ extra: STAR_ROWS.map(testCsvRow) })), 'naslag geneesmiddelen');
    redraw();
    assert(box.textContent.includes('Nog niets geteld'), 'zonder tellingen geen knop');
    assert(!Array.from(box.querySelectorAll('button')).some((b) => b.textContent.trim() === 'Tellingen wissen'), 'geen knop zonder tellingen');
    assert(app.showMedForm('new'), 'formulier nieuw');
    ui.medProduct = null;
    ui.medicineQuery = 'proefstof';
    medicineLines(screenOf()).find((l) => l.name === 'Proefstof 500 mg tablet').li.querySelector('.med-pick').click();
    assert(await app.saveAgreement({ product: ui.medProduct, dose: doseTimes(1), episode_id: episodeId, start_date: MED_TODAY }), 'opslaan');
    redraw();
    assert(box.textContent.includes('Vaak voorgeschreven') && box.textContent.includes('Geteld: 1 middel.'), 'kaart met de telling');
    click('Tellingen wissen');
    redraw();
    assert(box.textContent.includes('Alle tellingen wissen?'), 'bevestigen');
    assert(box.textContent.includes('Je voorkeuren verdwijnen tot je opnieuw voorschrijft. Je afspraken en recepten blijven zoals ze zijn.'), 'uitleg bij bevestigen');
    click('Terug');
    redraw();
    assert(Object.keys(app.state.prescribeCounts).length === 1, 'Terug wist niets');
    click('Tellingen wissen');
    redraw();
    click('Wissen');
    for (let i = 0; i < 50 && Object.keys(app.state.prescribeCounts).length; i += 1) await new Promise((r) => setTimeout(r, 20));
    redraw();
    assert(!Object.keys(app.state.prescribeCounts).length, 'tellingen gewist');
    assert(box.textContent.includes('Nog niets geteld'), 'kaart weer leeg');
    assert(app.showMedForm('new'), 'formulier nieuw');
    ui.medProduct = null;
    ui.medicineQuery = 'proefstof';
    assert(medicineLines(screenOf()).every((l) => !l.star), 'geen sterren meer');
  } finally {
    ui.countsConfirm = false;
    ui.medicineQuery = '';
    ui.medProduct = null;
    box.remove();
    await medicationCleanup(dev, app);
  }
});

test('sinds of vanaf: sinds tot en met vandaag, vanaf voor een latere datum', () => {
  assert(sinceOrFrom('2027-02-28', '2027-03-01') === 'sinds 28-02-2027', 'gisteren');
  assert(sinceOrFrom('2027-03-01', '2027-03-01') === 'sinds 01-03-2027', 'vandaag');
  assert(sinceOrFrom('2027-03-02', '2027-03-01') === 'vanaf 02-03-2027', 'morgen');
});

test('medicatie op het scherm: een behandeling die later begint, staat in het stopformulier als vanaf', async () => {
  const { dev, app, episodeId } = await medicationSession('med-vanaf');
  try {
    assert(await startMed(app, { episode_id: episodeId, start_date: '2027-03-15', confirm_start: '2027-03-15' }), 'later starten');
    app.showTreatment(treatmentIdOf(app, MED_B.name));
    assert(app.showMedForm('stop'), 'formulier stoppen');
    let s = screenOf();
    has(s, doseText(doseTimes(1)) + ' · vanaf 15-03-2027', 'nog niet begonnen');
    hasNot(s, 'sinds', 'geen sinds bij een latere datum');
    dev.setToday('2027-03-15');
    s = screenOf();
    has(s, doseText(doseTimes(1)) + ' · sinds 15-03-2027', 'op de ingangsdatum');
    dev.setToday(MED_TODAY);
    await medicationCleanup(dev, app);
  } catch (err) {
    await IdbBackend.deleteDatabase(dev.name).catch(() => undefined);
    throw err;
  }
});

test('medicatie op het scherm: bij een geplande stop heet de knop Stopdatum wijzigen en is het formulier voorgevuld', async () => {
  const { dev, app, episodeId } = await medicationSession('med-stopdatum');
  try {
    assert(await startMed(app, { episode_id: episodeId, start_date: MED_TODAY }), 'starten');
    const b = treatmentIdOf(app, MED_B.name);
    assert(await changeMed(app, b, 'stop', { start_date: '2027-03-10', reason_code: '8', confirm_start: '2027-03-10' }), 'stop gepland');
    app.showTreatment(b);
    let s = screenOf();
    clickButton(s, 'Stopdatum wijzigen');
    assert(!Array.from(s.node.querySelectorAll('button')).some((x) => x.textContent.trim() === 'Stoppen'), 'geen tweede Stoppen');
    assert(app.state.medForm.mode === 'stop', 'het stopformulier');
    s = screenOf();
    has(s, 'Stopdatum wijzigen', 'titel');
    assert(s.node.querySelector('#med-start_date').value === '2027-03-10', 'stopdatum voorgevuld');
    assert(s.node.querySelector('#med-reason_code').value === '8', 'reden voorgevuld');
    hasNot(s, 'ligt in de toekomst', 'ongewijzigd: geen waarschuwing');
    assert(!s.node.querySelector('#med-confirm_cancel'), 'ongewijzigd: niets vervalt');
    app.setWorkField('med-start_date', '2027-03-20');
    s = screenOf();
    has(s, 'De stopdatum ligt in de toekomst: 20-03-2027, over 19 dagen.', 'andere datum: waarschuwing');
    assert(s.node.querySelector('#med-confirm_cancel'), 'andere datum: de geplande stop vervalt');
    has(s, 'Gestopt per 10-03-2027', 'de geplande stop staat bij wat vervalt');
    app.setWorkField('med-start_date', '2027-03-10');
    app.setWorkField('med-reason_code', '5');
    s = screenOf();
    assert(s.node.querySelector('#med-confirm_cancel'), 'andere reden: de geplande stop vervalt');
    app.setWorkField('med-reason_code', '8');
    s = screenOf();
    assert(!s.node.querySelector('#med-confirm_cancel'), 'reden terug: niets vervalt');
    // Typen in de toelichting werkt alleen de blokken bij; het veld en de
    // knop Opslaan blijven dezelfde elementen.
    const text = s.node.querySelector('#med-reason_text');
    const saveButton = Array.from(s.node.querySelectorAll('button')).find((x) => x.textContent.trim() === 'Opslaan');
    text.value = 'Andere toelichting';
    text.dispatchEvent(new Event('input', { bubbles: true }));
    assert(s.node.querySelector('#med-confirm_cancel'), 'andere toelichting: de geplande stop vervalt');
    assert(s.node.querySelector('#med-confirm_start'), 'andere toelichting: meteen het vinkje bij de stopdatum');
    assert(!s.node.textContent.includes('[object'), 'geen losse objecttekst in beeld');
    assert(s.node.contains(text) && s.node.contains(saveButton), 'veld en knop blijven staan');
    text.value = '';
    text.dispatchEvent(new Event('input', { bubbles: true }));
    assert(!s.node.querySelector('#med-confirm_cancel'), 'toelichting terug: niets vervalt');
    dev.setToday('2027-03-10');
    app.showTreatment(b);
    hasNot(screenOf(), 'Stopdatum wijzigen', 'op de stopdatum is de stop ingegaan');
    dev.setToday(MED_TODAY);
    await medicationCleanup(dev, app);
  } catch (err) {
    await IdbBackend.deleteDatabase(dev.name).catch(() => undefined);
    throw err;
  }
});

test('medicatie op het scherm: annuleren vóór de start, stoppen of schrappen zonder recept, alleen stoppen met recept', async () => {
  const { dev, app, episodeId } = await medicationSession('med-annuleren');
  try {
    const buttons = (screen) => Array.from(screen.node.querySelectorAll('button')).map((x) => x.textContent.trim());
    // Gepland: alleen Annuleren; na bevestigen staat de behandeling nergens meer.
    assert(await startMed(app, { episode_id: episodeId, start_date: '2027-03-15', confirm_start: '2027-03-15' }), 'gepland');
    const b = treatmentIdOf(app, MED_B.name);
    app.showTreatment(b);
    let s = screenOf();
    assert(buttons(s).includes('Annuleren') && !buttons(s).includes('Stoppen') && !buttons(s).includes('Schrappen'), 'gepland: Annuleren');
    clickButton(s, 'Annuleren');
    s = screenOf();
    has(s, '1 maal daags 1 tablet annuleren?', 'de vraag');
    has(s, 'Deze afspraak gaat in op 15-03-2027', 'wanneer');
    clickButton(s, 'Terug');
    s = screenOf();
    hasNot(s, 'annuleren?', 'Terug: geen vraag meer');
    clickButton(s, 'Annuleren');
    assert(buttons(screenOf()).includes('Annuleren'), 'bevestigen');
    assert(await app.confirmCancel(), 'geannuleerd');
    s = screenOf();
    has(s, 'Geannuleerd.', 'melding');
    hasNot(s, MED_B.name, 'zonder recept nergens meer');
    has(s, 'Geen actuele medicatie', 'overzicht leeg');
    // Ingegaan zonder recept: Stoppen en Schrappen naast elkaar.
    assert(await startMed(app, { product: MED_C, episode_id: episodeId, start_date: MED_TODAY }), 'gestart');
    const c = treatmentIdOf(app, MED_C.name);
    app.showTreatment(c);
    s = screenOf();
    assert(buttons(s).includes('Stoppen') && buttons(s).includes('Schrappen') && !buttons(s).includes('Annuleren'), 'zonder recept: Stoppen en Schrappen');
    clickButton(s, 'Schrappen');
    s = screenOf();
    has(s, '1 maal daags 1 tablet schrappen?', 'de vraag');
    has(s, 'er hoort nog geen recept bij', 'waarom het kan');
    assert(buttons(s).includes('Schrappen'), 'bevestigen');
    assert(await app.confirmCancel(), 'geschrapt');
    s = screenOf();
    has(s, 'Geschrapt.', 'melding');
    hasNot(s, MED_C.name, 'geschrapt: nergens meer');
    // Met recept: alleen Stoppen.
    const patientId = app.state.openPatientId;
    assert(await app.updatePatient(patientId, Object.assign({}, MED_PATIENT, { address: 'Proefstraat 3', postcode: '9999 ZZ', city: 'Teststad' })), 'adres');
    const medD = { source: 'free', name: 'Proefmiddel D 20 mg, tabletten' };
    assert(await startMed(app, { product: medD, episode_id: episodeId, start_date: MED_TODAY }), 'gestart met recept');
    const o = treatmentIdOf(app, medD.name);
    const first = app.treatmentGroup(o).chain[0].id;
    assert(app.openPrescription([first]), 'receptscherm');
    assert(await app.savePrescription({ lines: [{ quantity: '10', duration_days: '10' }] }), 'recept');
    app.finishPrescription();
    app.showTreatment(o);
    s = screenOf();
    assert(buttons(s).includes('Stoppen') && !buttons(s).includes('Schrappen'), 'met recept: geen Schrappen');
    // Gepland met recept: na annuleren zichtbaar als geannuleerd, met het recept.
    const medE = { source: 'free', name: 'Proefmiddel E 50 mg, tabletten' };
    assert(await startMed(app, { product: medE, episode_id: episodeId, start_date: '2027-03-15', confirm_start: '2027-03-15' }), 'gepland met recept');
    const e = treatmentIdOf(app, medE.name);
    assert(app.openPrescription([app.treatmentGroup(e).chain[0].id]), 'receptscherm gepland');
    assert(await app.savePrescription({ lines: [{ quantity: '10', duration_days: '10' }] }), 'recept gepland');
    app.finishPrescription();
    app.showTreatment(e);
    clickButton(screenOf(), 'Annuleren');
    assert(await app.confirmCancel(), 'geannuleerd met recept');
    ui.medClosedOpen = true;
    s = screenOf();
    has(s, medE.name, 'met recept: blijft onder Gestopt of afgelopen');
    has(s, 'geannuleerd', 'als geannuleerd');
    ui.medClosedOpen = false;
    app.showTreatment(e);
    s = screenOf();
    assert(s.node.querySelectorAll('li.cancelled').length === 1, 'in het Verloop als geannuleerd');
    has(s, '15-03-2027 · geannuleerd', 'met de datum');
    await medicationCleanup(dev, app);
  } catch (err) {
    await IdbBackend.deleteDatabase(dev.name).catch(() => undefined);
    throw err;
  }
});

test('keten op het scherm: een stap kiezen, verplaatsen met meeschuiven, en annuleren met een keuze zonder voorkeuze', async () => {
  const { dev, app, episodeId } = await medicationSession('med-keten');
  const box = document.createElement('div');
  box.hidden = true;
  document.body.append(box);
  // Een rondje werkt alleen in een document; daarom staat het scherm in box.
  const screenIn = () => {
    const screen = screenOf();
    box.replaceChildren(screen.node);
    return screen;
  };
  try {
    const radios = (screen, name) => Array.from(screen.node.querySelectorAll('input[name="med-' + name + '"]'));
    assert(await startMed(app, { episode_id: episodeId, start_date: MED_TODAY, dose: doseTimes(4) }), 'starten');
    const b = treatmentIdOf(app, MED_B.name);
    for (const [date, times] of [['2027-03-08', 3], ['2027-03-15', 2], ['2027-03-22', 1]]) {
      const end = times === 1 ? { end_date: '2027-03-28' } : {};
      assert(await changeMed(app, b, 'change', Object.assign({ dose: doseTimes(times), start_date: date, reason_code: '5', confirm_start: date, place: 'insert' }, end), 'last'), 'stap ' + date);
    }
    app.showTreatment(b);
    let s = screenIn();
    const rows = Array.from(s.node.querySelectorAll('ul.history button.row-btn'));
    assert(rows.length === 4, 'vier stappen te kiezen');
    rows[1].click();
    s = screenIn();
    has(s, 'Stap 3 van 4 · gekozen in het Verloop', 'de gekozen stap');
    has(s, 'Geplande stap', 'kop');
    has(s, 'Einddatum21-03-2027 wijziging', 'einde door de volgende stap');
    has(s, 'einde: tijdelijk', 'de laatste stap heeft een eigen einddatum');
    has(s, 'Laatste receptnog geen recept', 'het recept van de gekozen stap');
    assert(s.node.querySelector('ul.history [aria-pressed="true"]'), 'gemarkeerd in het Verloop');
    assert(Array.from(s.node.querySelectorAll('button')).some((x) => x.textContent.trim() === 'Annuleren'), 'gepland: Annuleren');
    clickButton(s, 'Wijzigen');
    assert(app.state.medForm.mode === 'change' && app.state.medForm.agreementId === app.treatmentGroup(b).chain[2].id, 'wijzigen over de gekozen stap');
    s = screenIn();
    assert(s.node.querySelector('#med-start_date').value === '2027-03-15', 'begint bij de eigen datum');
    has(s, 'Was 15-03-2027.', 'de oude datum');
    app.setWorkField('med-start_date', '2027-03-22');
    s = screenIn();
    assert(radios(s, 'place').length === 2 && !radios(s, 'place').some((x) => x.checked), 'verplaatsen of invoegen, zonder voorkeuze');
    radios(s, 'place').find((x) => x.value === 'replace').click();
    s = screenIn();
    const later = radios(s, 'later');
    assert(later.length === 3 && later.find((x) => x.value === 'shift').checked, 'meeschuiven is de standaard: ' + later.map((x) => x.value + (x.checked ? '*' : '') + (x.disabled ? '-' : '')).join() + ' ' + JSON.stringify(app.state.work.form));
    has(s, 'Zo wordt het', 'voorvertoning');
    has(s, '29-03-2027 – 04-04-2027', 'de laatste stap schuift mee met haar einddatum');
    assert(await app.updatePatient(app.state.openPatientId, Object.assign({}, MED_PATIENT, { address: 'Proefstraat 3', postcode: '9999 ZZ', city: 'Teststad' })), 'adres');
    assert(app.openPrescription([app.treatmentGroup(b).chain[1].id]), 'receptscherm voor de tweede stap');
    assert(await app.savePrescription({ lines: [{ quantity: '21', duration_days: '7' }] }), 'recept voor 7 dagen');
    app.finishPrescription();
    app.showTreatment(b);
    has(screenIn(), 'recept 01-03-2027, dekt t/m 14-03-2027', 'in het Verloop: wat het recept dekt');
    app.chooseStep(app.treatmentGroup(b).chain[1].id);
    has(screenIn(), 'Laatste recept01-03-2027 · 21 tabletten', 'het recept van deze stap');
    app.chooseStep(app.treatmentGroup(b).chain[2].id);
    clickButton(screenIn(), 'Annuleren');
    s = screenIn();
    const choices = radios(s, 'cancel_later');
    assert(choices.length === 3 && !choices.some((x) => x.checked), 'drie keuzes zonder voorkeuze');
    has(s, 'Naar voren schuiven', 'keuze');
    choices.find((x) => x.value === 'keep').click();
    has(screenIn(), 'Het recept van 3 maal daags 1 tablet dekt tot 14-03-2027; deze stap loopt nu tot 21-03-2027. Mogelijk tekort.', 'laten staan: mogelijk tekort');
    radios(screenIn(), 'cancel_later').find((x) => x.value === 'annul').click();
    s = screenIn();
    assert(s.node.querySelector('#med-reason_code'), 'alles annuleren: een reden van stoppen');
    has(s, 'de behandeling stopt per 15-03-2027', 'wat er gebeurt');
    radios(s, 'cancel_later').find((x) => x.value === 'forward').click();
    s = screenIn();
    assert(!s.node.querySelector('#med-reason_code'), 'naar voren: geen reden');
    hasNot(s, 'Mogelijk tekort', 'naar voren: geen tekort');
    assert(await app.confirmCancel({ later: 'forward' }), 'geannuleerd');
    assert(app.treatmentGroup(b).chain.map((e) => e.from).join() === '2027-03-01,2027-03-08,2027-03-15', 'de laatste stap naar voren');
    await medicationCleanup(dev, app);
  } catch (err) {
    await IdbBackend.deleteDatabase(dev.name).catch(() => undefined);
    throw err;
  } finally {
    box.remove();
  }
});

test('dossier op het scherm: elk nieuw gegeven begint op vandaag, ook na stoppen om een overgevoeligheid', async () => {
  const { dev, app, episodeId } = await medicationSession('dossier-vandaag');
  try {
    const startOf = () => screenOf(itemFormScreen).node.querySelector('#it-start_date').value;
    for (const kind of DOSSIER_KINDS) {
      app.showItemForm(kind, 'new');
      assert(startOf() === MED_TODAY, kind + ': begindatum vandaag');
    }
    assert(await startMed(app, { episode_id: episodeId, start_date: MED_TODAY }), 'starten');
    assert(app.showHypersensitivityFor(treatmentIdOf(app, MED_B.name)), 'overgevoeligheid vastleggen');
    assert(startOf() === MED_TODAY, 'na stoppen: begindatum vandaag');
    assert(screenOf(itemFormScreen).node.querySelector('#it-agent').value === MED_B.name, 'het middel blijft voorgevuld');
    await medicationCleanup(dev, app);
  } catch (err) {
    await IdbBackend.deleteDatabase(dev.name).catch(() => undefined);
    throw err;
  }
});

// Een iframe met de CSS van de app, zo breed als een smalle telefoon.
async function phoneFrame(width) {
  const frame = document.createElement('iframe');
  frame.style.cssText = 'width:' + width + 'px;height:800px;border:0;position:absolute;left:-10000px;top:0';
  document.body.append(frame);
  const doc = frame.contentDocument;
  doc.open();
  doc.write('<!doctype html><html lang="nl"><head><meta charset="utf-8"><link rel="stylesheet" href="' +
    new URL('../app/css/app.css', location.href).href + '"></head><body><div id="app"></div></body></html>');
  doc.close();
  const link = doc.querySelector('link');
  if (!link.sheet) await new Promise((resolve, reject) => { link.onload = resolve; link.onerror = () => reject(new Error('app.css niet geladen')); });
  return frame;
}

// Tekst en elementen die buiten hun vak komen: een kaart, een lijstregel,
// een knop of het scrollende middendeel. Tekst in een element dat afkapt
// (overflow niet visible) telt als binnen; dat element zelf wordt gemeten.
function outsideBoxes(root) {
  const win = root.ownerDocument.defaultView;
  const BOX = '.card, li, button, .inner';
  const out = [];
  const beyond = (r, box) => r.right > box.right + 0.5 || r.left < box.left - 0.5;
  const describe = (node) => (node.className ? node.tagName.toLowerCase() + '.' + String(node.className).trim().replace(/\s+/g, '.') : node.tagName.toLowerCase());
  for (const node of root.querySelectorAll('.inner *')) {
    if (node.closest('.sr-only, select, svg')) continue;
    const r = node.getBoundingClientRect();
    if (!r.width) continue;
    const box = node.parentElement.closest(BOX);
    if (box && beyond(r, box.getBoundingClientRect())) out.push(describe(node) + ' buiten ' + describe(box));
  }
  const walker = root.ownerDocument.createTreeWalker(root.querySelector('.inner'), win.NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const text = walker.currentNode;
    if (!text.textContent.trim() || text.parentElement.closest('.sr-only, select, option')) continue;
    let holder = text.parentElement;
    while (!holder.matches(BOX) && win.getComputedStyle(holder).overflowX === 'visible') holder = holder.parentElement;
    if (!holder.matches(BOX)) continue;
    const range = root.ownerDocument.createRange();
    range.selectNodeContents(text);
    if (beyond(range.getBoundingClientRect(), holder.getBoundingClientRect())) out.push('tekst "' + text.textContent.trim().slice(0, 30) + '…" buiten ' + describe(holder));
  }
  return out;
}

test('lange teksten blijven op 360 px binnen hun vak: dossier, overgevoeligheid, medicatie en keuzelijst Episode', async () => {
  const { dev, app } = await medicationSession('lange-teksten');
  const frame = await phoneFrame(360);
  try {
    // Binnen 100 tekens (de grens van de velden): een woord zonder spaties en een lange zin.
    const word = 'Proefwoordzonderspatiesdatveelbrederisdanhetschermvandetelefoon';
    const long = 'Proefomschrijving lang ';
    app.showItemForm(EPISODE_KIND, 'new');
    assert(await app.saveItem({ name: long + word, icpc_code: 'R96', start_date: '2027-01-01' }), 'episode');
    const episodeId = app.state.openItemId;
    app.showItemForm(HYPERSENSITIVITY_KINDS[0], 'new');
    assert(await app.saveItem(Object.assign({}, MED_HYP, { agent: long + word, reaction: long + word, source: word })), 'overgevoeligheid');
    const hypId = app.state.openItemId;
    const product = { source: 'free', name: long + word };
    assert(await startMed(app, { product, episode_id: episodeId, start_date: MED_TODAY, instructions: long + word }), 'middel');
    const treatment = treatmentIdOf(app, product.name);
    const screens = [
      ['dossier', () => dossierScreen()],
      ['episode', () => { app.showItem(episodeId); return itemScreen(); }],
      ['overgevoeligheid', () => { app.showItem(hypId); return itemScreen(); }],
      ['medicatie', () => { app.showMedication(); return medicationScreen(); }],
      ['behandeling', () => { app.showTreatment(treatment); return medicationScreen(); }],
      ['schrijf voor', () => { app.showMedForm('new'); return medicationScreen(); }],
      ['stoppen', () => { app.showTreatment(treatment); app.showMedForm('stop'); return medicationScreen(); }],
      ['schrijf voor, alles open', () => {
        app.showMedForm('new');
        ui.medProduct = { source: 'generic', name: long + word, generic_key: 'proef', substances: [word], form: long, route: word, source_version: 1 };
        ui.medOther = { times: true, amount: true };
        ui.medPerOther = true;
        app.setWorkField('med-as_needed', 'true');
        app.setWorkField('med-instructions', long + word);
        return medicationScreen();
      }],
    ];
    const host = frame.contentDocument.getElementById('app');
    const found = [];
    for (const [name, draw] of screens) {
      host.replaceChildren(frame.contentDocument.adoptNode(draw()));
      for (const line of outsideBoxes(host)) found.push(name + ': ' + line);
    }
    // De keuzelijst Episode zelf blijft binnen haar vak.
    app.showMedForm('new');
    host.replaceChildren(frame.contentDocument.adoptNode(medicationScreen()));
    const select = host.querySelector('#med-episode_id');
    assert(select && select.getBoundingClientRect().right <= select.closest('.card').getBoundingClientRect().right + 0.5, 'keuzelijst Episode binnen de kaart');
    assert(frame.contentWindow.getComputedStyle(select).textOverflow === 'ellipsis', 'keuzelijst Episode kort af met …');
    assert(found.length === 0, 'buiten het vak:\n' + found.join('\n'));
    app.showMedForm('new');
    ui.medOther = { times: true, amount: true };
    ui.medPerOther = true;
    app.setWorkField('med-as_needed', 'true');
    host.replaceChildren(frame.contentDocument.adoptNode(medicationScreen()));
    const card = host.querySelector('.dose').getBoundingClientRect();
    for (const node of host.querySelectorAll('.dose .segmented, .dose input, .dose select')) {
      const r = node.getBoundingClientRect();
      assert(r.left >= card.left - 0.5 && r.right <= card.right + 0.5, 'dosering binnen de kaart: ' + (node.id || node.getAttribute('aria-label')));
    }
    const check = host.querySelector('.as-needed label.check').getBoundingClientRect();
    const remark = host.querySelector('#med-instructions').getBoundingClientRect();
    assert(remark.left >= check.right && remark.top < check.bottom && remark.bottom > check.top, 'zo nodig en opmerking naast elkaar');
    ui.medProduct = null;
    ui.medOther = {};
    ui.medPerOther = false;
    await medicationCleanup(dev, app);
  } catch (err) {
    await IdbBackend.deleteDatabase(dev.name).catch(() => undefined);
    throw err;
  } finally {
    frame.remove();
  }
});

test('medicatie op het scherm: bevestigen hoort bij de datum, middel mee in alle stappen, de eerstvolgende geplande afspraak', async () => {
  const { dev, app, episodeId } = await medicationSession('med-bevestigen');
  const box = document.createElement('div');
  box.hidden = true;
  document.body.append(box);
  // Opnieuw tekenen zoals de app: de invoer van dit moment bewaren en
  // terugzetten.
  const shown = () => {
    const saved = collectInputs(box.querySelectorAll('input[id]'));
    const s = screenOf();
    box.replaceChildren(s.node);
    restoreInputs(saved, box.querySelectorAll('input[id]'));
    return s;
  };
  const checkbox = (id) => box.querySelector('#' + id);
  bindViews(app, shown);
  try {
    assert(await startMed(app, { episode_id: episodeId, start_date: MED_TODAY }), 'starten');
    const b = treatmentIdOf(app, MED_B.name);
    for (const date of ['2027-03-15', '2027-03-25']) {
      assert(await changeMed(app, b, 'change', { dose: doseTimes(2), start_date: date, reason_code: '5', confirm_start: date, place: 'insert' }, 'last'), 'wijziging ' + date);
    }

    // Stoppen per 20 maart, beide vakjes aan; daarna 5 maart: beide weer uit,
    // opnieuw aanvinken en versturen.
    const [, march15, march25] = app.treatmentGroup(b).chain.map((e) => e.id);
    app.showTreatment(b);
    assert(app.showMedForm('stop'), 'formulier stoppen');
    app.setWorkField('med-reason_code', '8');
    let s = shown();
    const chooseDate = (value) => {
      const input = checkbox('med-start_date');
      input.value = value;
      input.dispatchEvent(new Event('input'));
      input.dispatchEvent(new Event('change'));
    };
    chooseDate('2027-03-20');
    const cancelList = () => Array.from(box.querySelectorAll('section.warn ul.plain li')).map((li) => li.textContent);
    assert(cancelList().length === 1 && cancelList()[0].startsWith('Gepland vanaf 25-03-2027'), 'bij 20 maart vervalt alleen 25 maart');
    checkbox('med-confirm_start').click();
    checkbox('med-confirm_cancel').click();
    s = shown();
    assert(checkbox('med-confirm_start').checked && checkbox('med-confirm_cancel').checked, 'beide bevestigd');
    chooseDate('2027-03-05');
    assert(cancelList().length === 2, 'bij 5 maart vervallen beide');
    assert(!checkbox('med-confirm_start').checked, 'datum opnieuw bevestigen');
    assert(!checkbox('med-confirm_cancel').checked, 'vervallen opnieuw bevestigen');
    checkbox('med-confirm_start').click();
    checkbox('med-confirm_cancel').click();
    box.querySelector('form').requestSubmit();
    for (let i = 0; i < 100 && app.state.medForm; i++) await new Promise((r) => setTimeout(r, 20));
    assert(!app.state.medForm, 'opgeslagen na opnieuw bevestigen: ' + JSON.stringify(app.state.medErrors));
    const stopped = app.treatmentGroup(b);
    assert(stopped.cancelled.map((e) => e.id).sort().join() === [march15, march25].sort().join(), 'beide geplande wijzigingen vervallen');
    assert(stopped.chain[stopped.chain.length - 1].stopped && stopped.chain[stopped.chain.length - 1].from === '2027-03-05', 'gestopt per 5 maart');

    // Corrigeren van de eerste afspraak zonder recept: het middel gaat mee in alle stappen.
    app.showTreatment(b);
    assert(app.showMedForm('correct'), 'formulier corrigeren');
    s = shown();
    has(s, 'Een ander middel gaat mee in alle stappen van deze behandeling.', 'uitleg bij het middel');
    hasNot(s, 'niet meer te corrigeren', 'zonder recept niet vast');

    // Nog niet begonnen, twee geplande afspraken: overzicht en scherm tonen de eerstvolgende.
    assert(await startMed(app, { product: MED_C, episode_id: episodeId, start_date: '2027-03-15', confirm_start: '2027-03-15' }), 'later starten');
    const c = treatmentIdOf(app, MED_C.name);
    assert(await changeMed(app, c, 'change', { dose: doseTimes(3), start_date: '2027-03-25', reason_code: '5', place: 'insert', confirm_start: '2027-03-25' }), 'wijziging later');
    app.showMedication();
    has(shown(), MED_C.name + 'Gepland vanaf 15-03-2027' + doseText(doseTimes(1)), 'overzicht: de eerstvolgende');
    app.showTreatment(c);
    s = shown();
    has(s, 'Ingangsdatum15-03-2027', 'scherm: de eerstvolgende');
    await medicationCleanup(dev, app);
  } catch (err) {
    await IdbBackend.deleteDatabase(dev.name).catch(() => undefined);
    throw err;
  } finally {
    box.remove();
  }
});

// --- Hulpfuncties voor het stuurscript ---------------------------------------------

window.dahisTest = {
  async installed(name) {
    const { backend } = await install(name);
    backend.close();
  },
  // Begint onboarding en geeft terug zodra de transactie is verstuurd.
  async startOnboarding(name) {
    const backend = await IdbBackend.open(name);
    const { tx } = await V.createInstallation({ password: PASSWORD, now: T0 });
    backend.commit(tx).catch(() => undefined);
  },
  // Ontgrendelt en begint een schrijfactie; geeft terug zodra ze is verstuurd.
  async startWrite(name) {
    const { backend, queue } = await reopen(name, clockAt(T0));
    const session = await unlock(backend, queue);
    const tx = await V.putRecordTx(backend.store, session, { kind: 'test_persoon', data: { v: 1 }, now: T0 });
    backend.commit(tx).catch(() => undefined);
  },
  // 'leeg', 'volledig' (ontgrendelt en volledige controle slaagt) of een fout.
  async inspect(name) {
    const backend = await IdbBackend.open(name);
    try {
      const st = backend.store;
      if (!Object.keys(st.meta).length && !st.records.length && !st.audit.length) return { state: 'leeg' };
      const queue = new WriteQueue(backend, { clock: () => new Date(T0) });
      const session = await unlock(backend, queue);
      await V.fullCheck(backend.store, session);
      return { state: 'volledig', records: backend.store.records.length };
    } catch (err) {
      return { state: 'fout', error: err.name + ': ' + err.message };
    } finally {
      backend.close();
    }
  },
  async remove(name) {
    await IdbBackend.deleteDatabase(name);
  },
  // Houdt het slot vast als dat lukt.
  async tryOpen(name) {
    try {
      window.dahisOpened = await openStorage({ name });
      return 'open';
    } catch (err) {
      return err instanceof AlreadyOpenError ? err.message : 'fout: ' + err.message;
    }
  },
};

// --- Uitvoeren ------------------------------------------------------------------------

async function runAll() {
  const list = document.getElementById('uitslag');
  const results = [];
  for (const t of tests) {
    const li = document.createElement('li');
    li.textContent = t.name + ' … ';
    list.append(li);
    const start = performance.now();
    try {
      await t.fn();
      li.className = 'ok';
      li.textContent = t.name + ': geslaagd (' + Math.round(performance.now() - start) + ' ms)';
      results.push({ name: t.name, ok: true });
    } catch (err) {
      li.className = 'fout';
      li.textContent = t.name + ': MISLUKT\n' + (err && err.stack ? err.stack : String(err));
      results.push({ name: t.name, ok: false, error: String(err && err.message) });
    }
  }
  const failed = results.filter((r) => !r.ok).length;
  document.getElementById('status').textContent = failed ? failed + ' van ' + results.length + ' tests mislukt' : 'Alle ' + results.length + ' tests geslaagd';
  window.dahisResults = results;
}

if (new URLSearchParams(location.search).get('alleen') === 'hulp') {
  document.getElementById('status').textContent = 'Alleen hulpfuncties geladen';
  window.dahisReady = true;
} else {
  runAll();
}

test('recept op het scherm: blokkade, voorstel, verbonden duur en hoeveelheid, receptgegevens', async () => {
  const { dev, app, episodeId } = await medicationSession('recept-scherm');
  const box = document.createElement('div');
  box.hidden = true;
  document.body.append(box);
  try {
    // Zonder adres: de afspraak wordt opgeslagen, het receptscherm gaat niet open.
    assert(app.showMedForm('new'), 'formulier nieuw');
    box.replaceChildren(screenOf().node);
    has({ text: box.textContent }, 'Opslaan met recept', 'knop bij nieuw');
    assert(await app.saveAgreement({ product: MED_B, dose: doseTimes(3), episode_id: episodeId, start_date: MED_TODAY }, { prescription: true }), 'opgeslagen');
    let screen = screenOf();
    has(screen, 'Recept maken kan nog niet', 'blokkade');
    has(screen, 'Patiënt: Adres (straat en huisnummer)', 'wat ontbreekt');
    has(screen, 'Patiënt: Plaats', 'wat ontbreekt');
    has(screen, 'De afspraak is opgeslagen', 'afspraak bewaard');
    const patientId = app.state.openPatientId;
    assert(await app.updatePatient(patientId, Object.assign({}, MED_PATIENT, { address: 'Proefstraat 3', postcode: '9999 ZZ', city: 'Teststad', pharmacy: 'Testapotheek' })), 'adres');
    // Met adres: vaste duur van een week, 3 maal daags 1 = 21.
    assert(app.showMedForm('new'), 'formulier nieuw');
    assert(await app.saveAgreement({
      product: MED_C, dose: doseTimes(3), episode_id: episodeId, start_date: MED_TODAY, end_date: '2027-03-07',
    }, { prescription: true }), 'opgeslagen met recept');
    assert(app.state.work.sub === 'med-prescription', 'receptscherm');
    box.replaceChildren(screenOf().node);
    screen = { text: box.textContent.replace(/\s+/g, ' ') };
    has(screen, 'Proefmiddel C 5 mg, tabletten', 'middel');
    has(screen, 'Receptgegevens', 'kop');
    has(screen, 'Geen overgevoeligheden', 'overgevoeligheden bovenaan het receptscherm');
    has(screen, 'Reden op het recept: R96 · Proefepisode', 'reden');
    has(screen, 'Afgedrukte handtekening', 'handtekening');
    has(screen, 'De afdruk is niet versleuteld', 'melding');
    const q = box.querySelector('#rx-q0');
    const days = box.querySelector('#rx-days0');
    assert(q.value === '21' && days.value === '7', 'voorstel: ' + q.value + ' / ' + days.value);
    assert(box.querySelector('#rx-pharmacy').value === 'Testapotheek', 'apotheek van de patiënt');
    days.value = '14';
    days.dispatchEvent(new Event('input', { bubbles: true }));
    assert(app.state.medErrors['0.duration_days'] === 'med.error.durationPastEnd' && q.value === '21', 'voorbij de einddatum: meteen een fout, de hoeveelheid blijft');
    box.replaceChildren(screenOf().node);
    has({ text: box.textContent }, 'Langer dan de afspraak loopt.', 'fout op het scherm');
    const days2 = box.querySelector('#rx-days0');
    days2.value = '5';
    days2.dispatchEvent(new Event('input', { bubbles: true }));
    assert(!app.state.medErrors['0.duration_days'] && box.querySelector('#rx-q0').value === '15', 'duur rekent de hoeveelheid opnieuw uit: ' + box.querySelector('#rx-q0').value);
    assert(!box.querySelector('.rx-sheet'), 'nog geen blad');
    // Zo nodig: geen voorstel voor de hoeveelheid, en de duur verandert haar niet.
    app.showMedication();
    assert(app.showMedForm('new'), 'formulier nieuw');
    assert(await app.saveAgreement({ product: MED_B, dose: Object.assign(doseTimes(3), { as_needed: true }), episode_id: episodeId, start_date: MED_TODAY }, { prescription: true }), 'zo nodig');
    box.replaceChildren(screenOf().node);
    const qn = box.querySelector('#rx-q0');
    const dn = box.querySelector('#rx-days0');
    assert(qn.value === '' && dn.value === '30', 'zo nodig: ' + qn.value + ' / ' + dn.value);
    dn.value = '60';
    dn.dispatchEvent(new Event('input', { bubbles: true }));
    assert(qn.value === '', 'zo nodig blijft leeg');
    assert(!(await app.savePrescription({ lines: [{ quantity: '', duration_days: '60' }] })), 'leeg weigert');
    box.replaceChildren(screenOf().node);
    has({ text: box.textContent }, 'Vul de hoeveelheid in: bij zo nodig rekent de app die niet uit.', 'fout bij zo nodig');
    assert(await app.savePrescription({ lines: [{ quantity: '20', duration_days: '60' }], pharmacy: 'Testapotheek' }), 'afdrukken');
    box.replaceChildren(screenOf().node);
    const sheet = box.querySelector('.rx-sheet');
    assert(sheet && sheet.textContent.includes('Hoeveelheid: 20 tabletten'), 'blad na opslaan: ' + (sheet ? sheet.textContent : 'geen'));
  } finally {
    box.remove();
    await medicationCleanup(dev, app);
  }
});

test('herhaalrecept op het scherm: kiezen, waarden van het vorige recept, één duur voor alle middelen', async () => {
  const { dev, app, episodeId } = await medicationSession('herhaal');
  const box = document.createElement('div');
  box.hidden = true;
  document.body.append(box);
  try {
    const patientId = app.state.openPatientId;
    assert(await app.updatePatient(patientId, Object.assign({}, MED_PATIENT, { address: 'Proefstraat 3', postcode: '9999 ZZ', city: 'Teststad' })), 'adres');
    const ids = [];
    for (const [product, dose] of [[MED_B, doseTimes(1)], [MED_C, Object.assign(doseTimes(3), { as_needed: true })]]) {
      app.showMedication();
      assert(app.showMedForm('new'), 'formulier nieuw');
      assert(await app.saveAgreement({ product, dose, episode_id: episodeId, start_date: MED_TODAY }), 'opgeslagen');
      ids.push(app.state.medication.find((it) => it.data.product && it.data.product.name === product.name).id);
    }
    assert(app.openPrescription([ids[0]]), 'eerste recept');
    assert(await app.savePrescription({ lines: [{ quantity: '60', duration_days: '60' }] }), 'vorig recept');
    app.finishPrescription();
    box.replaceChildren(screenOf().node);
    has({ text: box.textContent }, 'Herhaalrecept', 'knop op het overzicht');
    assert(app.showRepeat(), 'kiezen');
    box.replaceChildren(screenOf().node);
    let screen = { text: box.textContent.replace(/\s+/g, ' ') };
    has(screen, 'laatste recept 01-03-2027, 60 tabletten', 'vorig recept');
    has(screen, 'nog geen recept', 'zonder recept');
    has(screen, 'Verder met 2 middelen', 'beide actueel, aangevinkt');
    const second = box.querySelector('#rep-' + ids[1]);
    second.checked = false;
    second.dispatchEvent(new Event('change', { bubbles: true }));
    box.replaceChildren(screenOf().node);
    has({ text: box.textContent }, 'Verder met 1 middel', 'telt mee');
    assert(app.repeatPrescription(ids), 'verder');
    box.replaceChildren(screenOf().node);
    screen = { text: box.textContent.replace(/\s+/g, ' ') };
    has(screen, 'Was 60 tabletten, 60 dagen (01-03-2027).', 'vorige waarden');
    assert(box.querySelector('#rx-q0').value === '60' && box.querySelector('#rx-days0').value === '60', 'waarden van het vorige recept');
    assert(box.querySelector('#rx-q1').value === '' && box.querySelector('#rx-days1').value === '30', 'zo nodig zonder vorig recept');
    const all = box.querySelector('#rx-all');
    all.value = '90';
    all.dispatchEvent(new Event('input', { bubbles: true }));
    Array.from(box.querySelectorAll('button')).find((b) => b.textContent === 'Toepassen').click();
    assert(box.querySelector('#rx-days0').value === '90' && box.querySelector('#rx-q0').value === '90', 'alles naar 90 dagen');
    assert(box.querySelector('#rx-days1').value === '30' && box.querySelector('#rx-q1').value === '', 'zo nodig slaat het over');
  } finally {
    box.remove();
    await medicationCleanup(dev, app);
  }
});

test('tabbladen Recepten: laatste tien, aanvinken en herhalen, opnieuw afdrukken in de behandeling', async () => {
  const { dev, app, episodeId } = await medicationSession('recepten-tab');
  const box = document.createElement('div');
  box.hidden = true;
  document.body.append(box);
  try {
    const patientId = app.state.openPatientId;
    assert(await app.updatePatient(patientId, Object.assign({}, MED_PATIENT, { address: 'Proefstraat 3', postcode: '9999 ZZ', city: 'Teststad' })), 'adres');
    const ids = [];
    for (const product of [MED_B, MED_C]) {
      app.showMedication();
      assert(app.showMedForm('new'), 'formulier nieuw');
      assert(await app.saveAgreement({ product, dose: doseTimes(1), episode_id: episodeId, start_date: MED_TODAY }), 'opgeslagen');
      ids.push(app.state.medication.find((it) => it.data.product && it.data.product.name === product.name).id);
    }
    for (let n = 1; n <= 11; n++) {
      assert(app.openPrescription([ids[n === 11 ? 1 : 0]]), 'recept ' + n);
      assert(await app.savePrescription({ lines: [{ quantity: String(n), duration_days: String(n) }], pharmacy: 'Testapotheek' }), 'opslaan ' + n);
      app.finishPrescription();
    }
    ui.medOverviewTab = 'requests';
    box.replaceChildren(screenOf().node);
    let screen = { text: box.textContent.replace(/\s+/g, ' ') };
    has(screen, 'Geselecteerde herhalen (0)', 'knop');
    has(screen, '01-03-2027 · 11 tabletten voor 11 dagen', 'nieuwste eerst');
    has(screen, 'Alle tonen (11)', 'meer dan tien');
    assert(box.querySelectorAll('.rx-list li').length === 10, 'de laatste tien');
    const newest = app.patientRequests()[0];
    const check = box.querySelector('#rxsel-' + newest.id);
    check.checked = true;
    check.dispatchEvent(new Event('change', { bubbles: true }));
    box.replaceChildren(screenOf().node);
    has({ text: box.textContent }, 'Geselecteerde herhalen (1)', 'telt mee');
    // Eén recept per middel: een tweede recept van hetzelfde middel neemt de plaats in.
    const [, tenth, ninth] = app.patientRequests();
    const tick = (r) => {
      const node = box.querySelector('#rxsel-' + r.id);
      node.checked = true;
      node.dispatchEvent(new Event('change', { bubbles: true }));
      box.replaceChildren(screenOf().node);
    };
    tick(tenth);
    has({ text: box.textContent }, 'Geselecteerde herhalen (2)', 'twee middelen samen');
    tick(ninth);
    has({ text: box.textContent }, 'Geselecteerde herhalen (2)', 'hetzelfde middel: het andere recept gaat uit');
    assert(!box.querySelector('#rxsel-' + tenth.id).checked && box.querySelector('#rxsel-' + ninth.id).checked, 'alleen het laatst gekozen recept');
    Array.from(box.querySelectorAll('button')).find((b) => b.textContent.startsWith('Alle tonen')).click();
    box.replaceChildren(screenOf().node);
    assert(box.querySelectorAll('.rx-list li').length === 11, 'alle recepten');
    Array.from(box.querySelectorAll('button')).find((b) => b.textContent.startsWith('Geselecteerde herhalen')).click();
    assert(app.state.work.sub === 'med-prescription' && app.state.medRx.repeat, 'herhaalrecept');
    assert(app.state.medRx.agreementIds[0] === ids[1], 'de afspraak van het gekozen recept');
    assert(app.state.medRx.agreementIds.length === 2 && app.state.medRx.previous[ids[0]] === ninth.id, 'het gekozen recept van het andere middel');
    // Een tik op een recept: de behandeling, tab Recepten, met dat recept gekozen.
    app.showMedication();
    box.replaceChildren(screenOf().node);
    box.querySelector('.rx-list li:nth-child(2) .row-btn').click();
    assert(app.state.work.sub === 'med-treatment', 'behandeling');
    box.replaceChildren(screenOf().node);
    screen = { text: box.textContent.replace(/\s+/g, ' ') };
    has(screen, 'Opnieuw afdrukken', 'knop');
    has(screen, 'bij 1 maal daags 1 tablet', 'dosering');
    const picked = box.querySelector('.row-btn[aria-pressed="true"]');
    assert(picked && picked.textContent.includes('10 tabletten voor 10 dagen'), 'gekozen recept: ' + (picked ? picked.textContent : 'geen'));
    assert(await app.reprintPrescription([ui.rxPick]), 'herdruk vastgelegd');
    box.replaceChildren(screenOf().node);
    const sheet = box.querySelector('.rx-sheet');
    assert(sheet && sheet.textContent.includes('Herdruk, vervangt het recept van 01-03-2027'), 'herdrukblad');
    assert(await signaturesDrawn(box), 'afdrukken wacht tot de handtekening getekend is');
    assert(await signatureDrawable(), 'de handtekening is te tekenen');
    const signature = app.state.signature;
    try {
      app.state.signature = Object.assign({}, signature, { png: 'AAAA' });
      assert(!(await signatureDrawable()), 'een kapotte handtekening blokkeert het afdrukken');
      box.replaceChildren(screenOf().node);
      assert(!(await signaturesDrawn(box)), 'en ook op een getekend blad');
    } finally {
      app.state.signature = signature;
    }
    app.finishReprint();
    ui.medTreatmentTab = 'agreements';
    box.replaceChildren(screenOf().node);
    has({ text: box.textContent.replace(/\s+/g, ' ') }, 'Laatste recept01-03-2027 · 10 tabletten', 'bij de afspraak');
  } finally {
    ui.medOverviewTab = 'medication';
    ui.medTreatmentTab = 'agreements';
    ui.rxPick = null;
    ui.rxAll = false;
    box.remove();
    await medicationCleanup(dev, app);
  }
});

test('dossieroverzicht: blok Medicatie met alleen de actuele middelen, de dosering kort', async () => {
  const { dev, app, episodeId } = await medicationSession('overzicht-medicatie');
  const box = document.createElement('div');
  box.hidden = true;
  document.body.append(box);
  try {
    app.showOverview();
    box.replaceChildren(screenOf(overviewScreen).node);
    const medPart = () => {
      const heads = Array.from(box.querySelectorAll('h3'));
      const h = heads.find((n) => n.textContent === 'Medicatie');
      return h.nextElementSibling.textContent.replace(/\s+/g, ' ');
    };
    assert(medPart().includes('Niets vastgelegd.'), 'nog geen medicatie');
    const start = async (product, dose, inputs = {}) => {
      app.showMedication();
      assert(app.showMedForm('new'), 'formulier nieuw');
      assert(await app.saveAgreement(Object.assign({ product, dose, episode_id: episodeId, start_date: MED_TODAY }, inputs)), product.name);
    };
    await start(MED_B, doseTimes(1));
    await start(MED_C, Object.assign(doseTimes(3), { as_needed: true }));
    await start(MED_O, doseTimes(2), { start_date: '2027-04-01', confirm_start: '2027-04-01' });
    app.showOverview();
    box.replaceChildren(screenOf(overviewScreen).node);
    const part = medPart();
    assert(part.includes('Proefmiddel B 10 mg, tabletten') && part.includes('1 maal daags 1 tablet'), 'actueel: ' + part);
    assert(part.includes('Proefmiddel C 5 mg, tabletten') && part.includes('z.n. 3 maal daags 1 tablet'), 'zo nodig kort: ' + part);
    assert(!part.includes('Proefmiddel O'), 'gepland niet: ' + part);
  } finally {
    box.remove();
    await medicationCleanup(dev, app);
  }
});

test('receptbladen: gewone middelen samen, Opiumwet op een eigen blad; herdruk met drie datums', async () => {
  const { dev, app, episodeId } = await medicationSession('recept-blad');
  const box = document.createElement('div');
  box.hidden = true;
  document.body.append(box);
  try {
    const patientId = app.state.openPatientId;
    assert(await app.updatePatient(patientId, Object.assign({}, MED_PATIENT, { address: 'Proefstraat 3', postcode: '9999 ZZ', city: 'Teststad' })), 'adres');
    const ids = [];
    for (const product of [MED_B, MED_O, MED_C]) {
      app.showMedication();
      assert(app.showMedForm('new'), 'formulier nieuw');
      const dose = product === MED_O ? Object.assign(doseTimes(4), { as_needed: true }) : doseTimes(1);
      assert(await app.saveAgreement({ product, dose, episode_id: episodeId, start_date: MED_TODAY }), 'opgeslagen');
      ids.push(app.state.medication.filter((it) => it.data.product && it.data.product.name === product.name)[0].id);
    }
    app.openPrescription(ids);
    const lines = [{ quantity: '30', duration_days: '30' }, { quantity: '20', duration_days: '5' }, { quantity: '30', duration_days: '30' }];
    assert(await app.savePrescription({ lines, pharmacy: 'Testapotheek' }), 'afdrukken');
    box.replaceChildren(screenOf().node);
    const sheets = Array.from(box.querySelectorAll('.rx-sheet'), (node) => node.textContent.replace(/\s+/g, ' '));
    assert(sheets.length === 2, 'twee bladen: ' + sheets.length);
    const [plain, opium] = sheets;
    has({ text: plain }, 'Proefmiddel B', 'gewoon blad');
    has({ text: plain }, 'Proefmiddel C', 'gewoon blad');
    has({ text: plain }, '2 van 2', 'teller per blad');
    has({ text: plain }, 'Testapotheek', 'apotheek');
    has({ text: plain }, 'Dahis · pagina 1 van 2', 'paginanummer');
    hasNot({ text: plain }, 'Proefmiddel O', 'Opiumwet niet op het gewone blad');
    hasNot({ text: plain }, 'Datum ondertekening', 'alleen op het Opiumwetblad');
    has({ text: opium }, 'Opiumwetrecept (art. 3 Opiumwetbesluit)', 'label');
    has({ text: opium }, 'Hoeveelheid: 20 (twintig) tabletten', 'in letters');
    has({ text: opium }, 'ten hoogste 4 (vier) tabletten per etmaal', 'maximum per etmaal');
    has({ text: opium }, 'Herhalingen: geen', 'herhalingen');
    has({ text: opium }, 'Datum ondertekening: 01-03-2027', 'datum van ondertekening');
    has({ text: opium }, 'Testpersoon', 'patiënt');
    hasNot({ text: opium }, 'Proefmiddel B', 'één middel per blad');
    assert(box.querySelectorAll('canvas.rx-sig').length === 2, 'handtekening op elk blad');
    // Herdruk op een latere dag: de receptdatum blijft, ondertekend op de dag van de herdruk.
    const printed = app.state.medRx.printed.map((id) => app.state.medication.find((it) => it.id === id));
    const items = printed.map((request) => ({ agreement: app.agreementById(request.data.agreement_id), request }));
    const again = prescriptionSheets(items, { signature: 'blank', reprintDate: '2027-03-04' });
    const reprint = again.querySelector('.rx-sheet').textContent.replace(/\s+/g, ' ');
    has({ text: reprint }, 'Datum 01-03-2027', 'receptdatum');
    has({ text: reprint }, 'HERDRUK', 'kenmerk');
    has({ text: reprint }, 'Herdruk, vervangt het recept van 01-03-2027 (herdrukt op 04-03-2027)', 'vervangt');
    has({ text: reprint }, 'Datum ondertekening: ______________', 'lege regel: datum met de hand');
    has({ text: reprint }, 'Recept · 01-03-2027 · herdruk 04-03-2027', 'voetregel');
    assert(!again.querySelector('canvas.rx-sig'), 'lege regel: geen afgedrukte handtekening');
  } finally {
    box.remove();
    await medicationCleanup(dev, app);
  }
});
