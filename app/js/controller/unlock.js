// Methoden van AppController voor opstarten, inrichten, ontgrendelen en
// herstel; controller.js voegt ze toe aan de klasse.
import {
  FormatError, WrongSecretError, RecoveryKeyTypoError, IntegrityError, MIN_PASSWORD_LENGTH, isUint,
  normalizePassword,
} from '../crypto.js';
import * as V from '../vault.js';
import { AlreadyOpenError } from '../store.js';
import { isComplete } from '../prescriber.js';
import { isValidSignature } from '../signature.js';
import { PATIENT_KIND } from '../patient.js';
import { readAllOf, readCounterRecords, PATIENT_DATA_STATES } from '../patientstore.js';
import { PATIENT_SUBS, RESTORE_PARENT, loadedScreen } from '../screens.js';
import { lastBackupOf, RECENT_PATIENTS, defaultWork, normalizeWork } from './shared.js';

export const RECOVERY_GROUPS = 14;

// Terug waar je was (#76, besluit W3): binnen deze termijn na het
// vergrendelen, daarna het zoekscherm.
export const WORK_RESTORE_MS = 8 * 60 * 60 * 1000;

// Wat er na ontgrendelen terugkomt (#76): {work, patientId, itemId}. Alleen
// bestaande patiënten en gegevens van die patiënt; anders het zoekscherm.
export function planRestore(entry, { now, patients, dossier }) {
  const start = { work: defaultWork(), patientId: null, itemId: null };
  if (!entry) return start;
  const saved = Date.parse(entry.saved_at);
  if (!Number.isFinite(saved) || now < saved || now - saved >= WORK_RESTORE_MS) return start;
  const work = normalizeWork({ tab: entry.tab, sub: entry.sub });
  if (work.tab !== entry.tab || work.sub !== entry.sub) return start;
  const patient = entry.patient_id ? patients.find((p) => p.id === entry.patient_id) : null;
  const item = patient && entry.item_id
    ? dossier.find((it) => it.id === entry.item_id && it.data.patient_id === patient.id) : null;
  let sub = Object.prototype.hasOwnProperty.call(RESTORE_PARENT, work.sub) ? RESTORE_PARENT[work.sub] : work.sub;
  if (work.tab === 'more') {
    if (sub === 'item' || sub === 'patient-data') sub = null;
    return { work: { tab: 'more', sub, form: null }, patientId: patient ? patient.id : null, itemId: null };
  }
  if (!patient) return start;
  const loaded = loadedScreen(sub);
  if (loaded && !loaded.reopen) sub = loaded.parentAfterUnlock({ item });
  if (sub === 'item' && !item) sub = null;
  if (work.tab !== 'dossier' || (sub !== null && sub !== 'search' && !PATIENT_SUBS.has(sub))) sub = sub === 'search' ? 'search' : null;
  return { work: { tab: work.tab, sub, form: null }, patientId: patient.id, itemId: sub === 'item' ? item.id : null };
}

function isEmpty(store) {
  return Object.keys(store.meta).length === 0 && store.records.length === 0 && store.audit.length === 0;
}

function passwordLength(password) {
  try {
    return Array.from(normalizePassword(password)).length;
  } catch (err) {
    return 0;
  }
}

// Herstelsleutelgroep vergelijken zoals de invoer van de herstelsleutel
// (formaat §4): hoofdletters, I en L als 1, O als 0, spaties weg.
export function normalizeGroup(text) {
  return String(text || '').toUpperCase().replace(/[\s-]/g, '').replace(/[IL]/g, '1').replace(/O/g, '0');
}

function pickGroups(random) {
  const bytes = random(8);
  const first = bytes[0] % RECOVERY_GROUPS;
  let second = bytes[1] % (RECOVERY_GROUPS - 1);
  if (second >= first) second += 1;
  return [first, second].sort((a, b) => a - b);
}

export class UnlockPart {
  // --- Opstarten -----------------------------------------------------------------

  async start() {
    try {
      this.storage = await this.deps.openStorage();
    } catch (err) {
      if (err instanceof AlreadyOpenError) this.set({ view: 'already-open' });
      else this.set({ view: 'error', message: { key: 'error.storage', params: { detail: err.message || '' } } });
      return;
    }
    if (this.queue) this.queue.onCheck = (event) => this.onQueueCheck(event);
    this.icpcLoading = this.loadIcpc();
    this.medicinesLoading = this.loadMedicines();
    const store = this.backend.store;
    if (isEmpty(store)) {
      this.set({ view: 'onboarding', step: 'intro' });
      return;
    }
    const failed = store.meta.failed_unlocks;
    const count = failed && isUint(failed.count, 0, Number.MAX_SAFE_INTEGER) ? failed.count : 0;
    this.set({ view: 'locked', failedUnlocks: count });
  }

  // --- Onboarding (§12.1) ------------------------------------------------------

