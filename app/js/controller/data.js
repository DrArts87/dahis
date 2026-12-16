// Methoden van AppController voor instellingen, controles, back-up,
// terugzetten, Logboek, opslag en metingen; controller.js voegt ze toe aan de klasse.
import {
  FormatError, WrongSecretError, RecoveryKeyTypoError, IntegrityError, MIN_ITERATIONS, DEFAULT_ITERATIONS,
  MAX_ITERATIONS, MAX_BACKUP_BYTES, pbkdf2Bytes, utf8,
} from '../crypto.js';
import * as V from '../vault.js';
import { SETTINGS_KIND, SETTINGS_SCHEMA, normalizeSettings, withSetting } from '../settings.js';
import { measureBackup } from '../benchmark.js';
import { readChosenFile, FileTooLargeError } from '../io.js';
import { lastBackupOf, readSingle } from './shared.js';

export const MEASURE_ITERATIONS = Object.freeze([MIN_ITERATIONS, DEFAULT_ITERATIONS, MAX_ITERATIONS]);

// Meting van de controles (taak 6): 0–10 regels per dag geeft in 5 jaar
// ongeveer 18.000 regels; 100.000 is de marge.
export const MEASURE_CHECK_SIZES = Object.freeze([
  Object.freeze({ auditRows: 20000, recordVersions: 2000 }),
  Object.freeze({ auditRows: 100000, recordVersions: 10000 }),
]);

// Meting van grote back-ups (taak 7): ongeveer deze bestandsgroottes, de
// laatste net onder de grens van 256 MiB (formaat §2.4).
export const MEASURE_BACKUP_MIB = Object.freeze([64, 128, 250]);

// Meting patiënten (E2, #58): inlezen en registreren bij zoveel dossiers.
export const MEASURE_PATIENTS = Object.freeze([100, 1000, 5000]);

function pad2(n) {
  return String(n).padStart(2, '0');
}

// Bestandsnaam dahis-backup-JJJJMMDD-UUMM.dahis in lokale tijd (§11.2).
export function backupFileName(date) {
  return 'dahis-backup-' + date.getFullYear() + pad2(date.getMonth() + 1) + pad2(date.getDate())
    + '-' + pad2(date.getHours()) + pad2(date.getMinutes()) + '.dahis';
}

// Leest een gekozen back-upbestand ({size, arrayBuffer()}, zoals File) in,
// pas na de controle van de grootte (§11.5 stap 1; FileTooLargeError).
async function readBackupFile(file) {
  if (!file || typeof file.size !== 'number' || typeof file.arrayBuffer !== 'function') {
    throw new FormatError('Geen bestand gekozen');
  }
  return readChosenFile(file, MAX_BACKUP_BYTES);
}

// Meldingen bij een gekozen back-upbestand (terugzetten, controleren).
const FILE_ERRORS = Object.freeze({
  FileTooLargeError: 'backup.tooBig',
  UnknownBackupFormatError: 'backup.newerFormat',
  WrongSecretError: 'file.wrongPassword',
  WrongRecoveryError: 'file.wrongRecovery',
  RecoveryKeyTypoError: 'unlock.typo',
  IntegrityError: 'file.damaged',
  FormatError: 'file.unusable',
});

export class DataPart {
  // --- Instellingen -----------------------------------------------------------------

  // Leest en ontsleutelt; verandert niets aan de toestand.
  async readSettings(session) {
    const { id, data } = await readSingle(this.backend.store, session, SETTINGS_KIND);
    // Nieuwe instelling nog niet bewaard (opslag van vóór 0.4.0, of nooit
    // een instelling gewijzigd): één keer melden (review PR #23).
    const stored = data && typeof data === 'object' && !Array.isArray(data)
      && Object.prototype.hasOwnProperty.call(data, 'lock.awayMinutes');
    return { id, settings: normalizeSettings(data), awayNotice: !stored };
  }

  applySettings({ id, settings, awayNotice }) {
    this.settingsId = id;
    this.set({ settings, awayNotice });
  }

  // "Begrepen" bij de melding: de huidige waarde bewaren, dan verdwijnt de
  // melding (één regel update in het log).
  async acknowledgeAwayNotice() {
    if (this.state.view !== 'ready' || !this.state.awayNotice) return false;
    return this.saveSetting('lock.awayMinutes', this.state.settings['lock.awayMinutes']);
  }

  async saveSetting(key, value) {
    if (this.state.view !== 'ready') return false;
    let next;
    try {
      next = withSetting(this.state.settings, key, value);
    } catch (err) {
      this.say('settings.invalid');
      return false;
    }
    return this.guard(async (gen) => {
      const id = this.settingsId || undefined;
      const tx = await this.queue.run(this.session, (store, s, now) => V.putRecordTx(store, s, {
        id, kind: SETTINGS_KIND, data: next, schema: SETTINGS_SCHEMA, now,
      }));
      this.alive(gen);
      this.settingsId = tx.putRecords[0].id;
      this.set({ settings: next, lastFullCheckAt: this.session.lastFullCheckAt, awayNotice: false });
      this.say('settings.saved');
    });
  }

