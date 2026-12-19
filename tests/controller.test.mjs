// Tests van app/js/controller.js met een opslag in het geheugen.
// Alleen verzonnen gegevens. De schermen zelf: browsercontrole met
// Playwright buiten de repository.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as C from '../app/js/crypto.js';
import * as V from '../app/js/vault.js';
import { MemoryBackend, WriteQueue, AlreadyOpenError } from '../app/js/store.js';
import {
  AppController, ERASE_WORD, MEASURE_CHECK_SIZES, MEASURE_BACKUP_MIB, BACKUP_REMINDER_MS,
  backupDue, backupFileName, normalizeGroup, PICKER_AWAY_MS, PICKER_ARM_MS, UPDATE_CHECK_MS, UPDATE_RETRY_MS, updateCheckDue,
  WORK_TABS, RECENT_PATIENTS, normalizeWork, planRestore, MEASURE_MEDICINE_QUERIES,
} from '../app/js/controller.js';
import { buildDocument } from '../app/js/medicines.js';
import { LISTS_VERSION } from '../app/js/wetlijsten.js';
import { TEST_PRODUCTS, testCsv } from './helpers/geneesmiddelen.mjs';
import { MemoryNaslagStore } from './helpers/naslag.mjs';
import { measureChecks } from '../app/js/benchmark.js';
import { SETTINGS_KIND } from '../app/js/settings.js';
import {
  TEST_ITERATIONS, REAL_ITERATIONS, TEST_PRESCRIBER, TEST_SIGNATURE, makeTestSignature, TEST_PATIENT, TEST_BSN_FAILING,
  testNaslagText,
} from './helpers/kluis.mjs';
import { icpcDocument, ICPC_KEY } from '../app/js/icpc.js';
import { MED_KIND, OTHER_KIND, EPISODE_KIND } from '../app/js/dossier.js';
import { AGREEMENT_KIND, PRESCRIBE_COUNT_KIND, REQUEST_KIND, validateAgreement, validateRequest } from '../app/js/medication.js';
import { PATIENT_KIND, PATIENT_COUNTER_KIND, MAX_PATIENT_NUMBER } from '../app/js/patient.js';
import { LOADED_SCREENS, SCREENS, WORK_SUBS as REGISTER_SUBS, loadedTab } from '../app/js/screens.js';

const PASSWORD = 'correct paard batterij nietje';
const PASSWORD2 = 'een heel ander wachtwoord 2';
const T0 = new Date('2026-11-25T12:00:00.000Z');

function canon(store) {
  return JSON.stringify(store, (k, v) => (v instanceof Uint8Array ? 'b64:' + C.b64(v) : v));
}

// Een "toestel": opslag die herladen overleeft, en tellers voor de
// neveneffecten van de controller. `iterations`: PBKDF2-rondes voor nieuwe
// wraps; standaard het minimum van het formaat, REAL_ITERATIONS
// in de tests over de standaard en de KDF-upgrade.
function device(iterations = TEST_ITERATIONS) {
  const dev = {
    iterations,
    backend: new MemoryBackend(),
    now: new Date(T0),
    reloads: 0,
    closes: 0,
    deletes: 0,
    open: false,
    naslag: new MemoryNaslagStore(),
  };
  dev.clock = () => new Date(dev.now);
  dev.controller = (extra = {}) => new AppController(Object.assign({
    openStorage: async () => {
      if (dev.open) throw new AlreadyOpenError();
      dev.open = true;
      dev.backend.store = structuredClone(dev.backend.disk);
      return {
        backend: dev.backend,
        queue: new WriteQueue(dev.backend, { clock: dev.clock }),
        close: async () => { dev.closes += 1; dev.open = false; },
      };
    },
    deleteDatabase: async () => { dev.deletes += 1; dev.backend = new MemoryBackend(); },
    reload: () => { dev.reloads += 1; },
    clock: dev.clock,
    naslagStore: dev.naslag,
    kdfIterations: dev.iterations,
    requestPersist: async () => true,
    storageStatus: async () => ({ supported: true, persisted: true, usage: 1024, quota: 1e9 }),
  }, extra));
  return dev;
}

// Voorbereide testkluis (voorstel auditor): de eerste onboarding
// per aantal rondes loopt de hele route; daarna krijgt elk toestel een verse
// kopie van die opslag, met dezelfde neveneffecten (één keer herladen).
// Tests over de onboarding zelf gebruiken onboardFull().
const templates = new Map();

async function onboard(dev) {
  const t = templates.get(dev.iterations);
  if (t && dev.now.getTime() === T0.getTime() && !dev.open) {
    dev.backend.disk = structuredClone(t.disk);
    dev.backend.store = structuredClone(t.disk);
    dev.reloads += 1;
    dev.closes += 1;
    return { recoveryKey: t.recoveryKey };
  }
  const result = await onboardFull(dev);
  if (!t && dev.now.getTime() === T0.getTime()) {
    templates.set(dev.iterations, { disk: structuredClone(dev.backend.disk), recoveryKey: result.recoveryKey });
  }
  return result;
}

async function onboardFull(dev) {
  const app = dev.controller();
  await app.start();
  assert.equal(app.state.view, 'onboarding');
  app.goToStep('password');
  assert.equal(await app.choosePassword(PASSWORD, PASSWORD), true);
  assert.equal(app.state.step, 'key');
  const recoveryKey = app.state.recoveryKey.join('-');
  app.goToStep('check');
  const answers = app.state.groups.map((g) => app.state.recoveryKey[g]);
  assert.equal(await app.confirmRecoveryGroups(answers), true);
  assert.equal(app.state.step, 'done');
  await app.lock();
  // Vaste stap: na de eerste ontgrendeling de voorschrijver invullen.
  dev.open = false;
  const first = dev.controller();
  await first.start();
  assert.equal(await first.unlock({ password: PASSWORD }), true);
  assert.equal(first.state.view, 'prescriber');
  assert.equal(await first.savePrescriber(TEST_PRESCRIBER, TEST_SIGNATURE), true);
  assert.equal(first.state.view, 'ready');
  await first.lock();
  dev.reloads -= 1;   // zoals voorheen: één herlading per onboarding
  dev.closes -= 1;
  return { recoveryKey };
}

async function unlocked(dev, secret = { password: PASSWORD }) {
  const app = dev.controller();
  await app.start();
  assert.equal(app.state.view, 'locked');
  await app.unlock(secret);
  return app;
}

async function auditActions(store, secret = { password: PASSWORD }) {
  const { session } = await V.unlock(store, secret);
  const rows = store.audit.slice().sort((a, b) => a.seq - b.seq);
  const out = [];
  let hPrev = C.ZERO_HASH;
  for (const row of rows) {
    const c = await C.openAudit((await session.subkeys(row.kid)).audit, session.epochOf(row.kid), row, hPrev);
    out.push(c.action + (c.detail === null ? '' : ':' + c.detail));
    hPrev = row.h;
  }
  return out;
}

test('onboarding: pas na de controle van de herstelsleutel wordt opgeslagen', async () => {
  const dev = device();
  const app = dev.controller();
  await app.start();
  assert.equal(app.state.view, 'onboarding');
  assert.equal(app.state.step, 'intro');
  assert.equal(app.shouldLockOnHide(), false);
  app.goToStep('check');                       // niet toegestaan vanaf intro
  assert.equal(app.state.step, 'intro');
  app.goToStep('password');

  assert.equal(await app.choosePassword('te kort', 'te kort'), false);
  assert.equal(app.state.message.key, 'password.tooShort');
  assert.equal(await app.choosePassword(PASSWORD, PASSWORD2), false);
  assert.equal(app.state.message.key, 'password.mismatch');
  assert.equal(app.state.step, 'password');

  assert.equal(await app.choosePassword(PASSWORD, PASSWORD), true);
  assert.equal(app.state.recoveryKey.length, 14);
  assert.equal(app.state.groups.length, 2);
  assert.notEqual(app.state.groups[0], app.state.groups[1]);
  assert.equal(typeof app.state.pbkdfMs, 'number');
  assert.equal(app.shouldLockOnHide(), true);
  assert.equal(canon(dev.backend.disk), canon(V.emptyStore()), 'nog niets opgeslagen');

  app.goToStep('check');
  assert.equal(await app.confirmRecoveryGroups(['AAAA', 'BBBB']), false);
  assert.equal(app.state.message.key, 'onboarding.check.wrong');
  assert.equal(canon(dev.backend.disk), canon(V.emptyStore()), 'foute groepen: niets opgeslagen');

  // Kleine letters en verwisselbare tekens tellen als gelijk.
  const answers = app.state.groups.map((g) => app.state.recoveryKey[g].toLowerCase().replace(/1/g, 'l'));
  assert.equal(await app.confirmRecoveryGroups(answers), true);
  assert.equal(app.state.step, 'done');
  assert.equal(app.state.recoveryKey, null);
  assert.equal(app.state.storage.persisted, true);
  assert.ok(dev.backend.disk.meta.checkpoint);
  assert.deepEqual(await auditActions(dev.backend.disk), ['create:install']);

  await app.lock();
  assert.equal(app.state.view, 'locking');
  assert.equal(dev.closes, 1);
  assert.equal(dev.reloads, 1);
});

test('normalizeGroup volgt de invoerregels van de herstelsleutel', () => {
  assert.equal(normalizeGroup(' ab-io '), 'AB10');
  assert.equal(normalizeGroup('l0O1'), '1001');
  assert.equal(normalizeGroup(undefined), '');
});

test('onjuist wachtwoord: alleen de teller, daarna ontgrendelen en loggen', async () => {
  const dev = device();
  await onboard(dev);
  const app = dev.controller();
  await app.start();
  assert.equal(app.state.view, 'locked');
  assert.equal(app.shouldLockOnHide(), false);
  await app.unlock({ password: PASSWORD2 });
  assert.equal(app.state.view, 'locked');
  assert.equal(app.state.message.key, 'unlock.wrong');
  assert.equal(app.state.failedUnlocks, 1);
  assert.equal(dev.backend.disk.meta.failed_unlocks.count, 1);

  await app.unlock({ password: PASSWORD });
  assert.equal(app.state.view, 'ready');
  assert.equal(app.state.failedUnlocks, 0);
  assert.equal(app.shouldLockOnHide(), true);
  assert.equal(dev.backend.disk.meta.failed_unlocks.count, 0);
  const actions = await auditActions(dev.backend.disk);
  assert.ok(actions.includes('unlock_failed:1'));
  assert.equal(actions[actions.length - 1], 'unlock:password');
  assert.ok(!actions.some((a) => a.startsWith('lock')), 'vergrendelen wordt niet gelogd');
});

test('herstelsleutel: eerst een nieuw wachtwoord, daarna werkt het oude niet meer', async () => {
  const dev = device();
  const { recoveryKey } = await onboard(dev);

  // Tikfout: melding, niets geschreven.
  let app = dev.controller();
  await app.start();
  const before = canon(dev.backend.disk);
  const typo = recoveryKey.slice(0, -1) + (recoveryKey.endsWith('0') ? '1' : '0');
  await app.unlock({ recoveryKey: typo });
  assert.equal(app.state.message.key, 'unlock.typo');
  assert.equal(canon(dev.backend.disk), before);

  await app.unlock({ recoveryKey: recoveryKey.toLowerCase() });
  assert.equal(app.state.view, 'recovery-password');
  assert.equal(app.shouldLockOnHide(), true);
  assert.equal(await app.saveSetting('lock.idleMinutes', 5), false, 'eerst een nieuw wachtwoord');
  assert.equal(await app.setRecoveryPassword(PASSWORD2, PASSWORD), false);
  assert.equal(app.state.view, 'recovery-password');
  assert.equal(await app.setRecoveryPassword(PASSWORD2, PASSWORD2), true);
  assert.equal(app.state.view, 'ready');
  assert.equal(app.state.message.key, 'recovery.done');
  await app.lock();

  app = dev.controller();
  await app.start();
  await app.unlock({ password: PASSWORD });
  assert.equal(app.state.message.key, 'unlock.wrong');
  await app.unlock({ password: PASSWORD2 });
  assert.equal(app.state.view, 'ready');
  const actions = await auditActions(dev.backend.disk, { password: PASSWORD2 });
  const i = actions.indexOf('unlock:recovery');
  assert.ok(i > 0);
  assert.deepEqual(actions.slice(i + 1, i + 3), ['recovery_used', 'password_change:recovery']);
});

test('wachtwoord wijzigen met het huidige wachtwoord of de herstelsleutel', async () => {
  const dev = device();
  const { recoveryKey } = await onboard(dev);
  let app = await unlocked(dev);
  assert.equal(await app.changePassword({ password: PASSWORD2 }, PASSWORD2, PASSWORD2), false);
  assert.equal(app.state.message.key, 'password.wrongCurrent');
  assert.equal(app.state.view, 'ready');
  assert.equal(await app.changePassword({ recoveryKey }, PASSWORD2, PASSWORD2), true);
  assert.equal(app.state.message.key, 'password.changed');
  await app.lock();
  app = await unlocked(dev, { password: PASSWORD2 });
  assert.equal(app.state.view, 'ready');
});

test('instellingen: versleuteld in de kluis, met grenzen, en na ontgrendelen terug', async () => {
  const dev = device();
  await onboard(dev);
  let app = await unlocked(dev);
  assert.equal(app.state.settings['lock.idleMinutes'], 3);
  const before = canon(dev.backend.disk);
  assert.equal(await app.saveSetting('lock.idleMinutes', 99), false);
  assert.equal(app.state.message.key, 'settings.invalid');
  assert.equal(await app.saveSetting('onbekend', 1), false);
  assert.equal(canon(dev.backend.disk), before);

  assert.equal(await app.saveSetting('lock.idleMinutes', 7), true);
  assert.equal(await app.saveSetting('lock.idleMinutes', 9), true);
  const rows = dev.backend.disk.records.filter((r) => r.kind === SETTINGS_KIND);
  assert.equal(new Set(rows.map((r) => r.id)).size, 1, 'één record met versies');
  assert.deepEqual(rows.map((r) => r.version).sort(), [1, 2]);
  assert.ok(!canon(dev.backend.disk).includes('idleMinutes'), 'niet leesbaar opgeslagen');
  await app.lock();

  app = await unlocked(dev);
  assert.equal(app.state.settings['lock.idleMinutes'], 9);
});

test('volledige controle op verzoek wordt gelogd', async () => {
  const dev = device();
  await onboard(dev);
  const app = await unlocked(dev);
  dev.now = new Date(T0.getTime() + 60 * 1000);
  assert.equal(await app.runFullCheck(), true);
  assert.equal(app.state.message.key, 'check.ok');
  assert.equal(app.state.lastFullCheckAt, dev.now.getTime());
  const actions = await auditActions(dev.backend.disk);
  assert.equal(actions[actions.length - 1], 'integrity_check');
});

test('afwijking bij ontgrendelen: gestopt, opslag ongewijzigd', async () => {
  const dev = device();
  await onboard(dev);
  const last = Math.max(...dev.backend.disk.audit.map((r) => r.seq));
  const row = dev.backend.disk.audit.find((r) => r.seq === last);
  row.h = new Uint8Array(32);                 // kop van de keten klopt niet meer
  const before = canon(dev.backend.disk);
  const app = dev.controller();
  await app.start();
  await app.unlock({ password: PASSWORD });
  assert.equal(app.state.view, 'halted');
  assert.equal(typeof app.state.haltCode, 'string');
  assert.equal(app.state.haltCheck, 'quick');
  assert.equal(canon(dev.backend.disk), before);
  assert.equal(app.shouldLockOnHide(), true);
  assert.equal(await app.saveSetting('lock.idleMinutes', 5), false);
  assert.equal(canon(dev.backend.disk), before);
});

test('afwijking tijdens gebruik: wachtrij stopt en de app ook', async () => {
  const dev = device();
  await onboard(dev);
  const app = await unlocked(dev);
  // Een andere schrijver vervangt het controlepunt.
  dev.backend.store.meta.checkpoint = Object.assign({}, dev.backend.store.meta.checkpoint, { iv: new Uint8Array(12) });
  await app.saveSetting('lock.idleMinutes', 5);
  assert.equal(app.state.view, 'halted');
  assert.equal(app.state.haltCode, 'conflict');
});

test('alles wissen vraagt het woord en wist dan de opslag', async () => {
  const dev = device();
  await onboard(dev);
  const app = await unlocked(dev);
  assert.equal(await app.eraseAll('wissen?'), false);
  assert.equal(app.state.message.key, 'erase.confirmWrong');
  assert.equal(dev.deletes, 0);
  assert.equal(await app.eraseAll(ERASE_WORD), true);
  assert.equal(dev.deletes, 1);
  assert.equal(app.state.view, 'locking');
  assert.ok(dev.reloads >= 2);
  const fresh = dev.controller();
  await fresh.start();
  assert.equal(fresh.state.view, 'onboarding');
});

test('al geopend en meting', async () => {
  const dev = device();
  const first = dev.controller();
  await first.start();
  const second = dev.controller();
  await second.start();
  assert.equal(second.state.view, 'already-open');

  assert.equal(await first.measure(12345), false);
  assert.equal(await first.measure(C.DEFAULT_ITERATIONS), true);
  assert.equal(typeof first.state.measurements[C.DEFAULT_ITERATIONS], 'number');
  assert.equal(canon(dev.backend.disk), canon(V.emptyStore()), 'meten slaat niets op');
});

test('verborgen tijdens ontgrendelen: geen sessie, niets geschreven', async () => {
  const dev = device();
  await onboard(dev);
  const app = dev.controller();
  await app.start();
  const before = canon(dev.backend.disk);
  const pending = app.unlock({ password: PASSWORD });
  assert.equal(app.state.busy, true);
  assert.equal(app.shouldLockOnHide(), true, 'lopende poging telt als geheim');
  await app.lock();
  assert.equal(await pending, false);
  assert.equal(app.state.view, 'locking');
  assert.equal(app.session, null);
  assert.equal(canon(dev.backend.disk), before, 'geen regel unlock na vergrendelen');
});

test('verborgen tijdens het kiezen van het wachtwoord: geen herstelsleutel getoond', async () => {
  const dev = device();
  const app = dev.controller();
  await app.start();
  app.goToStep('password');
  const pending = app.choosePassword(PASSWORD, PASSWORD);
  await app.lock();
  assert.equal(await pending, false);
  assert.equal(app.state.view, 'locking');
  assert.equal(app.pending, null);
  assert.equal(app.state.recoveryKey, null);
});

test('alles wissen: slot pas vrij na het verwijderen', async () => {
  const dev = device();
  await onboard(dev);
  const events = [];
  const app = dev.controller({
    openStorage: async () => {
      dev.backend.store = structuredClone(dev.backend.disk);
      const backend = dev.backend;
      backend.close = () => events.push('verbinding dicht');
      return {
        backend,
        queue: new WriteQueue(backend, { clock: dev.clock }),
        close: async () => { backend.close(); events.push('slot vrij'); },
      };
    },
    deleteDatabase: async () => { events.push('verwijderd'); dev.backend = new MemoryBackend(); },
  });
  await app.start();
  await app.unlock({ password: PASSWORD });
  assert.equal(app.state.view, 'ready');
  const erasing = app.eraseAll(ERASE_WORD);
  await app.lock();                      // verbergen tijdens wissen verandert de volgorde niet
  assert.equal(await erasing, true);
  assert.deepEqual(events.filter((e, i) => events.indexOf(e) === i), ['verbinding dicht', 'verwijderd', 'slot vrij']);
  assert.ok(events.indexOf('slot vrij') > events.indexOf('verwijderd'));
});

// --- Taak 6: logboek en controles ------------------------------------------------------

const DAY = 24 * 60 * 60 * 1000;

test('logboek: regels nieuwste eerst, bladeren, en er wordt niets geschreven', async () => {
  const dev = device();
  await onboard(dev);
  const app = await unlocked(dev);
  for (let i = 0; i < 3; i++) await app.saveSetting('lock.idleMinutes', 4 + i);
  const total = dev.backend.disk.audit.length;
  const before = canon(dev.backend.disk);
  assert.equal(await app.openLoaded('audit'), true);
  const first = app.state.audit.entries;
  assert.equal(first[0].seq, total);
  assert.equal(first[0].action, 'update');
  assert.equal(first[first.length - 1].action + ':' + first[first.length - 1].detail, 'create:install');
  assert.equal(app.state.audit.next, null);
  assert.equal(await app.moreAuditLog(), false, 'geen oudere regels');
  assert.equal(canon(dev.backend.disk), before, 'lezen schrijft niets');
  app.showSub('data');
  assert.equal(app.state.audit, null, 'verlaten ruimt op (#79)');
  await app.lock();
  assert.equal(app.state.audit, null);
});

test('logboek: een onleesbare regel stopt de app (chain), opslag ongewijzigd', async () => {
  const dev = device();
  await onboard(dev);
  const app = await unlocked(dev);
  const row = dev.backend.store.audit.find((r) => r.seq === 1);
  row.ct = row.ct.slice();
  row.ct[0] ^= 1;
  const before = canon(dev.backend.disk);
  assert.equal(await app.openLoaded('audit'), false);
  assert.equal(app.state.view, 'halted');
  assert.equal(app.state.haltCode, 'chain');
  assert.equal(canon(dev.backend.disk), before);
});

test('verschuldigde controle bij ontgrendelen: zichtbaar, met duur, en gelogd na unlock', async () => {
  const dev = device();
  await onboard(dev);
  dev.now = new Date(T0.getTime() + 8 * DAY);
  const seen = [];
  const app = dev.controller();
  app.subscribe((st) => { if (st.checking) seen.push(st.view); });
  await app.start();
  await app.unlock({ password: PASSWORD });
  assert.equal(app.state.view, 'ready');
  assert.ok(seen.includes('locked'), 'controle zichtbaar tijdens ontgrendelen');
  assert.equal(app.state.checking, false);
  assert.equal(typeof app.state.lastCheckMs, 'number');
  assert.equal(app.state.lastFullCheckAt, dev.now.getTime());
  const actions = await auditActions(dev.backend.disk);
  assert.deepEqual(actions.slice(-2), ['unlock:password', 'integrity_check']);
});

test('klok teruggezet: laatste controle in de toekomst, dus verschuldigd', async () => {
  const dev = device();
  await onboard(dev);
  dev.now = new Date(T0.getTime() - DAY);
  const app = await unlocked(dev);
  assert.equal(app.state.view, 'ready');
  const actions = await auditActions(dev.backend.disk);
  assert.deepEqual(actions.slice(-2), ['unlock:password', 'integrity_check']);
});

test('verschuldigde controle vindt schade aan een oudere regel: gestopt, niets geschreven', async () => {
  const dev = device();
  await onboard(dev);
  let app = await unlocked(dev);
  await app.saveSetting('lock.idleMinutes', 5);
  await app.lock();
  const row = dev.backend.disk.audit.find((r) => r.seq === 2);
  row.ct = row.ct.slice();
  row.ct[0] ^= 1;                              // h blijft gelijk: de snelle controle ziet dit niet
  const before = canon(dev.backend.disk);
  dev.now = new Date(T0.getTime() + 8 * DAY);
  app = dev.controller();
  await app.start();
  await app.unlock({ password: PASSWORD });
  assert.equal(app.state.view, 'halted');
  assert.equal(app.state.haltCode, 'chain');
  assert.equal(app.state.haltCheck, 'full');
  assert.equal(app.state.checking, false);
  assert.equal(canon(dev.backend.disk), before, 'opslag ongewijzigd');
});

test('controle op verzoek: duur getoond; meting van de controles slaat niets op', async () => {
  const dev = device();
  await onboard(dev);
  let t = 0;
  const app = await (async () => {
    const a = dev.controller({
      timer: () => (t += 250),
      measureChecks: (o) => measureChecks(Object.assign({}, o, { auditRows: 12, recordVersions: 2 })),
    });
    await a.start();
    await a.unlock({ password: PASSWORD });
    return a;
  })();
  assert.equal(await app.runFullCheck(), true);
  assert.equal(app.state.lastCheckMs, 250);
  const before = canon(dev.backend.disk);
  assert.equal(await app.measureCheck(MEASURE_CHECK_SIZES.length), false);
  assert.equal(await app.measureCheck(0), true);
  const r = app.state.checkMeasurements[0];
  assert.deepEqual(Object.keys(r).sort(), ['buildMs', 'fullMs', 'quickMs']);
  assert.equal(canon(dev.backend.disk), before, 'meten slaat niets op');
});

// --- Controles, logboek en wissen tijdens een lopende handeling ------------------------------------------------------------------

function failReloadOnce(dev) {
  const backend = dev.backend;
  const original = backend.reload.bind(backend);
  backend.reload = async () => {
    backend.reload = original;
    const err = new Error('Inlezen afgebroken');
    err.name = 'StoreError';
    throw err;
  };
}

test('inlezen mislukt bij de controle op verzoek: geen lopende controle meer zichtbaar', async () => {
  const dev = device();
  await onboard(dev);
  const app = await unlocked(dev);
  failReloadOnce(dev);
  assert.equal(await app.runFullCheck(), false);
  assert.equal(app.state.view, 'ready');
  assert.equal(app.state.checking, false);
  assert.equal(app.state.message.key, 'error.unexpected');
  assert.equal(app.checkKind, null);
  assert.equal(await app.runFullCheck(), true, 'daarna lukt het wel');
});

test('inlezen mislukt bij een verschuldigde controle: geen lopende controle meer zichtbaar', async () => {
  const dev = device();
  await onboard(dev);
  dev.now = new Date(T0.getTime() + 8 * DAY);
  const app = dev.controller();
  await app.start();
  failReloadOnce(dev);
  await app.unlock({ password: PASSWORD });
  assert.equal(app.state.view, 'locked');
  assert.equal(app.state.checking, false);
  assert.equal(app.state.message.key, 'error.unexpected');
  assert.equal(app.checkKind, null);
});

test('een leesactie van vóór het sluiten vult het logboek niet opnieuw', async () => {
  const dev = device();
  await onboard(dev);
  const app = await unlocked(dev);
  const first = app.openLoaded('audit');
  app.showSub('data');
  assert.equal(await first, false);
  assert.equal(app.state.audit, null, 'gesloten blijft gesloten');

  // Verlaten en meteen weer openen terwijl de oude leesactie loopt: de app is
  // bezig, dus geweigerd zonder van scherm te wisselen; daarna lukt het.
  const old = app.openLoaded('audit');
  app.showSub('data');
  assert.equal(await app.openLoaded('audit'), false);
  assert.deepEqual([app.state.work.sub, app.state.audit, app.auditOpen], ['data', null, false]);
  assert.equal(await old, false);
  assert.equal(await app.openLoaded('audit'), true);
  assert.ok(app.state.audit && app.state.audit.entries.length > 0, 'nieuwe lijst geladen');

  // Bladeren na verlaten doet niets.
  app.showSub('data');
  assert.equal(await app.moreAuditLog(), false);
  assert.equal(app.state.audit, null);
});

test('geblokkeerd wissen wacht met het slot vast tot het lukt', async () => {
  const dev = device();
  await onboard(dev);
  let finish;
  const app = dev.controller({
    deleteDatabase: ({ onBlocked }) => new Promise((resolve) => {
      onBlocked();
      finish = () => { dev.deletes += 1; dev.backend = new MemoryBackend(); resolve(); };
    }),
  });
  await app.start();
  await app.unlock({ password: PASSWORD });
  const closes = dev.closes;
  const erasing = app.eraseAll(ERASE_WORD);
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(app.state.message.key, 'erase.waiting');
  assert.equal(dev.closes, closes, 'slot nog vast tijdens het wachten');
  assert.equal(app.state.view, 'ready');
  finish();
  assert.equal(await erasing, true);
  assert.equal(dev.closes, closes + 1);
  assert.equal(app.state.view, 'locking');
});

// --- Taak 7: back-up maken, controleren en terugzetten ---------------------------------

// Gekozen bestand zoals een File: grootte vóór de inhoud.
function chosen(bytes, name = 'dahis-backup-20261125-1300.dahis') {
  const f = { name, size: bytes.length, reads: 0 };
  f.arrayBuffer = async () => { f.reads += 1; return bytes.slice().buffer; };
  return f;
}

async function backupOf(dev) {
  const app = await unlocked(dev);
  assert.equal(await app.makeBackup({ appVersion: '0.3.0' }), true);
  const file = app.backupForDownload();
  assert.ok(file && file.text.endsWith('\n'));
  return { app, bytes: C.utf8(file.text), name: file.name };
}

test('back-up maken: export, direct daarna verify_backup equal, en de herinnering verdwijnt', async () => {
  const dev = device();
  await onboard(dev);
  const app = await unlocked(dev);
  assert.equal(app.state.lastBackupAt, null);
  assert.equal(backupDue(app.state.lastBackupAt, dev.now.getTime()), true);
  dev.now = new Date('2026-11-25T13:05:00.000Z');
  assert.equal(await app.makeBackup({ appVersion: '0.3.0' }), true);
  assert.equal(app.state.message.key, 'backup.ready');
  assert.equal(app.state.backup.name, backupFileName(dev.now));
  assert.equal(app.state.lastBackupAt, dev.now.getTime());
  assert.equal(dev.backend.disk.meta.last_backup_at, dev.now.toISOString());
  assert.equal(backupDue(app.state.lastBackupAt, dev.now.getTime()), false);
  assert.equal(typeof app.state.lastCheckMs, 'number');
  const actions = await auditActions(dev.backend.disk);
  assert.deepEqual(actions.slice(-2), ['export', 'verify_backup:equal']);
  // Het bestand bevat de opslag van het moment van de export.
  const summary = await V.checkBackupFile(C.utf8(app.backupForDownload().text), { password: PASSWORD });
  assert.equal(summary.appVersion, '0.3.0');
  assert.equal(summary.audit, actions.length - 1);
  // Sluiten of vergrendelen laat het bestand los.
  app.closeBackup();
  assert.equal(app.backupForDownload(), null);
  assert.equal(app.state.backup, null);
  await app.makeBackup();
  await app.lock();
  assert.equal(app.backupForDownload(), null);
  // Na herladen: last_backup_at uit de opslag.
  const again = await unlocked(dev);
  assert.equal(again.state.lastBackupAt, dev.now.getTime());
});

test('herinnering: nooit, na 7 dagen, en bij een tijdstip in de toekomst', () => {
  const now = Date.parse('2026-11-25T12:00:00.000Z');
  assert.equal(backupDue(null, now), true);
  assert.equal(backupDue(now - BACKUP_REMINDER_MS + 1, now), false);
  assert.equal(backupDue(now - BACKUP_REMINDER_MS, now), true);
  assert.equal(backupDue(now + 60000, now), true);
  assert.equal(backupFileName(new Date(2026, 0, 5, 7, 3)), 'dahis-backup-20260105-0703.dahis');
});

test('terugzetten met wachtwoord op een lege opslag; daarna ontgrendelen en import in het log', async () => {
  const a = device();
  await onboard(a);
  const { bytes } = await backupOf(a);
  const b = device();
  const app = b.controller();
  await app.start();
  app.goToStep('restore');
  assert.equal(app.state.step, 'restore');
  assert.equal(app.shouldLockOnHide(), false, 'bestandskiezer: geen geheimen, niet vergrendelen');
  assert.equal(await app.restoreBackup(chosen(bytes), { password: PASSWORD }), true);
  assert.equal(app.state.step, 'restored');
  assert.equal(app.shouldLockOnHide(), false);
  assert.notEqual(b.backend.disk.meta.device_id, a.backend.disk.meta.device_id);
  await app.lock();
  const opened = await unlocked(b);
  assert.equal(opened.state.view, 'ready');
  assert.equal(opened.state.lastBackupAt, null, 'nieuwe installatie: eerst een nieuwe back-up');
  const actions = await auditActions(b.backend.disk);
  // verify_backup komt ná de export en zit dus niet in het bestand.
  assert.deepEqual(actions.slice(-5), ['unlock:password', 'export', 'write_key:' + b.backend.disk.meta.write_keys.at(-1).kid, 'import', 'unlock:password']);
  await V.fullCheck(b.backend.disk, (await V.unlock(b.backend.disk, { password: PASSWORD })).session);
});

test('terugzetten met de herstelsleutel: nieuw wachtwoord verplicht; daarna alleen dat wachtwoord', async () => {
  const a = device();
  const { recoveryKey } = await onboard(a);
  const { bytes } = await backupOf(a);
  const b = device();
  const app = b.controller();
  await app.start();
  app.goToStep('restore');
  assert.equal(await app.restoreBackup(chosen(bytes), { recoveryKey }, 'kort', 'kort'), false);
  assert.equal(app.state.message.key, 'password.tooShort');
  assert.equal(await app.restoreBackup(chosen(bytes), { recoveryKey }, PASSWORD2, PASSWORD), false);
  assert.equal(app.state.message.key, 'password.mismatch');
  assert.equal(canon(b.backend.disk), canon(V.emptyStore()));
  assert.equal(await app.restoreBackup(chosen(bytes), { recoveryKey }, PASSWORD2, PASSWORD2), true);
  await app.lock();
  const locked = b.controller();
  b.open = false;
  await locked.start();
  await locked.unlock({ password: PASSWORD });
  assert.equal(locked.state.message.key, 'unlock.wrong');
  await locked.unlock({ password: PASSWORD2 });
  assert.equal(locked.state.view, 'ready');
  const actions = await auditActions(b.backend.disk, { password: PASSWORD2 });
  assert.ok(actions.includes('recovery_used') && actions.includes('password_change:recovery') && actions.includes('import'));
  assert.equal(await locked.runFullCheck(), true);
});