  goToStep(step) {
    if (this.state.view !== 'onboarding' || this.state.busy) return;
    const allowed = {
      intro: ['password', 'restore'],
      password: ['intro'],
      restore: ['intro'],
      key: ['check'],
      check: ['key'],
    };
    if (!(allowed[this.state.step] || []).includes(step)) return;
    this.set({ step, message: null });
  }

  checkPasswordPair(password, repeat) {
    if (passwordLength(password) < MIN_PASSWORD_LENGTH) {
      this.say('password.tooShort', { min: MIN_PASSWORD_LENGTH });
      return false;
    }
    if (password !== repeat) {
      this.say('password.mismatch');
      return false;
    }
    return true;
  }

  async choosePassword(password, repeat) {
    if (this.state.view !== 'onboarding' || this.state.step !== 'password') return false;
    if (!this.checkPasswordPair(password, repeat)) return false;
    return this.guard(async (gen) => {
      const t0 = this.deps.timer();
      const { tx, recoveryKey } = await V.createInstallation({
        password, now: this.deps.clock(), iterations: this.deps.kdfIterations,
      });
      this.alive(gen);
      const pbkdfMs = Math.round(this.deps.timer() - t0);
      const groups = pickGroups(this.deps.random);
      this.pending = { tx, recoveryKey, groups };
      this.set({ step: 'key', recoveryKey: recoveryKey.split('-'), groups, pbkdfMs });
    });
  }

  // Controleert twee groepen van de herstelsleutel en legt pas dan alles
  // vast (één transactie, lege opslag vereist).
  async confirmRecoveryGroups(answers) {
    if (this.state.view !== 'onboarding' || this.state.step !== 'check' || !this.pending) return false;
    const parts = this.pending.recoveryKey.split('-');
    const ok = this.pending.groups.every((g, i) => normalizeGroup(answers[i]) === parts[g]);
    if (!ok) {
      this.say('onboarding.check.wrong');
      return false;
    }
    return this.guard(async (gen) => {
      const tx = this.pending.tx;
      await this.queue.runPlain(() => tx);
      this.alive(gen);
      this.pending = null;
      let persisted = false;
      try { persisted = await this.deps.requestPersist(); } catch (err) { persisted = false; }
      let storage = null;
      try { storage = await this.deps.storageStatus(); } catch (err) { storage = null; }
      this.alive(gen);
      if (storage) storage = Object.assign({}, storage, { persisted: storage.persisted || persisted });
      this.set({ step: 'done', recoveryKey: null, groups: null, storage });
    });
  }

  // --- Ontgrendelen (§12.2, §12.3) ---------------------------------------------

  // secret: {password} of {recoveryKey} (tekst).
  async unlock(secret) {
    if (this.state.view !== 'locked') return false;
    const ok = await this.unlockInner(secret);
    if (ok) await this.afterRestore();
    return ok;
  }