  // --- Controle, opslag en meting ---------------------------------------------------

  // Opslag vers inlezen en volledig controleren, met de duur (inlezen en
  // controleren); gedeeld door controle op verzoek en back-up. Bij
  // skipIfPending slaat de controle over als er al een volledige controle
  // openstaat (back-up, zoals voorheen).
  async reloadAndCheck(s, { skipIfPending = false } = {}) {
    this.checkKind = 'full';
    this.set({ checking: true });
    const t0 = this.deps.timer();
    let fresh;
    try {
      fresh = await this.backend.reload();
      if (!(skipIfPending && s.fullCheckPending)) await V.fullCheck(fresh, s);
    } finally {
      // Ook bij een fout; checkKind ruimt guard() op (review PR #12, P2).
      this.set({ checking: false });
    }
    const ms = Math.round(this.deps.timer() - t0);
    this.checkKind = null;
    return { fresh, ms };
  }

  // Volledige controle op verzoek (§9.4) op een vers ingelezen opslag, met
  // de duur (inlezen en controleren).
  async runFullCheck() {
    if (this.state.view !== 'ready') return false;
    return this.guard(async (gen) => {
      let ms = null;
      await this.queue.run(this.session, async (store, s, now) => {
        let fresh;
        ({ fresh, ms } = await this.reloadAndCheck(s));
        return V.integrityCheckTx(fresh, s, { now });
      });
      this.alive(gen);
      this.set({ lastFullCheckAt: this.session.lastFullCheckAt, lastCheckMs: ms });
      this.say('check.ok');
    });
  }

  // --- Back-up (§11, taak 7) -------------------------------------------------------

  // Back-up maken (§11.3, §11.4): volledige controle op een vers ingelezen
  // opslag en de regel export; het bestand bouwen; dat bestand direct
  // controleren tegen de export (gelijk aan een export); pas dan
  // verify_backup met detail equal en last_backup_at (audit A3). Daarna staat
  // het bestand klaar om te downloaden; er wordt dan niets meer
  // geschreven. Alleen downloaden (formaat §11.3 stap 5).
  async makeBackup({ appVersion = '0.0.0' } = {}) {
    if (this.state.view !== 'ready') return false;
    this.backupFile = null;
    const previousAt = this.state.lastBackupAt;
    this.set({ backup: null });
    let ok = true;
    const done = await this.guard(async (gen) => {
      let ms = null;
      await this.queue.run(this.session, async (store, s, now) => {
        let fresh;
        ({ fresh, ms } = await this.reloadAndCheck(s, { skipIfPending: true }));
        return V.exportTx(fresh, s, { now });
      });
      this.alive(gen);
      this.set({ lastFullCheckAt: this.session.lastFullCheckAt, lastCheckMs: ms });
      const at = this.deps.clock();
      let text;
      try {
        text = await V.buildBackupFile(this.backend.store, this.session, { now: at, appVersion });
      } catch (err) {
        if (err instanceof FormatError) { ok = false; this.say('backup.tooLarge'); return; }
        throw err;
      }
      this.alive(gen);
      const bytes = utf8(text);
      try {
        await V.verifyExportedBackup(this.backend.store, this.session, bytes);
      } catch (err) {
        if (err instanceof V.BackupMismatchError) { ok = false; this.say('backup.failed'); return; }
        throw err;
      }
      this.alive(gen);
      await this.queue.run(this.session, (store, s, now) => V.verifyBackupTx(store, s, { detail: 'equal', now }));
      this.alive(gen);
      const name = backupFileName(at);
      // Uniek volgnummer per export: twee back-ups in dezelfde minuut hebben
      // dezelfde naam (review PR #23, tweede ronde).
      this.backupSerial += 1;
      const id = this.backupSerial;
      this.backupFile = { id, text, name };
      this.set({
        backup: { id, name, bytes: bytes.length, createdAt: at.getTime(), previousAt, saved: false, warned: false, confirmed: false },
        lastBackupAt: lastBackupOf(this.backend.store.meta),
        lastFullCheckAt: this.session.lastFullCheckAt,
      });
      this.say('backup.ready');
    });
    return done && ok;
  }

  // Het gemaakte bestand (tekst en naam) om te downloaden.
  backupForDownload() {
    return this.state.view === 'ready' ? this.backupFile : null;
  }