test('ongeldig of te groot bestand bij terugzetten: melding, opslag blijft leeg, opnieuw proberen lukt', async () => {
  const a = device();
  await onboard(a);
  const { bytes } = await backupOf(a);
  const b = device();
  const app = b.controller();
  await app.start();
  app.goToStep('restore');
  const empty = canon(V.emptyStore());

  const big = { name: 'x.dahis', size: C.MAX_BACKUP_BYTES + 1, arrayBuffer: async () => { throw new Error('mag niet inlezen'); } };
  assert.equal(await app.restoreBackup(big, { password: PASSWORD }), false);
  assert.equal(app.state.message.key, 'backup.tooBig');

  assert.equal(await app.restoreBackup(chosen(C.utf8('geen back-up\n')), { password: PASSWORD }), false);
  assert.equal(app.state.message.key, 'file.unusable');

  const text = new TextDecoder().decode(bytes);
  const [line1, line2] = text.split('\n');
  const flipped = line1 + '\n' + (line2[20] === 'A' ? 'B' : 'A').padStart(21, line2.slice(0, 20)) + line2.slice(21) + '\n';
  // Niet te ontsleutelen: dezelfde melding als een ander bestand.
  assert.equal(await app.restoreBackup(chosen(C.utf8(flipped)), { password: PASSWORD }), false);
  assert.equal(app.state.message.key, 'file.unusable');

  assert.equal(await app.restoreBackup(chosen(bytes), { password: PASSWORD2 }), false);
  assert.equal(app.state.message.key, 'file.wrongPassword');

  const newer = C.utf8(text.replace('"format":1', '"format":7'));
  assert.equal(await app.restoreBackup(chosen(newer), { password: PASSWORD }), false);
  assert.equal(app.state.message.key, 'backup.newerFormat');

  assert.equal(app.state.view, 'onboarding');
  assert.equal(app.state.step, 'restore');
  assert.equal(canon(b.backend.disk), empty);
  assert.equal(await app.restoreBackup(chosen(bytes), { password: PASSWORD }), true);
});

test('afgebroken terugzetten (transactie mislukt): opslag blijft leeg, nieuwe poging met een nieuwe schrijfsleutel', async () => {
  const a = device();
  await onboard(a);
  const { bytes } = await backupOf(a);
  const b = device();
  const app = b.controller();
  await app.start();
  app.goToStep('restore');
  const commit = b.backend.commit.bind(b.backend);
  let fail = true;
  const salts = [];
  b.backend.commit = async (tx) => {
    salts.push(C.b64(tx.putMeta.write_keys.at(-1).salt));
    if (fail) { fail = false; throw new Error('toestel uit'); }
    return commit(tx);
  };
  assert.equal(await app.restoreBackup(chosen(bytes), { password: PASSWORD }), false);
  assert.equal(canon(b.backend.disk), canon(V.emptyStore()));
  assert.equal(await app.restoreBackup(chosen(bytes), { password: PASSWORD }), true);
  assert.equal(salts.length, 2);
  assert.notEqual(salts[0], salts[1]);
});

test('back-up controleren op het vergrendelscherm: uitslag, niets geschreven, geen stop bij schade', async () => {
  const dev = device();
  const { recoveryKey } = await onboard(dev);
  const { app: first, bytes } = await backupOf(dev);
  await first.lock();
  dev.open = false;
  const app = dev.controller();
  await app.start();
  assert.equal(app.state.view, 'locked');
  const before = canon(dev.backend.disk);

  assert.equal(await app.checkFile(chosen(bytes), { password: PASSWORD }), true);
  assert.equal(app.state.message.key, 'fileCheck.ok');
  assert.equal(app.state.fileCheck.ok, true);
  assert.equal(app.state.fileCheck.summary.appVersion, '0.3.0');
  assert.equal(await app.checkFile(chosen(bytes), { recoveryKey }), true);

  assert.equal(await app.checkFile(chosen(bytes), { password: PASSWORD2 }), false);
  assert.equal(app.state.message.key, 'file.wrongPassword');
  assert.equal(app.state.failedUnlocks, 0, 'geen mislukte ontgrendeling van de opslag');

  const text = new TextDecoder().decode(bytes);
  const [line1, line2] = text.split('\n');
  const damaged = await (async () => {
    const { session } = await V.unlock(dev.backend.disk, { password: PASSWORD });
    const header = C.parseHeader(line1);
    const payload = await C.decodeBackupPayload(session.dataKeys.get(1), header, line1, line2);
    payload.audit = payload.audit.slice(0, -1);
    return C.utf8(await C.encodeBackupFile(session.dataKeys.get(1), header, payload));
  })();
  assert.equal(await app.checkFile(chosen(damaged), { password: PASSWORD }), false);
  assert.equal(app.state.message.key, 'file.damaged');
  assert.equal(app.state.fileCheck.ok, false);
  assert.equal(typeof app.state.fileCheck.code, 'string');
  assert.equal(app.state.view, 'locked', 'een beschadigd bestand stopt de app niet');
  assert.equal(canon(dev.backend.disk), before);
  // Ontgrendelen werkt daarna gewoon.
  await app.unlock({ password: PASSWORD });
  assert.equal(app.state.view, 'ready');
  assert.equal(app.state.fileCheck, null);
});

test('meting grote back-up: alleen de vaste groottes, niets opgeslagen', async () => {
  const dev = device();
  await onboard(dev);
  const calls = [];
  const app = dev.controller({
    measureBackup: async (o) => { calls.push(o.targetBytes); return { bytes: o.targetBytes, buildMs: 1, writeMs: 2, readMs: 3 }; },
  });
  dev.open = false;
  await app.start();
  const before = canon(dev.backend.disk);
  assert.equal(await app.measureBackup(3), false);
  assert.equal(await app.measureBackup(MEASURE_BACKUP_MIB[0]), true);
  assert.deepEqual(calls, [MEASURE_BACKUP_MIB[0] * 1024 * 1024]);
  assert.equal(app.state.backupMeasurements[MEASURE_BACKUP_MIB[0]].readMs, 3);
  assert.equal(canon(dev.backend.disk), before);
});

test('uitslag van een gecontroleerd bestand verdwijnt bij een ander bestand', async () => {
  const dev = device();
  await onboard(dev);
  const { app: first, bytes } = await backupOf(dev);
  await first.lock();
  dev.open = false;
  const app = dev.controller();
  await app.start();
  assert.equal(await app.checkFile(chosen(bytes), { password: PASSWORD }), true);
  assert.equal(app.state.fileCheck.ok, true);
  app.clearFileCheck();
  assert.equal(app.state.fileCheck, null);
  assert.equal(app.state.message, null);
});

// --- Wachttijd na wisselen van app, werkstand, KDF-upgrade ---------------------

const MIN = 60 * 1000;

// Vergrendelen bewaart eerst de werkstand en herlaadt daarna; wacht
// tot het herladen is gebeurd.
async function settle(dev, reloads) {
  for (let i = 0; i < 500 && dev.reloads < reloads; i++) await new Promise((r) => setImmediate(r));
}

// Toestel met nagebootste timers (setTimeout van de wachttijd).
function timedDevice(iterations) {
  const dev = device(iterations);
  dev.timers = new Map();
  let nextId = 1;
  const base = dev.controller;
  dev.controller = (extra = {}) => base(Object.assign({
    setTimer: (fn, ms) => { const id = nextId++; dev.timers.set(id, { fn, ms }); return id; },
    clearTimer: (id) => { dev.timers.delete(id); },
  }, extra));
  dev.advance = (ms) => { dev.now = new Date(dev.now.getTime() + ms); };
  return dev;
}

async function readyApp(dev, extra) {
  await onboard(dev);
  const app = dev.controller(extra);
  await app.start();
  await app.unlock({ password: PASSWORD });
  assert.equal(app.state.view, 'ready');
  return app;
}

test('binnen de wachttijd terug: alles staat er nog; terugkomen telt als activiteit', async () => {
  const dev = timedDevice();
  const app = await readyApp(dev);
  assert.equal(app.state.settings['lock.awayMinutes'], 5);
  app.showScreen('more', 'backup');
  dev.advance(1 * MIN);
  app.hidden();
  assert.equal(app.state.view, 'ready');
  assert.equal(dev.timers.size, 1);
  assert.equal([...dev.timers.values()][0].ms, 5 * MIN);
  dev.advance(5 * MIN - 1);
  app.visible();
  assert.equal(app.state.view, 'ready');
  assert.equal(dev.timers.size, 0, 'timer opgeruimd');
  assert.deepEqual([app.state.work.tab, app.state.work.sub], ['more', 'backup']);
  // Weg (bijna 5 min) telt niet mee voor de inactiviteit van 3 min.
  app.idleTick();
  assert.equal(app.state.view, 'ready');
  dev.advance(3 * MIN - 1);
  app.idleTick();
  assert.equal(app.state.view, 'ready');
  dev.advance(1);
  app.idleTick();
  assert.equal(app.state.view, 'locking', 'inactiviteit werkt als voorheen');
  await settle(dev, 2);
  assert.equal(dev.reloads, 2);
});

test('na de wachttijd terug, of de klok liep terug: vergrendeld', async () => {
  for (const [name, step] of [['precies de wachttijd', 5 * MIN], ['ruim erna', 60 * MIN], ['klok terug', -1000]]) {
    const dev = timedDevice();
    const app = await readyApp(dev);
    app.hidden();
    dev.advance(step);
    app.visible();
    assert.equal(app.state.view, 'locking', name);
    assert.equal(app.session, null, name);
    assert.equal(dev.timers.size, 0, name);
  }
});

test('timer op de achtergrond vergrendelt al tijdens het wegzijn', async () => {
  const dev = timedDevice();
  const app = await readyApp(dev);
  app.hidden();
  const [timer] = dev.timers.values();
  // Inactiviteit telt niet terwijl de app verborgen is.
  dev.advance(4 * MIN);
  app.idleTick();
  assert.equal(app.state.view, 'ready');
  timer.fn();
  assert.equal(app.state.view, 'locking');
  app.visible();
  await settle(dev, 2);
  for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r));
  assert.equal(dev.reloads, 2, 'maar één keer vergrendeld');
});

test('wachttijd 0 en pagehide: direct vergrendelen', async () => {
  const dev = timedDevice();
  const app = await readyApp(dev);
  assert.equal(await app.saveSetting('lock.awayMinutes', 0), true);
  app.hidden();
  assert.equal(app.state.view, 'locking');
  assert.equal(dev.timers.size, 0);

  const dev2 = timedDevice();
  const app2 = await readyApp(dev2);
  app2.pageClosed();
  assert.equal(app2.state.view, 'locking');
});

test('wachttijd 15 en terug na 14 minuten', async () => {
  const dev = timedDevice();
  const app = await readyApp(dev);
  assert.equal(await app.saveSetting('lock.awayMinutes', 15), true);
  app.hidden();
  dev.advance(14 * MIN);
  app.visible();
  assert.equal(app.state.view, 'ready');
});

test('andere geheime toestanden vergrendelen direct', async () => {
  // Lopende handeling (ontgrendelen).
  const dev = timedDevice();
  await onboard(dev);
  const app = dev.controller();
  await app.start();
  const pending = app.unlock({ password: PASSWORD });
  app.hidden();
  assert.equal(await pending, false);
  assert.equal(app.state.view, 'locking');
  assert.equal(app.session, null);

  // Herstelsleutel op het scherm (onboarding).
  const dev2 = timedDevice();
  const app2 = dev2.controller();
  await app2.start();
  app2.goToStep('password');
  await app2.choosePassword(PASSWORD, PASSWORD);
  assert.equal(app2.state.step, 'key');
  app2.hidden();
  assert.equal(app2.state.view, 'locking');
  assert.equal(app2.state.recoveryKey, null);

  // Nieuw wachtwoord na herstel.
  const dev3 = timedDevice();
  const { recoveryKey } = await onboard(dev3);
  const app3 = dev3.controller();
  await app3.start();
  await app3.unlock({ recoveryKey });
  assert.equal(app3.state.view, 'recovery-password');
  app3.hidden();
  assert.equal(app3.state.view, 'locking');
  assert.equal(app3.recoverySecret, null);

  // Lopende handeling in 'ready' (back-up maken).
  const dev4 = timedDevice();
  const app4 = await readyApp(dev4);
  const making = app4.makeBackup();
  app4.hidden();
  assert.equal(await making, false);
  assert.equal(app4.state.view, 'locking');

  // Zonder geheimen (vergrendelscherm): niets.
  const dev5 = timedDevice();
  await onboard(dev5);
  const app5 = dev5.controller();
  await app5.start();
  app5.hidden();
  app5.visible();
  assert.equal(app5.state.view, 'locked');
  assert.equal(dev5.timers.size, 0);
});

test('werkstand: scherm en id\'s bij vergrendelen, nooit formuliervelden; load na ontgrendelen', async () => {
  const saved = [];
  let toLoad = null;
  const workStore = {
    save: async (entry, session) => { saved.push({ entry: structuredClone(entry), hasSession: Boolean(session) }); return true; },
    load: async () => toLoad,
    clear: async () => true,
  };
  const dev = timedDevice();
  const app = await readyApp(dev, { workStore });
  assert.deepEqual(app.state.work, { tab: 'dossier', sub: 'search', form: null }, 'start: het zoekscherm (W5)');
  app.showScreen('more', 'password');
  app.setWorkField('notitie', 'verzonnen concepttekst');
  assert.deepEqual(app.state.work.form, { fields: { notitie: 'verzonnen concepttekst' } });
  app.showScreen('more', 'password');
  assert.ok(app.state.work.form, 'zelfde scherm: formulier blijft');
  app.showSub('about');
  assert.equal(app.state.work.form, null, 'ander scherm: formulier vervalt');
  app.showScreen('nergens', 'onbekend');
  assert.deepEqual([app.state.work.tab, app.state.work.sub], ['dossier', 'search']);
  assert.equal(await app.openLoaded('audit'), true);   // alleen via openLoaded
  app.setWorkField('veld', 'verzonnen tekst');
  await app.lock();
  assert.equal(saved.length, 1);
  assert.deepEqual(saved[0], {
    entry: { saved_at: dev.now.toISOString(), tab: 'more', sub: 'audit', patient_id: null, item_id: null }, hasSession: true,
  });
  assert.ok(!JSON.stringify(saved).includes('verzonnen'), 'geen formuliervelden (W2)');
  assert.ok(!JSON.stringify(saved).includes(PASSWORD), 'geen wachtwoord in de werkstand');
  assert.deepEqual(app.state.work, { tab: 'dossier', sub: 'search', form: null }, 'uit het geheugen');

  // Na ontgrendelen: geldig wordt overgenomen, een formulier niet.
  toLoad = { saved_at: dev.now.toISOString(), tab: 'more', sub: 'general', patient_id: null, item_id: null };
  dev.open = false;
  const again = dev.controller({ workStore });
  await again.start();
  await again.unlock({ password: PASSWORD });
  assert.deepEqual(again.state.work, { tab: 'more', sub: 'general', form: null });
  await again.lock();
  // Een tabblad dat niet (meer) bestaat, zoals een oude interne naam, geeft het zoekscherm.
  const unknownTab = { tab: 'recept', sub: null, saved_at: dev.now.toISOString(), patient_id: null, item_id: null };
  for (const bad of [{ tab: '__proto__', sub: 'x', saved_at: dev.now.toISOString() }, unknownTab, null, 'tekst']) {
    toLoad = bad;
    dev.open = false;
    const third = dev.controller({ workStore });
    await third.start();
    await third.unlock({ password: PASSWORD });
    assert.deepEqual(third.state.work, { tab: 'dossier', sub: 'search', form: null });
    await third.lock();
  }
});

test('standaard werkstand versleuteld in meta; terug waar je was binnen 8 uur, daarna het zoekscherm', async () => {
  const dev = timedDevice();
  const app = await readyApp(dev);
  app.showScreen('more', 'backup');
  await app.lock();
  const w = dev.backend.disk.meta.work_state;
  assert.ok(w && w.kid && w.iv && w.ct, 'werkstand in meta');
  assert.ok(!new TextDecoder().decode(w.ct).includes('backup'), 'versleuteld');
  const auditBefore = dev.backend.disk.audit.length;
  dev.open = false;
  const again = dev.controller();
  await again.start();
  await again.unlock({ password: PASSWORD });
  assert.deepEqual(again.state.work, { tab: 'more', sub: 'data', form: null }, 'back-up → Gegevens (W2)');
  assert.deepEqual((await auditContents(dev.backend.disk)).slice(auditBefore).map((c) => c.action), ['unlock'], 'geen regel voor de werkstand');
  again.showScreen('more', 'about');
  await again.lock();
  dev.advance(8 * 60 * MIN);
  dev.open = false;
  const late = dev.controller();
  await late.start();
  await late.unlock({ password: PASSWORD });
  assert.deepEqual(late.state.work, { tab: 'dossier', sub: 'search', form: null }, 'na 8 uur het zoekscherm (W3)');
});

test('geen KDF-upgrade bij de herstelsleutel; het nieuwe wachtwoord krijgt 2.000.000', async () => {
  const fixture = JSON.parse(readFileSync(new URL('./fixtures/testbestand-formaat-1-fase-1.json', import.meta.url), 'utf8'));
  const dev = device(REAL_ITERATIONS);
  const app = dev.controller();
  await app.start();
  app.goToStep('restore');
  assert.equal(await app.restoreBackup(chosen(C.utf8(fixture.bestand)), { password: fixture.wachtwoord }), true);
  await app.lock();
  const opened = await unlocked(dev, { recoveryKey: fixture.herstelsleutel });
  assert.equal(opened.state.view, 'recovery-password');
  assert.equal(dev.backend.disk.meta.kdf.iterations, 600000);
  assert.equal(await opened.setRecoveryPassword(PASSWORD2, PASSWORD2), true);
  assert.equal(dev.backend.disk.meta.kdf.iterations, 2000000);
});

test('na downloaden of delen de herinnering met de vorige back-up', async () => {
  const dev = device();
  await onboard(dev);
  const app = await unlocked(dev);
  assert.equal(await app.makeBackup({ appVersion: '0.4.0' }), true);
  assert.equal(app.state.backup.previousAt, null);
  assert.equal(app.state.backup.saved, false);
  const before = canon(dev.backend.disk);
  app.backupSaved(app.state.backup.id + 1);
  assert.equal(app.state.backup.saved, false, 'alleen de eigen export (review PR #23, P2)');
  app.backupSaved(app.state.backup.id);
  assert.equal(app.state.backup.saved, true);
  assert.equal(canon(dev.backend.disk), before, 'niets geschreven');
  const first = app.state.lastBackupAt;
  dev.now = new Date(dev.now.getTime() + 60 * 1000);
  assert.equal(await app.makeBackup({ appVersion: '0.4.0' }), true);
  assert.equal(app.state.backup.previousAt, first);
  assert.equal(app.state.backup.saved, false);
});

// --- Ontgrendelen met KDF-upgrade, verbergen en de werkstand ------------------------------------------------------------------------

test('mislukte commit van unlock met KDF-upgrade: niets gelogd, opnieuw proberen lukt', async () => {
  const fixture = JSON.parse(readFileSync(new URL('./fixtures/testbestand-formaat-1-fase-1.json', import.meta.url), 'utf8'));
  const dev = device(REAL_ITERATIONS);
  const app = dev.controller();
  await app.start();
  app.goToStep('restore');
  assert.equal(await app.restoreBackup(chosen(C.utf8(fixture.bestand)), { password: fixture.wachtwoord }), true);
  await app.lock();
  dev.open = false;
  const unlocksBefore = (await auditActions(dev.backend.disk, { password: fixture.wachtwoord }))
    .filter((x) => x === 'unlock:password').length;
  const auditBefore = dev.backend.disk.audit.length;
  const commit = dev.backend.commit.bind(dev.backend);
  let fail = true;
  dev.backend.commit = async (tx) => {
    if (fail && tx.putMeta && tx.putMeta.kdf) { fail = false; throw new Error('opslag vol'); }
    return commit(tx);
  };
  const a = dev.controller();
  await a.start();
  assert.equal(await a.unlock({ password: fixture.wachtwoord }), false);
  assert.equal(a.state.view, 'locked');
  assert.equal(a.state.message.key, 'error.unexpected');
  assert.equal(a.session, null);
  assert.equal(dev.backend.disk.audit.length, auditBefore, 'geen regel unlock van de mislukte poging');
  assert.equal(dev.backend.disk.meta.kdf.iterations, 600000, 'oude wrap blijft');
  // Opnieuw met hetzelfde (juiste) wachtwoord: lukt, één keer kdf_upgrade.
  const oldSalt = C.b64(dev.backend.disk.meta.kdf.salt);
  assert.equal(await a.unlock({ password: fixture.wachtwoord }), true);
  // Het testbestand heeft geen voorschrijver: eerst de vaste stap.
  assert.equal(a.state.view, 'prescriber');
  assert.equal(dev.backend.disk.meta.kdf.iterations, 2000000);
  assert.notEqual(C.b64(dev.backend.disk.meta.kdf.salt), oldSalt, 'nieuwe salt_w');
  // Volgende ontgrendeling: geen tweede upgrade; de opslag is in orde.
  await a.lock();
  dev.open = false;
  const again = await unlocked(dev, { password: fixture.wachtwoord });
  assert.equal(again.state.view, 'prescriber');
  await V.fullCheck(dev.backend.disk, (await V.unlock(dev.backend.disk, { password: fixture.wachtwoord })).session);
  const actions = await auditActions(dev.backend.disk, { password: fixture.wachtwoord });
  assert.equal(actions.filter((x) => x === 'password_change:kdf_upgrade').length, 1);
  assert.equal(actions.filter((x) => x === 'unlock:password').length, unlocksBefore + 2,
    'alleen de unlocks van de geslaagde pogingen');
  assert.deepEqual(actions.slice(-3), ['unlock:password', 'password_change:kdf_upgrade', 'unlock:password']);
});

test('verbergen tijdens unlock met KDF-upgrade: geen sessie; daarna werkt het wachtwoord', async () => {
  const fixture = JSON.parse(readFileSync(new URL('./fixtures/testbestand-formaat-1-fase-1.json', import.meta.url), 'utf8'));
  const dev = timedDevice(REAL_ITERATIONS);
  const app = dev.controller();
  await app.start();
  app.goToStep('restore');
  assert.equal(await app.restoreBackup(chosen(C.utf8(fixture.bestand)), { password: fixture.wachtwoord }), true);
  await app.lock();
  dev.open = false;
  const a = dev.controller();
  await a.start();
  const pending = a.unlock({ password: fixture.wachtwoord });
  a.hidden();
  assert.equal(await pending, false);
  assert.equal(a.state.view, 'locking');
  assert.equal(a.session, null);
  dev.open = false;
  const b = dev.controller();
  await b.start();
  assert.equal(await b.unlock({ password: fixture.wachtwoord }), true);
  assert.equal(dev.backend.disk.meta.kdf.iterations, 2000000);
  const actions = await auditActions(dev.backend.disk, { password: fixture.wachtwoord });
  assert.equal(actions.filter((x) => x === 'password_change:kdf_upgrade').length, 1);
});

test('geen wachttijd op het scherm Wachtwoord wijzigen', async () => {
  const dev = timedDevice();
  const app = await readyApp(dev);
  app.showScreen('more', 'password');
  app.hidden();
  assert.equal(app.state.view, 'locking');
  assert.equal(dev.timers.size, 0);
});

test('een werkstandopslag die niet antwoordt, houdt vergrendelen en ontgrendelen niet op', async () => {
  const never = new Promise(() => {});
  const workStore = { save: () => never, load: () => never, clear: async () => true };
  const dev = timedDevice();
  // Korte grens in de test; de app wacht hooguit WORK_STORE_MS (1 s).
  const app = await readyApp(dev, { workStore, workStoreMs: 50 });
  assert.equal(new AppController().deps.workStoreMs, 1000);
  assert.deepEqual(app.state.work, { tab: 'dossier', sub: 'search', form: null });
  const t0 = Date.now();
  await app.lock();
  assert.ok(Date.now() - t0 < 3000);
  assert.equal(dev.closes >= 1, true, 'opslag gesloten');
});

test('geladen werkstand niet toepassen na vergrendelen', async () => {
  let release;
  const workStore = {
    save: async () => true,
    load: () => new Promise((r) => { release = r; }),
    clear: async () => true,
  };
  const dev = timedDevice();
  await onboard(dev);
  const app = dev.controller({ workStore });
  await app.start();
  const pending = app.unlock({ password: PASSWORD });
  while (!release) await new Promise((r) => setImmediate(r));
  await app.lock();
  release({ saved_at: dev.now.toISOString(), tab: 'more', sub: 'general', patient_id: null, item_id: null });
  assert.equal(await pending, false);
  assert.deepEqual(app.state.work, { tab: 'dossier', sub: 'search', form: null });
});

test('back-upscherm verlaten zonder downloaden of delen: eerst één waarschuwing', async () => {
  const dev = device();
  await onboard(dev);
  const app = await unlocked(dev);
  assert.equal(app.leaveBackup(), true, 'zonder bestand: gewoon weg');
  assert.equal(await app.makeBackup({ appVersion: '0.4.0' }), true);
  assert.equal(app.leaveBackup(), false);
  assert.equal(app.state.message.key, 'backup.notSaved');
  assert.equal(app.leaveBackup(), true, 'tweede keer wel');
  assert.equal(await app.makeBackup({ appVersion: '0.4.0' }), true);
  app.backupSaved(app.state.backup.id);
  assert.equal(app.leaveBackup(), true, 'opgeslagen: geen waarschuwing');
  const id = app.state.backup.id;
  assert.equal(app.backupOpen(id), true);
  app.closeBackup();
  assert.equal(app.backupOpen(id), false);
});

test('melding over de nieuwe wachttijd tot de instelling is bewaard', async () => {
  const dev = device();
  await onboard(dev);
  const app = await unlocked(dev);
  assert.equal(app.state.awayNotice, true, 'nog geen instelling bewaard');
  assert.equal(await app.acknowledgeAwayNotice(), true);
  assert.equal(app.state.awayNotice, false);
  await app.lock();
  dev.open = false;
  const again = await unlocked(dev);
  assert.equal(again.state.awayNotice, false);
  assert.equal(again.state.settings['lock.awayMinutes'], 5);
  // Een andere instelling wijzigen bewaart de wachttijd ook.
  const dev2 = device();
  await onboard(dev2);
  const b = await unlocked(dev2);
  assert.equal(await b.saveSetting('lock.idleMinutes', 4), true);
  assert.equal(b.state.awayNotice, false);
});

test('twee exports met dezelfde naam; een late deeluitkomst raakt alleen de eigen export', async () => {
  const dev = device();
  await onboard(dev);
  const app = await unlocked(dev);
  assert.equal(await app.makeBackup({ appVersion: '0.4.0' }), true);
  const first = app.state.backup;
  // Delen van de eerste loopt nog; in dezelfde minuut een tweede export.
  assert.equal(await app.makeBackup({ appVersion: '0.4.0' }), true);
  const second = app.state.backup;
  assert.equal(second.name, first.name, 'zelfde minuut, zelfde naam');
  assert.notEqual(second.id, first.id);
  app.backupSaved(first.id);             // vertraagde uitkomst van de eerste
  assert.equal(app.state.backup.saved, false, 'tweede niet als gedeeld gemarkeerd');
  assert.equal(app.backupOpen(first.id), false, 'geen foutmelding bij de tweede');
  app.backupSaved(second.id);
  assert.equal(app.state.backup.saved, true);
});

test('de app zelf gebruikt de standaard (2.000.000); de controller geeft kdfIterations door', async () => {
  const app = new AppController();
  assert.equal(app.deps.kdfIterations, C.DEFAULT_ITERATIONS);
  assert.equal(TEST_ITERATIONS, C.MIN_ITERATIONS);
  // Doorgeven bij onboarding en wachtwoord wijzigen (de standaard zelf: vault.test.mjs).
  const dev = device();
  await onboardFull(dev);
  assert.equal(dev.backend.disk.meta.kdf.iterations, TEST_ITERATIONS);
  dev.open = false;
  const b = await unlocked(dev);
  assert.equal(await b.changePassword({ password: PASSWORD }, PASSWORD2, PASSWORD2), true);
  assert.equal(dev.backend.disk.meta.kdf.iterations, TEST_ITERATIONS);
});

// --- Voorschrijver ------------------------------------------------------------------

async function prescriberLog(store) {
  const { session } = await V.unlock(store, { password: PASSWORD });
  const rows = store.audit.slice().sort((a, b) => a.seq - b.seq);
  const out = [];
  let hPrev = C.ZERO_HASH;
  for (const row of rows) {
    out.push(await C.openAudit((await session.subkeys(row.kid)).audit, session.epochOf(row.kid), row, hPrev));
    hPrev = row.h;
  }
  return out;
}

test('vaste stap na de eerste ontgrendeling; ongeldige invoer schrijft niets', async () => {
  const dev = device();
  const app = dev.controller();
  await app.start();
  app.goToStep('password');
  await app.choosePassword(PASSWORD, PASSWORD);
  app.goToStep('check');
  await app.confirmRecoveryGroups(app.state.groups.map((g) => app.state.recoveryKey[g]));
  await app.lock();
  dev.open = false;
  const b = dev.controller();
  await b.start();
  await b.unlock({ password: PASSWORD });
  assert.equal(b.state.view, 'prescriber');
  assert.equal(b.shouldLockOnHide(), true, 'sessie open');
  const before = canon(dev.backend.disk);
  const bad = Object.assign({}, TEST_PRESCRIBER, { big: '123', email: '' });
  assert.equal(await b.savePrescriber(bad), false);
  assert.deepEqual(b.state.prescriberErrors, {
    big: 'prescriber.error.big', email: 'prescriber.error.required', signature: 'signature.error.required',
  });
  assert.equal(b.state.message.key, 'prescriber.invalid');
  assert.equal(b.state.view, 'prescriber');
  assert.equal(canon(dev.backend.disk), before, 'niets geschreven');
  // Andere handelingen kunnen nog niet.
  assert.equal(await b.saveSetting('lock.idleMinutes', 5), false);
  assert.equal(await b.makeBackup(), false);
  // Zonder handtekening: niet compleet (0.5.2, verplicht).
  assert.equal(await b.savePrescriber(TEST_PRESCRIBER), false);
  assert.deepEqual(b.state.prescriberErrors, { signature: 'signature.error.required' });
  assert.equal(canon(dev.backend.disk), before, 'niets geschreven');
  assert.equal(await b.savePrescriber(TEST_PRESCRIBER, TEST_SIGNATURE), true);
  assert.equal(b.state.view, 'ready');
  assert.deepEqual(b.state.prescriberErrors, {});
  assert.equal(b.state.message.key, 'prescriber.saved');
});

test('in de vaste stap geldt de wachttijd (opzoeken in een andere app); vergrendelen wist de gegevens uit het geheugen', async () => {
  // Opslag zonder voorschrijver: alleen de onboarding, nog niet de vaste stap.
  const fresh = timedDevice();
  const a = fresh.controller();
  await a.start();
  a.goToStep('password');
  await a.choosePassword(PASSWORD, PASSWORD);
  a.goToStep('check');
  await a.confirmRecoveryGroups(a.state.groups.map((g) => a.state.recoveryKey[g]));
  await a.lock();
  fresh.open = false;
  const b = fresh.controller();
  await b.start();
  await b.unlock({ password: PASSWORD });
  assert.equal(b.state.view, 'prescriber');
  b.hidden();
  assert.equal(b.state.view, 'prescriber', 'niet direct vergrendeld');
  fresh.advance(2 * MIN);
  b.visible();
  assert.equal(b.state.view, 'prescriber');
  await b.savePrescriber(TEST_PRESCRIBER, TEST_SIGNATURE);
  await b.lock();
  assert.deepEqual(b.state.prescriber, {}, 'uit het geheugen');
  assert.equal(b.state.signature, null, 'handtekening uit het geheugen');
  assert.equal(b.prescriberId, null);
});

test('wijzigen vanuit Instellingen; na opnieuw ontgrendelen terug; het logboek bevat geen waarden', async () => {
  const dev = device();
  await onboard(dev);
  const app = await unlocked(dev);
  assert.equal(app.state.view, 'ready');
  assert.deepEqual(app.state.prescriber, Object.assign({}, TEST_PRESCRIBER));
  app.showScreen('more', 'prescriber');
  assert.equal(app.state.work.sub, 'prescriber');
  const changed = Object.assign({}, TEST_PRESCRIBER, { practice: 'Testpraktijk', postcode: '9999zz' });
  assert.equal(await app.savePrescriber(changed), true);
  assert.equal(app.state.view, 'ready');
  assert.equal(app.state.prescriber.postcode, '9999 ZZ', 'genormaliseerd opgeslagen');
  await app.lock();
  dev.open = false;
  const again = await unlocked(dev);
  assert.equal(again.state.prescriber.practice, 'Testpraktijk');
  const log = await prescriberLog(dev.backend.disk);
  const mine = log.filter((c) => c.kind === 'prescriber');
  assert.deepEqual(mine.map((c) => c.action), ['create', 'update']);
  const text = JSON.stringify(log);
  for (const v of ['Testpersoon', 'Teststraat', 'Testpraktijk', '00000000000', 'example.invalid']) {
    assert.ok(!text.includes(v), 'geen waarde in het logboek: ' + v);
  }
});