  async unlockInner(secret) {
    return this.guard(async (gen) => {
      let session;
      this.checkKind = 'quick';
      try {
        ({ session } = await V.unlock(this.backend.store, secret));
        this.checkKind = null;
      } catch (err) {
        if (!(err instanceof IntegrityError)) this.checkKind = null;
        this.alive(gen);
        if (err instanceof WrongSecretError) {
          await this.queue.runPlain((store, now) => V.failedUnlockTx(store, now));
          const failed = this.backend.store.meta.failed_unlocks;
          this.set({ failedUnlocks: failed && isUint(failed.count, 0, Number.MAX_SAFE_INTEGER) ? failed.count : 0 });
          if (secret && typeof secret.recoveryKey === 'string') this.say('unlock.wrongRecovery');
          else this.say('unlock.wrong');
          return;
        }
        if (err instanceof RecoveryKeyTypoError) { this.say('unlock.typo'); return; }
        if (err instanceof FormatError) { this.say('unlock.unusable'); return; }
        throw err;
      }
      // Vergrendeld tijdens het afleiden van de sleutel: geen sessie openen
      // en niets schrijven.
      this.alive(gen);
      // Eerst inlezen, pas na alive(gen) in de toestand zetten: wie tijdens
      // het ontsleutelen vergrendelt, krijgt niets terug in het geheugen
      // (review PR #39, P2). Alle records worden vóór de regel unlock gelezen:
      // een record van een nieuwer schema (NewerSchemaError) weigert de
      // ontgrendeling dan zonder iets te schrijven (review PR #84, R4).
      const settings = await this.readSettings(session);
      this.alive(gen);
      const prescriber = await this.readPrescriber(session);
      this.alive(gen);
      const signature = await this.readSignature(session);
      this.alive(gen);
      const patients = await this.readPatients(session);
      this.alive(gen);
      const patientData = {};
      for (const key of PATIENT_DATA_STATES) {
        patientData[key] = await readAllOf(this.backend.store, session, key);
        this.alive(gen);
      }
      const saved = await this.loadWork(session);
      this.alive(gen);
      // Ook de teller van de patiëntnummers, die anders pas bij Nieuwe patiënt
      // wordt gelezen (review PR #84, R5).
      await readCounterRecords(this.backend.store, session);
      this.alive(gen);
      // Met de KDF-upgrade in dezelfde transactie (§12.2 stap 6, review PR
      // #23 P1-3): mislukt het schrijven, dan staat er niets in het log en
      // kan de gebruiker het gewoon opnieuw proberen.
      await this.queue.run(session, (store, s, now) => V.unlockTx(store, s, {
        now, password: secret.password, iterations: this.deps.kdfIterations,
      }));
      this.alive(gen);
      // Het logboek pas lezen na unlockTx: een verschuldigde volledige
      // controle loopt daar vóór de eerste schrijfactie (§12.2 stap 4).
      let recentPatients = await this.readRecentPatients(session, patients.patients);
      this.alive(gen);
      // De herinnering telt vanaf de beschermde regel, niet vanaf het veld in
      // meta (#24; review keten R2).
      const confirmedAt = await V.lastConfirmedBackup(this.backend.store, session);
      this.alive(gen);
      // Terug waar je was: alleen ontgrendeld met het wachtwoord en met
      // complete gegevens van de voorschrijver; bij een patiënt eerst een
      // nieuwe regel `view` (W4). Mislukt die, dan het zoekscherm.
      let plan = planRestore(saved, { now: this.now(), patients: patients.patients, dossier: patientData.dossier });
      const complete = isComplete(prescriber.prescriber) && isValidSignature(signature.signature);
      if (session.route !== 'password' || !complete) plan = planRestore(null, {});
      if (plan.patientId) {
        const p = patients.patients.find((x) => x.id === plan.patientId);
        try {
          await this.queue.run(session, (store, s, now) => V.auditTx(store, s, [
            { action: 'view', kind: PATIENT_KIND, record_id: p.id, version: p.version, patient_id: p.id },
          ], { now }));
          recentPatients = [{ id: p.id, ts: this.deps.clock().toISOString() }].concat(recentPatients.filter((x) => x.id !== p.id)).slice(0, RECENT_PATIENTS);
        } catch (err) {
          if (err instanceof IntegrityError || err instanceof V.ConflictError) throw err;
          plan = planRestore(null, {});
        }
        this.alive(gen);
      }
      this.applySettings(settings);
      this.applyPrescriber(prescriber);
      this.applySignature(signature);
      this.applyPatients(patients);
      // Terug op een laadscherm: al bij deze melding open, zodat de vaste
      // regel geldt; afterRestore() leest het daarna in.
      if (loadedScreen(plan.work.sub)) this.loadedOpen = plan.work.sub;
      this.set({ ...patientData, recentPatients, work: plan.work, openPatientId: plan.patientId, openItemId: plan.itemId });
      this.session = session;
      this.activity();
      if (session.route === 'recovery') {
        this.recoverySecret = secret.recoveryKey;
        this.set({ view: 'recovery-password', failedUnlocks: 0, lastFullCheckAt: session.lastFullCheckAt });
      } else {
        this.set({ view: this.readyView(), failedUnlocks: 0, lastFullCheckAt: session.lastFullCheckAt });
      }
      this.set({
        lastBackupAt: lastBackupOf(this.backend.store.meta), backupConfirmedAt: confirmedAt, fileCheck: null,
      });
    }, { messages: { NewerSchemaError: 'record.newerSchema' } });
  }

  // Na ontgrendelen terug op een laadscherm: de inhoud opnieuw inlezen.
  async afterRestore() {
    if (this.state.view !== 'ready') return;
    const sub = this.state.work.sub;
    const screen = loadedScreen(sub);
    if (screen && screen.reopen) await this.openLoaded(sub);
  }

  async setRecoveryPassword(password, repeat) {
    if (this.state.view !== 'recovery-password' || !this.recoverySecret) return false;
    if (!this.checkPasswordPair(password, repeat)) return false;
    return this.guard(async (gen) => {
      const current = { recoveryKey: this.recoverySecret };
      await this.queue.run(this.session, (store, s, now) => V.changePasswordTx(store, s, {
        current, newPassword: password, detail: 'recovery', now, iterations: this.deps.kdfIterations,
      }));
      this.alive(gen);
      this.recoverySecret = null;
      this.set({ view: this.readyView(), lastFullCheckAt: this.session.lastFullCheckAt });
      this.say('recovery.done');
    });
  }

  // Wachtwoord wijzigen (§12.4) met het huidige wachtwoord of de
  // herstelsleutel.
  async changePassword(current, password, repeat) {
    if (this.state.view !== 'ready') return false;
    if (!this.checkPasswordPair(password, repeat)) return false;
    return this.guard(async (gen) => {
      await this.queue.run(this.session, (store, s, now) => V.changePasswordTx(store, s, {
        current, newPassword: password, detail: 'user', now, iterations: this.deps.kdfIterations,
      }));
      this.alive(gen);
      this.say('password.changed');
    }, { messages: { WrongSecretError: 'password.wrongCurrent', RecoveryKeyTypoError: 'unlock.typo' } });
  }
}