  // Het bestand is gedownload of gedeeld: toon de herinnering om op te
  // ruimen (#19). Er wordt niets geschreven.
  // Alleen voor de back-up waarmee de gebruiker begon (review PR #23, P2).
  backupSaved(id) {
    const b = this.state.backup;
    if (!this.backupOpen(id) || b.saved) return;
    this.set({ backup: Object.assign({}, b, { saved: true }) });
  }

  // Het vinkje "Het bestand staat op de afgesproken plek" (#24, besluit X2):
  // alleen na het downloaden van deze back-up, één keer. Schrijft
  // verify_backup met detail confirmed en backup_confirmed_at (§11.3 stap 6);
  // de herinnering telt daarna vanaf nu (X3).
  async confirmBackup(id) {
    const b = this.state.backup;
    if (!this.backupOpen(id) || !b.saved || b.confirmed) return false;
    return this.guard(async (gen) => {
      await this.queue.run(this.session, (store, s, now) => V.confirmBackupTx(store, s, { now }));
      this.alive(gen);
      const confirmedAt = await V.lastConfirmedBackup(this.backend.store, this.session);
      this.alive(gen);
      const cur = this.state.backup;
      this.set({
        backup: cur && cur.id === id ? Object.assign({}, cur, { confirmed: true }) : cur,
        backupConfirmedAt: confirmedAt,
        lastFullCheckAt: this.session.lastFullCheckAt,
      });
      this.say('backup.confirmedDone');
    });
  }

  backupOpen(id) {
    const b = this.state.backup;
    return this.state.view === 'ready' && Boolean(b) && b.id === id;
  }

  // Mag het back-upscherm dicht? Een gemaakt maar nog niet gedownload of
  // gedeeld bestand geeft eerst één waarschuwing (review PR #23 P1-2):
  // last_backup_at is dan al bijgewerkt (formaat §11.3, issue #24).
  leaveBackup() {
    const b = this.state.backup;
    if (!b || b.saved || b.warned) return true;
    this.set({ backup: Object.assign({}, b, { warned: true }) });
    this.say('backup.notSaved');
    return false;
  }

  closeBackup() {
    this.backupFile = null;
    if (this.state.backup !== null) this.set({ backup: null });
  }

  // Interne integriteit van een (ouder) bestand, vanaf het vergrendelscherm
  // (§11.4, besluit gebruiker 2026-11-25): er is geen sessie, dus er wordt
  // niets geschreven, ook geen mislukte poging. Een beschadigd bestand is
  // geen afwijking van de opslag: de app stopt niet.
  // Sinds 0.7.2 ook vanuit Meer → Gegevens (#43, besluit 7 plan E4): precies
  // zoals op het vergrendelscherm, zonder regel in het logboek.
  async checkFile(file, secret) {
    if (this.state.view !== 'locked' && this.state.view !== 'ready') return false;
    this.set({ fileCheck: null });
    let ok = true;
    const done = await this.guard(async (gen) => {
      let result;
      try {
        const bytes = await readBackupFile(file);
        result = { ok: true, summary: await V.checkBackupFile(bytes, secret) };
      } catch (err) {
        this.alive(gen);
        const key = this.fileErrorKey(err, secret);
        if (!key) throw err;
        ok = false;
        if (err instanceof IntegrityError) result = { ok: false, code: err.code };
        this.say(key);
        if (result) this.set({ fileCheck: result });
        return;
      }
      this.alive(gen);
      this.set({ fileCheck: result });
      this.say('fileCheck.ok');
    });
    return done && ok;
  }

  // Uitslag van een eerder gecontroleerd bestand weghalen: bij een ander
  // bestand of bij het verlaten van het controlescherm (review PR #14, 1).
  clearFileCheck() {
    if (this.state.fileCheck !== null || this.state.message !== null) this.set({ fileCheck: null, message: null });
  }

  // Tekstsleutel bij een fout met een gekozen bestand; null: onverwacht.
  // Volgorde telt: UnknownBackupFormatError en IntegrityError vóór
  // FormatError.
  fileErrorKey(err, secret) {
    const recovery = Boolean(secret && typeof secret.recoveryKey === 'string');
    const name = err instanceof FileTooLargeError ? 'FileTooLargeError'
      : err instanceof V.UnknownBackupFormatError ? 'UnknownBackupFormatError'
        : err instanceof WrongSecretError ? (recovery ? 'WrongRecoveryError' : 'WrongSecretError')
          : err instanceof RecoveryKeyTypoError ? 'RecoveryKeyTypoError'
            : err instanceof IntegrityError ? 'IntegrityError'
              : err instanceof FormatError ? 'FormatError' : null;
    return name ? FILE_ERRORS[name] : null;
  }