test('de voorschrijver gaat mee in de back-up en komt terug bij terugzetten', async () => {
  const a = device();
  await onboard(a);
  const { bytes } = await backupOf(a);
  const b = device();
  const app = b.controller();
  await app.start();
  app.goToStep('restore');
  assert.equal(await app.restoreBackup(chosen(bytes), { password: PASSWORD }), true);
  await app.lock();
  b.open = false;
  const opened = await unlocked(b);
  assert.equal(opened.state.view, 'ready', 'geen vaste stap: al ingevuld');
  assert.deepEqual(opened.state.prescriber, Object.assign({}, TEST_PRESCRIBER));
});

test('na herstel met de herstelsleutel eerst de vaste stap als de gegevens ontbreken', async () => {
  const fixture = JSON.parse(readFileSync(new URL('./fixtures/testbestand-formaat-1-fase-1.json', import.meta.url), 'utf8'));
  const dev = device();
  const app = dev.controller();
  await app.start();
  app.goToStep('restore');
  assert.equal(await app.restoreBackup(chosen(C.utf8(fixture.bestand)), { password: fixture.wachtwoord }), true);
  await app.lock();
  dev.open = false;
  const b = await unlocked(dev, { recoveryKey: fixture.herstelsleutel });
  assert.equal(b.state.view, 'recovery-password');
  assert.equal(await b.setRecoveryPassword(PASSWORD2, PASSWORD2), true);
  assert.equal(b.state.view, 'prescriber');
});

test('een opgeslagen veld dat niet (meer) klopt, maakt de registratie onvolledig', async () => {
  const dev = device();
  await onboard(dev);
  const app = await unlocked(dev);
  const id = app.prescriberId;
  // Schrijf een ongeldige versie zoals een oudere of gewijzigde app dat zou doen.
  await app.queue.run(app.session, (store, s, now) => V.putRecordTx(store, s, {
    id, kind: 'prescriber', data: Object.assign({}, TEST_PRESCRIBER, { big: 'onzin' }), schema: 1, now,
  }));
  await app.lock();
  dev.open = false;
  const again = await unlocked(dev);
  assert.equal(again.state.view, 'prescriber');
  assert.equal(again.state.prescriber.big, undefined);
  assert.equal(again.state.prescriber.name, TEST_PRESCRIBER.name, 'geldige velden blijven');
});

// --- Voorschrijver: grenzen, inlezen en handtekening ---------------------------------------------------------------

test('te lange nummers en tekst worden geweigerd, niet ingekort; niets geschreven', async () => {
  const dev = device();
  await onboard(dev);
  const app = await unlocked(dev);
  const before = canon(dev.backend.disk);
  for (const [field, value, error] of [
    ['big', '000000000000', 'prescriber.error.big'],          // 12 cijfers (geplakt)
    ['agb', '000000000', 'prescriber.error.agb'],              // 9 cijfers
    ['postcode', '9999 ZZZ', 'prescriber.error.postcode'],
    ['name', 'x'.repeat(101), 'prescriber.error.text'],
  ]) {
    const input = Object.assign({}, TEST_PRESCRIBER, { [field]: value });
    assert.equal(await app.savePrescriber(input), false, field);
    assert.equal(app.state.prescriberErrors[field], error, field);
    assert.equal(canon(dev.backend.disk), before, 'niets geschreven: ' + field);
  }
  assert.equal(app.state.prescriber.big, TEST_PRESCRIBER.big, 'opgeslagen waarde ongewijzigd');
});

test('vergrendelen tijdens het inlezen van voorschrijver of instellingen laat niets in het geheugen', async () => {
  for (const which of ['readPrescriber', 'readSettings']) {
    const dev = device();
    await onboard(dev);
    const app = dev.controller();
    await app.start();
    const original = app[which].bind(app);
    app[which] = async (session) => {
      const result = await original(session);
      await app.lock();                      // naar de achtergrond tijdens het ontsleutelen
      return result;
    };
    assert.equal(await app.unlock({ password: PASSWORD }), false, which);
    assert.equal(app.state.view, 'locking', which);
    assert.deepEqual(app.state.prescriber, {}, which + ': geen voorschrijver in het geheugen');
    assert.equal(app.prescriberId, null, which);
    assert.equal(app.settingsId, null, which);
    assert.equal(app.session, null, which);
  }
});

// --- 0.5.2: handtekening -------------------------------------------------------------------

test('0.5.2: handtekening verplicht, samen met de gegevens in één transactie; logboek zonder inhoud', async () => {
  const dev = device();
  await onboard(dev);
  const app = await unlocked(dev);
  assert.equal(app.state.view, 'ready');
  assert.deepEqual(app.state.signature, Object.assign({}, TEST_SIGNATURE));
  // Wijzigen: gegevens en nieuwe handtekening samen; zonder nieuwe blijft de oude.
  const other = makeTestSignature(60, 20);
  assert.equal(await app.savePrescriber(TEST_PRESCRIBER, other), true);
  assert.equal(app.state.signature.width, 60);
  assert.equal(await app.savePrescriber(Object.assign({}, TEST_PRESCRIBER, { city: 'Andere Teststad' })), true);
  assert.equal(app.state.signature.width, 60, 'zonder nieuwe handtekening blijft de opgeslagen');
  await app.lock();
  dev.open = false;
  const again = await unlocked(dev);
  assert.equal(again.state.signature.width, 60);
  const log = await prescriberLog(dev.backend.disk);
  assert.deepEqual(log.filter((c) => c.kind === 'signature').map((c) => c.action), ['create', 'update']);
  // De onboarding schreef voorschrijver en handtekening in één transactie.
  const first = log.filter((c) => c.kind === 'prescriber' || c.kind === 'signature').slice(0, 2);
  assert.deepEqual(first.map((c) => c.kind + ':' + c.action), ['prescriber:create', 'signature:create']);
  assert.ok(!JSON.stringify(log).includes(TEST_SIGNATURE.png.slice(0, 20)), 'geen plaatje in het logboek');
});

test('0.5.2: ongeldige handtekening geweigerd, niets geschreven', async () => {
  const dev = device();
  await onboard(dev);
  const app = await unlocked(dev);
  const before = canon(dev.backend.disk);
  const bad = [
    Object.assign({}, TEST_SIGNATURE, { width: 41 }),                 // past niet bij de PNG
    Object.assign({}, TEST_SIGNATURE, { type: 'image/jpeg' }),
    Object.assign({}, TEST_SIGNATURE, { png: 'bm90IGVlbiBwbmc=' }),   // geen PNG
    Object.assign({}, TEST_SIGNATURE, { extra: 1 }),
  ];
  for (const sig of bad) {
    assert.equal(await app.savePrescriber(TEST_PRESCRIBER, sig), false);
    assert.equal(app.state.prescriberErrors.signature, 'signature.error.invalid');
  }
  assert.equal(canon(dev.backend.disk), before);
});

test('0.5.2: handtekening gaat mee in de back-up; zonder handtekening eerst de vaste stap', async () => {
  const a = device();
  await onboard(a);
  const { bytes } = await backupOf(a);
  const b = device();
  const app = b.controller();
  await app.start();
  app.goToStep('restore');
  assert.equal(await app.restoreBackup(chosen(bytes), { password: PASSWORD }), true);
  await app.lock();
  b.open = false;
  const opened = await unlocked(b);
  assert.equal(opened.state.view, 'ready');
  assert.deepEqual(opened.state.signature, Object.assign({}, TEST_SIGNATURE));
  // Een opslag met voorschrijver maar zonder handtekening (0.5.0/0.5.1): vaste stap.
  const c = device();
  await onboard(c);
  const x = await unlocked(c);
  await x.queue.run(x.session, (store, s, now) => V.destroyRecordTx(store, s, { id: x.signatureId, now }));
  await x.lock();
  c.open = false;
  const y = await unlocked(c);
  assert.equal(y.state.view, 'prescriber');
  assert.equal(y.state.signature, null);
  assert.equal(y.state.prescriber.name, TEST_PRESCRIBER.name, 'gegevens blijven');
});

test('0.5.2: vergrendelen tijdens het inlezen van de handtekening laat niets in het geheugen', async () => {
  const dev = device();
  await onboard(dev);
  const app = dev.controller();
  await app.start();
  const original = app.readSignature.bind(app);
  app.readSignature = async (session) => {
    const result = await original(session);
    await app.lock();
    return result;
  };
  assert.equal(await app.unlock({ password: PASSWORD }), false);
  assert.equal(app.state.signature, null);
  assert.equal(app.signatureId, null);
});

// --- Bestandskiezer voor de handtekening --------------------------------------

test('bij "Direct" blijft de app open tijdens de bestandskiezer, hooguit 3 minuten, één keer', async () => {
  const dev = timedDevice();
  const app = await readyApp(dev);
  assert.equal(await app.saveSetting('lock.awayMinutes', 0), true);
  // Niet op het scherm van de voorschrijver: geen uitzondering.
  assert.equal(app.armPicker(), false);
  app.showScreen('more', 'prescriber');
  assert.equal(app.armPicker(), true);
  app.hidden();
  assert.equal(app.state.view, 'ready', 'niet direct vergrendeld');
  assert.equal([...dev.timers.values()][0].ms, PICKER_AWAY_MS);
  dev.advance(PICKER_AWAY_MS - 1);
  app.visible();
  assert.equal(app.state.view, 'ready', 'terug binnen 3 minuten');
  // Eén keer: wegwisselen zonder nieuwe tik vergrendelt weer direct.
  app.hidden();
  assert.equal(app.state.view, 'locking');
});

test('na 3 minuten weg, of te laat na de tik, gewoon vergrendelen', async () => {
  const dev = timedDevice();
  const app = await readyApp(dev);
  await app.saveSetting('lock.awayMinutes', 0);
  app.showScreen('more', 'prescriber');
  app.armPicker();
  app.hidden();
  dev.advance(PICKER_AWAY_MS);
  app.visible();
  assert.equal(app.state.view, 'locking', 'te lang weg');

  const dev2 = timedDevice();
  const b = await readyApp(dev2);
  await b.saveSetting('lock.awayMinutes', 0);
  b.showScreen('more', 'prescriber');
  b.armPicker();
  dev2.advance(PICKER_ARM_MS);
  b.hidden();
  assert.equal(b.state.view, 'locking', 'tik te lang geleden');
});

test('een langere eigen wachttijd blijft gelden; ook in de vaste stap', async () => {
  const dev = timedDevice();
  const app = await readyApp(dev);
  await app.saveSetting('lock.awayMinutes', 10);
  app.showScreen('more', 'prescriber');
  app.armPicker();
  app.hidden();
  assert.equal([...dev.timers.values()][0].ms, 10 * MIN);
  app.visible();

  // Vaste stap (opslag zonder handtekening) met "Direct".
  const c = timedDevice();
  await onboard(c);
  const x = await unlocked(c);
  await x.saveSetting('lock.awayMinutes', 0);
  await x.queue.run(x.session, (store, s, now) => V.destroyRecordTx(store, s, { id: x.signatureId, now }));
  await x.lock();
  c.open = false;
  const y = await unlocked(c);
  assert.equal(y.state.view, 'prescriber');
  assert.equal(y.armPicker(), true);
  y.hidden();
  assert.equal(y.state.view, 'prescriber');
  c.advance(60 * 1000);
  y.visible();
  assert.equal(y.state.view, 'prescriber');
});

test('een melding over de handtekening verdwijnt; andere fouten blijven', async () => {
  const dev = device();
  await onboard(dev);
  const app = await unlocked(dev);
  app.set({ prescriberErrors: { signature: 'signature.error.required', big: 'prescriber.error.big' } });
  app.clearSignatureError();
  assert.deepEqual(app.state.prescriberErrors, { big: 'prescriber.error.big' });
});

test('een geannuleerde of gesloten bestandskiezer trekt de uitzondering in', async () => {
  const dev = timedDevice();
  const app = await readyApp(dev);
  await app.saveSetting('lock.awayMinutes', 0);
  app.showScreen('more', 'prescriber');
  assert.equal(app.armPicker(), true);
  app.disarmPicker();                     // kiezer geannuleerd zonder wegzijn
  app.hidden();                           // gewone appwissel daarna
  assert.equal(app.state.view, 'locking', 'direct vergrendeld, geen 3 minuten');
});

// --- Patiënten ------------------------------------------------------------------

async function auditContents(store, secret = { password: PASSWORD }) {
  const { session } = await V.unlock(store, secret);
  const rows = store.audit.slice().sort((a, b) => a.seq - b.seq);
  const out = [];
  let hPrev = C.ZERO_HASH;
  for (const row of rows) {
    out.push(await C.openAudit((await session.subkeys(row.kid)).audit, session.epochOf(row.kid), row, hPrev));
    hPrev = row.h;
  }
  return out;
}

// Zoals het formulier: eerst opslaan; bij een waarschuwing daarna de getoonde
// waarschuwing bevestigen.
async function createConfirmed(app, input, options = { acceptWarnings: true }) {
  if (await app.createPatient(input)) return true;
  if (!Object.keys(app.state.patientWarnings).length) return false;
  return app.createPatient(input, options);
}

const SECOND_PATIENT = Object.freeze({
  family_name: 'Proef', family_prefix: 'van der', initials: 'B.', birth_date: '1975-11-02', relation: 'acquaintance',
});

test('patiënten aanmaken met oplopend nummer; patiënt en teller in één transactie; logboek zonder inhoud', async () => {
  const dev = device();
  await onboard(dev);
  const app = await unlocked(dev);
  assert.deepEqual(app.state.patients, []);
  const before = (await auditContents(dev.backend.disk)).length;
  assert.equal(await createConfirmed(app, Object.assign({ bsn: TEST_BSN_FAILING }, TEST_PATIENT)), true);
  assert.equal(app.state.message.key, 'patient.saved');
  assert.equal(app.state.message.params.number, 'DH000001');
  assert.equal(await app.createPatient(SECOND_PATIENT), true);
  assert.deepEqual(app.state.patients.map((p) => p.data.number), ['DH000002', 'DH000001'], 'op naam: Proef voor Testpersoon');
  const counters = dev.backend.disk.records.filter((r) => r.kind === PATIENT_COUNTER_KIND);
  assert.equal(new Set(counters.map((r) => r.id)).size, 1, 'één teller');
  assert.deepEqual(counters.map((r) => r.version), [1, 2]);
  const audit = await auditContents(dev.backend.disk);
  assert.deepEqual(audit.slice(before).map((c) => c.action + ':' + c.kind), [
    'create:patient', 'create:patient_counter', 'create:patient', 'update:patient_counter',
  ]);
  // Geen naam, geboortedatum of BSN in de opslag of het logboek.
  const raw = canon(dev.backend.disk);
  const log = JSON.stringify(audit);
  for (const secret of ['Testpersoon', '1980-03-12', TEST_BSN_FAILING, 'Proef', 'DH000001']) {
    assert.ok(!raw.includes(secret), 'opslag: ' + secret);
    assert.ok(!log.includes(secret), 'logboek: ' + secret);
  }
});

test('fouten schrijven niets; een waarschuwing alleen met "Toch opslaan"', async () => {
  const dev = device();
  await onboard(dev);
  const app = await unlocked(dev);
  const before = canon(dev.backend.disk);
  assert.equal(await app.createPatient({ family_name: 'Testpersoon' }), false);
  assert.equal(app.state.patientErrors.birth_date, 'patient.error.required');
  assert.equal(app.state.message.key, 'patient.invalid');
  const withBsn = Object.assign({ bsn: TEST_BSN_FAILING }, TEST_PATIENT);
  assert.equal(await app.createPatient(withBsn), false);
  assert.deepEqual(app.state.patientWarnings, { bsn: 'patient.warn.bsn' });
  assert.deepEqual(app.state.patientErrors, {});
  assert.equal(app.state.message.key, 'patient.check');
  assert.equal(canon(dev.backend.disk), before, 'niets geschreven');
  assert.equal(await app.createPatient(withBsn, { acceptWarnings: true }), true);
  assert.deepEqual(app.state.patientWarnings, {});
  assert.equal(app.state.patients[0].data.bsn, TEST_BSN_FAILING);
});

test('wijzigen houdt het nummer; vergrendelen wist de patiënten; na ontgrendelen terug', async () => {
  const dev = device();
  await onboard(dev);
  const app = await unlocked(dev);
  await app.createPatient(TEST_PATIENT);
  const id = app.state.patients[0].id;
  assert.equal(await app.updatePatient(id, Object.assign({}, TEST_PATIENT, { call_name: 'Anna' })), true);
  assert.equal(app.state.message.key, 'patient.updated');
  assert.equal(app.state.patients[0].data.number, 'DH000001');
  assert.equal(app.state.patients[0].data.call_name, 'Anna');
  assert.equal(await app.updatePatient('bestaat-niet', TEST_PATIENT), false);
  await app.lock();
  assert.deepEqual(app.state.patients, [], 'uit het geheugen');
  dev.open = false;
  const again = await unlocked(dev);
  assert.equal(again.state.patients.length, 1);
  assert.equal(again.state.patients[0].id, id);
  assert.equal(again.state.patients[0].data.call_name, 'Anna');
  const versions = dev.backend.disk.records.filter((r) => r.kind === PATIENT_KIND).map((r) => r.version);
  assert.deepEqual(versions, [1, 2]);
});

test('de teller gaat mee in de back-up; na terugzetten telt de app verder', async () => {
  const a = device();
  await onboard(a);
  const app = await unlocked(a);
  await app.createPatient(TEST_PATIENT);
  await app.createPatient(SECOND_PATIENT);
  await app.lock();
  a.open = false;
  const { bytes } = await backupOf(a);
  const b = device();
  const r = b.controller();
  await r.start();
  r.goToStep('restore');
  assert.equal(await r.restoreBackup(chosen(bytes), { password: PASSWORD }), true);
  await r.lock();
  b.open = false;
  const opened = await unlocked(b);
  assert.equal(opened.state.patients.length, 2);
  assert.equal(await createConfirmed(opened, Object.assign({}, TEST_PATIENT, { initials: 'C.' })), true);
  assert.equal(opened.state.message.params.number, 'DH000003');
});

test('vergrendelen tijdens het inlezen van de patiënten laat niets in het geheugen', async () => {
  const dev = device();
  await onboard(dev);
  const first = await unlocked(dev);
  await first.createPatient(TEST_PATIENT);
  await first.lock();
  dev.open = false;
  const app = dev.controller();
  await app.start();
  const original = app.readPatients.bind(app);
  app.readPatients = async (session) => {
    const result = await original(session);
    await app.lock();
    return result;
  };
  assert.equal(await app.unlock({ password: PASSWORD }), false);
  assert.deepEqual(app.state.patients, []);
});

test('alleen ontgrendeld; geen nummer meer vrij geeft een melding', async () => {
  const dev = device();
  await onboard(dev);
  const locked = dev.controller();
  await locked.start();
  assert.equal(await locked.createPatient(TEST_PATIENT), false);
  dev.open = false;
  const app = await unlocked(dev);
  await app.queue.run(app.session, (store, s, now) => V.putRecordsTx(store, s, {
    items: [{ kind: PATIENT_COUNTER_KIND, data: { last: MAX_PATIENT_NUMBER } }], now,
  }));
  const before = canon(dev.backend.disk);
  assert.equal(await app.createPatient(TEST_PATIENT), false);
  assert.equal(app.state.message.key, 'patient.full');
  assert.equal(canon(dev.backend.disk), before);
});

// --- Patiëntnummer en alles wissen ---------------------------------------------------------------------------

async function withTwoPatients() {
  const dev = device();
  await onboard(dev);
  const app = await unlocked(dev);
  assert.equal(await app.createPatient(TEST_PATIENT), true);
  assert.equal(await app.createPatient(SECOND_PATIENT), true);
  const counterId = dev.backend.disk.records.find((r) => r.kind === PATIENT_COUNTER_KIND).id;
  return { dev, app, counterId };
}

async function refusesNewNumber(dev, app) {
  const before = canon(dev.backend.disk);
  assert.equal(await createConfirmed(app, Object.assign({}, TEST_PATIENT, { initials: 'C.' })), false);
  assert.equal(app.state.message.key, 'patient.numberUnsafe');
  assert.equal(canon(dev.backend.disk), before, 'niets geschreven');
  assert.equal(new Set(app.state.patients.map((p) => p.data.number)).size, app.state.patients.length);
}

test('een ongeldige teller geeft geen nummer opnieuw uit', async () => {
  const { dev, app, counterId } = await withTwoPatients();
  await app.queue.run(app.session, (store, s, now) => V.putRecordsTx(store, s, {
    items: [{ id: counterId, kind: PATIENT_COUNTER_KIND, data: { last: '2' } }], now,
  }));
  await refusesNewNumber(dev, app);
});

test('een verwijderde of ontbrekende teller bij bestaande patiënten geeft geen nummer', async () => {
  const a = await withTwoPatients();
  await a.app.queue.run(a.app.session, (store, s, now) => V.deleteRecordTx(store, s, { id: a.counterId, now }));
  await refusesNewNumber(a.dev, a.app);
  const b = await withTwoPatients();
  await b.app.queue.run(b.app.session, (store, s, now) => V.destroyRecordTx(store, s, { id: b.counterId, now }));
  await refusesNewNumber(b.dev, b.app);
});

test('een nummer dat al bestaat, wordt niet opnieuw uitgegeven', async () => {
  const { dev, app, counterId } = await withTwoPatients();
  await app.queue.run(app.session, (store, s, now) => V.putRecordsTx(store, s, {
    items: [{ id: counterId, kind: PATIENT_COUNTER_KIND, data: { last: 1 } }], now,
  }));
  await refusesNewNumber(dev, app);
});

test('alles wissen haalt patiënten en voorschrijver meteen uit het geheugen, ook als het mislukt', async () => {
  const dev = device();
  await onboard(dev);
  const first = await unlocked(dev);
  await first.createPatient(TEST_PATIENT);
  await first.lock();
  dev.open = false;
  let fail;
  const app = dev.controller({
    deleteDatabase: () => new Promise((resolve, reject) => { fail = () => reject(new Error('mislukt')); }),
  });
  await app.start();
  await app.unlock({ password: PASSWORD });
  assert.equal(app.state.patients.length, 1);
  assert.equal(app.state.prescriber.name, TEST_PRESCRIBER.name);
  const erasing = app.eraseAll(ERASE_WORD);
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(app.state.patients, [], 'tijdens het wissen');
  assert.deepEqual(app.state.prescriber, {});
  assert.equal(app.state.signature, null);
  assert.equal(app.prescriberId, null);
  fail();
  assert.equal(await erasing, false);
  assert.equal(app.state.view, 'error');
  assert.deepEqual(app.state.patients, [], 'na het mislukken');
  assert.deepEqual(app.state.prescriber, {});
});

test('namen met accenten in Nederlandse volgorde, gelijke namen op nummer', async () => {
  const dev = device();
  await onboard(dev);
  const app = await unlocked(dev);
  const make = (family, initials) => Object.assign({}, TEST_PATIENT, { family_name: family, initials });
  // Éénproef en Eenproef zijn voor de meerlingcontrole gelijk: bevestigen.
  assert.equal(await createConfirmed(app, make('Zzproef', 'A.')), true);
  assert.equal(await createConfirmed(app, make('Éénproef', 'A.')), true);
  assert.equal(await createConfirmed(app, make('Eenproef', 'A.')), true);
  assert.equal(await createConfirmed(app, make('Aaproef', 'A.')), true);
  assert.deepEqual(app.state.patients.map((p) => p.data.family_name + ' ' + p.data.number), [
    'Aaproef DH000004', 'Éénproef DH000002', 'Eenproef DH000003', 'Zzproef DH000001',
  ]);
});

// Elke controle van het patiëntnummer apart getest, op de opslag van de
// schrijfwachtrij.
test('tellerhistorie houdt het nummer van een vernietigd dossier tegen', async () => {
  const { dev, app, counterId } = await withTwoPatients();
  const second = app.state.patients.find((p) => p.data.number === 'DH000002');
  await app.queue.run(app.session, (store, s, now) => V.destroyRecordTx(store, s, { id: second.id, now }));
  await app.queue.run(app.session, (store, s, now) => V.putRecordsTx(store, s, {
    items: [{ id: counterId, kind: PATIENT_COUNTER_KIND, data: { last: 1 } }], now,
  }));
  // De hoogste bestaande patiënt heeft nummer 1: alleen de historie houdt DH000002 tegen.
  await refusesNewNumber(dev, app);
});

test('vangnet op de hoogste bestaande patiënt, ook met een tellerhistorie die nooit hoger was', async () => {
  const { dev, app, counterId } = await withTwoPatients();
  assert.equal(await createConfirmed(app, Object.assign({}, TEST_PATIENT, { initials: 'D.' })), true);   // DH000003
  await app.queue.run(app.session, (store, s, now) => V.destroyRecordTx(store, s, { id: counterId, now }));
  await app.queue.run(app.session, (store, s, now) => V.putRecordsTx(store, s, {
    items: [{ kind: PATIENT_COUNTER_KIND, data: { last: 1 } }], now,
  }));
  // Nieuwe teller met alleen de stand 1: de historie is in orde, DH000003 bestaat nog.
  await refusesNewNumber(dev, app);
});

test('alles vernietigd, maar het logboek toont eerdere patiënten: niet opnieuw bij DH000001', async () => {
  const dev = device();
  await onboard(dev);
  const app = await unlocked(dev);
  assert.equal(await app.createPatient(TEST_PATIENT), true);
  for (const r of dev.backend.disk.records.filter((x) => x.kind === PATIENT_KIND || x.kind === PATIENT_COUNTER_KIND)) {
    if (dev.backend.store.records.some((x) => x.id === r.id)) {
      await app.queue.run(app.session, (store, s, now) => V.destroyRecordTx(store, s, { id: r.id, now }));
    }
  }
  assert.equal(dev.backend.disk.records.filter((x) => x.kind === PATIENT_KIND || x.kind === PATIENT_COUNTER_KIND).length, 0);
  await refusesNewNumber(dev, app);
});

// --- Openen met view, meerling, meting ---------------------------------------------------

test('een patiënt openen schrijft eerst één regel view, zonder inhoud', async () => {
  const dev = device();
  await onboard(dev);
  const app = await unlocked(dev);
  await app.createPatient(TEST_PATIENT);
  const id = app.state.patients[0].id;
  const before = (await auditContents(dev.backend.disk)).length;
  assert.equal(await app.openPatient(id), true);
  assert.equal(app.state.openPatientId, id);
  assert.deepEqual(app.state.work, { tab: 'dossier', sub: null, form: null });
  let audit = (await auditContents(dev.backend.disk)).slice(before);
  assert.deepEqual(audit.map((c) => [c.action, c.kind, c.record_id, c.version]), [['view', 'patient', id, 1]]);
  assert.ok(!JSON.stringify(audit).includes('Testpersoon'));
  // Wijzigen en terug geeft geen nieuwe regel; opnieuw openen wel.
  app.showPatientForm('edit');
  assert.equal(app.state.work.sub, 'patient-edit');
  assert.equal(await app.updatePatient(id, Object.assign({}, TEST_PATIENT, { call_name: 'Anna' })), true);
  app.closePatient();
  assert.equal(app.state.openPatientId, null);
  assert.equal(app.state.work.sub, 'search', 'sluiten: het zoekscherm (W5)');
  assert.equal(await app.openPatient(id), true);
  audit = (await auditContents(dev.backend.disk)).slice(before);
  assert.deepEqual(audit.map((c) => c.action + ':' + c.version), ['view:1', 'update:2', 'view:2']);
  assert.equal(await app.openPatient('bestaat-niet'), false);
  await app.lock();
  assert.equal(app.state.openPatientId, null);
});

test('openen lukt niet als het logboek niet kan worden geschreven', async () => {
  const dev = device();
  await onboard(dev);
  const app = await unlocked(dev);
  await app.createPatient(TEST_PATIENT);
  const id = app.state.patients[0].id;
  const original = app.queue.run.bind(app.queue);
  app.queue.run = async () => { throw new Error('schrijven mislukt'); };
  assert.equal(await app.openPatient(id), false);
  assert.equal(app.state.openPatientId, null);
  assert.equal(app.state.work.sub, 'search');
  app.queue.run = original;
});

test('mogelijke meerling: waarschuwing; "Meerling" markeert beide in één transactie', async () => {
  const dev = device();
  await onboard(dev);
  const app = await unlocked(dev);
  await app.createPatient(TEST_PATIENT);
  const twin = Object.assign({}, TEST_PATIENT, { family_name: 'tëstpersoon', initials: 'C.' });
  const before = canon(dev.backend.disk);
  assert.equal(await app.createPatient(twin), false);
  assert.deepEqual(app.state.patientWarnings, { twin: 'patient.warn.twin' });
  assert.deepEqual(app.state.patientTwins.map((x) => x.number), ['DH000001']);
  assert.equal(canon(dev.backend.disk), before, 'niets geschreven');
  const auditBefore = (await auditContents(dev.backend.disk)).length;
  assert.equal(await app.createPatient(twin, { acceptWarnings: true, multipleBirth: true }), true);
  const audit = (await auditContents(dev.backend.disk)).slice(auditBefore);
  assert.deepEqual(audit.map((c) => c.action + ':' + c.kind), ['create:patient', 'update:patient_counter', 'update:patient']);
  assert.ok(app.state.patients.every((p) => p.data.multiple_birth === true));
  // Een derde met dezelfde gegevens en de vlag: geen waarschuwing meer tegen de gemarkeerden.
  assert.equal(await app.createPatient(Object.assign({}, twin, { initials: 'D.', multiple_birth: true })), true);
  assert.equal(app.state.patients.length, 3);
});

test('"Geen meerling, toch opslaan" bewaart zonder vlag', async () => {
  const dev = device();
  await onboard(dev);
  const app = await unlocked(dev);
  await app.createPatient(TEST_PATIENT);
  assert.equal(await createConfirmed(app, Object.assign({}, TEST_PATIENT, { initials: 'C.' })), true);
  assert.ok(app.state.patients.every((p) => p.data.multiple_birth === undefined));
  // Wijzigen naar dezelfde gegevens als een ander geeft ook de waarschuwing.
  const other = app.state.patients.find((p) => p.data.initials === 'C.');
  assert.equal(await app.updatePatient(other.id, Object.assign({}, TEST_PATIENT, { initials: 'E.' })), false);
  assert.equal(app.state.patientWarnings.twin, 'patient.warn.twin');
});

test('meting patiënten via de controller (nep-opslag, niets opgeslagen)', async () => {
  const dev = device();
  await onboard(dev);
  const app = dev.controller({ measurePatients: async ({ count }) => ({ buildMs: 1, readMs: count, createMs: 2 }) });
  await app.start();
  await app.unlock({ password: PASSWORD });
  const before = canon(dev.backend.disk);
  assert.equal(await app.measurePatientCount(1000), true);
  assert.deepEqual(app.state.patientMeasurements[1000], { buildMs: 1, readMs: 1000, createMs: 2 });
  assert.equal(await app.measurePatientCount(7), false);
  assert.equal(canon(dev.backend.disk), before);
});

// --- Waarschuwingen bevestigen en overgevoeligheden ----------------------------------------------------------------------------

test('een oude meerlingwaarschuwing markeert geen ander dossier', async () => {
  const dev = device();
  await onboard(dev);
  const app = await unlocked(dev);
  await app.createPatient(TEST_PATIENT);          // A: DH000001, Testpersoon 1980-03-12
  await app.createPatient(SECOND_PATIENT);        // B: DH000002, van der Proef 1975-11-02
  const forA = Object.assign({}, TEST_PATIENT, { initials: 'C.' });
  assert.equal(await app.createPatient(forA), false);
  assert.deepEqual(app.state.patientTwins.map((x) => x.number), ['DH000001']);
  // De invoer verandert zodat hij bij B past; de oude bevestiging mag niets doen.
  const forB = Object.assign({}, SECOND_PATIENT, { initials: 'C.' });
  const before = canon(dev.backend.disk);
  assert.equal(await app.createPatient(forB, { acceptWarnings: true, multipleBirth: true }), false);
  assert.equal(canon(dev.backend.disk), before, 'niets opgeslagen of gemarkeerd');
  assert.deepEqual(app.state.patientTwins.map((x) => x.number), ['DH000002'], 'eerst een nieuwe waarschuwing voor B');
  // Pas de bevestiging van die nieuwe waarschuwing markeert B.
  assert.equal(await app.createPatient(forB, { acceptWarnings: true, multipleBirth: true }), true);
  const flagged = app.state.patients.filter((p) => p.data.multiple_birth).map((p) => p.data.number).sort();
  assert.deepEqual(flagged, ['DH000002', 'DH000003']);
});

test('"Toch opslaan" geldt niet voor een daarna gewijzigd BSN', async () => {
  const dev = device();
  await onboard(dev);
  const app = await unlocked(dev);
  assert.equal(await app.createPatient(Object.assign({ bsn: TEST_BSN_FAILING }, TEST_PATIENT)), false);
  const changed = Object.assign({ bsn: '987654321' }, TEST_PATIENT);   // haalt de 11-proef ook niet
  const before = canon(dev.backend.disk);
  assert.equal(await app.createPatient(changed, { acceptWarnings: true }), false);
  assert.equal(canon(dev.backend.disk), before);
  assert.deepEqual(app.state.patientWarnings, { bsn: 'patient.warn.bsn' });
  assert.equal(await app.createPatient(changed, { acceptWarnings: true }), true);
  assert.equal(app.state.patients[0].data.bsn, '987654321');
});

test('een oude bevestiging na het wissen van de waarschuwing schrijft niets', async () => {
  const dev = device();
  await onboard(dev);
  const app = await unlocked(dev);
  await app.createPatient(TEST_PATIENT);          // A
  await app.createPatient(SECOND_PATIENT);        // B
  const forA = Object.assign({}, TEST_PATIENT, { initials: 'C.' });
  const forB = Object.assign({}, SECOND_PATIENT, { initials: 'C.' });
  const none = Object.assign({}, TEST_PATIENT, { initials: 'C.', birth_date: '1990-01-01' });
  for (const [input, expectTwins] of [[forB, ['DH000002']], [none, []]]) {
    assert.equal(await app.createPatient(forA), false);                 // waarschuwing voor A
    app.clearPatientMessages();                                         // zoals het formulier na een wijziging
    const before = canon(dev.backend.disk);
    assert.equal(await app.createPatient(input, { acceptWarnings: true, multipleBirth: true }), false);
    assert.equal(canon(dev.backend.disk), before, 'opslag ongewijzigd');
    assert.deepEqual(app.state.patientTwins.map((x) => x.number), expectTwins);
    assert.equal(app.state.message.key, expectTwins.length ? 'patient.check' : 'patient.changed');
  }
  assert.ok(app.state.patients.every((p) => p.data.multiple_birth === undefined), 'geen vlag gezet');
  // Zonder bevestiging slaat de invoer zonder kandidaat gewoon op, zonder vlag.
  assert.equal(await app.createPatient(none), true);
  assert.equal(app.state.patients.find((p) => p.data.birth_date === '1990-01-01').data.multiple_birth, undefined);
});

// --- Dossier ----------------------------------------------------------------------

// Een toestel met naslag in het geheugen; de controller krijgt die als naslagStore.
async function dossierApp({ naslag = true } = {}) {
  const dev = device();
  await onboard(dev);
  if (naslag) dev.naslag.docs.set(ICPC_KEY, icpcDocument(testNaslagText(), T0.getTime()));
  const app = dev.controller();
  await app.start();
  await app.icpcLoading;
  await app.unlock({ password: PASSWORD });
  assert.equal(await app.createPatient(TEST_PATIENT), true);
  assert.equal(await app.openPatient(app.state.patients[0].id), true);
  return { dev, app, patientId: app.state.patients[0].id };
}

const HYP_INPUT = Object.freeze({ agent: 'Testmiddel A', reaction: 'Proefreactie', severity: '3', source: 'Proefbron', start_date: '2019-02-03', attention: true });

test('overgevoeligheid toevoegen, wijzigen, corrigeren en afsluiten; logboek zonder inhoud', async () => {
  const { dev, app, patientId } = await dossierApp();
  const before = (await auditContents(dev.backend.disk)).length;
  app.showItemForm(MED_KIND, 'new');
  assert.equal(app.state.work.sub, 'item-form');
  assert.equal(await app.saveItem(HYP_INPUT), true);
  const id = app.state.openItemId;
  assert.equal(app.state.work.sub, 'item');
  assert.equal(app.openItem().data.patient_id, patientId);
  app.showItemForm(MED_KIND, 'edit');
  assert.equal(await app.saveItem({ reaction: 'Andere proefreactie' }), true);
  assert.equal(app.openItem().data.agent, 'Testmiddel A', 'velden die niet op het scherm stonden blijven');
  app.showItemForm(MED_KIND, 'correct');
  assert.equal(await app.saveItem({ start_date: '2019-03-03' }), true);
  assert.equal(app.state.message.key, 'dossier.corrected');
  assert.equal(await app.closeItem('2026-11-25'), true);
  assert.equal(app.openItem().data.end_date, '2026-11-25');
  assert.equal(app.openItem().data.attention, true, 'attentievlag blijft (besluit 13)');
  assert.equal(await app.closeItem('2026-11-25'), false, 'al afgesloten');
  assert.equal(await app.reopenItem(), true, 'heropenen kan ook bij een overgevoeligheid (B1, review PR #65 R3)');
  assert.equal(app.openItem().data.end_date, undefined);
  assert.equal(app.state.message.key, 'dossier.reopened');
  const audit = (await auditContents(dev.backend.disk)).slice(before);
  assert.deepEqual(audit.map((a) => [a.action, a.kind, a.version, a.detail]), [
    ['create', MED_KIND, 1, null], ['update', MED_KIND, 2, null], ['update', MED_KIND, 3, 'correction'], ['update', MED_KIND, 4, null],
    ['update', MED_KIND, 5, null],
  ]);
  const text = JSON.stringify(audit);
  for (const secret of ['Testmiddel', 'Proefreactie', 'Proefbron', '2019-0']) assert.ok(!text.includes(secret), secret);
  assert.ok(audit.every((a) => a.record_id === id));
});

test('soort wisselen bij een nieuwe overgevoeligheid; fouten schrijven niets', async () => {
  const { dev, app } = await dossierApp();
  app.showItemForm(MED_KIND, 'new');
  app.setItemKind(OTHER_KIND);
  assert.equal(app.state.itemForm.kind, OTHER_KIND);
  const before = canon(dev.backend.disk);
  assert.equal(await app.saveItem({ agent: '', start_date: '2030-01-01' }), false);
  assert.deepEqual(app.state.itemErrors, { agent: 'dossier.error.required', start_date: 'dossier.error.date' });
  assert.equal(canon(dev.backend.disk), before);
  assert.equal(await app.saveItem({ agent: 'Proefallergeen', start_date: '2022-07-10', source: 'Proefbron' }), true);
  assert.equal(app.openItem().kind, OTHER_KIND);
  assert.equal(app.openItem().data.source, 'Proefbron', 'bron ook bij overig (#70)');
});

test('episode met ICPC uit de naslag; titel en tabelversie bewaard; afsluiten en heropenen', async () => {
  const { app } = await dossierApp();
  app.showItemForm(EPISODE_KIND, 'new');
  assert.equal(await app.saveItem({ name: 'Eigen proefomschrijving', icpc_code: 'Z01', start_date: '2026-11-25' }), false);
  assert.equal(app.state.itemErrors.icpc_code, 'dossier.error.icpcUnknown');
  assert.equal(await app.saveItem({ name: 'Eigen proefomschrijving', icpc_code: '', start_date: '2026-11-25' }), false);
  assert.equal(app.state.itemErrors.icpc_code, 'dossier.error.required', 'ICPC verplicht (besluit 10)');
  assert.equal(await app.saveItem({ name: 'Eigen proefomschrijving', icpc_code: 'r96', start_date: '2026-11-25', onset_date: '2005-01-01' }), true);
  const ep = app.openItem();
  assert.deepEqual([ep.data.icpc_code, ep.data.icpc_title, ep.data.icpc_version, ep.data.icpc_addition], ['R96', 'Proefklacht luchtweg', 99, undefined]);
  assert.equal(await app.closeItem('2026-11-24'), false, 'einddatum vóór startdatum');
  assert.equal(app.state.itemErrors.end_date, 'dossier.error.endBeforeStart');
  assert.equal(await app.closeItem('2026-11-25'), true);
  assert.equal(await app.reopenItem(), true);
  assert.equal(app.openItem().data.end_date, undefined);
  // Eigen toevoeging: vlag icpc_addition.
  app.showDossier();
  app.showItemForm(EPISODE_KIND, 'new');
  assert.equal(await app.saveItem({ name: 'Proefadvies', icpc_code: 'A45', start_date: '2026-11-25' }), true);
  assert.equal(app.openItem().data.icpc_addition, true);
  // Wijzigen zonder nieuwe code houdt titel en versie.
  app.showItemForm(EPISODE_KIND, 'edit');
  assert.equal(await app.saveItem({ name: 'Ander proefadvies', icpc_code: 'A45' }), true);
  assert.equal(app.openItem().data.icpc_title, 'Proefverrichting advies');
  assert.equal(app.searchIcpc('proefklacht luchtweg')[0].code, 'R96');
});

test('zonder ingeladen ICPC-tabel geen nieuwe episode; inladen via de naslag', async () => {
  const { dev, app } = await dossierApp({ naslag: false });
  assert.equal(app.state.naslag, null);
  app.showItemForm(EPISODE_KIND, 'new');
  const before = canon(dev.backend.disk);
  assert.equal(await app.saveItem({ name: 'Proef', icpc_code: 'R96', start_date: '2026-11-25' }), false);
  assert.equal(app.state.message.key, 'dossier.noIcpc');
  assert.equal(canon(dev.backend.disk), before);
  assert.equal(await app.importNaslag('{"kapot": true}'), false);
  assert.equal(app.state.message.key, 'naslag.invalid');
  assert.equal(await app.importNaslag(testNaslagText()), true);
  assert.equal(app.state.naslag.version, 99);
  assert.equal(app.state.naslag.count, 5);
  assert.equal(app.state.naslag.additions, 1);
  assert.equal(await app.saveItem({ name: 'Proef', icpc_code: 'R96', start_date: '2026-11-25' }), true);
  assert.equal(canon(dev.backend.disk) === before, false);
  assert.ok(!JSON.stringify(dev.backend.disk).includes('Proefklacht'), 'de naslag staat niet in de kluis');
});

test('dossier blijft na vergrendelen bewaard en is na ontgrendelen weer in het geheugen', async () => {
  const { dev, app, patientId } = await dossierApp();
  app.showItemForm(MED_KIND, 'new');
  await app.saveItem(HYP_INPUT);
  await app.lock();
  assert.deepEqual(app.state.dossier, []);
  assert.equal(app.state.openItemId, null);
  dev.open = false;
  const again = dev.controller();
  await again.start();
  await again.icpcLoading;
  assert.equal(again.state.naslag.version, 99, 'de naslag overleeft vergrendelen');
  await again.unlock({ password: PASSWORD });
  assert.equal(again.state.dossier.length, 1);
  assert.equal(again.state.dossier[0].data.patient_id, patientId);
});

test('dossier vernietigen: alle records weg, teller blijft, nummer niet opnieuw', async () => {
  const { dev, app, patientId } = await dossierApp();
  app.showItemForm(MED_KIND, 'new');
  await app.saveItem(HYP_INPUT);
  app.showDossier();
  app.showItemForm(EPISODE_KIND, 'new');
  await app.saveItem({ name: 'Proef', icpc_code: 'R96', start_date: '2026-11-25' });
  const ids = [patientId].concat(app.state.dossier.map((it) => it.id));
  assert.equal(ids.length, 3);
  const before = canon(dev.backend.disk);
  assert.equal(await app.destroyDossier('DH000002'), false);
  assert.equal(app.state.message.key, 'destroy.confirmWrong');
  assert.equal(canon(dev.backend.disk), before);
  const auditBefore = (await auditContents(dev.backend.disk)).length;
  assert.equal(await app.destroyDossier(' dh000001 '), true);
  assert.equal(app.state.work.sub, 'destroyed');
  assert.equal(app.state.destroyedNumber, 'DH000001');
  assert.deepEqual(app.state.patients, []);
  assert.deepEqual(app.state.dossier, []);
  assert.ok(dev.backend.disk.records.every((r) => !ids.includes(r.id)), 'alle versies weg');
  assert.equal(dev.backend.disk.records.filter((r) => r.kind === PATIENT_COUNTER_KIND).length > 0, true, 'teller blijft');
  const audit = (await auditContents(dev.backend.disk)).slice(auditBefore);
  assert.deepEqual(audit.map((a) => a.action), ['destroy', 'destroy', 'destroy']);
  assert.deepEqual(audit.map((a) => a.record_id).sort(), ids.slice().sort());
  assert.ok(audit.every((a) => a.vh === null && a.version === null));
  assert.equal(await app.createPatient(TEST_PATIENT), true);
  assert.equal(app.state.patients[0].data.number, 'DH000002', 'het nummer komt niet terug');
});

test('alles wissen wist ook de naslag op het toestel', async () => {
  const { dev, app } = await dossierApp();
  assert.ok(dev.naslag.docs.size > 0);
  assert.equal(await app.eraseAll(ERASE_WORD), true);
  assert.equal(dev.naslag.docs.size, 0);
  assert.deepEqual(app.state.dossier, []);
});

test('een gegeven van een andere patiënt is niet te openen of te wijzigen', async () => {
  const { app } = await dossierApp();
  app.showItemForm(MED_KIND, 'new');
  await app.saveItem(HYP_INPUT);
  const itemId = app.state.openItemId;
  app.closePatient();
  assert.equal(await app.createPatient(SECOND_PATIENT), true);
  const other = app.state.patients.find((p) => p.data.number === 'DH000002');
  await app.openPatient(other.id);
  app.showItem(itemId);
  assert.notEqual(app.state.work.sub, 'item');
  assert.equal(app.state.openItemId, null);
});

// --- ICPC in de naslag-database --------------------------------------------------------------

async function startedApp(dev) {
  const app = dev.controller();
  assert.equal(app.state.icpcStatus, 'loading');
  await app.start();
  await app.icpcLoading;
  return app;
}

test('ICPC bij het opstarten: uit de naslag-database, anders status none', async () => {
  const dev = device();
  await onboard(dev);
  dev.naslag.docs.set(ICPC_KEY, icpcDocument(testNaslagText({ version: 100 }), 5));
  let app = await startedApp(dev);
  assert.equal(app.state.icpcStatus, 'ready');
  assert.deepEqual([app.state.naslag.version, app.state.naslag.loadedAt], [100, 5]);
  await app.lock();
  dev.open = false;
  dev.naslag.docs.clear();
  app = await startedApp(dev);
  assert.deepEqual([app.state.icpcStatus, app.state.naslag], ['none', null]);
});

test('ICPC: leesfout van de naslag-database geeft status error', async () => {
  const dev = device();
  await onboard(dev);
  dev.naslag.failLoad = true;
  const app = await startedApp(dev);
  assert.deepEqual([app.state.icpcStatus, app.state.naslag], ['error', null]);
});

test('ICPC inladen: in de naslag-database; mislukt opslaan, dan verandert niets', async () => {
  const { dev, app } = await dossierApp({ naslag: false });
  dev.naslag.failSave = true;
  assert.equal(await app.importNaslag(testNaslagText()), false);
  assert.equal(app.state.message.key, 'naslag.storage');
  assert.deepEqual([app.state.naslag, app.state.busy], [null, false]);
  dev.naslag.failSave = false;
  assert.equal(await app.importNaslag(testNaslagText()), true);
  assert.equal(app.state.icpcStatus, 'ready');
  assert.equal(dev.naslag.docs.get(ICPC_KEY).loaded_at, T0.getTime());
});

// --- Afsluiten en heropenen, ICPC-titel, nieuwe versie zoeken -------------------------------------------------------------------------------

test('afsluiten zonder einddatum schrijft niets', async () => {
  const { dev, app } = await dossierApp();
  app.showItemForm(MED_KIND, 'new');
  await app.saveItem(HYP_INPUT);
  const before = canon(dev.backend.disk);
  for (const empty of ['', '   ', undefined]) {
    assert.equal(await app.closeItem(empty), false);
    assert.deepEqual(app.state.itemErrors, { end_date: 'dossier.error.required' });
    assert.equal(app.state.message.key, 'dossier.invalid');
  }
  assert.equal(canon(dev.backend.disk), before, 'geen nieuwe versie en geen logregel');
  assert.equal(app.openItem().data.end_date, undefined);
});

test('bewaarde ICPC-titel en versie blijven; opnieuw kiezen neemt de ingeladen tabel over', async () => {
  const { app } = await dossierApp();
  app.showItemForm(EPISODE_KIND, 'new');
  assert.equal(await app.saveItem({ name: 'Eigen proefomschrijving', icpc_code: 'R96', start_date: '2026-11-25' }), true);
  // Een nieuwere tabel met een andere titel voor dezelfde code.
  const newer = JSON.parse(testNaslagText());
  newer.version = 100;
  newer.entries = newer.entries.map(([c, tl]) => (c === 'R96' ? [c, 'Hernoemde proefklacht'] : [c, tl]));
  newer.additions = [];
  assert.equal(await app.importNaslag(JSON.stringify(newer)), true);
  // Alleen de tekst corrigeren: het bewaarde paar blijft.
  app.showItemForm(EPISODE_KIND, 'correct');
  assert.equal(await app.saveItem({ name: 'Verbeterde proefomschrijving', icpc_code: 'R96', icpc_reselect: false }), true);
  let d = app.openItem().data;
  assert.deepEqual([d.icpc_title, d.icpc_version], ['Proefklacht luchtweg', 99]);
  // Dezelfde code bewust opnieuw gekozen: titel en versie samen uit de nieuwe tabel.
  app.showItemForm(EPISODE_KIND, 'edit');
  assert.equal(await app.saveItem({ icpc_code: 'R96', icpc_reselect: true }), true);
  d = app.openItem().data;
  assert.deepEqual([d.icpc_title, d.icpc_version, d.icpc_addition], ['Hernoemde proefklacht', 100, undefined]);
  assert.equal(d.name, 'Verbeterde proefomschrijving', 'de eigen tekst blijft');
});

test('einddatum van een afgesloten gegeven is aan te passen, niet leeg te maken', async () => {
  const { dev, app } = await dossierApp();
  app.showItemForm(MED_KIND, 'new');
  await app.saveItem(HYP_INPUT);
  assert.equal(await app.closeItem('2026-11-20'), true);
  for (const mode of ['edit', 'correct']) {
    app.showItemForm(MED_KIND, mode);
    const before = canon(dev.backend.disk);
    assert.equal(await app.saveItem({ end_date: '' }), false, mode);
    assert.deepEqual(app.state.itemErrors, { end_date: 'dossier.error.required' });
    assert.equal(canon(dev.backend.disk), before);
  }
  app.showItemForm(MED_KIND, 'correct');
  assert.equal(await app.saveItem({ end_date: '2026-11-21' }), true);
  assert.equal(app.openItem().data.end_date, '2026-11-21');
  // Heropenen alleen met de eigen knop.
  assert.equal(await app.reopenItem(), true);
  assert.equal(app.openItem().data.end_date, undefined);
});

// --- Proef 0.7.0 -----------------------------------------------------------------------------------

test('op het vergrendelscherm hooguit eens per 15 minuten zoeken naar een nieuwe versie', () => {
  const t0 = T0.getTime();
  assert.equal(updateCheckDue(null, t0), true, 'de eerste keer altijd');
  assert.equal(updateCheckDue(t0, t0 + 1000), false);
  assert.equal(updateCheckDue(t0, t0 + UPDATE_CHECK_MS - 1), false);
  assert.equal(updateCheckDue(t0, t0 + UPDATE_CHECK_MS), true);
  assert.equal(updateCheckDue(t0, t0 - 1000), true, 'klok teruggezet: opnieuw zoeken');
});

test('een mislukte poging zet de wachttijd van 15 minuten niet in gang', () => {
  const t0 = T0.getTime();
  // Alleen een mislukte poging: na UPDATE_RETRY_MS (1 minuut) mag het opnieuw, niet pas na 15.
  assert.equal(updateCheckDue(null, t0 + 1000, t0), false, 'niet meteen opnieuw (geen lus)');
  assert.equal(updateCheckDue(null, t0 + UPDATE_RETRY_MS, t0), true, 'verbinding hersteld: na een minuut opnieuw');
  assert.ok(UPDATE_RETRY_MS < UPDATE_CHECK_MS);
  // Na een gelukte controle blijft de grens van eens per 15 minuten.
  assert.equal(updateCheckDue(t0, t0 + UPDATE_RETRY_MS, null), false);
  assert.equal(updateCheckDue(t0, t0 + UPDATE_CHECK_MS, null), true);
  // Gelukt en daarna mislukt: beide wachttijden gelden.
  assert.equal(updateCheckDue(t0, t0 + UPDATE_CHECK_MS, t0 + UPDATE_CHECK_MS - 1000), false);
});


// --- Navigatie, dossieroverzicht, Dossier log en back-up controleren ------------------

test('tabbladen Dossier, SOEP, Medicatie en Meer; oude tabbladen vallen terug op Dossier', () => {
  assert.deepEqual(WORK_TABS, ['dossier', 'soep', 'medication', 'more']);
  assert.deepEqual(normalizeWork({ tab: 'patients', sub: 'patient' }), { tab: 'dossier', sub: 'search', form: null });
  assert.deepEqual(normalizeWork({ tab: 'dossier', sub: 'patient' }), { tab: 'dossier', sub: null, form: null });
  assert.deepEqual(normalizeWork({ tab: 'settings', sub: 'password' }), { tab: 'dossier', sub: 'password', form: null });
  for (const sub of ['search', 'patients', 'general', 'data', 'file-check', 'overview', 'dossier-log']) {
    assert.equal(normalizeWork({ tab: 'more', sub }).sub, sub);
  }
});

test('laatst geopende patiënten, nieuwste eerst, hooguit 10; na ontgrendelen uit het logboek', async () => {
  const dev = device();
  await onboard(dev);
  const app = await unlocked(dev);
  const ids = [];
  for (let i = 0; i < RECENT_PATIENTS + 2; i++) {
    assert.equal(await createConfirmed(app, Object.assign({}, TEST_PATIENT, { family_name: 'Proef' + String.fromCharCode(65 + i) })), true);
  }
  for (const p of app.state.patients) ids.push(p.id);
  assert.deepEqual(app.state.recentPatients, []);
  for (const id of ids) {
    dev.now = new Date(dev.now.getTime() + 60000);
    assert.equal(await app.openPatient(id), true);
  }
  assert.equal(await app.openPatient(ids[3]), true, 'opnieuw openen zet hem vooraan');
  const expected = [ids[3]].concat(ids.slice().reverse().filter((x) => x !== ids[3])).slice(0, RECENT_PATIENTS);
  assert.deepEqual(app.state.recentPatients.map((r) => r.id), expected);
  app.closePatient();
  assert.equal(app.state.openPatientId, null);
  assert.deepEqual([app.state.work.tab, app.state.work.sub], ['dossier', 'search']);
  await app.lock();
  assert.deepEqual(app.state.recentPatients, [], 'uit het geheugen');
  dev.open = false;
  const again = await unlocked(dev);
  assert.deepEqual(again.state.recentPatients.map((r) => r.id), expected, 'zelfde volgorde uit de regels view');
  assert.ok(again.state.recentPatients.every((r) => typeof r.ts === 'string'));
});

test('een vernietigd dossier verdwijnt uit laatst geopend', async () => {
  const { app, patientId } = await dossierApp();
  assert.deepEqual(app.state.recentPatients.map((r) => r.id), [patientId]);
  app.showDestroy();
  assert.equal(await app.destroyDossier(app.state.patients[0].data.number), true);
  assert.deepEqual(app.state.recentPatients, []);
  assert.deepEqual([app.state.work.tab, app.state.work.sub], ['dossier', 'destroyed']);
});

test('afdrukken schrijft eerst één regel print zonder inhoud; mislukt dat, dan geen afdruk', async () => {
  const { dev, app, patientId } = await dossierApp();
  app.showOverview();
  assert.equal(app.state.work.sub, 'overview');
  const before = (await auditContents(dev.backend.disk)).length;
  assert.equal(await app.printOverview('poster'), false, 'onbekende soort');
  assert.equal(await app.printOverview('summary'), true);
  assert.equal(await app.printOverview('full'), true);
  const audit = (await auditContents(dev.backend.disk)).slice(before);
  assert.deepEqual(audit.map((a) => [a.action, a.kind, a.record_id, a.version, a.detail]), [
    ['print', PATIENT_KIND, patientId, 1, null], ['print', PATIENT_KIND, patientId, 1, null],
  ]);
  assert.ok(!JSON.stringify(audit).includes('Testpersoon'));
  // Schrijven mislukt: geen afdruk.
  const queue = app.queue;
  const run = queue.run.bind(queue);
  queue.run = async () => { throw new Error('schijf vol'); };
  assert.equal(await app.printOverview('full'), false);
  queue.run = run;
  app.closePatient();
  assert.equal(await app.printOverview('full'), false, 'zonder geopende patiënt');
});

test('dossier log toont alleen regels van deze patiënt, nieuwste eerst; bekijken schrijft niets', async () => {
  const { dev, app, patientId } = await dossierApp();
  app.showItemForm(MED_KIND, 'new');
  assert.equal(await app.saveItem(HYP_INPUT), true);
  const itemId = app.state.openItemId;
  assert.equal(await createConfirmed(app, SECOND_PATIENT), true);
  const other = app.state.patients.find((p) => p.id !== patientId).id;
  assert.equal(await app.openPatient(other), true);
  assert.equal(await app.openPatient(patientId), true);
  const before = canon(dev.backend.disk);
  assert.equal(await app.openLoaded('dossier-log'), true);
  assert.equal(app.state.work.sub, 'dossier-log');
  const log = app.state.dossierLog;
  assert.deepEqual(log.entries.map((e) => [e.action, e.record_id]), [
    ['view', patientId], ['create', itemId], ['view', patientId], ['create', patientId],
  ]);
  assert.equal(log.next, null);
  assert.deepEqual(canon(dev.backend.disk), before, 'bekijken komt niet in het logboek');
  app.showDossier();
  assert.equal(app.state.dossierLog, null);
});

test('dossier log per 50 regels met meer laden', async () => {
  const { app, patientId } = await dossierApp();
  for (let i = 0; i < 60; i++) assert.equal(await app.openPatient(patientId), true);
  assert.equal(await app.openLoaded('dossier-log'), true);
  assert.equal(app.state.dossierLog.entries.length, V.AUDIT_PAGE_SIZE);
  assert.notEqual(app.state.dossierLog.next, null);
  assert.equal(await app.moreDossierLog(), true);
  assert.equal(app.state.dossierLog.entries.length, 62, '61 keer view en 1 keer create');
  assert.equal(app.state.dossierLog.next, null);
  assert.equal(await app.moreDossierLog(), false);
});

test('bewaartermijn 20 jaar na de laatste wijziging van patiënt of gegeven', async () => {
  const { dev, app } = await dossierApp();
  assert.equal(app.retentionDate(), '2046-11-25');
  dev.now = new Date('2027-03-04T10:00:00.000Z');
  app.showItemForm(MED_KIND, 'new');
  assert.equal(await app.saveItem(HYP_INPUT), true);
  assert.equal(app.retentionDate(), '2047-03-04');
  app.closePatient();
  assert.equal(app.retentionDate(), null);
});

test('back-up controleren vanuit Meer → Gegevens schrijft niets', async () => {
  const dev = device();
  await onboard(dev);
  const { app, bytes } = await backupOf(dev);
  app.closeBackup();
  app.showScreen('more', 'file-check');
  assert.equal(app.pickerScreenOpen(), true, 'bestand kiezen vergrendelt niet meteen');
  const before = canon(dev.backend.disk);
  assert.equal(await app.checkFile(chosen(bytes), { password: PASSWORD }), true);
  assert.equal(app.state.message.key, 'fileCheck.ok');
  assert.equal(app.state.fileCheck.ok, true);
  assert.equal(await app.checkFile(chosen(bytes), { password: PASSWORD2 }), false);
  const damaged = bytes.slice();
  damaged[Math.floor(damaged.length / 2)] ^= 1;
  await app.checkFile(chosen(damaged), { password: PASSWORD });
  assert.equal(app.state.view, 'ready', 'een beschadigd bestand stopt de app niet');
  assert.deepEqual(canon(dev.backend.disk), before, 'geen regel in het logboek (besluit 7)');
});

test('schermen die even naar de achtergrond mogen (bestand kiezen, afdrukken)', async () => {
  const { app } = await dossierApp();
  const open = (tab, sub) => { app.showScreen(tab, sub); return app.pickerScreenOpen(); };
  assert.equal(open('dossier', 'overview'), true);
  assert.equal(open('more', 'general'), true);
  assert.equal(open('more', 'file-check'), true);
  assert.equal(open('more', 'prescriber'), true);
  assert.equal(open('more', null), false);
  assert.equal(open('dossier', null), false);
});

test('dossier log precies 50 per keer bij gemengde regels, zonder dubbelen of gaten', async () => {
  const { app, patientId } = await dossierApp();
  assert.equal(await createConfirmed(app, SECOND_PATIENT), true);
  const other = app.state.patients.find((p) => p.id !== patientId).id;
  // Na de regels van het inrichten: om en om, dan een blok van de ene patiënt.
  for (let i = 0; i < 30; i++) {
    assert.equal(await app.openPatient(other), true);
    assert.equal(await app.openPatient(patientId), true);
  }
  for (let i = 0; i < 49; i++) assert.equal(await app.openPatient(patientId), true);
  assert.equal(await app.openPatient(other), true);
  assert.equal(await app.openPatient(patientId), true);
  const all = [];
  const page = await V.readAuditPage(app.backend.store, app.session, { limit: 100000 });
  for (const e of page.entries) if (e.record_id === patientId) all.push(e.seq);
  assert.equal(await app.openLoaded('dossier-log'), true);
  assert.equal(app.state.dossierLog.entries.length, 50);
  assert.notEqual(app.state.dossierLog.next, null);
  while (app.state.dossierLog.next !== null) assert.equal(await app.moreDossierLog(), true);
  const seqs = app.state.dossierLog.entries.map((e) => e.seq);
  assert.deepEqual(seqs, all, 'zelfde regels, nieuwste eerst');
  assert.equal(new Set(seqs).size, seqs.length);
});

// --- E5b: terug waar je was, back-up bevestigen, eerdere versies ----

async function relock(dev, app, extra = {}) {
  await app.lock();
  dev.open = false;
  const again = dev.controller(extra);
  await again.start();
  return again;
}

test('terug bij de patiënt en het gegeven, met eerst een nieuwe regel view; formulieren worden het gegeven', async () => {
  const { dev, app, patientId } = await dossierApp();
  app.showItemForm(MED_KIND, 'new');
  assert.equal(await app.saveItem(HYP_INPUT), true);
  const itemId = app.state.openItemId;
  app.showItemForm(MED_KIND, 'edit');
  app.setWorkField('reaction', 'verzonnen halve invoer');
  const before = (await auditContents(dev.backend.disk)).length;
  const again = await relock(dev, app);
  assert.equal(await again.unlock({ password: PASSWORD }), true);
  assert.deepEqual(again.state.work, { tab: 'dossier', sub: 'item', form: null }, 'bewerken → het gegeven (W2)');
  assert.deepEqual([again.state.openPatientId, again.state.openItemId], [patientId, itemId]);
  assert.equal(again.state.recentPatients[0].id, patientId);
  const audit = (await auditContents(dev.backend.disk)).slice(before);
  assert.deepEqual(audit.slice(-2).map((a) => [a.action, a.record_id]), [['unlock', null], ['view', patientId]], 'view na unlock (W4)');
  assert.ok(!JSON.stringify(dev.backend.disk.meta.work_state).includes('verzonnen'));

  // Eerdere versies → terug bij het gegeven; Persoonsgegevens blijven Persoonsgegevens.
  assert.equal(await again.openLoaded('versions', 'item'), true);
  assert.equal(again.state.work.sub, 'versions');
  const third = await relock(dev, again);
  await third.unlock({ password: PASSWORD });
  assert.deepEqual([third.state.work.sub, third.state.openItemId], ['item', itemId]);
  third.showScreen('dossier', 'patient-data');
  const fourth = await relock(dev, third);
  await fourth.unlock({ password: PASSWORD });
  assert.deepEqual([fourth.state.work.sub, fourth.state.openPatientId, fourth.state.openItemId], ['patient-data', patientId, null]);
});

test('mislukt de regel view, dan het zoekscherm zonder patiënt; met de herstelsleutel altijd het zoekscherm', async () => {
  const { dev, app, patientId } = await dossierApp();
  app.showScreen('dossier', 'patient-data');
  const again = await relock(dev, app);
  const original = again.queue.run.bind(again.queue);
  let calls = 0;
  again.queue.run = async (...args) => {
    calls += 1;
    if (calls > 1) throw new Error('schrijven mislukt');
    return original(...args);
  };
  assert.equal(await again.unlock({ password: PASSWORD }), true);
  assert.equal(calls, 2, 'unlock en daarna view');
  assert.deepEqual(again.state.work, { tab: 'dossier', sub: 'search', form: null });
  assert.equal(again.state.openPatientId, null);
  again.queue.run = original;
  // Vergrendelen bewaart nu het zoekscherm; daarna geen patiënt meer.
  const third = await relock(dev, again);
  await third.unlock({ password: PASSWORD });
  assert.equal(third.state.openPatientId, null);
  assert.ok(patientId);
});