  // Terugzetten op een lege opslag (§11.5). Bij de herstelsleutel is een
  // nieuw wachtwoord verplicht (§3.7). Alles gebeurt eerst in het geheugen;
  // de opslag wordt pas in één transactie gevuld als hij nog leeg is. Een
  // fout laat de opslag leeg. Daarna vergrendelt de app: ontgrendelen met het
  // (nieuwe) wachtwoord toont meteen dat het werkt.
  async restoreBackup(file, secret, password, repeat) {
    if (this.state.view !== 'onboarding' || this.state.step !== 'restore') return false;
    const recovery = Boolean(secret && typeof secret.recoveryKey === 'string');
    if (recovery && !this.checkPasswordPair(password, repeat)) return false;
    let ok = true;
    const done = await this.guard(async (gen) => {
      let prepared;
      try {
        const bytes = await readBackupFile(file);
        prepared = await V.restoreTx(bytes, secret, {
          newPassword: recovery ? password : undefined, now: this.deps.clock(), iterations: this.deps.kdfIterations,
        });
      } catch (err) {
        this.alive(gen);
        const key = this.fileErrorKey(err, secret);
        if (!key) throw err;
        ok = false;
        this.say(key);
        return;
      }
      this.alive(gen);
      await this.queue.runPlain(() => prepared.tx);
      this.alive(gen);
      prepared = null;
      this.set({ step: 'restored' });
    });
    return done && ok;
  }

  // --- Logboek ---------------------------------------------------------------------

  // Het logboek, nieuwste regels eerst. Alleen lezen; een onleesbare regel
  // is een afwijking (§10).
  openAuditLog() {
    return this.openLoaded('audit');
  }

  // Volgende bladzijde met oudere regels.
  async moreAuditLog() {
    const current = this.state.audit;
    if (this.state.view !== 'ready' || !this.auditOpen || !current || current.next === null) return false;
    return this.loadAuditPage(this.loadToken, current.next);
  }

  async loadAuditPage(token, before) {
    let stale = false;
    const ok = await this.guard(async (gen) => {
      const page = await V.readAuditPage(this.backend.store, this.session, before === null ? {} : { before });
      this.alive(gen);
      if (!this.loadCurrent(token, 'audit')) { stale = true; return; }
      const earlier = before === null ? [] : this.state.audit.entries;
      this.set({ audit: { entries: earlier.concat(page.entries), next: page.next } });
    });
    return ok && !stale;
  }

  async refreshStorage() {
    try {
      this.set({ storage: await this.deps.storageStatus() });
    } catch (err) {
      this.set({ storage: null });
    }
  }

  // Duur van PBKDF2 op dit toestel, met een wegwerpwachtwoord en -salt;
  // er wordt niets opgeslagen.
  async measure(iterations) {
    if (!MEASURE_ITERATIONS.includes(iterations)) return false;
    return this.guard(async (gen) => {
      const t0 = this.deps.timer();
      await pbkdf2Bytes('meting ' + Array.from(this.deps.random(8)).join('.'), this.deps.random(16), iterations);
      const ms = Math.round(this.deps.timer() - t0);
      this.alive(gen);
      this.set({ measurements: Object.assign({}, this.state.measurements, { [iterations]: ms }) });
    });
  }

  // Duur van de controles bij een groot nep-logboek in het geheugen
  // (benchmark.js); er wordt niets opgeslagen.
  async measureCheck(index) {
    const size = MEASURE_CHECK_SIZES[index];
    if (!size) return false;
    return this.guard(async (gen) => {
      const result = await this.deps.measureChecks(Object.assign({ timer: this.deps.timer, now: this.deps.clock() }, size));
      this.alive(gen);
      this.set({ checkMeasurements: Object.assign({}, this.state.checkMeasurements, { [index]: result }) });
    });
  }

  // Duur van een grote nep-back-up maken en weer openen, in het geheugen
  // (benchmark.js); er wordt niets opgeslagen of gedeeld.
  async measureBackup(mib) {
    if (!MEASURE_BACKUP_MIB.includes(mib)) return false;
    return this.guard(async (gen) => {
      const result = await this.deps.measureBackup({ targetBytes: mib * 1024 * 1024, timer: this.deps.timer, now: this.deps.clock() });
      this.alive(gen);
      this.set({ backupMeasurements: Object.assign({}, this.state.backupMeasurements, { [mib]: result }) });
    });
  }

  // Duur van patiënten inlezen en registreren bij veel verzonnen dossiers, in
  // het geheugen (benchmark.js, E2 en #58); er wordt niets opgeslagen.
  async measurePatientCount(count) {
    if (!MEASURE_PATIENTS.includes(count)) return false;
    return this.guard(async (gen) => {
      const result = await this.deps.measurePatients({ count, timer: this.deps.timer, now: this.deps.clock() });
      this.alive(gen);
      this.set({ patientMeasurements: Object.assign({}, this.state.patientMeasurements, { [count]: result }) });
    });
  }
}