test('planRestore: ongeldig, verlopen, onbekende patiënt of gegeven en schermen in Meer', () => {
  const now = T0.getTime();
  const at = (ms) => new Date(now - ms).toISOString();
  const patients = [{ id: 'p1' }];
  const dossier = [{ id: 'i1', data: { patient_id: 'p1' } }, { id: 'i2', data: { patient_id: 'p2' } }];
  const plan = (entry) => planRestore(Object.assign({ saved_at: at(MIN), patient_id: null, item_id: null }, entry), { now, patients, dossier });
  const start = { work: { tab: 'dossier', sub: 'search', form: null }, patientId: null, itemId: null };
  assert.deepEqual(planRestore(null, { now, patients, dossier }), start);
  assert.deepEqual(plan({ tab: 'more', sub: 'about', saved_at: at(8 * 60 * MIN) }), start, '8 uur is te laat');
  assert.deepEqual(plan({ tab: 'more', sub: 'about', saved_at: new Date(now + MIN).toISOString() }), start, 'toekomst');
  assert.deepEqual(plan({ tab: 'more', sub: 'onbekend' }), start);
  assert.deepEqual(plan({ tab: 'dossier', sub: 'item', patient_id: 'p9', item_id: 'i1' }), start, 'onbekende patiënt');
  assert.deepEqual(plan({ tab: 'dossier', sub: 'item', patient_id: 'p1', item_id: 'i2' }).itemId, null, 'gegeven van een ander');
  assert.deepEqual(plan({ tab: 'dossier', sub: 'item-form', patient_id: 'p1', item_id: 'i1' }),
    { work: { tab: 'dossier', sub: 'item', form: null }, patientId: 'p1', itemId: 'i1' });
  assert.deepEqual(plan({ tab: 'more', sub: 'password' }).work, { tab: 'more', sub: 'general', form: null });
  assert.deepEqual(plan({ tab: 'more', sub: 'backup' }).work, { tab: 'more', sub: 'data', form: null });
  assert.deepEqual(plan({ tab: 'more', sub: 'destroy', patient_id: 'p1' }), { work: { tab: 'more', sub: null, form: null }, patientId: 'p1', itemId: null });
});

test('bevestigen pas na downloaden of delen, één keer; verify_backup confirmed en backup_confirmed_at', async () => {
  const dev = device();
  await onboard(dev);
  const app = await unlocked(dev);
  assert.equal(app.state.backupConfirmedAt, null);
  assert.equal(await app.makeBackup({ appVersion: '0.8.0' }), true);
  const id = app.state.backup.id;
  const before = canon(dev.backend.disk);
  assert.equal(await app.confirmBackup(id), false, 'nog niet gedownload');
  assert.equal(canon(dev.backend.disk), before);
  app.backupSaved(id);
  assert.equal(await app.confirmBackup('ander-id'), false);
  dev.now = new Date(T0.getTime() + MIN);
  assert.equal(await app.confirmBackup(id), true);
  assert.equal(app.state.backup.confirmed, true);
  assert.equal(app.state.backupConfirmedAt, dev.now.getTime());
  assert.equal(dev.backend.disk.meta.backup_confirmed_at, dev.now.toISOString());
  assert.equal(app.state.message.key, 'backup.confirmedDone');
  assert.deepEqual((await auditActions(dev.backend.disk)).slice(-3), ['export', 'verify_backup:equal', 'verify_backup:confirmed']);
  assert.equal(await app.confirmBackup(id), false, 'één keer');
  // Een nieuwe back-up is weer onbevestigd; de vorige bevestiging blijft in meta.
  assert.equal(await app.makeBackup({ appVersion: '0.8.0' }), true);
  assert.equal(app.state.backup.confirmed, false);
  await app.lock();
  const again = await unlocked(dev);
  assert.equal(again.state.backupConfirmedAt, dev.now.getTime());
});

test('eerdere versies nieuwste eerst met de soort wijziging; bekijken schrijft niets', async () => {
  const { dev, app, patientId } = await dossierApp();
  app.showItemForm(EPISODE_KIND, 'new');
  assert.equal(await app.saveItem({ name: 'Eigen proefomschrijving', icpc_code: 'R96', start_date: '2026-11-25' }), true);
  const id = app.state.openItemId;
  assert.equal(app.versionCount(id), 1);
  app.showItemForm(EPISODE_KIND, 'edit');
  assert.equal(await app.saveItem({ name: 'Andere proefomschrijving' }), true);
  app.showItemForm(EPISODE_KIND, 'correct');
  assert.equal(await app.saveItem({ start_date: '2026-11-24' }), true);
  assert.equal(await app.closeItem('2026-11-25'), true);
  assert.equal(await app.reopenItem(), true);
  assert.equal(app.versionCount(id), 5);
  const before = canon(dev.backend.disk);
  assert.equal(await app.openLoaded('versions', 'item'), true);
  assert.equal(canon(dev.backend.disk), before, 'niets in het logboek (V4)');
  const v = app.state.versions;
  assert.deepEqual([v.id, v.kind, v.target], [id, EPISODE_KIND, 'item']);
  assert.deepEqual(v.list.map((x) => [x.version, x.type]), [[5, 'reopened'], [4, 'closed'], [3, 'corrected'], [2, 'updated'], [1, 'created']]);
  assert.equal(v.list[4].data.name, 'Eigen proefomschrijving');
  assert.equal(app.state.work.sub, 'versions');
  assert.equal(await app.openLoaded('versions', 'onzin'), false);
  // Persoonsgegevens; sluiten van de patiënt haalt de versies uit het geheugen.
  app.showScreen('dossier', 'patient-data');
  assert.equal(await app.openLoaded('versions', 'patient'), true);
  assert.deepEqual([app.state.versions.id, app.state.versions.target, app.state.versions.list.length], [patientId, 'patient', app.versionCount(patientId)]);
  app.closePatient();
  assert.equal(app.state.versions, null);
  assert.equal(await app.openLoaded('versions', 'patient'), false, 'zonder patiënt');
  await app.lock();
  assert.equal(app.state.versions, null);
});

test('de werkstand bewaart alleen het gegeven van het actieve scherm', async () => {
  const { dev, app, patientId } = await dossierApp();
  app.showItemForm(MED_KIND, 'new');
  assert.equal(await app.saveItem(HYP_INPUT), true);
  const itemId = app.state.openItemId;
  // Via het lint naar Dossier, dan Eerdere versies van de persoonsgegevens.
  app.showScreen('dossier', null);
  app.showScreen('dossier', 'patient-data');
  assert.equal(await app.openLoaded('versions', 'patient'), true);
  assert.equal(app.workEntry().item_id, null);
  const again = await relock(dev, app);
  await again.unlock({ password: PASSWORD });
  assert.deepEqual([again.state.work.sub, again.state.openPatientId, again.state.openItemId], ['patient-data', patientId, null]);
  // Een nieuw gegeven invoeren na een geopend gegeven: terug in de dossierlijst, niet bij het oude gegeven.
  again.state.openItemId = itemId;
  again.showItemForm(MED_KIND, 'new');
  assert.equal(again.workEntry().item_id, null);
  const third = await relock(dev, again);
  await third.unlock({ password: PASSWORD });
  assert.deepEqual([third.state.work.sub, third.state.openItemId], [null, null]);
  // Wijzigen en de eigen versies van het gegeven houden het gegeven wel vast.
  third.state.openItemId = itemId;
  third.showScreen('dossier', 'item');
  third.showItemForm(MED_KIND, 'edit');
  assert.equal(third.workEntry().item_id, itemId);
  third.showScreen('dossier', 'item');
  assert.equal(await third.openLoaded('versions', 'item'), true);
  assert.equal(third.workEntry().item_id, itemId);
  await third.lock();
});

test('wie Eerdere versies verlaat, laat de versies los; ook vóór vernietigen', async () => {
  const { app } = await dossierApp();
  app.showScreen('dossier', 'patient-data');
  assert.equal(await app.openLoaded('versions', 'patient'), true);
  assert.ok(app.state.versions);
  app.showScreen('dossier', null);   // via het lint
  assert.equal(app.state.versions, null);
  app.showScreen('dossier', 'patient-data');
  assert.equal(await app.openLoaded('versions', 'patient'), true);
  const number = app.state.patients[0].data.number;
  app.showScreen('dossier', 'destroy');
  assert.equal(app.state.versions, null);
  assert.equal(await app.destroyDossier(number), true);
  assert.equal(app.state.versions, null);
  assert.equal(app.state.work.sub, 'destroyed');
});

test('terug vanuit het zoekscherm leest Eerdere versies opnieuw in, voor het eigen doel', async () => {
  const { dev, app, patientId } = await dossierApp();
  app.showItemForm(MED_KIND, 'new');
  assert.equal(await app.saveItem(HYP_INPUT), true);
  const itemId = app.state.openItemId;
  for (const target of ['item', 'patient']) {
    app.showScreen('dossier', target === 'item' ? 'item' : 'patient-data');
    assert.equal(await app.openLoaded('versions', target), true);
    const before = canon(dev.backend.disk);
    const screen = app.currentScreen();
    assert.deepEqual(screen, { tab: 'dossier', sub: 'versions', versions: target });
    app.showSub('search');                       // het loepje
    assert.equal(app.state.versions, null, 'uit het geheugen (R2)');
    assert.equal(await app.returnTo(screen), true);
    assert.equal(app.state.work.sub, 'versions');
    assert.deepEqual([app.state.versions.target, app.state.versions.id], [target, target === 'item' ? itemId : patientId]);
    assert.equal(canon(dev.backend.disk), before, 'opnieuw inlezen schrijft niets');
  }
  // Gegeven niet meer geopend: naar de persoonsgegevens in plaats van een leeg scherm.
  app.showScreen('dossier', 'item');
  assert.equal(await app.openLoaded('versions', 'item'), true);
  const screen = app.currentScreen();
  app.showSub('search');
  app.state.openItemId = null;
  assert.equal(await app.returnTo(screen), false);
  assert.deepEqual([app.state.work.sub, app.state.versions], ['patient-data', null]);
  // Andere schermen: alleen het scherm terug.
  assert.equal(await app.returnTo({ tab: 'more', sub: 'about', versions: null }), true);
  assert.deepEqual([app.state.work.tab, app.state.work.sub], ['more', 'about']);
});

// De vaste regel geldt bij iedere melding (subscribe), niet alleen na
// elke stap. Afwijkingen worden verzameld en aan het eind van de test getoond.
function watchRule(app, rule) {
  const broken = [];
  app.subscribe(() => {
    try { rule(app, 'melding'); } catch (err) { if (broken.length < 5) broken.push(err.message); }
  });
  return () => assert.deepEqual(broken, [], 'vaste regel bij iedere melding');
}

// Bij een melding mag de inhoud nog leeg zijn (laden); elders is hij leeg.
function logRuleLoading(app, label) {
  const sub = app.state.work.sub;
  if (sub !== 'dossier-log') assert.equal(app.state.dossierLog, null, label + ': dossier log op scherm ' + sub);
  if (sub !== 'audit') assert.equal(app.state.audit, null, label + ': logboek op scherm ' + sub);
  assert.equal(sub === 'audit', app.auditOpen, label + ': auditOpen op scherm ' + sub);
}

// Vaste regel van Eerdere versies: op het scherm zijn de
// versies gezet (list null tijdens het laden), elders zijn ze null.
function versionsRule(app, label) {
  const on = app.state.work.sub === 'versions';
  const vs = app.state.versions;
  assert.equal(on, vs !== null, label + ': scherm ' + on + ', versies ' + JSON.stringify(vs && vs.target));
  if (vs) assert.ok(['item', 'patient'].includes(vs.target) && typeof vs.id === 'string', label + ': doel');
}

function deferredSubkeys(app) {
  const original = app.session.subkeys.bind(app.session);
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  app.session.subkeys = async (...args) => { await gate; return original(...args); };
  return () => { release(); app.session.subkeys = original; };
}

test('één route voor Eerdere versies; de vaste regel geldt na elke route', async () => {
  const { dev, app, patientId } = await dossierApp();
  app.showItemForm(MED_KIND, 'new');
  assert.equal(await app.saveItem(HYP_INPUT), true);
  const itemId = app.state.openItemId;
  const checkEach = watchRule(app, versionsRule);
  const step = async (label, fn) => { await fn(); versionsRule(app, label); };
  const versionsOpen = (target) => app.state.work.sub === 'versions' && app.state.versions.target === target && app.state.versions.list !== null;

  // 1. Rechtstreeks openen, en het scherm is niet via showScreen te openen.
  await step('openen gegeven', async () => assert.equal(await app.openLoaded('versions', 'item'), true));
  assert.ok(versionsOpen('item'));
  await step('showScreen naar versies', async () => { app.showScreen('dossier', 'item'); app.showScreen('dossier', 'versions'); });
  assert.equal(app.state.work.sub, 'item', 'showScreen weigert het versiescherm');
  await step('openen persoonsgegevens', async () => { app.showScreen('dossier', 'patient-data'); assert.equal(await app.openLoaded('versions', 'patient'), true); });
  await step('terugknop', async () => app.showSub('patient-data'));
  await step('lint', async () => { await app.openLoaded('versions', 'patient'); app.showScreen('soep', null); app.showScreen('dossier', null); });

  // 2. Via het loepje terug, bij de persoonsgegevens en bij een gegeven.
  for (const [target, parent] of [['patient', 'patient-data'], ['item', 'item']]) {
    app.state.openItemId = itemId;
    app.showScreen('dossier', parent);
    await step('openen ' + target, async () => assert.equal(await app.openLoaded('versions', target), true));
    const screen = app.currentScreen();
    await step('loepje ' + target, async () => app.showSub('search'));
    await step('terug ' + target, async () => assert.equal(await app.returnTo(screen), true));
    assert.ok(versionsOpen(target));
    assert.equal(app.state.versions.id, target === 'item' ? itemId : patientId);
  }

  // 3. Een gewone leesfout, bij openen en tijdens het terugkeren: terug naar het eigen scherm, met de melding.
  const original = app.session.subkeys.bind(app.session);
  const failRead = () => { app.session.subkeys = async () => { throw new Error('leesfout'); }; };
  app.showScreen('dossier', 'item');
  failRead();
  await step('leesfout bij openen', async () => assert.equal(await app.openLoaded('versions', 'item'), false));
  assert.deepEqual([app.state.work.sub, app.state.message.key], ['item', 'error.unexpected']);
  app.session.subkeys = original;
  app.say(null);
  await app.openLoaded('versions', 'patient');
  const screen = app.currentScreen();
  app.showSub('search');
  failRead();
  await step('leesfout bij terugkeren', async () => assert.equal(await app.returnTo(screen), false));
  assert.deepEqual([app.state.work.sub, app.state.message.key], ['patient-data', 'error.unexpected']);
  app.session.subkeys = original;
  app.say(null);

  // 4. Verlaten terwijl het laden nog loopt: de late uitkomst telt niet.
  for (const leave of [() => app.showSub('item'), () => app.showSub('search'), () => app.showScreen('more', null)]) {
    app.state.openItemId = itemId;
    app.showScreen('dossier', 'item');
    const release = deferredSubkeys(app);
    const pending = app.openLoaded('versions', 'item');
    versionsRule(app, 'laden');
    assert.equal(app.state.versions.list, null, 'Bezig');
    leave();
    versionsRule(app, 'verlaten tijdens laden');
    const chosen = { tab: app.state.work.tab, sub: app.state.work.sub };
    release();
    assert.equal(await pending, false);
    versionsRule(app, 'late uitkomst');
    assert.deepEqual({ tab: app.state.work.tab, sub: app.state.work.sub }, chosen, 'gekozen scherm blijft (R5)');
  }

  // De app bezig: geweigerd zonder van scherm te wisselen.
  app.showScreen('dossier', 'item');
  app.state.busy = true;
  await step('bezig', async () => assert.equal(await app.openLoaded('versions', 'item'), false));
  assert.equal(app.state.work.sub, 'item');
  app.state.busy = false;

  // Patiënt sluiten, dossier, andere patiënt, vernietigen, vergrendelen.
  await app.openLoaded('versions', 'item');
  await step('dossier', async () => app.showDossier());
  await app.openLoaded('versions', 'patient');
  await step('patiënt sluiten', async () => app.closePatient());
  assert.equal(await app.openLoaded('versions', 'patient'), false, 'zonder patiënt');
  versionsRule(app, 'zonder patiënt');
  assert.equal(await app.createPatient(SECOND_PATIENT), true);
  assert.equal(await app.openPatient(patientId), true);
  await app.openLoaded('versions', 'patient');
  const other = app.state.patients.find((p) => p.id !== patientId).id;
  await step('andere patiënt', async () => assert.equal(await app.openPatient(other), true));
  await app.openLoaded('versions', 'patient');
  const number = app.state.patients.find((p) => p.id === other).data.number;
  await step('vernietigen', async () => { app.showScreen('dossier', 'destroy'); assert.equal(await app.destroyDossier(number), true); });
  assert.equal(await app.openPatient(patientId), true);
  await app.openLoaded('versions', 'patient');
  const again = await relock(dev, app);
  versionsRule(app, 'vergrendeld');
  const checkAgain = watchRule(again, versionsRule);
  await again.unlock({ password: PASSWORD });
  versionsRule(again, 'ontgrendeld');
  assert.equal(again.state.work.sub, 'patient-data', 'versies worden na ontgrendelen Persoonsgegevens');
  await again.lock();
  checkEach();
  checkAgain();
});

test('wie tijdens het herladen via Terug een ander scherm kiest, blijft daar', async () => {
  const { app } = await dossierApp();
  app.showItemForm(MED_KIND, 'new');
  assert.equal(await app.saveItem(HYP_INPUT), true);
  const itemId = app.state.openItemId;
  const exits = [
    ['Meer', () => app.showScreen('more', null), { tab: 'more', sub: null }],
    ['lint Dossier', () => app.showScreen('dossier', null), { tab: 'dossier', sub: null }],
    ['terugknop', (target) => app.showSub(target === 'item' ? 'item' : 'patient-data'), null],
  ];
  for (const target of ['patient', 'item']) {
    for (const [label, leave, expected] of exits) {
      app.state.openItemId = itemId;
      app.showScreen('dossier', target === 'item' ? 'item' : 'patient-data');
      assert.equal(await app.openLoaded('versions', target), true);
      const screen = app.currentScreen();
      app.showSub('search');
      const release = deferredSubkeys(app);
      const pending = app.returnTo(screen);
      assert.deepEqual([app.state.work.sub, app.state.versions.list], ['versions', null], label + ': laden');
      leave(target);
      const chosen = expected || { tab: 'dossier', sub: target === 'item' ? 'item' : 'patient-data' };
      release();
      assert.equal(await pending, false, label);
      assert.deepEqual({ tab: app.state.work.tab, sub: app.state.work.sub }, chosen, target + ', ' + label + ': gekozen scherm blijft');
      assert.equal(app.state.versions, null, label + ': versies opgeruimd');
    }
  }
  // Vooraf geweigerd (gegeven niet meer open): wel naar de persoonsgegevens.
  app.state.openItemId = itemId;
  app.showScreen('dossier', 'item');
  await app.openLoaded('versions', 'item');
  const screen = app.currentScreen();
  app.showSub('search');
  app.state.openItemId = null;
  assert.equal(await app.returnTo(screen), false);
  assert.deepEqual([app.state.work.sub, app.state.versions], ['patient-data', null]);
});

// Vaste regel van Dossier log en Logboek (zoals die van Eerdere versies): staat
// het scherm open, dan is de inhoud gezet (na het laden); staat het niet
// open, dan is de inhoud leeg en loopt er geen leesactie meer.
function logRule(app, label) {
  const sub = app.state.work.sub;
  assert.equal(sub === 'dossier-log', app.state.dossierLog !== null,
    label + ': dossier log op scherm ' + sub + ', inhoud ' + (app.state.dossierLog !== null));
  assert.equal(sub === 'audit', app.state.audit !== null, label + ': logboek op scherm ' + sub + ', inhoud ' + (app.state.audit !== null));
  assert.equal(sub === 'audit', app.auditOpen, label + ': auditOpen');
}

test('één route voor Dossier log; de vaste regel geldt na elke route', async () => {
  const { dev, app, patientId } = await dossierApp();
  const checkEach = watchRule(app, logRuleLoading);
  const step = async (label, fn) => { await fn(); logRule(app, label); };
  const before = canon(dev.backend.disk);

  // 1. Openen, terugknop, lint; showScreen opent het scherm niet.
  await step('openen', async () => assert.equal(await app.openLoaded('dossier-log'), true));
  assert.equal(app.state.work.sub, 'dossier-log');
  await step('terugknop', async () => app.showDossier());
  await step('showScreen naar dossier log', async () => app.showScreen('dossier', 'dossier-log'));
  assert.equal(app.state.work.sub, null, 'showScreen weigert het scherm');
  await step('lint', async () => { await app.openLoaded('dossier-log'); app.showScreen('soep', null); });
  app.showScreen('dossier', null);

  // 2. Via het loepje terug: opnieuw ingelezen.
  await app.openLoaded('dossier-log');
  const screen = app.currentScreen();
  await step('loepje', async () => app.showSub('search'));
  await step('terug', async () => assert.equal(await app.returnTo(screen), true));
  assert.equal(app.state.work.sub, 'dossier-log');
  assert.equal(canon(dev.backend.disk), before, 'inzien schrijft niets');

  // 3. Leesfout bij openen en bij terugkeren: naar het dossier, met de melding.
  // Een leesfout die geen afwijking is (een onleesbare regel stopt de app).
  const failRead = () => Object.defineProperty(app, 'backend', {
    configurable: true, get: () => ({ get store() { throw new Error('leesfout'); } }),
  });
  const restore = () => { delete app.backend; };
  app.showScreen('dossier', null);
  failRead();
  await step('leesfout bij openen', async () => assert.equal(await app.openLoaded('dossier-log'), false));
  assert.deepEqual([app.state.work.sub, app.state.message.key], [null, 'error.unexpected']);
  restore();
  app.say(null);
  await app.openLoaded('dossier-log');
  const again = app.currentScreen();
  app.showSub('search');
  failRead();
  await step('leesfout bij terugkeren', async () => assert.equal(await app.returnTo(again), false));
  assert.deepEqual([app.state.work.sub, app.state.message.key], [null, 'error.unexpected']);
  restore();
  app.say(null);

  // 4. Verlaten terwijl het laden loopt: de late uitkomst telt niet.
  for (const leave of [() => app.showDossier(), () => app.showSub('search'), () => app.showScreen('more', null)]) {
    app.showScreen('dossier', null);
    const release = deferredSubkeys(app);
    const pending = app.openLoaded('dossier-log');
    assert.deepEqual([app.state.work.sub, app.state.dossierLog], ['dossier-log', null], 'Bezig');
    leave();
    logRule(app, 'verlaten tijdens laden');
    const chosen = { tab: app.state.work.tab, sub: app.state.work.sub };
    release();
    assert.equal(await pending, false);
    logRule(app, 'late uitkomst');
    assert.deepEqual({ tab: app.state.work.tab, sub: app.state.work.sub }, chosen, 'gekozen scherm blijft');
  }

  // De app bezig: geweigerd zonder van scherm te wisselen.
  app.showScreen('dossier', null);
  app.state.busy = true;
  await step('bezig', async () => assert.equal(await app.openLoaded('dossier-log'), false));
  assert.equal(app.state.work.sub, null);
  app.state.busy = false;

  // Patiënt sluiten, andere patiënt, vernietigen, vergrendelen en ontgrendelen.
  await app.openLoaded('dossier-log');
  await step('patiënt sluiten', async () => app.closePatient());
  assert.equal(await app.openLoaded('dossier-log'), false, 'zonder patiënt');
  logRule(app, 'zonder patiënt');
  assert.equal(await app.createPatient(SECOND_PATIENT), true);
  assert.equal(await app.openPatient(patientId), true);
  await app.openLoaded('dossier-log');
  const other = app.state.patients.find((p) => p.id !== patientId).id;
  await step('andere patiënt', async () => assert.equal(await app.openPatient(other), true));
  await app.openLoaded('dossier-log');
  const number = app.state.patients.find((p) => p.id === other).data.number;
  await step('vernietigen', async () => { app.showScreen('dossier', 'destroy'); assert.equal(await app.destroyDossier(number), true); });
  assert.equal(await app.openPatient(patientId), true);
  await app.openLoaded('dossier-log');
  const next = await relock(dev, app);
  logRule(app, 'vergrendeld');
  const checkNext = watchRule(next, logRuleLoading);
  await next.unlock({ password: PASSWORD });
  logRule(next, 'ontgrendeld');
  assert.equal(next.state.work.sub, 'dossier-log', 'terug waar je was (#76), opnieuw ingelezen');
  await next.lock();
  checkEach();
  checkNext();
});

test('één route voor het Logboek; de vaste regel geldt na elke route', async () => {
  const { dev, app } = await dossierApp();
  const checkEach = watchRule(app, logRuleLoading);
  const step = async (label, fn) => { await fn(); logRule(app, label); };
  const toData = () => app.showScreen('more', 'data');

  // 1. Openen, terugknop, lint; showScreen opent het scherm niet.
  toData();
  await step('openen', async () => assert.equal(await app.openLoaded('audit'), true));
  assert.deepEqual([app.state.work.tab, app.state.work.sub], ['more', 'audit']);
  await step('terugknop', async () => app.showSub('data'));
  await step('showScreen naar logboek', async () => app.showScreen('more', 'audit'));
  assert.equal(app.state.work.sub, 'data', 'showScreen weigert het scherm');
  await step('lint', async () => { await app.openLoaded('audit'); app.showScreen('dossier', null); });

  // 2. Via het loepje terug: opnieuw ingelezen.
  toData();
  await app.openLoaded('audit');
  const screen = app.currentScreen();
  await step('loepje', async () => app.showSub('search'));
  await step('terug', async () => assert.equal(await app.returnTo(screen), true));
  assert.deepEqual([app.state.work.tab, app.state.work.sub], ['more', 'audit']);

  // 3. Leesfout bij openen en bij terugkeren: naar Gegevens, met de melding.
  // Een leesfout die geen afwijking is (een onleesbare regel stopt de app).
  const failRead = () => Object.defineProperty(app, 'backend', {
    configurable: true, get: () => ({ get store() { throw new Error('leesfout'); } }),
  });
  const restore = () => { delete app.backend; };
  toData();
  failRead();
  await step('leesfout bij openen', async () => assert.equal(await app.openLoaded('audit'), false));
  assert.deepEqual([app.state.work.sub, app.state.message.key], ['data', 'error.unexpected']);
  restore();
  app.say(null);
  await app.openLoaded('audit');
  const again = app.currentScreen();
  app.showSub('search');
  failRead();
  await step('leesfout bij terugkeren', async () => assert.equal(await app.returnTo(again), false));
  assert.deepEqual([app.state.work.tab, app.state.work.sub, app.state.message.key], ['more', 'data', 'error.unexpected']);
  restore();
  app.say(null);

  // 4. Verlaten terwijl het laden loopt: de late uitkomst telt niet.
  for (const leave of [() => app.showSub('data'), () => app.showSub('search'), () => app.showScreen('dossier', null)]) {
    toData();
    const release = deferredSubkeys(app);
    const pending = app.openLoaded('audit');
    assert.deepEqual([app.state.work.sub, app.state.audit], ['audit', null], 'Bezig');
    leave();
    logRule(app, 'verlaten tijdens laden');
    const chosen = { tab: app.state.work.tab, sub: app.state.work.sub };
    release();
    assert.equal(await pending, false);
    logRule(app, 'late uitkomst');
    assert.deepEqual({ tab: app.state.work.tab, sub: app.state.work.sub }, chosen, 'gekozen scherm blijft');
  }

  // De app bezig: geweigerd zonder van scherm te wisselen.
  toData();
  app.state.busy = true;
  await step('bezig', async () => assert.equal(await app.openLoaded('audit'), false));
  assert.equal(app.state.work.sub, 'data');
  app.state.busy = false;

  // Vergrendelen en ontgrendelen: terug op het logboek, opnieuw ingelezen.
  await app.openLoaded('audit');
  const next = await relock(dev, app);
  logRule(app, 'vergrendeld');
  const checkNext = watchRule(next, logRuleLoading);
  await next.unlock({ password: PASSWORD });
  logRule(next, 'ontgrendeld');
  assert.deepEqual([next.state.work.tab, next.state.work.sub], ['more', 'audit']);
  await next.lock();
  checkEach();
  checkNext();
});

// Stopt de app (halt) terwijl een scherm open staat dat
// zijn inhoud zelf inleest, dan gaan werkstand en inhoud in één melding.
test('halt vanaf Eerdere versies, Dossier log en Logboek houdt de vaste regel', async () => {
  for (const open of ['versions', 'dossier-log', 'audit']) {
    const { app } = await dossierApp();
    if (open === 'versions') assert.equal(await app.openLoaded('versions', 'patient'), true);
    else if (open === 'dossier-log') assert.equal(await app.openLoaded('dossier-log'), true);
    else assert.equal(await app.openLoaded('audit'), true);
    assert.equal(app.state.work.sub, open);
    const checkLog = watchRule(app, logRuleLoading);
    const checkVersions = watchRule(app, versionsRule);
    app.halt(new V.ConflictError());
    assert.equal(app.state.view, 'halted', open);
    checkLog();
    checkVersions();
  }
});

// --- Schema's, teller en bevestigde back-up na terugzetten ------------------------------------------------------------

test('het schema per kind in de modules is wat de kluis kent', async () => {
  const S = await import('../app/js/settings.js');
  const P = await import('../app/js/prescriber.js');
  const G = await import('../app/js/signature.js');
  const PT = await import('../app/js/patient.js');
  const D = await import('../app/js/dossier.js');
  const M = await import('../app/js/medication.js');
  assert.deepEqual(Object.assign({}, V.RECORD_SCHEMAS), {
    [S.SETTINGS_KIND]: S.SETTINGS_SCHEMA, [P.PRESCRIBER_KIND]: P.PRESCRIBER_SCHEMA, [G.SIGNATURE_KIND]: G.SIGNATURE_SCHEMA,
    [PT.PATIENT_KIND]: PT.PATIENT_SCHEMA, [PT.PATIENT_COUNTER_KIND]: PT.PATIENT_COUNTER_SCHEMA,
    [D.MED_KIND]: D.DOSSIER_SCHEMA, [D.OTHER_KIND]: D.DOSSIER_SCHEMA, [D.EPISODE_KIND]: D.DOSSIER_SCHEMA,
    [M.AGREEMENT_KIND]: M.MEDICATION_SCHEMA, [M.REQUEST_KIND]: M.MEDICATION_SCHEMA,
    [M.PRESCRIBE_COUNT_KIND]: M.PRESCRIBE_COUNT_SCHEMA,
  });
});

test('gegevens van een nieuwer schema: vergrendeld blijven met de melding, niets bewerkt', async () => {
  const dev = device();
  await onboard(dev);
  const app = await unlocked(dev);
  await app.queue.run(app.session, (store, s, now) => V.putRecordTx(store, s, {
    kind: EPISODE_KIND, data: { patient_id: '0b3c5a3e-1f2d-4c6b-8a9e-7d1f2e3c4b5a' }, schema: 2, now,
  }));
  await app.lock();
  dev.open = false;
  const again = dev.controller();
  await again.start();
  const before = canon(dev.backend.disk);
  assert.equal(await again.unlock({ password: PASSWORD }), false);
  assert.equal(again.state.view, 'locked');
  assert.equal(again.state.message.key, 'record.newerSchema');
  assert.equal(again.session, null);
  assert.equal(canon(dev.backend.disk), before, 'niets geschreven: geen unlock, geen KDF-upgrade (review PR #84, R4)');
});

test('teruggezette kluis met alleen een nieuwere teller: ontgrendelen geweigerd, niets geschreven', async () => {
  const dev = device();
  await onboard(dev);
  const app = await unlocked(dev);
  await app.queue.run(app.session, (store, s, now) => V.putRecordTx(store, s, {
    kind: PATIENT_COUNTER_KIND, data: { last: 1 }, schema: 2, now,
  }));
  await app.queue.run(app.session, (store, s, now) => V.exportTx(store, s, { now }));
  const file = C.utf8(await V.buildBackupFile(app.backend.store, app.session, { now: dev.clock(), appVersion: '0.8.2' }));
  await app.lock();
  const other = device();
  other.backend.disk = V.emptyStore();
  V.applyTx(other.backend.disk, (await V.restoreTx(file, { password: PASSWORD }, { now: other.clock(), iterations: TEST_ITERATIONS })).tx);
  const again = other.controller();
  await again.start();
  assert.equal(again.state.view, 'locked');
  const before = canon(other.backend.disk);
  assert.equal(await again.unlock({ password: PASSWORD }), false);
  assert.equal(again.state.message.key, 'record.newerSchema');
  assert.equal(canon(other.backend.disk), before);
});

test('een datum in meta zonder bevestiging in het log zet de herinnering niet uit', async () => {
  const dev = device();
  await onboard(dev);
  const app = await unlocked(dev);
  await app.lock();
  dev.open = false;
  dev.backend.disk.meta.backup_confirmed_at = dev.now.toISOString();   // vervalst
  const again = await unlocked(dev);
  assert.equal(again.state.view === 'ready' || again.state.view === 'prescriber', true);
  assert.equal(again.state.backupConfirmedAt, null);
});

test('dossier vernietigen: elke regel destroy heeft de patient_id', async () => {
  const { dev, app, patientId } = await dossierApp();
  app.showItemForm(EPISODE_KIND, 'new');
  assert.equal(await app.saveItem({ name: 'Eigen proefomschrijving', icpc_code: 'R96', start_date: '2026-11-25' }), true);
  assert.equal(await app.destroyDossier(app.state.patients[0].data.number), true);
  const { session } = await V.unlock(dev.backend.disk, { password: PASSWORD });
  const page = await V.readAuditPage(dev.backend.disk, session);
  const destroyed = page.entries.filter((e) => e.action === 'destroy');
  assert.equal(destroyed.length, 2);
  for (const e of destroyed) assert.equal(e.patient_id, patientId);
  const views = page.entries.filter((e) => e.action === 'view');
  assert.ok(views.length >= 1 && views.every((e) => e.patient_id === patientId));
});


// --- F1: naslag geneesmiddelen (buiten de kluis) --------------------------------------

async function medicinesApp(medicineStore = new MemoryNaslagStore()) {
  const dev = device();
  await onboard(dev);
  const app = dev.controller({ naslagStore: medicineStore });
  await app.start();
  await app.medicinesLoading;
  await app.unlock({ password: PASSWORD });
  return { dev, app, medicineStore };
}

test('CBG-bestand inladen, zoeken; niet in de kluis', async () => {
  const { dev, app, medicineStore } = await medicinesApp();
  assert.equal(app.state.medicinesStatus, 'none');
  assert.equal(app.state.medicines, null);
  assert.deepEqual(app.searchMedicines('proef'), { total: 0, items: [] });
  const before = canon(dev.backend.disk);
  assert.equal(await app.importMedicines(testCsv()), true);
  assert.equal(app.state.message.key, 'medicines.loaded');
  assert.equal(app.state.medicinesStatus, 'ready');
  assert.equal(app.state.medicines.count, TEST_PRODUCTS.length - 1);
  assert.equal(app.state.medicines.stand, '2026-12-08');
  assert.equal(app.state.medicines.loadedAt, T0.getTime());
  assert.match(app.state.medicines.sha256, /^[0-9a-f]{64}$/);
  assert.equal(app.state.busy, false);
  assert.ok(app.searchMedicines('oxycodon').items[0].opium);
  assert.equal(canon(dev.backend.disk), before, 'de kluis verandert niet');
  assert.ok(!JSON.stringify(dev.backend.disk).includes('Proefmiddel'));
  assert.equal(medicineStore.doc.count, TEST_PRODUCTS.length - 1);
  // Bij een volgende start uit de naslag-database gelezen.
  dev.open = false;
  const again = dev.controller({ naslagStore: medicineStore });
  await again.start();
  await again.medicinesLoading;
  assert.equal(again.state.medicinesStatus, 'ready');
  assert.equal(again.searchMedicines('proefspray').items.length, 1);
});

test('ongeldig bestand of mislukte opslag verandert niets', async () => {
  const { app, medicineStore } = await medicinesApp();
  assert.equal(await app.importMedicines(testCsv()), true);
  const stored = structuredClone(medicineStore.doc);
  assert.equal(await app.importMedicines('kapot'), false);
  assert.equal(app.state.message.key, 'medicines.invalidHeader');
  assert.equal(app.state.message.params.detail, 'REGISTRATIENUMMER');
  assert.equal(await app.importMedicines(testCsv({ extra: ['te|kort'] })), false);
  assert.equal(app.state.message.key, 'medicines.invalidRow');
  assert.equal(await app.importMedicines(''), false);
  assert.equal(app.state.message.key, 'medicines.invalid');
  medicineStore.failSave = true;
  assert.equal(await app.importMedicines(testCsv({ rows: TEST_PRODUCTS.slice(0, 2) })), false);
  assert.equal(app.state.message.key, 'medicines.storageFailed');
  assert.deepEqual(medicineStore.doc, stored);
  assert.equal(app.state.medicines.count, TEST_PRODUCTS.length - 1, 'de vorige lijst blijft');
  assert.equal(app.state.busy, false);
});

test('inladen alleen ontgrendeld', async () => {
  const dev = device();
  await onboard(dev);
  const store = new MemoryNaslagStore();
  const app = dev.controller({ naslagStore: store });
  await app.start();
  assert.equal(await app.importMedicines(testCsv()), false);
  assert.equal(store.doc, null);
});

test('leesfout van de naslag geeft status error, de app werkt verder', async () => {
  const store = new MemoryNaslagStore();
  store.failLoad = true;
  const { app } = await medicinesApp(store);
  assert.equal(app.state.medicinesStatus, 'error');
  assert.equal(app.state.view, 'ready');
  store.failLoad = false;
  assert.equal(await app.importMedicines(testCsv()), true);
  assert.equal(app.state.medicinesStatus, 'ready');
});

test('zoeken in de naslag: Product per product, Generiek per groep', async () => {
  const { app } = await medicinesApp();
  assert.equal(await app.importMedicines(testCsv()), true);
  const product = app.searchMedicines('proefpen', 30);
  assert.equal(product.total, 2);
  const generic = app.searchMedicines('proefpen', 30, 'generic');
  assert.deepEqual(generic.items.map((g) => g.name), ['Follitropine 75 IE/0,125 ml oplossing voor injectie', 'Follitropine 150 IE/0,25 ml oplossing voor injectie']);
  assert.ok(generic.items.every((g) => g.generic));
});

test('oudere wetlijsten worden bij het opstarten opnieuw afgeleid en bewaard', async () => {
  const store = new MemoryNaslagStore();
  const fresh = buildDocument(testCsv(), { loadedAt: 1, sha256: null });
  store.doc = Object.assign({}, fresh, { lists_version: 0, products: fresh.products.map((p) => Object.assign({}, p, { opium: false })) });
  const { app } = await medicinesApp(store);
  assert.equal(store.doc.lists_version, LISTS_VERSION);
  assert.ok(app.searchMedicines('proefmiddel oxy').items[0].opium);
});

test('alles wissen wist ook de naslag geneesmiddelen', async () => {
  const { app, medicineStore } = await medicinesApp();
  assert.equal(await app.importMedicines(testCsv()), true);
  assert.equal(await app.eraseAll(ERASE_WORD), true);
  assert.equal(medicineStore.doc, null);
  assert.deepEqual(app.searchMedicines('proef'), { total: 0, items: [] });
});

test('alles wissen wacht op het wissen van de naslag en meldt een fout', async () => {
  const blocked = await medicinesApp();
  assert.equal(await blocked.app.importMedicines(testCsv()), true);
  blocked.medicineStore.blockClear = true;
  const said = [];
  const say = blocked.app.say.bind(blocked.app);
  blocked.app.say = (key, params) => { said.push(key); return say(key, params); };
  assert.equal(await blocked.app.eraseAll(ERASE_WORD), true);
  assert.ok(said.includes('erase.waiting'));
  assert.equal(blocked.medicineStore.doc, null);

  const failing = await medicinesApp();
  assert.equal(await failing.app.importMedicines(testCsv()), true);
  failing.medicineStore.failClear = true;
  assert.equal(await failing.app.eraseAll(ERASE_WORD), false);
  assert.equal(failing.app.state.view, 'error');
  assert.equal(failing.app.state.message.key, 'erase.failed');
});

test('meting van openen en zoeken op de ingeladen naslag', async () => {
  const { app } = await medicinesApp();
  assert.equal(await app.measureMedicines(), false, 'zonder naslag niets te meten');
  assert.equal(await app.importMedicines(testCsv()), true);
  assert.equal(await app.measureMedicines(), true);
  const m = app.state.medicineMeasurement;
  assert.equal(m.count, TEST_PRODUCTS.length - 1);
  assert.ok(m.openMs >= 0 && m.searchMs >= 0);
  assert.equal(MEASURE_MEDICINE_QUERIES.length, 20);
  assert.equal(app.state.busy, false);
});


// --- F2: gegevensmodel medicatie (nog zonder scherm) -----------------------------------

const MED_NAME = 'Verzonnenmiddel 250 mg, tabletten';

// Een afspraak en een verzoek voor de geopende patiënt, rechtstreeks in de
// kluis (de schermen komen in F3). Alleen verzonnen gegevens.
async function addMedication(app, patientId) {
  const episodeId = '3e6f8d6b-4a5c-4f9e-9d2b-0a4c5b6f7e8d';
  const treatmentId = '2d5e7c5a-3f4b-4e8d-8c1a-9f3b4a5e6d7c';
  const agreement = validateAgreement({
    patient_id: patientId, treatment_id: treatmentId, episode_id: episodeId,
    product: { source: 'cbg', source_version: '2026-12-01', registration: 'RVG 00000', name: MED_NAME, substances: ['verzonnenstof'], opium: true },
    dose: { type: 'frequency', amount: 1, times: 2, per: 'day', unit: 'T' },
    instructions: 'proefinstructie', agreement_date: '2026-11-25', start_date: '2026-11-25',
  }, { today: '2026-11-25' }).data;
  assert.ok(agreement);
  const agreementId = '6b9c1a9e-7d8f-4c2b-8a5e-2c6e7d8b9a0f';
  const request = validateRequest({
    patient_id: patientId, treatment_id: treatmentId, agreement_id: agreementId,
    request_date: '2026-11-25', quantity: 28, unit: 'T', duration_days: 14,
  }).data;
  assert.ok(request);
  const requestId = '7c0d2b0f-8e9a-4d3c-9b6f-3d7f8e9c0b1a';
  await app.queue.run(app.session, (store, s, now) => V.putRecordsTx(store, s, { items: [
    { id: agreementId, kind: AGREEMENT_KIND, data: agreement },
    { id: requestId, kind: REQUEST_KIND, data: request },
  ], now }));
  return { agreementId, requestId };
}

test('medicatie na ontgrendelen in het geheugen, na vergrendelen weg', async () => {
  const { dev, app, patientId } = await dossierApp();
  const { agreementId, requestId } = await addMedication(app, patientId);
  const again = await relock(dev, app);
  assert.deepEqual(app.state.medication, [], 'na vergrendelen geen medicatie in de toestand');
  assert.deepEqual(again.state.medication, []);
  assert.equal(await again.unlock({ password: PASSWORD }), true);
  assert.deepEqual(again.state.medication.map((it) => [it.kind, it.id, it.valid, it.data.patient_id]).sort(), [
    [REQUEST_KIND, requestId, true, patientId], [AGREEMENT_KIND, agreementId, true, patientId],
  ].sort());
  assert.equal(again.state.medication.find((it) => it.kind === AGREEMENT_KIND).data.product.name, MED_NAME);
  assert.equal(await again.eraseAll(ERASE_WORD), true);
  assert.deepEqual(again.state.medication, [], 'alles wissen');
});

test('in de opslag en de back-up geen leesbare naam van een middel of dosering', async () => {
  const { dev, app, patientId } = await dossierApp();
  await addMedication(app, patientId);
  await app.queue.run(app.session, (store, s, now) => V.exportTx(store, s, { now }));
  const file = C.utf8(await V.buildBackupFile(app.backend.store, app.session, { now: dev.clock(), appVersion: '0.9.1' }));
  for (const text of [JSON.stringify(dev.backend.disk), canon(dev.backend.disk), new TextDecoder().decode(file)]) {
    for (const word of ['Verzonnenmiddel', 'verzonnenstof', 'proefinstructie', 'RVG 00000', 'maal daags']) assert.ok(!text.includes(word), word);
  }
});

test('een nieuwer schema van med_agreement: eerst bijwerken, niets geschreven', async () => {
  const { dev, app, patientId } = await dossierApp();
  await app.queue.run(app.session, (store, s, now) => V.putRecordTx(store, s, {
    kind: AGREEMENT_KIND, data: { patient_id: patientId }, schema: 2, now,
  }));
  const again = await relock(dev, app);
  const before = canon(dev.backend.disk);
  assert.equal(await again.unlock({ password: PASSWORD }), false);
  assert.equal(again.state.message.key, 'record.newerSchema');
  assert.equal(canon(dev.backend.disk), before);
});

test('terugzetten → dossier vernietigen laat niets met dat patient_id achter, ook geen onbekend kind', async () => {
  const { dev, app, patientId } = await dossierApp();
  app.showItemForm(EPISODE_KIND, 'new');
  assert.equal(await app.saveItem({ name: 'Proef', icpc_code: 'R96', start_date: '2026-11-25' }), true);
  const episodeId = app.state.openItemId;
  const { agreementId, requestId } = await addMedication(app, patientId);
  // Een kind dat deze app niet kent, en een nieuwere versie met een nieuwer
  // schema; plus een record van een andere patiënt dat moet blijven.
  const otherPatient = '1c4d6b4f-2e3a-4d7c-9b0f-8e2a3f4d5c6b';
  const unknownId = '8d1e3c1a-9f0b-4e4d-8c7a-4e8a9f0d1c2b';
  const keepId = '9e2f4d2b-0a1c-4f5e-9d8b-5f9b0a1e2d3c';
  await app.queue.run(app.session, (store, s, now) => V.putRecordTx(store, s, {
    id: unknownId, kind: 'test_toekomst', data: { patient_id: patientId, inhoud: 'proef' }, now,
  }));
  await app.queue.run(app.session, (store, s, now) => V.putRecordTx(store, s, {
    id: unknownId, kind: 'test_toekomst', data: { patient_id: patientId }, schema: 7, now,
  }));
  await app.queue.run(app.session, (store, s, now) => V.putRecordTx(store, s, {
    id: keepId, kind: 'test_toekomst', data: { patient_id: otherPatient }, now,
  }));
  await app.queue.run(app.session, (store, s, now) => V.exportTx(store, s, { now }));
  const file = C.utf8(await V.buildBackupFile(app.backend.store, app.session, { now: dev.clock(), appVersion: '0.9.1' }));
  await app.lock();
  // Terugzetten op een ander toestel.
  const other = device();
  other.backend.disk = V.emptyStore();
  V.applyTx(other.backend.disk, (await V.restoreTx(file, { password: PASSWORD }, { now: other.clock(), iterations: TEST_ITERATIONS })).tx);
  const restored = other.controller();
  await restored.start();
  assert.equal(await restored.unlock({ password: PASSWORD }), true);
  assert.equal(restored.state.medication.length, 2);
  assert.equal(await restored.openPatient(patientId), true);
  const auditBefore = (await auditContents(other.backend.disk)).length;
  assert.equal(await restored.destroyDossier(restored.state.patients[0].data.number), true);
  assert.deepEqual(restored.state.medication, []);
  const ids = [patientId, episodeId, agreementId, requestId, unknownId];
  assert.ok(other.backend.disk.records.every((r) => !ids.includes(r.id)), 'alle versies weg');
  const { session } = await V.unlock(other.backend.disk, { password: PASSWORD });
  for (const row of other.backend.disk.records) {
    assert.notEqual(await V.patientIdOfRow(session, row), patientId, 'geen record met dit patient_id: ' + row.kind);
  }
  assert.ok(other.backend.disk.records.some((r) => r.id === keepId), 'andere patiënt blijft');
  const audit = (await auditContents(other.backend.disk)).slice(auditBefore);
  assert.deepEqual(audit.map((e) => e.action), ['destroy', 'destroy', 'destroy', 'destroy', 'destroy']);
  assert.deepEqual(audit.map((e) => e.record_id).sort(), ids.slice().sort());
  assert.ok(audit.every((e) => e.patient_id === patientId && e.vh === null));
  assert.deepEqual(audit.map((e) => e.kind).sort(), [AGREEMENT_KIND, REQUEST_KIND, EPISODE_KIND, PATIENT_KIND, 'test_toekomst'].sort());
});

test('een recept telt mee voor de bewaartermijn en staat in het dossierlog', async () => {
  const { dev, app, patientId } = await dossierApp();
  assert.equal(app.retentionDate(), '2046-11-25');
  dev.now = new Date('2027-05-06T10:00:00.000Z');
  const { agreementId, requestId } = await addMedication(app, patientId);
  assert.equal(app.retentionDate(), '2046-11-25', 'nog niet ingelezen');
  const again = await relock(dev, app);
  assert.equal(await again.unlock({ password: PASSWORD }), true);
  assert.equal(await again.openPatient(patientId), true);
  assert.equal(again.retentionDate(), '2047-05-06', '20 jaar na het recept');
  assert.equal(await again.openLoaded('dossier-log'), true);
  const created = again.state.dossierLog.entries.filter((e) => e.action === 'create').map((e) => e.record_id);
  assert.ok(created.includes(agreementId) && created.includes(requestId));
});

test('een patient_id met witruimte: getoond en dus ook vernietigd', async () => {
  const { dev, app, patientId } = await dossierApp();
  const spaced = ' ' + patientId + '\n';
  const episodeId = 'a03f5e3c-1b2d-4a6f-8e9c-6a0c1b2f3e4d';
  const agreementId = 'b14a6f4d-2c3e-4b7a-9f0d-7b1d2c3a4f5e';
  const unknownId = 'c25b7a5e-3d4f-4c8b-8a1e-8c2e3d4b5a6f';
  const agreement = validateAgreement({
    patient_id: patientId, treatment_id: '2d5e7c5a-3f4b-4e8d-8c1a-9f3b4a5e6d7c', episode_id: episodeId,
    product: { source: 'free', name: 'Verzonnen middel' }, dose: { type: 'frequency', amount: 1, times: 1, per: 'day', unit: 'T' },
    agreement_date: '2026-11-25', start_date: '2026-11-25',
  }).data;
  await app.queue.run(app.session, (store, s, now) => V.putRecordsTx(store, s, { items: [
    { id: episodeId, kind: EPISODE_KIND, data: { patient_id: spaced, name: 'Proef', icpc_code: 'R96', icpc_title: 'Proeftitel', icpc_version: 99, start_date: '2026-11-25' } },
    { id: agreementId, kind: AGREEMENT_KIND, data: Object.assign({}, agreement, { patient_id: spaced }) },
    { id: unknownId, kind: 'test_toekomst', data: { patient_id: spaced } },
  ], now }));
  const again = await relock(dev, app);
  assert.equal(await again.unlock({ password: PASSWORD }), true);
  assert.deepEqual(again.state.dossier.map((it) => [it.id, it.data.patient_id]), [[episodeId, patientId]], 'getoond bij de patiënt');
  assert.deepEqual(again.state.medication.map((it) => [it.id, it.data.patient_id]), [[agreementId, patientId]]);
  assert.equal(await again.openPatient(patientId), true);
  assert.equal(await again.destroyDossier(again.state.patients[0].data.number), true);
  for (const gone of [patientId, episodeId, agreementId, unknownId]) {
    assert.ok(dev.backend.disk.records.every((r) => r.id !== gone), gone);
  }
});

// --- Plan invoerregels, G2: één opruiming bij vergrendelen, stoppen en wissen ---------------

test('vergrendelen, stoppen en wissen laten dezelfde lege toestand achter (emptyUnlocked)', async () => {
  const { emptyUnlocked } = await import('../app/js/controller.js');
  const { PATIENT_DATA_STATES } = await import('../app/js/patientstore.js');
  const empty = emptyUnlocked();
  for (const key of PATIENT_DATA_STATES) assert.deepEqual(empty[key], [], key);
  for (const how of ['lock', 'halt', 'erase']) {
    const { app } = await dossierApp();
    app.showItemForm(MED_KIND, 'new');
    assert.equal(await app.saveItem(HYP_INPUT), true);
    assert.equal(app.state.dossier.length, 1);
    assert.equal(app.state.patients.length, 1);
    if (how === 'lock') await app.lock();
    else if (how === 'halt') app.halt(new V.ConflictError());
    else assert.equal(await app.eraseAll(ERASE_WORD), true);
    for (const [key, value] of Object.entries(empty)) assert.deepEqual(app.state[key], value, how + ': ' + key);
    assert.equal(app.session, null, how);
  }
});

test('elk gegevensdeel bij een patiënt staat in de lege toestand', async () => {
  const { emptyUnlocked } = await import('../app/js/controller.js');
  const { PATIENT_DATA } = await import('../app/js/patientstore.js');
  for (const e of PATIENT_DATA) assert.ok(Object.prototype.hasOwnProperty.call(emptyUnlocked(), e.state), e.kind);
});

// --- Opruimen: getoetst tegen een vaste lijst, niet tegen emptyUnlocked() ---------------------

// Wat na vergrendelen, stoppen en alles wissen leeg moet zijn: hier met de
// hand uitgeschreven, zodat een veld dat in de opruimfunctie ontbreekt, opvalt.
const CLEARED = Object.freeze({
  recoveryKey: null, audit: null, prescriber: {}, prescriberErrors: {}, signature: null,
  patients: [], patientErrors: {}, patientWarnings: {}, patientTwins: [], openPatientId: null,
  dossier: [], medication: [], prescribeCounts: {}, openItemId: null, itemForm: null, itemErrors: {},
  medTreatmentId: null, medForm: null, medErrors: {}, medWarning: null, medCancel: [], medHighlight: null, medStopped: null,
  medRx: null, medBlocked: null, medReprint: null, medEnd: null, medStepId: null,
  destroyedNumber: null, recentPatients: [], dossierLog: null, versions: null,
  backup: null, work: { tab: 'dossier', sub: 'search', form: null },
});

// Delen van de toestand zonder gegevens uit de kluis: die mogen blijven.
// Een nieuw deel van de toestand moet in CLEARED of hier: anders faalt de test.
const KEPT = Object.freeze([
  'view', 'step', 'busy', 'message', 'failedUnlocks', 'settings', 'groups', 'pbkdfMs', 'storage', 'haltCode',
  'lastFullCheckAt', 'lastCheckMs', 'checking', 'haltCheck', 'measurements', 'checkMeasurements',
  'patientMeasurements', 'backupMeasurements', 'lastBackupAt', 'backupConfirmedAt', 'fileCheck', 'awayNotice',
  'naslag', 'icpcStatus', 'medicines', 'medicinesStatus', 'medicineMeasurement',
]);

function assertCleared(app, label) {
  for (const [key, value] of Object.entries(CLEARED)) assert.deepEqual(app.state[key], value, label + ': ' + key);
  assert.equal(app.session, null, label + ': sessie');
  assert.equal(app.backupFile, null, label + ': back-upbestand');
  assert.equal(app.prescriberId, null, label + ': voorschrijver');
  assert.equal(app.signatureId, null, label + ': handtekening');
  assert.equal(app.prescribeCountId, null, label + ': tellingen');
}

// Een sessie waarin elk deel uit CLEARED gevuld is (alleen verzonnen gegevens).
async function filledApp() {
  const { dev, app, patientId } = await dossierApp();
  assert.equal(await app.savePrescriber(TEST_PRESCRIBER, TEST_SIGNATURE), true);
  await addMedication(app, patientId);
  const again = await relock(dev, app);
  assert.equal(await again.unlock({ password: PASSWORD }), true);
  assert.equal(await again.openPatient(patientId), true);
  again.showItemForm(MED_KIND, 'new');
  assert.equal(await again.saveItem(HYP_INPUT), true);
  again.showItemForm(MED_KIND, 'edit');
  assert.equal(await again.saveItem({ agent: '' }), false);
  again.setWorkField('reaction', 'verzonnen halve invoer');
  assert.equal(await again.createPatient(Object.assign({}, TEST_PATIENT, { family_name: '' })), false);
  assert.equal(await again.makeBackup({ appVersion: '0.9.2' }), true);
  again.state.recoveryKey = 'VERZONNEN';
  again.state.audit = { entries: [], next: null };
  again.state.destroyedNumber = 'P-000099';
  again.state.prescriberErrors = { city: 'prescriber.required' };
  again.state.dossierLog = { entries: [{ action: 'view' }], next: null };
  again.state.versions = { id: again.state.openItemId, target: 'item', kind: MED_KIND, list: [] };
  again.state.patientWarnings = { bsn: 'patient.bsnCheck' };
  again.state.patientTwins = [{ id: patientId, number: 'P-000001', name: 'Proef' }];
  Object.assign(again.state, {
    medTreatmentId: 'verzonnen', medForm: { mode: 'new', treatmentId: null, agreementId: null }, medErrors: { dose: 'med.error.number' },
    medWarning: { date: '2027-03-15', days: 14 }, medCancel: ['verzonnen'], medHighlight: 'verzonnen', medStopped: { treatmentId: 'verzonnen', reasonCode: '1' },
    medRx: { agreementIds: ['verzonnen'], printed: null }, medBlocked: { saved: true, patient: ['city'], prescriber: [] }, medReprint: { requestIds: ['verzonnen'], date: '2027-03-01' },
    medEnd: { type: 'erased', agreementId: 'verzonnen', ids: ['verzonnen'] }, medStepId: 'verzonnen',
    prescribeCounts: { 'verzonnen|tablet|oraal': { n: 1, last: '2027-03-01' } },
  });
  again.prescribeCountId = 'verzonnen';
  for (const key of Object.keys(CLEARED)) {
    assert.notDeepEqual(again.state[key], CLEARED[key], 'gevuld vóór het opruimen: ' + key);
  }
  return { dev, app: again };
}

test('opruimen: elk deel van de toestand is ingedeeld (wissen of mag blijven)', async () => {
  const dev = device();
  const app = dev.controller();
  const keys = Object.keys(app.state).sort();
  assert.deepEqual(keys, Object.keys(CLEARED).concat(KEPT).sort());
});

test('opruimen: na vergrendelen, stoppen en (mislukt) wissen is een gevulde sessie leeg', async () => {
  for (const how of ['lock', 'halt', 'erase', 'erase mislukt']) {
    const { dev, app } = await filledApp();
    if (how === 'lock') await app.lock();
    else if (how === 'halt') app.halt(new V.ConflictError());
    else if (how === 'erase') assert.equal(await app.eraseAll(ERASE_WORD), true);
    else {
      app.deps.deleteDatabase = async () => { throw new Error('verzonnen fout'); };
      assert.equal(await app.eraseAll(ERASE_WORD), false);
      assert.equal(app.state.view, 'error');
    }
    assertCleared(app, how);
  }
});

test('opruimen: een leesactie die na vergrendelen of stoppen klaar is, zet niets terug', async () => {
  const reads = ['readSettings', 'readPrescriber', 'readPrescribeCounts', 'readSignature', 'readPatients', 'loadWork', 'readRecentPatients'];
  for (const read of reads) {
    for (const how of ['lock', 'halt']) {
      const { dev, app } = await filledApp();
      const again = await relock(dev, app);
      const original = again[read].bind(again);
      again[read] = async (...args) => {
        const result = await original(...args);
        if (how === 'lock') await again.lock();
        else again.halt(new V.ConflictError());
        return result;
      };
      assert.equal(await again.unlock({ password: PASSWORD }), false, read + ' ' + how);
      assertCleared(again, read + ' ' + how);
    }
  }
});

// --- Records één voor één verwerken -----------------------------------------------------------

test('eachLatestRecord geeft elk record door zodra het ontsleuteld is', async () => {
  const { eachLatestRecord, readAllPatients } = await import('../app/js/patientstore.js');
  const { app } = await dossierApp();
  assert.equal(await app.createPatient(Object.assign({}, TEST_PATIENT, { family_name: 'Tweedeproef' })), true);
  assert.equal(await app.createPatient(Object.assign({}, TEST_PATIENT, { family_name: 'Derdeproef' })), true);
  const session = app.session;
  const original = session.subkeys.bind(session);
  let opened = 0;
  session.subkeys = async (...args) => { opened += 1; return original(...args); };
  const seenAt = [];
  const ids = [];
  for await (const rec of eachLatestRecord(app.backend.store, session, PATIENT_KIND)) {
    seenAt.push(opened);
    ids.push(rec.id);
  }
  assert.equal(ids.length, 3);
  assert.ok(seenAt[0] < seenAt[2], 'het eerste record komt vóór het ontsleutelen van het laatste');
  const { patients } = await readAllPatients(app.backend.store, session);
  assert.deepEqual(patients.map((p) => p.id), ids, 'dezelfde records als het inlezen na ontgrendelen');
});

// --- Laadschermen uit het register (screens.js) -----------------------------------------------
// Eén set routes voor elk laadscherm. Een nieuw laadscherm in het register
// moet hier een doel krijgen; daarna gelden alle routes vanzelf.
const LOADED_TARGETS = Object.freeze({ 'dossier-log': [null], versions: ['patient', 'item', 'agreement'], audit: [null] });

function loadedRule(app, label, { loading = false } = {}) {
  const sub = app.state.work.sub;
  for (const [name, screen] of Object.entries(LOADED_SCREENS)) {
    const value = app.state[screen.state];
    if (sub !== name) assert.equal(value, null, label + ': ' + screen.state + ' op scherm ' + sub);
    else if (!loading) {
      assert.notEqual(value, null, label + ': ' + name + ' geladen');
      // Ook een scherm dat met een gevulde begintoestand opent, moet na het lezen anders zijn.
      assert.notDeepEqual(value, screen.initial(app, screen.target(app.state)), label + ': ' + name + ' ingelezen');
    }
  }
  assert.equal(app.loadedOpen, LOADED_SCREENS[sub] ? sub : null, label + ': loadedOpen op scherm ' + sub);
}

// Houdt de leesactie vast binnen guard(), zoals in de app: busy staat dan al aan.
function gateReads(app) {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const original = app.guard;
  app.guard = (fn, options) => original.call(app, async (gen) => { await gate; return fn(gen); }, options);
  return () => { release(); delete app.guard; };
}

// Een gegeven en een behandeling met een afspraak, beide geopend.
async function loadedApp() {
  const { dev, app, patientId } = await dossierApp();
  app.showItemForm(EPISODE_KIND, 'new');
  assert.equal(await app.saveItem({ name: 'Proefepisode', icpc_code: 'R96', start_date: '2026-11-25' }), true);
  const episodeId = app.state.openItemId;
  app.showMedForm('new');
  assert.equal(await app.saveAgreement({ product: MED_PRODUCT, dose: MED_DOSE, episode_id: episodeId, start_date: '2026-11-25' }), true);
  app.showTreatment(app.medicationGroups()[0].treatmentId);
  app.showItemForm(MED_KIND, 'new');
  assert.equal(await app.saveItem(HYP_INPUT), true);
  return { dev, app, patientId, itemId: app.state.openItemId };
}

function toParent(app, itemId, sub, target) {
  app.state.openItemId = itemId;
  const parent = LOADED_SCREENS[sub].parent(app, target);
  app.showScreen(parent.tab, parent.sub);
  return parent;
}

test('register: laadschermen staan in SCREENS en hebben een doel in de tests', () => {
  assert.deepEqual(Object.keys(LOADED_TARGETS).sort(), Object.keys(LOADED_SCREENS).sort());
  assert.deepEqual([...REGISTER_SUBS], Object.keys(SCREENS));
  for (const [name, screen] of Object.entries(LOADED_SCREENS)) {
    assert.ok(SCREENS[name], name + ' in SCREENS');
    assert.ok(!('restore' in SCREENS[name]), name + ': herstel via het register van laadschermen');
    assert.equal(typeof screen.read, 'function', name);
    if (!screen.reopen) assert.equal(typeof screen.parentAfterUnlock, 'function', name);
  }
});

test('register: elk laadscherm heeft een weergave in app.js', () => {
  const source = readFileSync(new URL('../app/js/app.js', import.meta.url), 'utf8');
  const views = /const LOADED_VIEWS = Object\.freeze\(\{([\s\S]*?)\n\}\);/.exec(source);
  assert.ok(views, 'LOADED_VIEWS in app.js');
  const names = [...views[1].matchAll(/^\s*'?([\w-]+)'?:/gm)].map((m) => m[1]).sort();
  assert.deepEqual(names, Object.keys(LOADED_SCREENS).sort());
});

test('laadschermen: openen, weigeren via showScreen, terugknop, loepje, bezig en verlaten tijdens laden', async () => {
  const { app, itemId } = await loadedApp();
  const check = watchRule(app, (a, label) => loadedRule(a, label, { loading: true }));
  for (const [sub, targets] of Object.entries(LOADED_TARGETS)) {
    const screen = LOADED_SCREENS[sub];
    for (const target of targets) {
      const label = sub + (target ? ' (' + target + ')' : '');
      const parent = toParent(app, itemId, sub, target);
      assert.equal(await app.openLoaded(sub, target), true, label + ': openen');
      loadedRule(app, label + ': open');
      if (sub === 'versions') {
        assert.equal(app.state.versions.target, target, label + ': doel');
        const record = { item: itemId, patient: app.state.openPatientId, agreement: app.shownAgreement() && app.shownAgreement().id };
        assert.equal(app.state.versions.id, record[target], label + ': record');
      }
      assert.equal(app.state.work.sub, sub);
      assert.deepEqual(app.currentScreen(), { tab: loadedTab(screen, target), sub, versions: target }, label + ': currentScreen');

      app.showScreen(parent.tab, parent.sub);
      loadedRule(app, label + ': terugknop');
      app.showScreen(loadedTab(screen, target), sub);
      assert.equal(app.state.work.sub, parent.sub, label + ': showScreen weigert');

      await app.openLoaded(sub, target);
      const here = app.currentScreen();
      app.showSub('search');
      loadedRule(app, label + ': loepje');
      assert.equal(await app.returnTo(here), true, label + ': terug');
      loadedRule(app, label + ': terug');
      assert.equal(app.state.work.sub, sub);

      toParent(app, itemId, sub, target);
      app.state.busy = true;
      assert.equal(await app.openLoaded(sub, target), false, label + ': bezig');
      assert.equal(app.state.work.sub, parent.sub);
      app.state.busy = false;

      for (const leave of [() => app.showScreen(parent.tab, parent.sub), () => app.showSub('search'), () => app.showScreen('soep', null)]) {
        toParent(app, itemId, sub, target);
        const release = gateReads(app);
        const pending = app.openLoaded(sub, target);
        assert.equal(app.state.busy, true, label + ': bezig tijdens laden');
        loadedRule(app, label + ': laden', { loading: true });
        leave();
        const chosen = { tab: app.state.work.tab, sub: app.state.work.sub };
        release();
        assert.equal(await pending, false, label + ': late uitkomst');
        loadedRule(app, label + ': na verlaten');
        assert.deepEqual({ tab: app.state.work.tab, sub: app.state.work.sub }, chosen, label + ': gekozen scherm blijft');
      }
    }
  }
  check();
});

test('laadschermen: na vergrendelen en ontgrendelen opnieuw geladen of het scherm eronder', async () => {
  for (const [sub, targets] of Object.entries(LOADED_TARGETS)) {
    for (const target of targets) {
      const label = sub + (target ? ' (' + target + ')' : '');
      const { dev, app, itemId } = await loadedApp();
      toParent(app, itemId, sub, target);
      assert.equal(await app.openLoaded(sub, target), true, label);
      const again = await relock(dev, app);
      loadedRule(app, label + ': vergrendeld');
      const check = watchRule(again, (a, l) => loadedRule(a, l, { loading: true }));
      assert.equal(await again.unlock({ password: PASSWORD }), true, label);
      for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve));
      const screen = LOADED_SCREENS[sub];
      // Na ontgrendelen komt een scherm van het tabblad Medicatie terug als het overzicht.
      const expected = screen.reopen ? sub : loadedTab(screen, target) === 'medication' ? null : screen.parentAfterUnlock({ item: target === 'item' });
      assert.equal(again.state.work.sub, expected, label + ': scherm na ontgrendelen');
      loadedRule(again, label + ': ontgrendeld');
      await again.lock();
      check();
    }
  }
});

test('laadschermen: vergrendelen, pagina sluiten, even weg en de bestandskiezer terwijl het scherm leest', async () => {
  for (const [sub, targets] of Object.entries(LOADED_TARGETS)) {
    for (const target of targets) {
      const label = sub + (target ? ' (' + target + ')' : '');
      for (const [how, interrupt] of [['vergrendelen', (app) => app.lock()], ['pagina sluiten', (app) => app.pageClosed()]]) {
        const { app, itemId } = await loadedApp();
        toParent(app, itemId, sub, target);
        const release = gateReads(app);
        const pending = app.openLoaded(sub, target);
        const locking = interrupt(app);
        release();
        assert.equal(await pending, false, label + ', ' + how);
        await locking;
        assert.equal(app.state.view, 'locking', label + ', ' + how + ': daarna herladen');
        assert.equal(app.loadedOpen, null, label + ', ' + how);
        for (const screen of Object.values(LOADED_SCREENS)) assert.equal(app.state[screen.state], null, label + ', ' + how + ': ' + screen.state);
      }

      let { app, itemId } = await loadedApp();
      toParent(app, itemId, sub, target);
      const release = gateReads(app);
      const pending = app.openLoaded(sub, target);
      assert.equal(app.state.busy, true, label + ': bezig tijdens laden');
      app.hidden();
      assert.equal(app.state.view, 'locking', label + ': even weg tijdens laden vergrendelt meteen');
      app.visible();
      release();
      assert.equal(await pending, false, label + ': late uitkomst na even weg');
      assert.equal(app.state.view, 'locking', label + ': niets teruggezet');
      assert.equal(app.loadedOpen, null, label + ': even weg');
      for (const screen of Object.values(LOADED_SCREENS)) assert.equal(app.state[screen.state], null, label + ', even weg: ' + screen.state);

      ({ app, itemId } = await loadedApp());
      app.showScreen('more', 'general');
      assert.equal(app.armPicker(), true);
      toParent(app, itemId, sub, target);
      assert.equal(await app.openLoaded(sub, target), true, label + ': na de kiezer');
      app.hidden();
      assert.equal(app.awayLimit, app.state.settings['lock.awayMinutes'] * MIN, label + ': geen uitzondering voor de kiezer');
      app.visible();
      loadedRule(app, label + ': terug na de kiezer');
      await app.lock();
    }
  }
});

// --- Medicatie: starten, wijzigen, stoppen en corrigeren -----------------------

const MED_PRODUCT = Object.freeze({ source: 'free', name: 'Proefmiddel B 10 mg, tabletten' });
const MED_DOSE = Object.freeze({ type: 'frequency', amount: 1, times: 2, per: 'day', unit: 'T' });

// Een sessie op `today` met een geopende patiënt en een open episode.
async function medicationApp(today = '2027-03-01') {
  const { dev, app, patientId } = await dossierApp();
  dev.now = new Date(today + 'T12:00:00.000Z');
  app.showItemForm(EPISODE_KIND, 'new');
  assert.equal(await app.saveItem({ name: 'Proefepisode', icpc_code: 'R96', start_date: '2027-01-01' }), true);
  return { dev, app, patientId, episodeId: app.state.openItemId };
}

async function startAgreement(app, inputs) {
  assert.equal(app.showMedForm('new'), true);
  return app.saveAgreement(Object.assign({ product: MED_PRODUCT, dose: MED_DOSE }, inputs));
}

function onlyGroup(app) {
  const groups = app.medicationGroups();
  assert.equal(groups.length, 1);
  return groups[0];
}

test('medicatie starten met een nieuwe episode: episode vanaf vandaag, afspraak later na bevestigen, één transactie', async () => {
  const { dev, app, patientId } = await medicationApp('2027-03-01');
  const before = (await auditContents(dev.backend.disk)).length;
  const inputs = { icpc_code: 'R96', start_date: '2027-03-15' };
  assert.equal(await startAgreement(app, inputs), false);
  assert.deepEqual(app.state.medWarning, { date: '2027-03-15', days: 14 });
  assert.equal(app.state.message.key, 'med.confirmStart');
  assert.equal((await auditContents(dev.backend.disk)).length, before, 'zonder bevestigen niets opgeslagen');
  const commit = dev.backend.commit.bind(dev.backend);
  let commits = 0;
  dev.backend.commit = async (tx) => { commits += 1; return commit(tx); };
  assert.equal(await app.saveAgreement(Object.assign({ product: MED_PRODUCT, dose: MED_DOSE, confirm_start: inputs.start_date }, inputs)), true);
  assert.equal(commits, 1, 'episode en afspraak in één transactie');
  const group = onlyGroup(app);
  const agreement = group.chain[0].data;
  assert.equal(agreement.start_date, '2027-03-15');
  assert.equal(agreement.agreement_date, '2027-03-01');
  const episode = app.state.dossier.find((it) => it.id === agreement.episode_id);
  assert.equal(episode.kind, EPISODE_KIND);
  assert.equal(episode.data.start_date, '2027-03-01', 'een episode begint niet in de toekomst');
  assert.equal(episode.data.patient_id, patientId);
  assert.deepEqual(app.state.work, { tab: 'medication', sub: null, form: null });
  assert.equal(app.state.medHighlight, group.treatmentId);
  assert.equal(app.state.message.key, 'med.saved');
  const audit = (await auditContents(dev.backend.disk)).slice(before);
  assert.deepEqual(audit.map((c) => c.action + ':' + c.kind), ['create:episode', 'create:med_agreement']);
});

test('medicatie starten: een open episode van de patiënt is verplicht', async () => {
  const { app, episodeId } = await medicationApp('2027-03-01');
  assert.equal(await startAgreement(app, { start_date: '2027-03-01' }), false);
  assert.equal(app.state.medErrors.episode_id, 'med.error.episode');
  assert.equal(await startAgreement(app, { episode_id: '00000000-0000-4000-8000-000000000000', start_date: '2027-03-01' }), false);
  assert.equal(app.state.medErrors.episode_id, 'med.error.episode');
  assert.equal(await startAgreement(app, { episode_id: episodeId, start_date: '2027-03-01' }), true);
  assert.equal(onlyGroup(app).chain[0].data.episode_id, episodeId);
});

test('medicatie: mislukt het schrijven, dan staat er na herladen geen episode, afspraak of logregel', async () => {
  const { dev, app } = await medicationApp('2027-03-01');
  const auditBefore = dev.backend.disk.audit.length;
  const recordsBefore = dev.backend.disk.records.length;
  const commit = dev.backend.commit.bind(dev.backend);
  dev.backend.commit = async (tx) => {
    if (tx.putRecords && tx.putRecords.some((r) => r.kind === AGREEMENT_KIND)) throw new Error('opslag vol');
    return commit(tx);
  };
  assert.equal(await startAgreement(app, { icpc_code: 'R96', start_date: '2027-03-01' }), false);
  assert.equal(app.state.message.key, 'error.unexpected');
  assert.deepEqual(app.medicationGroups(), []);
  dev.backend.commit = commit;
  const again = await relock(dev, app);
  assert.equal(await again.unlock({ password: PASSWORD }), true);
  assert.deepEqual(again.state.medication, []);
  assert.equal(again.state.dossier.filter((it) => it.kind === EPISODE_KIND).length, 1, 'alleen de episode van vóór de poging');
  assert.equal(dev.backend.disk.records.length, recordsBefore);
  assert.equal(dev.backend.disk.audit.length, auditBefore + 2, 'alleen lock en unlock');
});

// Verzonnen middelen uit de naslag: generiek en een product uit dezelfde
// groep (met generic_key), en een product zonder generieke naam.
const COUNT_GROUP = 'proefstof:500 mg|tablet|oraal gebruik';
const GENERIC_PRODUCT = Object.freeze({
  source: 'generic', source_version: '2026-12-01', name: 'Proefstof 500 mg tablet', substances: ['proefstof'],
  form: 'Tablet', route: 'Oraal gebruik', strength: '500 mg', generic_key: COUNT_GROUP,
});
const BRAND_PRODUCT = Object.freeze({
  source: 'cbg', source_version: '2026-12-01', registration: 'RVG 00001', name: 'Proefstof Merk 500 mg, tabletten',
  substances: ['proefstof'], generic_key: COUNT_GROUP,
});
const OWN_PRODUCT = Object.freeze({
  source: 'cbg', source_version: '2026-12-01', registration: 'RVG 00002', name: 'Proefcombinatie, tabletten', substances: ['proefstof'],
});

test('vaak voorgeschreven: elke opgeslagen nieuwe behandeling telt bij haar groep, in dezelfde transactie', async () => {
  const { dev, app, episodeId } = await medicationApp('2027-03-01');
  const commit = dev.backend.commit.bind(dev.backend);
  let commits = 0;
  dev.backend.commit = async (tx) => { commits += 1; return commit(tx); };
  const before = (await auditContents(dev.backend.disk)).length;
  assert.equal(await startAgreement(app, { product: GENERIC_PRODUCT, episode_id: episodeId, start_date: '2027-03-01' }), true);
  assert.equal(commits, 1, 'afspraak en telling in één transactie');
  assert.deepEqual(app.state.prescribeCounts, { [COUNT_GROUP]: { n: 1, last: '2027-03-01' } });
  dev.now = new Date('2027-03-02T12:00:00.000Z');
  assert.equal(await startAgreement(app, { product: BRAND_PRODUCT, episode_id: episodeId, start_date: '2027-03-02' }), true);
  assert.equal(await startAgreement(app, { product: OWN_PRODUCT, episode_id: episodeId, start_date: '2027-03-02' }), true);
  assert.equal(await startAgreement(app, { episode_id: episodeId, start_date: '2027-03-02' }), true);
  const expected = {
    [COUNT_GROUP]: { n: 2, last: '2027-03-02' },
    'product|00002|Proefcombinatie, tabletten': { n: 1, last: '2027-03-02' },
  };
  assert.deepEqual(app.state.prescribeCounts, expected, 'een product telt bij de groep; vrije tekst telt niet');
  const audit = (await auditContents(dev.backend.disk)).slice(before);
  assert.deepEqual(audit.map((c) => c.action + ':' + c.kind), [
    'create:med_agreement', 'create:prescribe_count', 'create:med_agreement', 'update:prescribe_count',
    'create:med_agreement', 'update:prescribe_count', 'create:med_agreement',
  ]);
  assert.ok(audit.filter((c) => c.kind === 'prescribe_count').every((c) => c.patient_id === null), 'de telling hoort bij geen patiënt');
  dev.backend.commit = commit;
  const again = await relock(dev, app);
  assert.equal(await again.unlock({ password: PASSWORD }), true);
  assert.deepEqual(again.state.prescribeCounts, expected, 'na ontgrendelen terug uit de kluis');
});

test('vaak voorgeschreven: wijzigen, stoppen, corrigeren en een mislukte opslag tellen niet', async () => {
  const { dev, app, episodeId } = await medicationApp('2027-03-01');
  assert.equal(await startAgreement(app, { product: GENERIC_PRODUCT, episode_id: episodeId, start_date: '2027-03-01' }), true);
  const counted = { [COUNT_GROUP]: { n: 1, last: '2027-03-01' } };
  const treatmentId = onlyGroup(app).treatmentId;
  app.showTreatment(treatmentId);
  assert.equal(app.showMedForm('correct'), true);
  assert.equal(await app.saveAgreement({ dose: Object.assign({}, MED_DOSE, { amount: 2 }) }), true);
  assert.deepEqual(app.state.prescribeCounts, counted, 'corrigeren');
  app.showTreatment(treatmentId);
  assert.equal(app.showMedForm('change'), true);
  assert.equal(await app.saveAgreement({ dose: Object.assign({}, MED_DOSE, { times: 3 }), start_date: '2027-03-01', reason_code: '5' }), true);
  assert.deepEqual(app.state.prescribeCounts, counted, 'wijzigen');
  app.showTreatment(treatmentId);
  assert.equal(app.showMedForm('stop'), true);
  assert.equal(await app.saveAgreement({ start_date: '2027-03-01', reason_code: '5' }), true);
  assert.deepEqual(app.state.prescribeCounts, counted, 'stoppen');
  const commit = dev.backend.commit.bind(dev.backend);
  dev.backend.commit = async (tx) => {
    if (tx.putRecords && tx.putRecords.some((r) => r.kind === AGREEMENT_KIND)) throw new Error('opslag vol');
    return commit(tx);
  };
  assert.equal(await startAgreement(app, { product: GENERIC_PRODUCT, episode_id: episodeId, start_date: '2027-03-01' }), false);
  assert.deepEqual(app.state.prescribeCounts, counted, 'mislukte opslag');
  dev.backend.commit = commit;
  const again = await relock(dev, app);
  assert.equal(await again.unlock({ password: PASSWORD }), true);
  assert.deepEqual(again.state.prescribeCounts, counted);
});

test('tellingen wissen: een nieuwe versie met lege groepen en logregel cleared; daarna telt voorschrijven opnieuw', async () => {
  const { dev, app, episodeId } = await medicationApp('2027-03-01');
  assert.equal(await app.clearPrescribeCounts(), false, 'zonder tellingen niets te wissen');
  assert.equal(await startAgreement(app, { product: GENERIC_PRODUCT, episode_id: episodeId, start_date: '2027-03-01' }), true);
  const before = (await auditContents(dev.backend.disk)).length;
  assert.equal(await app.clearPrescribeCounts(), true);
  assert.deepEqual(app.state.prescribeCounts, {});
  assert.equal(app.state.message.key, 'counts.cleared');
  const audit = await auditContents(dev.backend.disk);
  assert.equal(audit.length, before + 1);
  const last = audit[audit.length - 1];
  assert.equal(last.action, 'update');
  assert.equal(last.kind, PRESCRIBE_COUNT_KIND);
  assert.equal(last.detail, 'cleared');
  assert.equal(last.patient_id, null, 'geen patiënt in de logregel');
  const again = await relock(dev, app);
  assert.equal(await again.unlock({ password: PASSWORD }), true);
  assert.deepEqual(again.state.prescribeCounts, {}, 'gewist blijft gewist');
  assert.equal(await startAgreement(again, { product: GENERIC_PRODUCT, episode_id: episodeId, start_date: '2027-03-01' }), true);
  assert.deepEqual(again.state.prescribeCounts, { [COUNT_GROUP]: { n: 1, last: '2027-03-01' } }, 'opnieuw geteld vanaf 1');
});

test('vaak voorgeschreven: een kapotte groep in de opslag blokkeert het ontgrendelen niet en valt weg', async () => {
  const { dev, app, episodeId } = await medicationApp('2027-03-01');
  assert.equal(await startAgreement(app, { product: GENERIC_PRODUCT, episode_id: episodeId, start_date: '2027-03-01' }), true);
  const good = { [COUNT_GROUP]: { n: 1, last: '2027-03-01' } };
  const groups = Object.assign({}, good, {
    'proef|object': { n: 1, last: { toString: null } },
    'proef|lijst': { n: 2, last: ['2027-03-01'] },
  });
  await app.queue.run(app.session, (store, s, now) => V.putRecordsTx(store, s, {
    items: [{ id: app.prescribeCountId, kind: PRESCRIBE_COUNT_KIND, data: { groups } }], now,
  }));
  const again = await relock(dev, app);
  assert.equal(await again.unlock({ password: PASSWORD }), true, 'de kluis gaat open');
  assert.deepEqual(again.state.prescribeCounts, good, 'alleen de geldige telling');
});

test('medicatie stoppen vóór een geplande wijziging: na bevestigen wordt de wijziging geannuleerd', async () => {
  const { dev, app, episodeId } = await medicationApp('2027-03-01');
  assert.equal(await startAgreement(app, { episode_id: episodeId, start_date: '2027-03-01' }), true);
  const treatmentId = onlyGroup(app).treatmentId;
  app.showTreatment(treatmentId);
  assert.equal(app.state.work.sub, 'med-treatment');
  assert.equal(app.showMedForm('change'), true);
  const change = { dose: Object.assign({}, MED_DOSE, { times: 3 }), start_date: '2027-03-15', reason_code: '5', confirm_start: '2027-03-15' };
  assert.equal(await app.saveAgreement(change), true);
  assert.equal(app.state.message.key, 'med.changed');
  const planned = onlyGroup(app).chain[1];
  assert.equal(planned.from, '2027-03-15');
  app.showTreatment(treatmentId);
  assert.equal(app.showMedForm('stop'), true);
  const stop = { start_date: '2027-03-05', reason_code: '1', confirm_start: '2027-03-05' };
  const before = (await auditContents(dev.backend.disk)).length;
  assert.equal(await app.saveAgreement(stop), false);
  assert.deepEqual(app.state.medCancel, [planned.id]);
  assert.equal(app.state.message.key, 'med.confirmCancel');
  assert.equal((await auditContents(dev.backend.disk)).length, before);
  assert.equal(await app.saveAgreement(Object.assign({ confirm_cancel: [planned.id] }, stop)), true);
  assert.equal(app.state.message.key, 'med.stopped');
  assert.deepEqual(app.state.medStopped, { treatmentId, reasonCode: '1' });
  const group = onlyGroup(app);
  assert.equal(group.problem, null);
  assert.deepEqual(group.chain.map((e) => [e.from, e.stopped]), [['2027-03-01', false], ['2027-03-05', true]]);
  assert.deepEqual(group.cancelled.map((e) => e.id), [planned.id]);
  assert.equal(group.cancelled[0].data.cancel_type, 'annulled');
  const audit = (await auditContents(dev.backend.disk)).slice(before);
  assert.deepEqual(audit.map((c) => [c.action, c.kind, c.detail || null]), [
    ['create', 'med_agreement', null], ['update', 'med_agreement', 'cancelled'],
  ]);
  assert.equal(app.showHypersensitivityFor(treatmentId), true);
  assert.equal(app.state.work.sub, 'item-form');
  assert.deepEqual(app.state.itemForm.prefill, { agent: MED_PRODUCT.name });
});

test('medicatie wijzigen vóór een geplande wijziging; een ingegane afspraak wordt niet geannuleerd', async () => {
  const { app, episodeId } = await medicationApp('2027-03-01');
  assert.equal(await startAgreement(app, { episode_id: episodeId, start_date: '2027-03-01' }), true);
  const treatmentId = onlyGroup(app).treatmentId;
  app.showTreatment(treatmentId);
  app.showMedForm('change');
  assert.equal(await app.saveAgreement({ dose: MED_DOSE, start_date: '2027-03-15', reason_code: '5', confirm_start: '2027-03-15' }), true);
  const planned = onlyGroup(app).chain[1].id;
  app.showTreatment(treatmentId);
  app.showMedForm('change');
  const dose = Object.assign({}, MED_DOSE, { times: 1 });
  assert.equal(await app.saveAgreement({ dose, start_date: '2027-03-05', reason_code: '5', confirm_start: '2027-03-05', later: 'annul', confirm_cancel: [planned] }), true);
  const group = onlyGroup(app);
  assert.deepEqual(group.chain.map((e) => [e.from, e.data.dose.times]), [['2027-03-01', 2], ['2027-03-05', 1]]);
  assert.equal(group.cancelled.length, 1);
  app.showTreatment(treatmentId);
  app.showMedForm('change');
  assert.equal(await app.saveAgreement({ dose, start_date: '2027-02-20', reason_code: '5' }), false);
  assert.equal(app.state.medErrors.start_date, 'med.error.beforeToday', 'een stap kan niet eerder ingaan dan vandaag');
});

test('annuleren: een geplande behandeling zonder recept verdwijnt na bevestigen; logregel geannuleerd', async () => {
  const { dev, app, episodeId } = await medicationApp('2027-03-01');
  assert.equal(await startAgreement(app, { episode_id: episodeId, start_date: '2027-03-15', confirm_start: '2027-03-15' }), true);
  const group = onlyGroup(app);
  const first = group.chain[0];
  app.showTreatment(group.treatmentId);
  assert.deepEqual(app.endActionsFor(first.id), ['annul']);
  assert.equal(app.askCancel('erased'), false, 'schrappen kan pas als de afspraak is ingegaan');
  assert.equal(app.state.medEnd, null);
  assert.equal(app.askCancel('annulled'), true);
  assert.deepEqual(app.state.medEnd, { type: 'annulled', agreementId: first.id, ids: [first.id] });
  app.closeCancel();
  assert.equal(app.state.medEnd, null, 'Terug: er gebeurt niets');
  const before = (await auditContents(dev.backend.disk)).length;
  assert.equal(app.askCancel('annulled'), true);
  assert.equal(await app.confirmCancel(), true);
  assert.equal(app.state.message.key, 'med.annulled');
  assert.deepEqual(app.state.work, { tab: 'medication', sub: null, form: null }, 'de behandeling is weg: terug naar het overzicht');
  const after = onlyGroup(app);
  assert.equal(after.chain.length, 0);
  assert.equal(after.cancelled[0].data.cancel_type, 'annulled');
  const audit = (await auditContents(dev.backend.disk)).slice(before);
  assert.deepEqual(audit.map((c) => [c.action, c.detail || null]), [['update', 'cancelled']]);
});

test('schrappen: een ingegane afspraak zonder recept, met de geplande wijziging erna; met recept niet meer', async () => {
  const { dev, app, patientId, episodeId } = await medicationApp('2027-03-01');
  assert.equal(await startAgreement(app, { episode_id: episodeId, start_date: '2027-03-01' }), true);
  const treatmentId = onlyGroup(app).treatmentId;
  app.showTreatment(treatmentId);
  app.showMedForm('change');
  assert.equal(await app.saveAgreement({ dose: MED_DOSE, start_date: '2027-03-15', reason_code: '5', confirm_start: '2027-03-15' }), true);
  const [first, planned] = onlyGroup(app).chain;
  app.showTreatment(treatmentId);
  assert.deepEqual(app.endActionsFor(first.id), ['stop', 'erase']);
  assert.equal(app.askCancel('annulled'), false, 'annuleren kan niet meer: de afspraak is ingegaan');
  assert.equal(app.askCancel('erased'), true);
  assert.deepEqual(app.state.medEnd.ids, [first.id, planned.id]);
  let commits = 0;
  const commit = dev.backend.commit.bind(dev.backend);
  dev.backend.commit = async (tx) => { commits += 1; return commit(tx); };
  assert.equal(await app.confirmCancel(), false, 'eerst kiezen wat er met de stap hierna gebeurt');
  assert.equal(app.state.medErrors.cancel_later, 'med.error.chooseLater');
  assert.equal(await app.confirmCancel({ later: 'annul' }), true);
  assert.equal(commits, 1, 'in één transactie');
  assert.equal(app.state.message.key, 'med.erased');
  const group = onlyGroup(app);
  assert.deepEqual(group.cancelled.map((c) => [c.id, c.data.cancel_type]).sort(), [[first.id, 'erased'], [planned.id, 'annulled']].sort());

  await withAddress(app, patientId);
  assert.equal(await startAgreement(app, { episode_id: episodeId, product: { source: 'free', name: 'Proefmiddel H 5 mg, tabletten' }, start_date: '2027-03-01' }), true);
  const other = app.medicationGroups().find((g) => g.treatmentId !== treatmentId);
  assert.equal(app.openPrescription([other.chain[0].id]), true);
  assert.equal(await app.savePrescription({ lines: [{ quantity: '30', duration_days: '30' }] }), true);
  app.finishPrescription();
  app.showTreatment(other.treatmentId);
  assert.deepEqual(app.endActionsFor(other.chain[0].id), ['stop']);
  assert.equal(app.askCancel('erased'), false);
});

test('annuleren: de bevestiging geldt alleen voor wat de arts zag', async () => {
  const { dev, app, episodeId } = await medicationApp('2027-03-01');
  assert.equal(await startAgreement(app, { episode_id: episodeId, start_date: '2027-03-15', confirm_start: '2027-03-15' }), true);
  const group = onlyGroup(app);
  app.showTreatment(group.treatmentId);
  assert.equal(app.askCancel('annulled'), true);
  dev.now = new Date('2027-03-15T12:00:00.000Z');
  assert.equal(await app.confirmCancel(), false, 'intussen ingegaan: annuleren kan niet meer');
  assert.equal(app.state.message.key, 'med.cancelStale');
  assert.equal(app.state.medEnd, null);
  assert.equal(onlyGroup(app).chain.length, 1);
});

// Een afbouwschema van vier stappen vanaf 1 maart, elke week een stap; de
// eerste met recept.
async function schemeApp() {
  const env = await medicationApp('2027-03-01');
  const { app, patientId, episodeId } = env;
  await withAddress(app, patientId);
  assert.equal(await startAgreement(app, { episode_id: episodeId, start_date: '2027-03-01' }), true);
  const treatmentId = onlyGroup(app).treatmentId;
  assert.equal(app.openPrescription([onlyGroup(app).chain[0].id]), true);
  assert.equal(await app.savePrescription({ lines: [{ quantity: '14', duration_days: '7' }] }), true);
  app.finishPrescription();
  for (const [date, times] of [['2027-03-08', 3], ['2027-03-15', 2], ['2027-03-22', 1]]) {
    app.showTreatment(treatmentId);
    app.chooseStep(onlyGroup(app).chain.at(-1).id);
    assert.equal(app.showMedForm('change'), true);
    const end = times === 1 ? { end_date: '2027-03-28' } : {};
    assert.equal(await app.saveAgreement(Object.assign({ dose: Object.assign({}, MED_DOSE, { times }), start_date: date, reason_code: '5', confirm_start: date, place: 'insert' }, end)), true, 'stap ' + date);
  }
  const periods = () => onlyGroup(app).chain.map((e) => [e.data.dose ? e.data.dose.times : 'stop', e.from, e.to]);
  return Object.assign(env, { treatmentId, periods });
}

test('keten: een stap kiezen in het Verloop en later laten ingaan; de stappen erna schuiven mee in één transactie', async () => {
  const { dev, app, treatmentId, periods } = await schemeApp();
  assert.deepEqual(periods(), [[2, '2027-03-01', '2027-03-07'], [3, '2027-03-08', '2027-03-14'], [2, '2027-03-15', '2027-03-21'], [1, '2027-03-22', '2027-03-28']]);
  app.showTreatment(treatmentId);
  const c = onlyGroup(app).chain[2];
  assert.equal(app.chooseStep(c.id), true);
  assert.equal(app.shownAgreement().id, c.id);
  assert.deepEqual(app.endActionsFor(c.id), ['annul']);
  assert.equal(app.chooseStep(c.id), false, 'nog eens: terug naar vandaag');
  assert.equal(app.shownAgreement().id, onlyGroup(app).chain[0].id);
  app.chooseStep(c.id);
  assert.equal(app.showMedForm('change'), true);
  const input = { dose: Object.assign({}, MED_DOSE, { times: 2 }), start_date: '2027-03-22', reason_code: '5', confirm_start: '2027-03-22' };
  assert.equal(await app.saveAgreement(input), false);
  assert.equal(app.state.medErrors.place, 'med.error.choosePlace', 'verplaatsen of invoegen: zonder voorkeuze');
  const before = (await auditContents(dev.backend.disk)).length;
  let commits = 0;
  const commit = dev.backend.commit.bind(dev.backend);
  dev.backend.commit = async (tx) => { commits += 1; return commit(tx); };
  assert.equal(await app.saveAgreement(Object.assign({ place: 'replace' }, input)), true);
  assert.equal(commits, 1);
  assert.deepEqual(periods(), [[2, '2027-03-01', '2027-03-07'], [3, '2027-03-08', '2027-03-21'], [2, '2027-03-22', '2027-03-28'], [1, '2027-03-29', '2027-04-04']]);
  const audit = (await auditContents(dev.backend.disk)).slice(before);
  assert.deepEqual(audit.map((x) => [x.action, x.detail || null]), [['create', null], ['update', 'cancelled'], ['update', 'chain']]);
});

test('keten: een stap annuleren met de keuze voor de stappen hierna; alles annuleren vraagt een reden en stopt de behandeling', async () => {
  const { app, treatmentId, periods } = await schemeApp();
  app.showTreatment(treatmentId);
  const c = onlyGroup(app).chain[2];
  app.chooseStep(c.id);
  assert.equal(app.askCancel('annulled'), true);
  assert.equal(await app.confirmCancel({}), false);
  assert.equal(app.state.medErrors.cancel_later, 'med.error.chooseLater', 'geen voorkeuze');
  assert.equal(await app.confirmCancel({ later: 'annul' }), false);
  assert.equal(app.state.medErrors.reason_code, 'med.error.reasonRequired', 'de stop krijgt een reden');
  assert.equal(await app.confirmCancel({ later: 'annul', reason_code: '8' }), true);
  assert.deepEqual(periods(), [[2, '2027-03-01', '2027-03-07'], [3, '2027-03-08', '2027-03-14'], ['stop', '2027-03-15', null]]);
});

test('keten: de enige stap schrappen met een geplande stop hierna; de stop gaat mee zonder keuze', async () => {
  const { app, episodeId } = await medicationApp('2027-03-01');
  assert.equal(await startAgreement(app, { episode_id: episodeId, start_date: '2027-03-01' }), true);
  const treatmentId = onlyGroup(app).treatmentId;
  app.showTreatment(treatmentId);
  assert.equal(app.showMedForm('stop'), true);
  assert.equal(await app.saveAgreement({ start_date: '2027-03-10', reason_code: '10', confirm_start: '2027-03-10' }), true);
  const [first, stop] = onlyGroup(app).chain;
  assert.equal(stop.stopped, true);
  app.showTreatment(treatmentId);
  app.chooseStep(first.id);
  assert.equal(app.askCancel('erased'), true);
  assert.equal(await app.confirmCancel({}), true);
  const group = app.treatmentGroup(treatmentId);
  assert.deepEqual([group.chain.length, group.cancelled.map((e) => e.id).sort()], [0, [first.id, stop.id].sort()]);
});

test('keten: een nieuwe annuleervraag begint zonder de keuze en reden van een eerdere vraag', async () => {
  const { app, treatmentId, periods } = await schemeApp();
  app.showTreatment(treatmentId);
  const [, b, c] = onlyGroup(app).chain;
  app.chooseStep(b.id);
  assert.equal(app.askCancel('annulled'), true);
  app.setWorkField('med-cancel_later', 'annul');
  app.setWorkField('med-reason_code', '8');
  app.setWorkField('med-reason_text', 'proeftekst');
  app.closeCancel();
  app.chooseStep(c.id);
  assert.equal(app.askCancel('annulled'), true);
  const fields = app.state.work.form ? app.state.work.form.fields : {};
  assert.deepEqual(['med-cancel_later', 'med-reason_code', 'med-reason_text'].filter((f) => f in fields), []);
  const before = periods();
  assert.equal(await app.confirmCancel({}), false, 'bevestigen zonder nieuwe keuze');
  assert.deepEqual(periods(), before, 'verandert niets');
});

test('keten: een stap annuleren en de stappen hierna naar voren of laten staan', async () => {
  for (const [later, expected] of [
    ['forward', [[2, '2027-03-01', '2027-03-07'], [3, '2027-03-08', '2027-03-14'], [1, '2027-03-15', '2027-03-21']]],
    ['keep', [[2, '2027-03-01', '2027-03-07'], [3, '2027-03-08', '2027-03-21'], [1, '2027-03-22', '2027-03-28']]],
  ]) {
    const { app, treatmentId, periods } = await schemeApp();
    app.showTreatment(treatmentId);
    app.chooseStep(onlyGroup(app).chain[2].id);
    assert.equal(app.askCancel('annulled'), true);
    assert.equal(await app.confirmCancel({ later }), true, later);
    assert.deepEqual(periods(), expected, later);
  }
});

test('medicatie stoppen in de toekomst: de melding en de fout noemen de stopdatum', async () => {
  const { app, episodeId } = await medicationApp('2027-03-01');
  assert.equal(await startAgreement(app, { episode_id: episodeId, start_date: '2027-03-01' }), true);
  const treatmentId = onlyGroup(app).treatmentId;
  app.showTreatment(treatmentId);
  app.showMedForm('stop');
  assert.equal(await app.saveAgreement({ start_date: '2027-03-02', reason_code: '10' }), false);
  assert.equal(app.state.message.key, 'med.confirmStopOne');
  assert.equal(await app.saveAgreement({ start_date: '2027-03-10', reason_code: '10' }), false);
  assert.equal(app.state.message.key, 'med.confirmStop');
  assert.equal(await app.saveAgreement({ start_date: '2027-02-20', reason_code: '10' }), false);
  assert.equal(app.state.medErrors.start_date, 'med.error.beforePrevious');
});

test('medicatie corrigeren: zelfde afspraak met detail correction, niet meer na een recept', async () => {
  const { dev, app, episodeId } = await medicationApp('2027-03-01');
  assert.equal(await startAgreement(app, { episode_id: episodeId, start_date: '2027-03-01' }), true);
  const first = onlyGroup(app).chain[0];
  app.showTreatment(first.data.treatment_id);
  assert.equal(app.showMedForm('correct'), true);
  const before = (await auditContents(dev.backend.disk)).length;
  assert.equal(await app.saveAgreement({ dose: Object.assign({}, MED_DOSE, { amount: 2 }) }), true);
  assert.equal(app.state.message.key, 'med.corrected');
  assert.equal(app.state.work.sub, 'med-treatment');
  const corrected = onlyGroup(app).chain;
  assert.equal(corrected.length, 1);
  assert.equal(corrected[0].id, first.id);
  assert.equal(corrected[0].data.dose.amount, 2);
  assert.equal(app.state.medication.find((it) => it.id === first.id).version, 2);
  const audit = (await auditContents(dev.backend.disk)).slice(before);
  assert.deepEqual(audit.map((c) => [c.action, c.detail]), [['update', 'correction']]);
  const request = validateRequest({
    patient_id: first.data.patient_id, treatment_id: first.data.treatment_id, agreement_id: first.id,
    request_date: '2027-03-01', quantity: 28, unit: 'T', duration_days: 14,
  }).data;
  assert.ok(request);
  await app.queue.run(app.session, (store, s, now) => V.putRecordsTx(store, s, { items: [{ kind: REQUEST_KIND, data: request }], now }));
  app.state.medication = app.state.medication.concat([{ id: 'verzonnen-verzoek', version: 1, kind: REQUEST_KIND, data: request, valid: true }]);
  assert.equal(app.canCorrect(first.id), false);
  assert.equal(app.correctionBlocker(first.id).data.request_date, '2027-03-01');
  assert.equal(app.showMedForm('correct'), false);
  assert.equal(app.state.message.key, 'med.correctBlocked');
});

test('eerdere versies van een afspraak: gecorrigeerd en geannuleerd, terug naar de behandeling', async () => {
  const { app, episodeId } = await medicationApp('2027-03-01');
  assert.equal(await startAgreement(app, { episode_id: episodeId, start_date: '2027-03-01' }), true);
  const treatmentId = onlyGroup(app).treatmentId;
  app.showTreatment(treatmentId);
  app.showMedForm('change');
  assert.equal(await app.saveAgreement({ dose: MED_DOSE, start_date: '2027-03-15', reason_code: '5', confirm_start: '2027-03-15' }), true);
  const planned = onlyGroup(app).chain[1].id;
  app.showTreatment(treatmentId);
  app.showMedForm('correct');
  assert.equal(await app.saveAgreement({ instructions: 'proefopmerking' }), true);
  const first = app.shownAgreement();
  assert.equal(await app.openLoaded('versions', 'agreement'), true);
  assert.deepEqual(app.state.work, { tab: 'medication', sub: 'versions', form: null });
  assert.deepEqual(app.state.versions.list.map((v) => v.type), ['corrected', 'created']);
  assert.equal(app.state.versions.id, first.id);
  app.showTreatment(treatmentId);
  app.showMedForm('stop');
  assert.equal(await app.saveAgreement({ start_date: '2027-03-05', reason_code: '10', confirm_start: '2027-03-05', confirm_cancel: [planned] }), true);
  app.state.medTreatmentId = treatmentId;
  const group = onlyGroup(app);
  assert.equal(group.cancelled[0].id, planned);
  app.state.versions = null;
  app.loadedOpen = null;
  // De vervallen afspraak zelf: versie 2 heet vervallen.
  app.state.versions = { id: planned, target: 'agreement', kind: null, list: null };
  app.loadedOpen = 'versions';
  app.state.work = { tab: 'medication', sub: 'versions', form: null };
  const token = ++app.loadToken;
  assert.equal(await app.readVersions(token, 'agreement'), true);
  assert.deepEqual(app.state.versions.list.map((v) => v.type), ['cancelled', 'created']);
  const parent = LOADED_SCREENS.versions.parent(app, 'agreement');
  assert.deepEqual(parent, { tab: 'medication', sub: 'med-treatment' });
});

test('medicatie corrigeren: het middel in alle stappen zolang de behandeling geen recept heeft; de dosering altijd', async () => {
  const { dev, app, patientId, episodeId } = await medicationApp('2027-03-01');
  assert.equal(await startAgreement(app, { episode_id: episodeId, start_date: '2027-03-01' }), true);
  const treatmentId = onlyGroup(app).treatmentId;
  const other = { source: 'free', name: 'Proefmiddel C 5 mg, tabletten' };
  app.showTreatment(treatmentId);
  app.showMedForm('change');
  assert.equal(await app.saveAgreement({ dose: MED_DOSE, start_date: '2027-03-15', reason_code: '5', confirm_start: '2027-03-15' }), true);
  // Met een geplande wijziging en zonder recept: het middel gaat mee in beide stappen.
  app.showTreatment(treatmentId);
  const first = app.shownAgreement();
  assert.equal(app.canCorrectProduct(first.id), true);
  app.showMedForm('correct');
  const before = (await auditContents(dev.backend.disk)).length;
  assert.equal(await app.saveAgreement({ product: other }), true);
  assert.deepEqual(onlyGroup(app).chain.map((e) => e.data.product.name), [other.name, other.name]);
  const audit = (await auditContents(dev.backend.disk)).slice(before);
  assert.deepEqual(audit.map((c) => [c.action, c.detail]), [['update', 'correction'], ['update', 'correction']]);
  // Na een recept bij een van de stappen: het middel niet meer, de dosering wel.
  await withAddress(app, patientId);
  assert.equal(app.openPrescription([onlyGroup(app).chain[1].id]), true);
  assert.equal(await app.savePrescription({ lines: [{ quantity: '14', duration_days: '7' }] }), true);
  app.finishPrescription();
  app.showTreatment(treatmentId);
  assert.equal(app.canCorrectProduct(first.id), false);
  app.showMedForm('correct');
  assert.equal(await app.saveAgreement({ product: MED_PRODUCT }), false);
  assert.equal(app.state.medErrors.product, 'med.error.productPrescribed');
  assert.equal(await app.saveAgreement({ product: Object.assign({ name: other.name }, { source: 'free' }) }), true, 'hetzelfde middel in een andere volgorde is geen wijziging');
  app.showTreatment(treatmentId);
  app.showMedForm('correct');
  assert.equal(await app.saveAgreement({ dose: Object.assign({}, MED_DOSE, { amount: 2 }) }), true);
  const group = onlyGroup(app);
  assert.deepEqual(group.chain.map((e) => e.data.product.name), [other.name, other.name]);
  // Na stoppen: het voorgevulde middel komt uit de laatste afspraak die gold.
  app.showTreatment(treatmentId);
  app.showMedForm('stop');
  assert.equal(await app.saveAgreement({ start_date: '2027-03-01', reason_code: '1', confirm_cancel: [group.chain[1].id] }), true);
  assert.equal(app.showHypersensitivityFor(treatmentId), true);
  assert.deepEqual(app.state.itemForm.prefill, { agent: other.name });
});

test('medicatie: een bevestiging geldt alleen voor de datum en de afspraken die het formulier toonde', async () => {
  const { dev, app, episodeId } = await medicationApp('2027-03-01');
  assert.equal(await startAgreement(app, { episode_id: episodeId, start_date: '2027-03-01' }), true);
  const treatmentId = onlyGroup(app).treatmentId;
  for (const date of ['2027-03-15', '2027-03-25']) {
    app.showTreatment(treatmentId);
    app.chooseStep(onlyGroup(app).chain.at(-1).id);
    app.showMedForm('change');
    assert.equal(await app.saveAgreement({ dose: MED_DOSE, start_date: date, reason_code: '5', confirm_start: date, place: 'insert' }), true);
  }
  const [, march15, march25] = onlyGroup(app).chain.map((e) => e.id);
  app.showTreatment(treatmentId);
  app.showMedForm('stop');
  const before = (await auditContents(dev.backend.disk)).length;
  // Bevestigd voor een stop per 20 maart; daarna de datum naar 5 maart.
  const stop = { start_date: '2027-03-05', reason_code: '8', confirm_start: '2027-03-20', confirm_cancel: [march25] };
  assert.equal(await app.saveAgreement(stop), false);
  assert.deepEqual(app.state.medCancel, [march15, march25]);
  assert.equal(app.state.message.key, 'med.confirmCancel');
  assert.equal(await app.saveAgreement(Object.assign({}, stop, { confirm_cancel: [march15, march25] })), false, 'de datum is nog niet bevestigd');
  assert.deepEqual(app.state.medWarning, { date: '2027-03-05', days: 4 });
  assert.equal(await app.saveAgreement(Object.assign({}, stop, { confirm_cancel: [march15, march25, march15] })), false, 'geen dubbele id');
  assert.equal((await auditContents(dev.backend.disk)).length, before, 'niets opgeslagen zonder nieuwe bevestiging');
  assert.equal(await app.saveAgreement(Object.assign({}, stop, { confirm_start: '2027-03-05', confirm_cancel: [march25, march15] })), true);
  assert.deepEqual(onlyGroup(app).cancelled.map((e) => e.id).sort(), [march15, march25].sort());
});

test('medicatie stoppen op de dag dat een wijziging ingaat: de wijziging blijft, alleen latere worden geannuleerd', async () => {
  const { dev, app, episodeId } = await medicationApp('2027-03-01');
  assert.equal(await startAgreement(app, { episode_id: episodeId, start_date: '2027-03-01' }), true);
  const treatmentId = onlyGroup(app).treatmentId;
  for (const date of ['2027-03-15', '2027-03-25']) {
    app.showTreatment(treatmentId);
    app.chooseStep(onlyGroup(app).chain.at(-1).id);
    app.showMedForm('change');
    assert.equal(await app.saveAgreement({ dose: MED_DOSE, start_date: date, reason_code: '5', confirm_start: date, place: 'insert' }), true);
  }
  const [, march15, march25] = onlyGroup(app).chain.map((e) => e.id);
  dev.now = new Date('2027-03-15T12:00:00.000Z');
  app.showTreatment(treatmentId);
  assert.equal(app.shownAgreement().id, march15);
  app.showMedForm('stop');
  assert.equal(await app.saveAgreement({ start_date: '2027-03-15', reason_code: '8' }), false);
  assert.deepEqual(app.state.medCancel, [march25]);
  assert.equal(await app.saveAgreement({ start_date: '2027-03-15', reason_code: '8', confirm_cancel: [march25] }), true);
  const group = onlyGroup(app);
  assert.equal(group.problem, null);
  assert.deepEqual(group.chain.map((e) => [e.id === march15 ? 'wijziging' : e.stopped ? 'stop' : 'eerste', e.from]), [
    ['eerste', '2027-03-01'], ['wijziging', '2027-03-15'], ['stop', '2027-03-15'],
  ]);
  assert.equal(group.chain[2].data.previous_id, march15);
  assert.deepEqual(group.cancelled.map((e) => e.id), [march25]);
  assert.equal(app.medicationGroups().length, 1);
});

test('medicatie: een geplande stopdatum wijzigen naar later of eerder; gelijk opslaan verandert niets', async () => {
  const { dev, app, episodeId } = await medicationApp('2027-03-01');
  assert.equal(await startAgreement(app, { episode_id: episodeId, start_date: '2027-03-01' }), true);
  const treatmentId = onlyGroup(app).treatmentId;
  const stopAt = async (date, reason, cancel) => {
    app.showTreatment(treatmentId);
    assert.equal(app.showMedForm('stop'), true);
    return app.saveAgreement({ start_date: date, reason_code: reason, confirm_start: date, confirm_cancel: cancel });
  };
  const stops = () => onlyGroup(app).chain.filter((e) => e.stopped);
  assert.equal(await stopAt('2027-03-10', '8', []), true);
  const first = stops()[0].id;

  // Later: de geplande stop vervalt pas na bevestigen.
  assert.equal(await stopAt('2027-03-20', '8', []), false);
  assert.deepEqual(app.state.medCancel, [first]);
  assert.equal(await app.saveAgreement({ start_date: '2027-03-20', reason_code: '8', confirm_start: '2027-03-20', confirm_cancel: [first] }), true);
  let group = onlyGroup(app);
  assert.deepEqual(group.chain.map((e) => [e.stopped === true, e.from]), [[false, '2027-03-01'], [true, '2027-03-20']]);
  assert.deepEqual(group.cancelled.map((e) => e.id), [first]);
  const second = stops()[0].id;

  // Dezelfde datum en reden: niets opgeslagen, terug naar de behandeling.
  const before = (await auditContents(dev.backend.disk)).length;
  assert.equal(await stopAt('2027-03-20', '8', []), true);
  assert.equal(app.state.message.key, 'med.stopUnchanged');
  assert.equal(app.state.work.sub, 'med-treatment');
  assert.equal((await auditContents(dev.backend.disk)).length, before);
  assert.equal(stops()[0].id, second);

  // Een geplande wijziging ertussen: eerder stoppen laat beide vervallen.
  app.showTreatment(treatmentId);
  app.showMedForm('change');
  assert.equal(await app.saveAgreement({ dose: MED_DOSE, start_date: '2027-03-15', reason_code: '5', confirm_start: '2027-03-15', later: 'annul', confirm_cancel: [second] }), true);
  const change = onlyGroup(app).chain[1].id;
  assert.equal(await stopAt('2027-03-25', '8', []), true, 'na de wijziging, zonder geplande stop: niets vervalt');
  const third = stops()[0].id;
  assert.equal(await stopAt('2027-03-05', '8', [change, third]), true);
  group = onlyGroup(app);
  assert.deepEqual(group.chain.map((e) => [e.stopped === true, e.from]), [[false, '2027-03-01'], [true, '2027-03-05']]);
  assert.deepEqual(group.cancelled.map((e) => e.id).sort(), [first, second, change, third].sort());
});

test('medicatie: de eerste geplande stap verplaatsen annuleert die en maakt de nieuwe stap de eerste', async () => {
  const { app, episodeId } = await medicationApp('2027-03-01');
  assert.equal(await startAgreement(app, { episode_id: episodeId, start_date: '2027-03-08', confirm_start: '2027-03-08' }), true);
  const treatmentId = onlyGroup(app).treatmentId;
  const original = onlyGroup(app).chain[0].id;
  app.showTreatment(treatmentId);
  app.showMedForm('change');
  const two = Object.assign({}, MED_DOSE, { times: 2 });
  assert.equal(await app.saveAgreement({ dose: two, start_date: '2027-03-15', confirm_start: '2027-03-15' }), false, 'eerst kiezen');
  assert.equal(app.state.medErrors.place, 'med.error.choosePlace');
  assert.equal(await app.saveAgreement({ dose: two, start_date: '2027-03-15', confirm_start: '2027-03-15', place: 'replace', reason_code: '5' }), true);
  const chain = onlyGroup(app).chain;
  assert.equal(chain.length, 1, 'de oude dosering van 8 t/m 14 maart is weg');
  assert.equal(chain[0].from, '2027-03-15');
  assert.equal(chain[0].data.dose.times, 2);
  assert.equal(chain[0].data.previous_id, undefined, 'de eerste afspraak');
  assert.equal(chain[0].data.reason_code, undefined, 'geen reden van wijzigen bij een eerste afspraak');
  assert.equal(app.agreementById(original).data.cancel_type, 'annulled');

  const second = await medicationApp('2027-03-01');
  assert.equal(await startAgreement(second.app, { episode_id: second.episodeId, start_date: '2027-03-08', confirm_start: '2027-03-08' }), true);
  second.app.showTreatment(onlyGroup(second.app).treatmentId);
  second.app.showMedForm('change');
  assert.equal(await second.app.saveAgreement({ dose: two, start_date: '2027-03-15', confirm_start: '2027-03-15', place: 'insert', reason_code: '5' }), true);
  assert.deepEqual(onlyGroup(second.app).chain.map((e) => [e.from, e.to]), [['2027-03-08', '2027-03-14'], ['2027-03-15', null]], 'invoegen houdt de eerdere periode');
});

test('medicatie: bij twee geplande afspraken gaan scherm en corrigeren over de eerstvolgende', async () => {
  const { app, episodeId } = await medicationApp('2027-03-01');
  assert.equal(await startAgreement(app, { episode_id: episodeId, start_date: '2027-03-15', confirm_start: '2027-03-15' }), true);
  const treatmentId = onlyGroup(app).treatmentId;
  app.showTreatment(treatmentId);
  app.showMedForm('change');
  assert.equal(await app.saveAgreement({ dose: Object.assign({}, MED_DOSE, { times: 3 }), start_date: '2027-03-25', reason_code: '5', confirm_start: '2027-03-25', place: 'insert' }), true);
  const [march15, march25] = onlyGroup(app).chain.map((e) => e.id);
  app.showTreatment(treatmentId);
  assert.equal(app.shownAgreement().id, march15);
  assert.equal(app.showMedForm('correct'), true);
  assert.equal(app.state.medForm.agreementId, march15);
  assert.equal(await app.saveAgreement({ dose: Object.assign({}, MED_DOSE, { amount: 2 }), confirm_start: '2027-03-15' }), true);
  const [first, second] = onlyGroup(app).chain;
  assert.equal(first.id, march15);
  assert.equal(first.data.dose.amount, 2);
  assert.equal(second.id, march25);
  assert.equal(second.data.dose.amount, MED_DOSE.amount, 'de afspraak van 25 maart blijft');
});

// --- Recept ---------------------------------------------------------------------------------

const ADDRESS = Object.freeze({ address: 'Proefstraat 3', postcode: '9999 ZZ', city: 'Teststad', pharmacy: 'Testapotheek' });

async function withAddress(app, patientId) {
  assert.equal(await app.updatePatient(patientId, Object.assign({}, TEST_PATIENT, ADDRESS)), true);
}

async function printAudit(app) {
  const page = await V.readAuditPage(app.backend.store, app.session, { limit: 100000 });
  return page.entries.filter((e) => e.action === 'print');
}

test('recept: ontbrekende gegevens houden het receptscherm tegen; de afspraak is wel opgeslagen', async () => {
  const { app, episodeId } = await medicationApp('2027-03-01');
  assert.equal(app.showMedForm('new'), true);
  assert.equal(await app.saveAgreement({ product: MED_PRODUCT, dose: MED_DOSE, episode_id: episodeId, start_date: '2027-03-01' }, { prescription: true }), true);
  assert.equal(onlyGroup(app).chain.length, 1, 'de afspraak staat erin');
  assert.equal(app.state.work.sub, null, 'medicatieoverzicht, geen receptscherm');
  assert.equal(app.state.medRx, null);
  assert.deepEqual(app.state.medBlocked, { saved: true, patient: ['address', 'postcode', 'city'], prescriber: [] });
});

test('recept: opslaan met recept opent het receptscherm; afdrukken legt het verzoek vast met een regel print', async () => {
  const { app, patientId, episodeId } = await medicationApp('2027-03-01');
  await withAddress(app, patientId);
  assert.equal(app.showMedForm('new'), true);
  assert.equal(await app.saveAgreement({
    product: MED_PRODUCT, dose: Object.assign({}, MED_DOSE, { times: 3 }), episode_id: episodeId, start_date: '2027-03-01', end_date: '2027-03-07',
  }, { prescription: true }), true);
  const agreementId = onlyGroup(app).chain[0].id;
  assert.equal(app.state.work.sub, 'med-prescription');
  assert.deepEqual(app.state.medRx, { agreementIds: [agreementId], printed: null, repeat: false, previous: {} });
  assert.equal(app.canCorrect(agreementId), true, 'nog geen verzoek');
  // Fouten per regel, onder volgnummer.veld.
  assert.equal(await app.savePrescription({ lines: [{ quantity: '21,5', duration_days: '7' }] }), false);
  assert.deepEqual(app.state.medErrors, { '0.quantity': 'med.error.whole' });
  assert.equal(await app.savePrescription({ lines: [{ quantity: '21', duration_days: '7' }], pharmacy: 'Testapotheek' }), true);
  const [request] = app.state.medication.filter((it) => it.kind === REQUEST_KIND);
  assert.deepEqual(request.data, {
    patient_id: patientId, treatment_id: onlyGroup(app).treatmentId, agreement_id: agreementId, request_date: '2027-03-01', request_seq: 1,
    quantity: 21, unit: 'T', unit_version: 12, duration_days: 7, pharmacy: 'Testapotheek',
  });
  assert.deepEqual(app.state.medRx.printed, [request.id]);
  const prints = await printAudit(app);
  assert.equal(prints.length, 1);
  assert.equal(prints[0].kind, REQUEST_KIND);
  assert.equal(prints[0].record_id, request.id);
  assert.equal(prints[0].patient_id, patientId);
  assert.equal(await app.savePrescription({ lines: [{ quantity: '21' }] }), false, 'niet twee keer');
  assert.equal(app.canCorrect(agreementId), false, 'na het recept niet meer corrigeren');
  app.finishPrescription();
  assert.equal(app.state.work.sub, null);
  assert.equal(app.state.medRx, null);
});

test('herhaalrecept: actuele en geplande middelen met het vorige recept; ook vanuit gekozen recepten', async () => {
  const { app, patientId, episodeId } = await medicationApp('2027-03-01');
  assert.equal(await startAgreement(app, { episode_id: episodeId, start_date: '2027-01-01' }), true);
  assert.equal(app.showRepeat(), false, 'zonder adres de blokkade');
  assert.deepEqual(app.state.medBlocked, { saved: false, patient: ['address', 'postcode', 'city'], prescriber: [] });
  await withAddress(app, patientId);
  const groupOf = (name) => app.medicationGroups().find((g) => g.chain[0].data.product.name === name);
  const active = groupOf(MED_PRODUCT.name).chain[0].id;
  assert.equal(app.openPrescription([active]), true);
  assert.equal(await app.savePrescription({ lines: [{ quantity: '120', duration_days: '60' }] }), true);
  const [request] = app.state.medication.filter((it) => it.kind === REQUEST_KIND);
  app.finishPrescription();
  const planned = { source: 'free', name: 'Proefmiddel F 20 mg, capsules' };
  assert.equal(await startAgreement(app, { product: planned, episode_id: episodeId, start_date: '2027-04-01', confirm_start: '2027-04-01' }), true);
  const stoppedName = { source: 'free', name: 'Proefmiddel G 2 mg, tabletten' };
  assert.equal(await startAgreement(app, { product: stoppedName, episode_id: episodeId, start_date: '2027-01-01' }), true);
  const stopped = groupOf(stoppedName.name);
  assert.equal(app.openPrescription([stopped.chain[0].id]), true);
  assert.equal(await app.savePrescription({ lines: [{ quantity: '60', duration_days: '30' }] }), true);
  const stoppedRequest = app.state.medication.find((it) => it.kind === REQUEST_KIND && it.data.treatment_id === stopped.treatmentId);
  app.showTreatment(stopped.treatmentId);
  app.showMedForm('stop');
  assert.equal(await app.saveAgreement({ start_date: '2027-03-01', reason_code: '8' }), true);

  const choices = app.repeatChoices();
  assert.deepEqual(choices.map((c) => [c.entry.data.product.name, c.previous ? c.previous.id : null]),
    [[MED_PRODUCT.name, request.id], [planned.name, null]], 'gestopt valt weg');
  assert.equal(app.showRepeat(), true);
  assert.equal(app.state.work.sub, 'med-repeat');
  const plannedId = groupOf(planned.name).chain[0].id;
  assert.equal(app.repeatPrescription([]), false);
  assert.equal(app.repeatPrescription([stopped.chain[0].id]), false, 'gestopt niet te herhalen');
  assert.equal(app.repeatPrescription([active, plannedId]), true);
  assert.equal(app.state.work.sub, 'med-prescription');
  assert.deepEqual(app.state.medRx, { agreementIds: [active, plannedId], printed: null, repeat: true, previous: { [active]: request.id } });

  app.showMedication();
  assert.equal(app.repeatRequests([request.id]), true, 'vanuit de recepten');
  assert.deepEqual(app.state.medRx, { agreementIds: [active], printed: null, repeat: true, previous: { [active]: request.id } });
  app.showMedication();
  assert.equal(app.repeatRequests([stoppedRequest.id]), false, 'gestopt middel');
  assert.equal(app.repeatRequests([request.id, request.id]), false, 'twee keer dezelfde behandeling');
  assert.equal(app.repeatRequests([]), false);
});

test('recept: een herdruk schrijft alleen een regel print bij het verzoek, geen nieuw verzoek; recepten nieuwste eerst', async () => {
  const { dev, app, patientId, episodeId } = await medicationApp('2027-03-01');
  await withAddress(app, patientId);
  assert.equal(app.showMedForm('new'), true);
  assert.equal(await app.saveAgreement({ product: MED_PRODUCT, dose: MED_DOSE, episode_id: episodeId, start_date: '2027-03-01' }, { prescription: true }), true);
  assert.equal(await app.savePrescription({ lines: [{ quantity: '30', duration_days: '30' }] }), true);
  const [request] = app.state.medication.filter((it) => it.kind === REQUEST_KIND);
  app.finishPrescription();
  assert.equal(await app.reprintPrescription([request.id]), true);
  assert.deepEqual(app.state.medReprint, { requestIds: [request.id], date: '2027-03-01' });
  app.finishReprint();
  assert.equal(app.state.medReprint, null);
  const prints = await printAudit(app);
  assert.deepEqual(prints.map((e) => [e.record_id, e.version]), [[request.id, 1], [request.id, 1]]);
  assert.equal(app.state.medication.filter((it) => it.kind === REQUEST_KIND).length, 1, 'geen nieuw verzoek');
  dev.now = new Date('2027-03-02T12:00:00.000Z');
  assert.equal(app.openPrescription([onlyGroup(app).chain[0].id]), true);
  assert.equal(await app.savePrescription({ lines: [{ quantity: '10', duration_days: '5' }] }), true);
  const second = app.state.medRx.printed[0];
  assert.equal(app.openPrescription([onlyGroup(app).chain[0].id]), true);
  assert.equal(await app.savePrescription({ lines: [{ quantity: '12', duration_days: '6' }] }), true);
  const third = app.state.medRx.printed[0];
  app.finishPrescription();
  assert.deepEqual(app.patientRequests().map((r) => r.id), [third, second, request.id], 'nieuwste eerst, bij gelijke datum het laatst opgeslagene');
  assert.deepEqual(app.patientRequests('verzonnen'), []);
  assert.equal(await app.reprintPrescription([]), false);
  assert.equal(await app.reprintPrescription([onlyGroup(app).chain[0].id]), false, 'alleen verzoeken');
  assert.equal((await printAudit(app)).length, 4, 'drie recepten en één herdruk');
});

test('recept: de verstrekkingsduur loopt niet voorbij de geplande staking', async () => {
  const { app, patientId, episodeId } = await medicationApp('2027-03-01');
  await withAddress(app, patientId);
  assert.equal(await startAgreement(app, { episode_id: episodeId, start_date: '2027-01-01' }), true);
  const agreementId = onlyGroup(app).chain[0].id;
  app.showTreatment(onlyGroup(app).treatmentId);
  app.showMedForm('stop');
  assert.equal(await app.saveAgreement({ start_date: '2027-03-05', reason_code: '8', confirm_start: '2027-03-05' }), true);
  assert.equal(app.lastUseDayOf(app.agreementById(agreementId)), '2027-03-04');
  assert.equal(app.openPrescription([agreementId]), true);
  assert.equal(await app.savePrescription({ lines: [{ quantity: '30', duration_days: '30' }] }), false);
  assert.equal(app.state.medErrors['0.duration_days'], 'med.error.durationPastEnd');
  app.markDurationPastEnd(0, false);
  assert.equal(app.state.medErrors['0.duration_days'], undefined);
  assert.equal(await app.savePrescription({ lines: [{ quantity: '4', duration_days: '4' }] }), true);
});

test('recept: recepten van dezelfde dag houden hun volgorde na opnieuw ontgrendelen', async () => {
  const { dev, app, patientId, episodeId } = await medicationApp('2027-03-01');
  await withAddress(app, patientId);
  assert.equal(await startAgreement(app, { episode_id: episodeId, start_date: '2027-03-01' }), true);
  const agreementId = onlyGroup(app).chain[0].id;
  const saved = [];
  for (let days = 24; days <= 30; days++) {
    assert.equal(app.openPrescription([agreementId]), true);
    assert.equal(await app.savePrescription({ lines: [{ quantity: String(days), duration_days: String(days) }] }), true);
    saved.push(app.state.medRx.printed[0]);
    app.finishPrescription();
  }
  const seqs = saved.map((id) => app.state.medication.find((it) => it.id === id).data.request_seq);
  assert.deepEqual(seqs, [1, 2, 3, 4, 5, 6, 7], 'oplopend volgnummer');
  const before = app.patientRequests().map((r) => r.id);
  assert.deepEqual(before, saved.slice().reverse());
  await app.lock();
  const again = await unlocked(dev);
  assert.equal(await again.openPatient(patientId), true);
  assert.deepEqual(again.patientRequests().map((r) => r.id), before, 'dezelfde volgorde');
  const choice = again.repeatChoices().find((c) => c.entry.id === agreementId);
  assert.equal(choice.previous.data.duration_days, 30, 'herhalen neemt het laatste recept');
});

test('recept: bij zo nodig is de hoeveelheid verplicht; de reden bij de wettelijke stoffen ook', async () => {
  const { app, patientId, episodeId } = await medicationApp('2027-03-01');
  await withAddress(app, patientId);
  const product = Object.assign({}, MED_PRODUCT, { source: 'cbg', source_version: '2026-12-01', registration: 'RVG 00000', substances: ['verzonnenstof'], reason_required: true });
  assert.equal(app.showMedForm('new'), true);
  assert.equal(await app.saveAgreement({
    product, dose: Object.assign({}, MED_DOSE, { as_needed: true }), episode_id: episodeId, start_date: '2027-03-01',
  }, { prescription: true }), true);
  assert.equal(app.state.work.sub, 'med-prescription');
  assert.equal(await app.savePrescription({ lines: [{ quantity: '', duration_days: '30', reason_on_prescription: true }] }), false);
  assert.deepEqual(app.state.medErrors, { '0.quantity': 'dossier.error.required' });
  assert.equal(await app.savePrescription({ lines: [{ quantity: '20', duration_days: '30' }] }), false);
  assert.deepEqual(app.state.medErrors, { '0.reason_on_prescription': 'med.error.reasonOnPrescription' });
  assert.equal(await app.savePrescription({ lines: [{ quantity: '20', duration_days: '30', reason_on_prescription: true }] }), true);
  assert.equal(app.state.medication.find((it) => it.kind === REQUEST_KIND).data.reason_on_prescription, true);
});

test('recept: ook na wijzigen; niet bij stoppen of corrigeren, en niet bij een gestopte afspraak', async () => {
  const { app, patientId, episodeId } = await medicationApp('2027-03-01');
  await withAddress(app, patientId);
  assert.equal(await startAgreement(app, { episode_id: episodeId, start_date: '2027-03-01' }), true);
  const treatmentId = onlyGroup(app).treatmentId;
  app.showTreatment(treatmentId);
  app.showMedForm('change');
  assert.equal(await app.saveAgreement({ dose: Object.assign({}, MED_DOSE, { times: 3 }), start_date: '2027-03-01', reason_code: '5' }, { prescription: true }), true);
  const changed = onlyGroup(app).chain[onlyGroup(app).chain.length - 1];
  assert.deepEqual(app.state.medRx, { agreementIds: [changed.id], printed: null, repeat: false, previous: {} }, 'over de nieuwe afspraak');
  app.showTreatment(treatmentId);
  app.showMedForm('stop');
  assert.equal(await app.saveAgreement({ start_date: '2027-03-01', reason_code: '8' }, { prescription: true }), true);
  assert.equal(app.state.medRx, null, 'stoppen: geen recept');
  const stopped = onlyGroup(app).chain[onlyGroup(app).chain.length - 1];
  assert.equal(app.openPrescription([stopped.id]), false);
  assert.equal(app.openPrescription([]), false);
  assert.equal(app.openPrescription(['verzonnen']), false);
});
