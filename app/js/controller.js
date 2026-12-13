// Toestand en handelingen van de app, zonder DOM (taak 5).
//
// De controller koppelt de kluis (vault.js) en de opslag (store.js) aan de
// schermen. app.js tekent alleen wat hier in `state` staat en roept de
// methoden aan. Zo is het gedrag in Node te testen met MemoryBackend.
//
// Weergaven (state.view):
//   starting           opslag wordt geopend
//   already-open       Dahis is al geopend in een ander venster
//   error              opslag niet te openen (state.message)
//   onboarding         inrichten; state.step: intro, password, key, check, done,
//                      of terugzetten: restore, restored (taak 7)
//   locked             vergrendeld; ontgrendelen met wachtwoord of herstelsleutel
//   recovery-password  na de herstelsleutel eerst een nieuw wachtwoord (§12.3)
//   prescriber         ontgrendeld, maar de gegevens van de voorschrijver zijn
//                      nog niet compleet: eerst invullen (stap D2, vaste stap)
//   ready              ontgrendeld en in orde
//   halted             afwijking gevonden (§10): alleen vergrendelen of wissen
//   locking            bezig met vergrendelen of wissen; de pagina herlaadt
//
// Werkstand (state.work, stap D1): het scherm (tab, sub) en de velden van
// een formulier die daarvoor zijn aangemerkt. Bij vergrendelen bewaart
// deps.workStore.save() alleen het scherm, de geopende patiënt en het
// geopende gegeven, versleuteld in meta (formaat §5.4, #76); nooit
// formuliervelden, wachtwoorden of de herstelsleutel. Na ontgrendelen binnen
// WORK_RESTORE_MS komt de gebruiker daar terug, met een nieuwe regel `view`
// bij een patiënt; anders op het zoekscherm.
//
// Vergrendelen bij verbergen (stap D1): in 'ready' zonder lopende handeling
// geldt de wachttijd lock.awayMinutes; in elke andere toestand met geheimen
// vergrendelt de app direct (besluit gebruiker 2026-11-26).
//
// Meldingen staan als tekstsleutel in state.message ({key, params}); de
// teksten zelf staan in i18n/nl.js.
import {
  FormatError, WrongSecretError, RecoveryKeyTypoError, IntegrityError,
  MIN_PASSWORD_LENGTH, MIN_ITERATIONS, DEFAULT_ITERATIONS, MAX_ITERATIONS,
  MAX_BACKUP_BYTES, isUint, isTimestamp, normalizePassword, pbkdf2Bytes, randomBytes, utf8,
} from './crypto.js';
import * as V from './vault.js';
import {
  AlreadyOpenError, IdbBackend, openStorage, storageStatus, requestPersist,
} from './store.js';
import { SETTINGS_KIND, SETTINGS_SCHEMA, defaultSettings, normalizeSettings, withSetting } from './settings.js';
import { measureChecks, measureBackup, measurePatients } from './benchmark.js';
import {
  PRESCRIBER_KIND, PRESCRIBER_SCHEMA, readPrescriber, validatePrescriber, isComplete,
} from './prescriber.js';
import { SIGNATURE_KIND, SIGNATURE_SCHEMA, readSignature, isValidSignature } from './signature.js';
import {
  PATIENT_KIND, PATIENT_SCHEMA, PATIENT_COUNTER_KIND, PATIENT_COUNTER_SCHEMA, MAX_PATIENT_NUMBER,
  MULTIPLE_BIRTH, validatePatient, formatNumber, sortKey, displayName, twinKey,
} from './patient.js';
import {
  readAllPatients, readAllDossier, readAllMedication, storedPatientRecordIds, readCounterRecords, safeLastNumber, counterId,
} from './patientstore.js';
import {
  DOSSIER_KINDS, HYPERSENSITIVITY_KINDS, DOSSIER_SCHEMA, EPISODE_KIND, OVERVIEW_MODES, validateItem, mergeInput, isOpen,
  retentionUntil,
} from './dossier.js';
import { NaslagStore, NaslagError, defaultStorage } from './naslag.js';
import {
  MedicineStore, MedicineError, MedicineTable, buildDocument, refreshDocument, sha256Hex,
} from './medicines.js';

export const ERASE_WORD = 'WISSEN';
export const RECOVERY_GROUPS = 14;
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
// Melding per soort fout bij het inladen van het CBG-bestand (F1), op
// MedicineError.code + 'Error'.
const MEDICINE_ERROR_TEXT = Object.freeze({
  headerError: 'medicines.invalidHeader', rowError: 'medicines.invalidRow', storageError: 'medicines.storageFailed',
});
// Zoektermen voor de meting van de naslag geneesmiddelen (F1): korte en
// lange woorden, ook een woord dat bijna overal in staat.
export const MEASURE_MEDICINE_QUERIES = Object.freeze([
  'a', 'pa', 'para', 'paracetamol', 'oxy', 'metf', 'omepra', 'amox', 'co', 'salbutamol',
  'ibu', 'diclo', 'simva', 'tablet', 'mg', 'lev', 'pred', 'dex', 'mor', 'xyz',
]);

// Herinnering aan een back-up (plan fase 1: na 7 dagen).
export const BACKUP_REMINDER_MS = 7 * 24 * 60 * 60 * 1000;

// Is een herinnering nodig? Ook als er nooit een back-up is gemaakt, of als
// het tijdstip in de toekomst ligt (klok verzet).
export function backupDue(lastBackupAt, now = Date.now()) {
  if (lastBackupAt === null || lastBackupAt === undefined) return true;
  return now - lastBackupAt >= BACKUP_REMINDER_MS || lastBackupAt > now;
}

function metaTime(meta, key) {
  const v = meta && meta[key];
  return typeof v === 'string' && isTimestamp(v) ? Date.parse(v) : null;
}

function lastBackupOf(meta) {
  return metaTime(meta, 'last_backup_at');
}


function pad2(n) {
  return String(n).padStart(2, '0');
}

// Bestandsnaam dahis-backup-JJJJMMDD-UUMM.dahis in lokale tijd (§11.2).
export function backupFileName(date) {
  return 'dahis-backup-' + date.getFullYear() + pad2(date.getMonth() + 1) + pad2(date.getDate())
    + '-' + pad2(date.getHours()) + pad2(date.getMinutes()) + '.dahis';
}

// Te groot bestand: geweigerd vóór het inlezen (§11.5 stap 1).
class FileTooLargeError extends Error {
  constructor() { super('Bestand groter dan 256 MiB'); this.name = 'FileTooLargeError'; }
}

// Leest een gekozen bestand ({size, arrayBuffer()}, zoals File) in, maar pas
// na de controle van de grootte.
async function readChosenFile(file) {
  if (!file || typeof file.size !== 'number' || typeof file.arrayBuffer !== 'function') {
    throw new FormatError('Geen bestand gekozen');
  }
  if (file.size > MAX_BACKUP_BYTES) throw new FileTooLargeError();
  return new Uint8Array(await file.arrayBuffer());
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

// Weergaven waarin sleutels of geheimen in het geheugen kunnen staan; bij
// verbergen van de app wordt dan vergrendeld.
const SECRET_VIEWS = new Set(['recovery-password', 'ready', 'prescriber', 'halted']);
// Weergaven met een open sessie waarin de wachttijd na wisselen van app
// geldt (de velden van de voorschrijver zijn geen geheimen; opzoeken in een
// andere app moet kunnen).
const AWAY_VIEWS = new Set(['ready', 'prescriber']);
// Bestandskiezer voor de handtekening (review PR #47, besluit gebruiker
// 2026-11-26): de kiezer stuurt de app naar de achtergrond. Ook bij "Direct"
// blijft de app dan hooguit PICKER_AWAY_MS open, één keer, als het wegzijn
// binnen PICKER_ARM_MS na de tik op "Afbeelding kiezen" begint.
export const PICKER_AWAY_MS = 3 * 60 * 1000;
export const PICKER_ARM_MS = 60 * 1000;
const SECRET_STEPS = new Set(['key', 'check', 'done']);
// Subschermen in 'ready' met invoer van een wachtwoord of de herstelsleutel:
// daar geldt geen wachttijd (review PR #23 P1-1).
export const SECRET_SUBS = new Set(['password', 'file-check']);

// Schermen van de werkstand. Een onbekende waarde (bijvoorbeeld uit een
// latere opslag) valt terug op het hoofdscherm.
// Tabbladen rond de geopende patiënt (#72): Dossier, SOEP, Recept en Meer.
// Het zoekscherm (loepje) en Meer → Patiënten zijn subschermen.
export const WORK_TABS = Object.freeze(['dossier', 'soep', 'recept', 'more']);
export const WORK_SUBS = Object.freeze([
  'password', 'about', 'measure', 'erase', 'audit', 'backup', 'prescriber',
  'search', 'patients', 'general', 'data', 'file-check',
  'patient-data', 'patient-new', 'patient-edit', 'item', 'item-form', 'destroy', 'destroyed',
  'overview', 'dossier-log', 'versions',
]);
// Zoekscherm: zoveel laatst ingeziene patiënten (#72, analyse 2 en 8).
export const RECENT_PATIENTS = 10;
// Hooguit zoveel bladzijden van het logboek lezen voor die volgorde.
export const RECENT_SCAN_PAGES = 40;
// Formulier van een dossiergegeven (E3): nieuw, wijzigen (nieuwe stand) of
// corrigeren (een fout herstellen; logboek detail `correction`, R7).
export const ITEM_MODES = Object.freeze(['new', 'edit', 'correct']);
const MAX_WORK_FIELD = 10000;

// Zo lang wacht vergrendelen of ontgrendelen hooguit op de opslag van de
// werkstand.
export const WORK_STORE_MS = 1000;

function withTimeout(promise, ms) {
  let timer;
  return Promise.race([
    Promise.resolve(promise),
    new Promise((resolve, reject) => { timer = setTimeout(() => reject(new Error('Werkstand: geen antwoord')), ms); }),
  ]).finally(() => clearTimeout(timer));
}

// Zoeken naar een nieuwe versie op het vergrendelscherm (#67): na een
// gelukte controle hooguit eens per UPDATE_CHECK_MS. Een mislukte poging
// (geen verbinding) zet die wachttijd niet in gang; dan opnieuw na
// UPDATE_RETRY_MS, zodat een herstelde verbinding meteen telt (review PR #71,
// R1). Alleen eigen app-code; nooit gegevens.
export const UPDATE_CHECK_MS = 15 * 60 * 1000;
export const UPDATE_RETRY_MS = 60 * 1000;

function waited(lastMs, nowMs, ms) {
  if (lastMs === null || lastMs === undefined) return true;
  const since = nowMs - lastMs;
  return since < 0 || since >= ms;
}

export function updateCheckDue(lastOkMs, nowMs, lastFailMs = null) {
  return waited(lastOkMs, nowMs, UPDATE_CHECK_MS) && waited(lastFailMs, nowMs, UPDATE_RETRY_MS);
}

// Startscherm (W5, #76): het zoekscherm.
export function defaultWork() {
  return { tab: 'dossier', sub: 'search', form: null };
}

// Werkstand strikt overnemen: alleen bekende schermen en tekstvelden.
export function normalizeWork(work) {
  const out = defaultWork();
  if (!work || typeof work !== 'object') return out;
  if (WORK_TABS.includes(work.tab)) {
    out.tab = work.tab;
    out.sub = null;
  }
  if (work.sub === null || WORK_SUBS.includes(work.sub)) out.sub = work.sub === undefined ? null : work.sub;
  const f = work.form;
  if (f && typeof f === 'object' && f.fields && typeof f.fields === 'object' && !Array.isArray(f.fields)) {
    const fields = {};
    for (const [id, v] of Object.entries(f.fields)) {
      if (typeof v === 'string' && v.length <= MAX_WORK_FIELD) fields[id] = v;
    }
    out.form = { fields };
  }
  return out;
}

// Terug waar je was (#76, besluit W3): binnen deze termijn na het
// vergrendelen, daarna het zoekscherm.
export const WORK_RESTORE_MS = 8 * 60 * 60 * 1000;

// Schermen die niet zelf terugkomen na ontgrendelen (W2: geen formulieren,
// geen invoer van geheimen): het scherm erboven.
const RESTORE_PARENT = Object.freeze({
  'item-form': 'item', 'patient-edit': 'patient-data', 'patient-new': 'patients',
  password: 'general', prescriber: 'general', 'file-check': 'data', erase: 'data', backup: 'data',
  destroy: null, destroyed: 'search',
});
// Schermen die hun inhoud zelf inlezen, met één ingang (hun open-functie) en
// één uitgang (elk ander scherm, vergrendelen, vernietigen); review PR #78,
// R4 en #79.
const LOADED_SUBS = new Set(['versions', 'dossier-log', 'audit']);
// Subschermen bij een geopende patiënt (tab dossier).
const PATIENT_SUBS = new Set(['patient-data', 'item', 'overview', 'dossier-log', 'versions']);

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
  if (sub === 'versions') sub = item ? 'item' : 'patient-data';
  if (sub === 'item' && !item) sub = null;
  if (work.tab !== 'dossier' || (sub !== null && sub !== 'search' && !PATIENT_SUBS.has(sub))) sub = sub === 'search' ? 'search' : null;
  return { work: { tab: work.tab, sub, form: null }, patientId: patient.id, itemId: sub === 'item' ? item.id : null };
}

// Werkstand in de kluis (formaat §5.4): versleuteld in meta, overschreven
// bij elk vergrendelen, niet in het logboek of de back-up.
export class VaultWorkStore {
  constructor(controller) { this.controller = controller; }

  async save(entry, session) {
    const queue = this.controller.queue;
    if (!queue) return false;
    await queue.runPlain((store) => V.workStateTx(store, session, { content: entry }));
    return true;
  }

  async load(session) {
    const backend = this.controller.backend;
    return backend ? V.readWorkState(backend.store, session) : null;
  }

  async clear() { return false; }   // Alles wissen wist de hele database
}

// Bewaart niets (tests).
export class NullWorkStore {
  async save(work, session) { return false; }     // eslint-disable-line no-unused-vars
  async load(session) { return null; }            // eslint-disable-line no-unused-vars
  async clear() { return false; }
}

// Een handeling die liep toen de app werd vergrendeld of gewist; ze mag
// niets meer schrijven of tonen (review PR #10, P1).
class StaleError extends Error {
  constructor() { super('Vergrendeld tijdens de handeling'); this.name = 'StaleError'; }
}

// Alle patiëntnummers (tot en met DH999999) zijn uitgegeven.
class PatientLimitError extends Error {
  constructor() { super('Geen patiëntnummer meer vrij'); this.name = 'PatientLimitError'; }
}

// Het volgende patiëntnummer is niet zeker: de teller is ongeldig, verwijderd
// of ontbreekt terwijl er al patiënten zijn, of het nummer bestaat al
// (review PR #56, P2). Er wordt niets geschreven.
class PatientNumberError extends Error {
  constructor() { super('Patiëntnummer niet zeker'); this.name = 'PatientNumberError'; }
}

// Patiënten op naam in Nederlandse volgorde (achternaam zonder voorvoegsels
// vooraan; accenten tellen niet), dan op nummer (review PR #56, P3).
const NAME_ORDER = new Intl.Collator('nl', { sensitivity: 'base', numeric: true });

function sortPatients(list) {
  return list.slice().sort((a, b) => {
    const byName = NAME_ORDER.compare(sortKey(a.data), sortKey(b.data));
    if (byName !== 0) return byName;
    const na = a.data.number || '';
    const nb = b.data.number || '';
    return na < nb ? -1 : na > nb ? 1 : 0;
  });
}

// Ontsleutelde dossiergegevens uit het geheugen (vergrendelen, wissen, stop).
const EMPTY_DOSSIER = Object.freeze({
  dossier: [], openItemId: null, itemForm: null, itemErrors: {}, destroyedNumber: null, recentPatients: [], dossierLog: null,
  versions: null, medication: [],
});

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

export class AppController {
  constructor(deps = {}) {
    this.deps = Object.assign({
      openStorage: () => openStorage(),
      deleteDatabase: (options) => IdbBackend.deleteDatabase(undefined, options),
      measureChecks,
      measureBackup,
      measurePatients,
      reload: () => globalThis.location.reload(),
      clock: () => new Date(),
      timer: () => globalThis.performance.now(),
      random: (n) => randomBytes(n),
      storageStatus,
      requestPersist,
      workStore: null,
      // Naslag op het toestel (ICPC, besluit 8): localStorage, buiten de kluis.
      naslagStore: new NaslagStore(defaultStorage()),
      // Naslag geneesmiddelen (F1, besluit N1b): eigen IndexedDB-database
      // 'dahis-naslag', buiten de kluis en de back-up.
      medicineStore: new MedicineStore(),
      sha256: (text) => sha256Hex(text),
      // PBKDF2-rondes voor nieuwe wraps en de grens van de KDF-upgrade. De app
      // laat dit altijd op de standaard; alleen tests kiezen minder (#26).
      kdfIterations: DEFAULT_ITERATIONS,
      workStoreMs: WORK_STORE_MS,
      setTimer: (fn, ms) => globalThis.setTimeout(fn, ms),
      clearTimer: (id) => globalThis.clearTimeout(id),
    }, deps);
    if (!this.deps.workStore) this.deps.workStore = new VaultWorkStore(this);
    this.listeners = new Set();
    this.storage = null;
    this.session = null;
    this.pending = null;          // onboarding: {tx, recoveryKey, groups}
    this.recoverySecret = null;   // herstelsleutel tot het nieuwe wachtwoord is gezet
    this.settingsId = null;
    this.generation = 0;          // hoger bij vergrendelen of wissen
    this.erasing = false;
    this.checkKind = null;        // lopende controle: 'quick' of 'full'
    this.auditToken = 0;          // hoger bij openen of sluiten van het logboek
    this.auditOpen = false;
    this.backupFile = null;       // gemaakte en gecontroleerde back-up: {id, text, name}
    this.backupSerial = 0;        // volgnummer van de exports in deze sessie
    this.hiddenAt = null;         // ms: verborgen met wachttijd (stap D1)
    this.awayLimit = null;        // ms: geldende wachttijd tijdens dit wegzijn
    this.awayTimer = null;
    this.pickerArmedAt = null;    // ms: tik op "Afbeelding kiezen" (0.5.2)
    this.lastActivity = this.now();
    this.state = {
      view: 'starting',
      step: null,
      busy: false,
      message: null,
      failedUnlocks: 0,
      settings: defaultSettings(),
      recoveryKey: null,
      groups: null,
      pbkdfMs: null,
      storage: null,
      haltCode: null,
      lastFullCheckAt: null,
      lastCheckMs: null,          // duur van de laatste volledige controle in deze sessie
      checking: false,            // volledige controle loopt
      haltCheck: null,            // 'quick' of 'full': waarbij de afwijking werd gevonden
      audit: null,                // logboek: {entries, next}
      measurements: {},
      checkMeasurements: {},      // index in MEASURE_CHECK_SIZES -> {buildMs, fullMs, quickMs}
      patientMeasurements: {},    // aantal uit MEASURE_PATIENTS -> {buildMs, readMs, createMs}
      backupMeasurements: {},     // MiB uit MEASURE_BACKUP_MIB -> {bytes, buildMs, writeMs, readMs} of {error}
      lastBackupAt: null,         // ms of null (meta.last_backup_at)
      backupConfirmedAt: null,    // ms of null: laatste verify_backup confirmed na de laatste import (#24, R2)
      backup: null,               // klaar om te downloaden: {id, name, bytes, createdAt, previousAt, saved, warned, confirmed}
      fileCheck: null,            // uitslag van een gecontroleerd bestand (vergrendelscherm)
      work: defaultWork(),        // werkstand: scherm en formulier
      awayNotice: false,          // melding: nieuwe instelling wachttijd nog niet bewaard
      prescriber: {},             // geldige velden van de voorschrijver (stap D2)
      prescriberErrors: {},       // veld -> tekstsleutel van de fout bij opslaan
      signature: null,            // opgeslagen handtekening {type, width, height, png} (0.5.2)
      patients: [],               // [{id, version, data}] na ontsleutelen, op naam (fase 2, E1)
      patientErrors: {},          // veld -> tekstsleutel van de fout bij opslaan
      patientWarnings: {},        // veld -> tekstsleutel van een waarschuwing (11-proef, meerling)
      patientTwins: [],           // mogelijke meerlingen bij de waarschuwing: [{id, number, name}]
      openPatientId: null,        // geopende patiënt (E2)
      dossier: [],                // [{id, version, kind, data}] van alle patiënten (E3)
      medication: [],             // [{id, version, kind, data, valid}]: afspraken en verzoeken van alle patiënten (F2)
      openItemId: null,           // geopend dossiergegeven
      itemForm: null,             // {kind, id, mode} van het formulier
      itemErrors: {},             // veld -> tekstsleutel van de fout bij opslaan
      destroyedNumber: null,      // patiëntnummer van het zojuist vernietigde dossier
      naslag: null,               // {version, published, count, additions, loadedAt} of null
      medicines: null,            // naslag geneesmiddelen: {stand, count, skipped, loadedAt, sha256} of null (F1)
      medicinesStatus: 'loading', // loading | ready | none | error
      medicineMeasurement: null,  // {count, openMs, searchMs} (Meer → Snelheid meten)
      recentPatients: [],         // laatst geopende patiënten [{id, ts}], nieuwste eerst (#72; alleen in het geheugen)
      dossierLog: null,           // inzage en wijzigingen van de geopende patiënt: {entries, next} (E4)
      versions: null,             // eerdere versies (#75): {id, target, kind, list: null of [{version, at, type, data}]}, nieuwste eerst
    };
    this.icpc = null;             // IcpcTable uit de naslag (niet in state: groot)
    this.medicineTable = null;    // MedicineTable uit de naslag geneesmiddelen (niet in state: groot)
    this.medicinesLoading = null; // Promise van het inlezen bij het opstarten
    this.prescriberId = null;
    this.signatureId = null;
    this.highestNumber = 0;       // hoogste bestaande patiëntnummer (vangnet, besluit B1)
    this.pendingCheck = null;     // vingerafdruk van de getoonde waarschuwing (review PR #59, R2)
    this.dossierLogToken = 0;     // hoger bij openen of sluiten van Inzage en wijzigingen (E4)
    this.versionsToken = 0;       // hoger bij openen of sluiten van Eerdere versies (#75)
  }

  // --- Toestand ----------------------------------------------------------------

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  set(patch) {
    Object.assign(this.state, patch);
    for (const fn of this.listeners) fn(this.state);
  }

  say(key, params) {
    this.set({ message: key ? { key, params: params || {} } : null });
  }

  get backend() { return this.storage && this.storage.backend; }
  get queue() { return this.storage && this.storage.queue; }

  // Ook tijdens een lopende handeling (ontgrendelen, sleutel afleiden):
  // die kan anders verborgen alsnog een sessie openen (review PR #10, P1).
  shouldLockOnHide() {
    if (this.state.view === 'locking') return false;
    if (this.state.busy) return true;
    if (SECRET_VIEWS.has(this.state.view)) return true;
    return this.state.view === 'onboarding' && SECRET_STEPS.has(this.state.step);
  }

  now() {
    return this.deps.clock().getTime();
  }

  // --- Vergrendelen bij verbergen en inactiviteit (stap D1) ----------------------

  // Geldt de wachttijd na wisselen van app? Alleen ontgrendeld, zonder
  // lopende handeling, niet op een scherm voor geheime invoer, en met een
  // wachttijd groter dan 0 (besluit 3; review PR #23 P1-1).
  awayAllowed() {
    return AWAY_VIEWS.has(this.state.view) && !this.state.busy && !this.erasing
      && !SECRET_SUBS.has(this.state.work.sub)
      && this.state.settings['lock.awayMinutes'] > 0;
  }

  activity() {
    this.lastActivity = this.now();
  }

  clearAway() {
    if (this.awayTimer !== null) this.deps.clearTimer(this.awayTimer);
    this.awayTimer = null;
    this.hiddenAt = null;
    this.awayLimit = null;
  }

  // Staat het formulier met de handtekening open (vaste stap of Instellingen)?
  signatureFormOpen() {
    const v = this.state.view;
    return v === 'prescriber' || (v === 'ready' && this.state.work.sub === 'prescriber');
  }

  // Schermen waarvoor de app even naar de achtergrond mag zonder meteen te
  // vergrendelen: de handtekening, Meer → Algemeen met de naslag
  // (ICPC-bestand inladen, E3), Back-up controleren (bestand kiezen, #43) en
  // het dossieroverzicht (afdrukvenster, E4).
  pickerScreenOpen() {
    const w = this.state.work;
    if (this.signatureFormOpen()) return true;
    if (this.state.view !== 'ready') return false;
    return (w.tab === 'more' && (w.sub === 'general' || w.sub === 'file-check')) || (w.tab === 'dossier' && w.sub === 'overview');
  }

  // Vlak vóór het openen van de bestandskiezer voor de handtekening.
  armPicker() {
    if (!this.pickerScreenOpen() || this.state.busy) return false;
    this.pickerArmedAt = this.now();
    return true;
  }

  // De kiezer is gesloten (gekozen of geannuleerd): de uitzondering vervalt
  // (review PR #47, ronde 2).
  disarmPicker() {
    this.pickerArmedAt = null;
  }

    pickerArmed() {
    if (this.pickerArmedAt === null) return false;
    const since = this.now() - this.pickerArmedAt;
    return since >= 0 && since < PICKER_ARM_MS && this.pickerScreenOpen() && !this.state.busy;
  }

  // De app gaat naar de achtergrond (visibilitychange: hidden).
  hidden() {
    if (!this.shouldLockOnHide()) return;
    const picker = this.pickerArmed();
    this.pickerArmedAt = null;   // één keer
    if (!this.awayAllowed() && !picker) { this.lock(); return; }
    if (this.hiddenAt !== null) return;
    let ms = this.awayAllowed() ? this.state.settings['lock.awayMinutes'] * 60 * 1000 : 0;
    if (picker) ms = Math.max(ms, PICKER_AWAY_MS);
    this.awayLimit = ms;
    this.hiddenAt = this.now();
    // Loopt JavaScript op de achtergrond nog, dan vergrendelt de app al
    // tijdens het wegzijn. Bevriest Android de app, dan beslist visible().
    this.awayTimer = this.deps.setTimer(() => { this.awayTimer = null; this.lock(); }, ms);
  }

  // De app is weer zichtbaar. Te lang weg, of de klok liep terug: vergrendelen.
  // Anders telt terugkomen als activiteit (besluit 4).
  visible() {
    if (this.hiddenAt === null) return;
    const away = this.now() - this.hiddenAt;
    const ms = this.awayLimit;
    this.clearAway();
    if (!this.shouldLockOnHide()) return;
    if (away < 0 || away >= ms || !AWAY_VIEWS.has(this.state.view)) { this.lock(); return; }
    this.activity();
  }

  // De pagina wordt gesloten of in de cache gezet (pagehide): altijd
  // vergrendelen als er geheimen zijn.
  pageClosed() {
    if (this.shouldLockOnHide()) this.lock();
  }

  // Elke 10 seconden (app.js): vergrendelen na inactiviteit. De tijd weg
  // telt niet mee; daarover beslist de wachttijd.
  idleTick() {
    if (!this.shouldLockOnHide() || this.hiddenAt !== null) return;
    const minutes = this.state.settings['lock.idleMinutes'];
    if (this.now() - this.lastActivity >= minutes * 60 * 1000) this.lock();
  }

  // --- Werkstand ----------------------------------------------------------------

  // Ander scherm: het formulier van het vorige scherm vervalt. Schermen die
  // hun inhoud zelf inlezen (Eerdere versies, Dossier log, Logboek) alleen via
  // hun open-functie; wie zo'n scherm verlaat, laat de inhoud los (review PR
  // #78, R2 en R4; #79). Het nieuwe scherm, het loslaten van de inhoud en
  // `patch` (wat de aanroeper erbij wijzigt) gaan in één set(), zodat de vaste
  // regel bij iedere melding geldt (#81). Blijft het scherm gelijk, dan wordt
  // alleen `patch` gezet.
  showScreen(tab, sub = null, patch = null) {
    const next = normalizeWork({ tab, sub });
    const cur = this.state.work;
    if ((next.tab === cur.tab && next.sub === cur.sub) || LOADED_SUBS.has(next.sub)) {
      if (patch) this.set(patch);
      return;
    }
    this.set(Object.assign({}, patch, this.leaveLoaded(cur.sub), { work: next }));
  }

  // Naar een scherm dat zijn inhoud zelf inleest: alleen vanuit een
  // open-functie, nadat die vooraf heeft gecontroleerd dat het kan. Het
  // scherm en zijn laadstatus (`loading`) gaan in één set(), zodat de vaste
  // regel bij iedere melding geldt (#81).
  enterLoaded(tab, sub, loading) {
    const cur = this.state.work.sub;
    const leave = cur !== sub ? this.leaveLoaded(cur) : null;
    this.set(Object.assign({}, leave, { work: { tab, sub, form: null } }, loading));
  }

  // Wat er leeg moet bij het verlaten van een scherm dat zijn inhoud zelf
  // inleest; de aanroeper zet het samen met het nieuwe scherm (#81).
  leaveLoaded(sub) {
    if (sub === 'versions') return this.closeVersions();
    if (sub === 'dossier-log') return this.closeDossierLog();
    if (sub === 'audit') return this.closeAuditLog();
    return null;
  }

  showSub(sub) {
    this.showScreen(this.state.work.tab, sub);
  }

  // Alleen velden die app.js als werkveld aanmerkt (data-work); nooit een
  // wachtwoord of herstelsleutel. Geen opnieuw tekenen: de waarde staat al
  // in het invoerveld.
  setWorkField(id, value) {
    if (typeof id !== 'string' || typeof value !== 'string' || value.length > MAX_WORK_FIELD) return;
    const cur = this.state.work;
    const fields = Object.assign({}, cur.form ? cur.form.fields : {}, { [id]: value });
    this.state.work = Object.assign({}, cur, { form: { fields } });
  }

  // Geladen werkstand (de inhoud van §5.4, of null); de aanroeper past hem
  // pas toe na alive(gen) (review PR #23).
  async loadWork(session) {
    let saved = null;
    try { saved = await withTimeout(this.deps.workStore.load(session), this.deps.workStoreMs); } catch (err) { saved = null; }
    return saved && typeof saved === 'object' ? saved : null;
  }

  // Wat bij vergrendelen wordt bewaard (§5.4): scherm en id's, geen velden.
  // Het gegeven alleen als het scherm erover gaat: het gegeven zelf, het
  // formulier om het te wijzigen of te corrigeren, of zijn eerdere versies
  // (review PR #78, R1).
  workEntry() {
    const w = normalizeWork(this.state.work);
    const open = this.state.openItemId || null;
    let itemId = null;
    if (w.tab === 'dossier' && open) {
      const form = this.state.itemForm;
      if (w.sub === 'item') itemId = open;
      else if (w.sub === 'item-form') itemId = form && form.mode !== 'new' && form.id === open ? open : null;
      else if (w.sub === 'versions') itemId = this.state.versions && this.state.versions.target === 'item' ? open : null;
    }
    return {
      saved_at: this.deps.clock().toISOString(), tab: w.tab, sub: w.sub,
      patient_id: this.state.openPatientId || null, item_id: itemId,
    };
  }

  // Gooit StaleError als de app sinds `gen` is vergrendeld of gewist.
  alive(gen) {
    if (gen !== this.generation) throw new StaleError();
  }

  // Voert een handeling uit met busy-vlag. fn(gen) controleert met
  // alive(gen) na elke wachtstap of de app intussen is vergrendeld. Een
  // afwijking of conflict stopt de app (§10); andere fouten worden een
  // melding.
  async guard(fn, { messages = {} } = {}) {
    if (this.state.busy || this.state.view === 'locking') return false;
    const gen = this.generation;
    this.set({ busy: true, message: null });
    try {
      await fn(gen);
      this.alive(gen);
      return true;
    } catch (err) {
      if (gen !== this.generation || err instanceof StaleError) {
        return false;      // vergrendeld of gewist: niets meer tonen
      }
      if (err instanceof IntegrityError || err instanceof V.ConflictError) {
        this.halt(err);
        return false;
      }
      // Geen afwijking (bijvoorbeeld inlezen mislukt): geen controle meer
      // tonen als lopend (review PR #12, P2).
      this.checkKind = null;
      if (this.state.checking) this.set({ checking: false });
      if (messages[err.name]) {
        this.say(messages[err.name]);
      } else {
        this.say('error.unexpected', { name: err.name || 'Error' });
      }
      return false;
    } finally {
      if (gen === this.generation) this.set({ busy: false });
    }
  }

  halt(err) {
    const code = err instanceof IntegrityError ? err.code : 'conflict';
    this.session = null;
    this.pending = null;
    this.recoverySecret = null;
    this.backupFile = null;
    // Zoals lock(): leesacties stoppen vóór de melding, en een neutrale
    // werkstand in dezelfde set() als het wissen van de inhoud (review PR
    // #90, R1).
    this.auditToken += 1;
    this.auditOpen = false;
    this.dossierLogToken += 1;
    this.versionsToken += 1;
    this.set({
      view: 'halted', backup: null, haltCode: code, haltCheck: this.checkKind, checking: false,
      step: null, recoveryKey: null, audit: null, prescriber: {}, prescriberErrors: {}, signature: null,
      patients: [], patientErrors: {}, patientWarnings: {}, patientTwins: [], openPatientId: null,
      work: defaultWork(), ...EMPTY_DOSSIER,
    });
    this.checkKind = null;
  }

  // Bericht van de wachtrij over een verschuldigde volledige controle.
  onQueueCheck(event) {
    if (event.type === 'start') {
      this.checkKind = 'full';
      this.set({ checking: true });
    } else if (event.type === 'done') {
      this.checkKind = null;
      this.set({ checking: false, lastCheckMs: Math.round(event.ms) });
    } else if (event.type === 'failed') {
      // checkKind blijft staan tot guard() de fout heeft afgehandeld: bij een
      // afwijking toont het stopscherm dan de volledige controle.
      this.set({ checking: false });
    }
  }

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
    this.loadNaslag();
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
      const dossier = await readAllDossier(this.backend.store, session);
      this.alive(gen);
      const medication = await readAllMedication(this.backend.store, session);
      this.alive(gen);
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
      // Terug waar je was (#76): alleen ontgrendeld met het wachtwoord en met
      // complete gegevens van de voorschrijver; bij een patiënt eerst een
      // nieuwe regel `view` (W4). Mislukt die, dan het zoekscherm.
      let plan = planRestore(saved, { now: this.now(), patients: patients.patients, dossier });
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
      // Terug op het Logboek: auditOpen al bij deze melding, zodat de vaste
      // regel geldt; afterRestore() leest het daarna in via openAuditLog()
      // (review PR #90, R1; B1).
      if (plan.work.sub === 'audit') this.auditOpen = true;
      this.set({ dossier, medication, recentPatients, work: plan.work, openPatientId: plan.patientId, openItemId: plan.itemId });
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

  // Na ontgrendelen terug op een scherm dat zijn inhoud zelf inleest (#76).
  async afterRestore() {
    if (this.state.view !== 'ready') return;
    const sub = this.state.work.sub;
    if (sub === 'audit') await this.openAuditLog();
    else if (sub === 'dossier-log' && this.state.openPatientId) await this.openDossierLog();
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

  // --- Voorschrijver (stap D2) ----------------------------------------------------------

  // Na ontgrendelen: eerst de gegevens van de voorschrijver als die nog niet
  // compleet zijn (vaste stap, besluit gebruiker 2026-11-26).
  // Compleet = alle velden én een geldige handtekening (0.5.2, verplicht).
  readyView() {
    return isComplete(this.state.prescriber) && isValidSignature(this.state.signature) ? 'ready' : 'prescriber';
  }

  // Leest en ontsleutelt; verandert niets aan de toestand.
  async readPrescriber(session) {
    const store = this.backend.store;
    const ids = Array.from(new Set(store.records.filter((r) => r.kind === PRESCRIBER_KIND).map((r) => r.id))).sort();
    const id = ids.length ? ids[0] : null;
    let data = null;
    if (id) {
      const rec = await V.readRecord(store, session, id);
      if (rec && !rec.content.deleted) data = rec.content.data;
    }
    return { id, prescriber: readPrescriber(data) };
  }

  applyPrescriber({ id, prescriber }) {
    this.prescriberId = id;
    this.set({ prescriber, prescriberErrors: {} });
  }

  // Leest en ontsleutelt de handtekening; een ongeldige geldt als ontbrekend.
  async readSignature(session) {
    const store = this.backend.store;
    const ids = Array.from(new Set(store.records.filter((r) => r.kind === SIGNATURE_KIND).map((r) => r.id))).sort();
    const id = ids.length ? ids[0] : null;
    let data = null;
    if (id) {
      const rec = await V.readRecord(store, session, id);
      if (rec && !rec.content.deleted) data = rec.content.data;
    }
    return { id, signature: readSignature(data) };
  }

  applySignature({ id, signature }) {
    this.signatureId = id;
    this.set({ signature });
  }

  // Opslaan vanuit de vaste stap of vanuit Instellingen. Een ongeldig veld:
  // een melding per veld en niets geschreven.
  // `signature`: een nieuwe handtekening ({type, width, height, png}), of
  // null/undefined om de opgeslagen te houden. Velden en handtekening gaan in
  // één transactie (alles of niets); de handtekening is verplicht (0.5.2).
  async savePrescriber(input, signature) {
    const view = this.state.view;
    if (view !== 'ready' && view !== 'prescriber') return false;
    const result = validatePrescriber(input);
    const errors = result.errors ? Object.assign({}, result.errors) : {};
    const newSignature = signature === null || signature === undefined ? null : signature;
    if (newSignature && !isValidSignature(newSignature)) errors.signature = 'signature.error.invalid';
    else if (!newSignature && !isValidSignature(this.state.signature)) errors.signature = 'signature.error.required';
    if (Object.keys(errors).length) {
      this.set({ prescriberErrors: errors });
      this.say('prescriber.invalid');
      return false;
    }
    return this.guard(async (gen) => {
      const items = [{ id: this.prescriberId || undefined, kind: PRESCRIBER_KIND, data: result.data, schema: PRESCRIBER_SCHEMA }];
      if (newSignature) {
        items.push({ id: this.signatureId || undefined, kind: SIGNATURE_KIND, data: newSignature, schema: SIGNATURE_SCHEMA });
      }
      const tx = await this.queue.run(this.session, (store, s, now) => V.putRecordsTx(store, s, { items, now }));
      this.alive(gen);
      this.prescriberId = tx.putRecords[0].id;
      if (newSignature) this.signatureId = tx.putRecords[1].id;
      this.set({
        prescriber: result.data, prescriberErrors: {}, lastFullCheckAt: this.session.lastFullCheckAt,
        signature: newSignature ? readSignature(newSignature) : this.state.signature,
        view: this.state.view === 'prescriber' ? 'ready' : this.state.view,
      });
      this.say('prescriber.saved');
    });
  }

  clearSignatureError() {
    const e = this.state.prescriberErrors;
    if (e.signature) {
      const rest = Object.assign({}, e);
      delete rest.signature;
      this.set({ prescriberErrors: rest });
    }
  }

    clearPrescriberErrors() {
    if (Object.keys(this.state.prescriberErrors).length) this.set({ prescriberErrors: {} });
  }

  // --- Patiënten (fase 2: E1, E2) --------------------------------------------------

  // Leest en ontsleutelt alle patiënten; verandert niets aan de toestand.
  // Geeft ook het hoogste patiëntnummer (vangnet bij de uitgifte, besluit B1).
  async readPatients(session) {
    const { patients, highest } = await readAllPatients(this.backend.store, session);
    return { patients: sortPatients(patients), highest };
  }

  applyPatients({ patients, highest }) {
    this.highestNumber = highest;
    this.set({ patients });
  }

  // De datum van vandaag (jjjj-mm-dd, lokale tijd): grens voor de geboortedatum.
  today() {
    const d = this.deps.clock();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  // Mogelijke meerlingen (R3): andere patiënten met dezelfde geslachtsnaam en
  // geboortedatum, behalve als beide al als meerling zijn gemarkeerd.
  possibleTwins(data, selfId = null) {
    const key = twinKey(data);
    if (!key) return [];
    return this.state.patients.filter((p) => p.id !== selfId && twinKey(p.data) === key
      && !(data[MULTIPLE_BIRTH] && p.data[MULTIPLE_BIRTH]));
  }

  // Controle vóór opslaan. Fouten: niets geschreven. Waarschuwingen (een BSN
  // dat de 11-proef niet haalt, een mogelijke meerling): alleen opslaan met
  // acceptWarnings. `multipleBirth`: de gebruiker koos "Meerling": de nieuwe
  // en de gevonden patiënten krijgen de vlag.
  checkPatient(input, { acceptWarnings = false, multipleBirth = false, selfId = null } = {}) {
    const result = validatePatient(input, { today: this.today() });
    if (result.errors) {
      this.set({ patientErrors: result.errors, patientWarnings: result.warnings, patientTwins: [] });
      this.say('patient.invalid');
      return null;
    }
    // Waarschuwingen en kandidaten voor de getoonde invoer (zonder de keuze
    // "Meerling"), zodat een bevestiging precies daarbij hoort.
    const shownTwins = this.possibleTwins(result.data, selfId);
    const warnings = Object.assign({}, result.warnings);
    if (shownTwins.length) warnings.twin = 'patient.warn.twin';
    const shown = Object.keys(warnings).length > 0;
    // Een bevestiging geldt alleen voor wat er getoond werd: dezelfde invoer,
    // dezelfde waarschuwingen en dezelfde mogelijke meerlingen (review PR #59,
    // R2). Anders eerst een nieuwe waarschuwing; er wordt niets opgeslagen.
    const fingerprint = JSON.stringify({ selfId, data: result.data, warnings, twins: shownTwins.map((p) => p.id).sort() });
    // Alleen een actieve waarschuwing met dezelfde vingerafdruk kan worden
    // bevestigd (herreview PR #59, R2). Een bevestiging zonder passende
    // waarschuwing schrijft niets: opnieuw waarschuwen, of als er niets meer
    // te waarschuwen is, de melding dat de invoer is veranderd.
    const confirming = acceptWarnings || multipleBirth;
    const confirmed = confirming && this.pendingCheck !== null && this.pendingCheck === fingerprint;
    if (confirming && !confirmed && !shown) {
      this.pendingCheck = null;
      this.set({ patientErrors: {}, patientWarnings: {}, patientTwins: [] });
      this.say('patient.changed');
      return null;
    }
    if (shown && !confirmed) {
      this.pendingCheck = fingerprint;
      this.set({ patientErrors: {}, patientWarnings: warnings, patientTwins: shownTwins.map((p) => ({ id: p.id, number: p.data.number, name: displayName(p.data) })) });
      this.say('patient.check');
      return null;
    }
    this.pendingCheck = null;
    const twin = multipleBirth && shownTwins.length > 0;
    const data = twin ? Object.assign({}, result.data, { [MULTIPLE_BIRTH]: true }) : result.data;
    const marks = twin
      ? shownTwins.filter((p) => !p.data[MULTIPLE_BIRTH]).map((p) => ({ id: p.id, data: Object.assign({}, p.data, { [MULTIPLE_BIRTH]: true }) }))
      : [];
    return { data, marks };
  }

  // Na opslaan: de lijst bijwerken met de opgeslagen records.
  storePatients(saved) {
    const byId = new Map(this.state.patients.map((p) => [p.id, p]));
    for (const p of saved) byId.set(p.id, p);
    this.set({
      patients: sortPatients(Array.from(byId.values())),
      patientErrors: {}, patientWarnings: {}, patientTwins: [], lastFullCheckAt: this.session.lastFullCheckAt,
    });
  }

  // Nieuwe patiënt. Het nummer komt uit de teller; patiënt, teller en zo nodig
  // de vlag bij een meerling gaan in één transactie. De teller wordt binnen de
  // schrijfwachtrij gelezen (safeLastNumber), dus een nummer wordt nooit
  // opnieuw uitgegeven.
  async createPatient(input, options = {}) {
    if (this.state.view !== 'ready') return false;
    const checked = this.checkPatient(input, options);
    if (!checked) return false;
    return this.guard(async (gen) => {
      let saved = null;
      let issued = 0;
      const tx = await this.queue.run(this.session, async (store, s, now) => {
        const last = await safeLastNumber(store, s, this.highestNumber);
        if (last === null) throw new PatientNumberError();
        if (last >= MAX_PATIENT_NUMBER) throw new PatientLimitError();
        issued = last + 1;
        const record = Object.assign({ number: formatNumber(issued) }, checked.data);
        saved = [{ data: record }].concat(checked.marks);
        return V.putRecordsTx(store, s, {
          items: [
            { kind: PATIENT_KIND, data: record, schema: PATIENT_SCHEMA },
            { id: counterId(store), kind: PATIENT_COUNTER_KIND, data: { last: issued }, schema: PATIENT_COUNTER_SCHEMA },
          ].concat(checked.marks.map((m) => ({ id: m.id, kind: PATIENT_KIND, data: m.data, schema: PATIENT_SCHEMA }))),
          now,
        });
      });
      this.alive(gen);
      this.highestNumber = Math.max(this.highestNumber, issued);
      const rows = [tx.putRecords[0]].concat(tx.putRecords.slice(2));
      this.storePatients(saved.map((p, i) => ({ id: rows[i].id, version: rows[i].version, data: p.data })));
      this.say('patient.saved', { number: saved[0].data.number });
    }, { messages: { PatientLimitError: 'patient.full', PatientNumberError: 'patient.numberUnsafe' } });
  }

  // Persoonsgegevens wijzigen; het nummer blijft.
  async updatePatient(id, input, options = {}) {
    if (this.state.view !== 'ready') return false;
    const current = this.state.patients.find((p) => p.id === id);
    if (!current) return false;
    const checked = this.checkPatient(input, Object.assign({}, options, { selfId: id }));
    if (!checked) return false;
    const record = Object.assign({ number: current.data.number }, checked.data);
    const items = [{ id, data: record }].concat(checked.marks);
    return this.guard(async (gen) => {
      const tx = await this.queue.run(this.session, (store, s, now) => V.putRecordsTx(store, s, {
        items: items.map((p) => ({ id: p.id, kind: PATIENT_KIND, data: p.data, schema: PATIENT_SCHEMA })), now,
      }));
      this.alive(gen);
      this.storePatients(items.map((p, i) => ({ id: p.id, version: tx.putRecords[i].version, data: p.data })));
      this.say('patient.updated', { number: record.number });
    });
  }

  // Een patiënt openen (E2): eerst een regel `view` in het logboek, dan pas
  // de gegevens op het scherm; mislukt het loggen, dan opent het dossier niet.
  // Eén regel per keer dat de gebruiker het dossier opent (besluit 5 plan
  // fase 2); opnieuw tekenen of terugkomen geeft geen nieuwe regel.
  async openPatient(id) {
    if (this.state.view !== 'ready') return false;
    const p = this.state.patients.find((x) => x.id === id);
    if (!p) return false;
    return this.guard(async (gen) => {
      await this.queue.run(this.session, (store, s, now) => V.auditTx(store, s, [
        { action: 'view', kind: PATIENT_KIND, record_id: id, version: p.version, patient_id: id },
      ], { now }));
      this.alive(gen);
      this.showScreen('dossier', null, Object.assign({
        openPatientId: id, patientErrors: {}, patientWarnings: {}, patientTwins: [], lastFullCheckAt: this.session.lastFullCheckAt,
        openItemId: null, itemForm: null, itemErrors: {},
        recentPatients: [{ id, ts: this.deps.clock().toISOString() }].concat(this.state.recentPatients.filter((x) => x.id !== id)).slice(0, RECENT_PATIENTS),
      }, this.closeDossierLog(), this.closeVersions()));
    });
  }

  closePatient() {
    this.pendingCheck = null;
    this.showScreen('dossier', 'search', Object.assign({
      openPatientId: null, patientErrors: {}, patientWarnings: {}, patientTwins: [], openItemId: null, itemForm: null, itemErrors: {},
    }, this.closeDossierLog(), this.closeVersions()));
  }

  // Formulier van een nieuwe patiënt, of wijzigen van de geopende patiënt.
  showPatientForm(mode) {
    if (mode === 'edit' && !this.state.openPatientId) return;
    this.pendingCheck = null;
    this.set({ patientErrors: {}, patientWarnings: {}, patientTwins: [] });
    if (mode === 'edit') this.showScreen('dossier', 'patient-edit');
    else this.showScreen('more', 'patient-new');
  }

  // Alle persoonsgegevens van de geopende patiënt (vanuit het dossier, E3).
  showPatientData() {
    if (!this.state.openPatientId) return;
    this.showScreen('dossier', 'patient-data');
  }

  // Terug naar het dossier van de geopende patiënt.
  showDossier() {
    if (!this.state.openPatientId) return;
    this.showScreen('dossier', null, Object.assign({ openItemId: null, itemForm: null, itemErrors: {} },
      this.closeDossierLog(), this.closeVersions()));
  }

  clearPatientMessages() {
    this.pendingCheck = null;
    if (Object.keys(this.state.patientErrors).length || Object.keys(this.state.patientWarnings).length) {
      this.set({ patientErrors: {}, patientWarnings: {}, patientTwins: [] });
    }
  }

  // --- Dossier (fase 2, E3) ----------------------------------------------------------

  openItem() {
    return this.state.dossier.find((it) => it.id === this.state.openItemId) || null;
  }

  // Eén gegeven bekijken. Geen extra regel in het logboek: het openen van
  // het dossier is al gelogd (view).
  showItem(id) {
    const it = this.state.dossier.find((x) => x.id === id);
    if (!it || it.data.patient_id !== this.state.openPatientId) return;
    this.set({ openItemId: id, itemForm: null, itemErrors: {} });
    this.showScreen('dossier', 'item');
  }

  // Formulier: nieuw gegeven van een soort, of wijzigen/corrigeren van het
  // geopende gegeven. Een nieuwe episode kan alleen met een ingeladen
  // ICPC-tabel (besluit 11).
  showItemForm(kind, mode = 'new') {
    if (!this.state.openPatientId || !DOSSIER_KINDS.includes(kind) || !ITEM_MODES.includes(mode)) return;
    const it = mode === 'new' ? null : this.openItem();
    if (mode !== 'new' && (!it || it.kind !== kind)) return;
    this.set({ itemForm: { kind, id: it ? it.id : null, mode }, itemErrors: {} });
    this.showScreen('dossier', 'item-form');
  }

  // Soort van een nieuwe overgevoeligheid wisselen (medicatie of overig).
  setItemKind(kind) {
    const form = this.state.itemForm;
    if (!form || form.mode !== 'new' || !HYPERSENSITIVITY_KINDS.includes(kind) || !HYPERSENSITIVITY_KINDS.includes(form.kind)) return;
    this.set({ itemForm: Object.assign({}, form, { kind }), itemErrors: {} });
  }

  clearItemErrors() {
    if (Object.keys(this.state.itemErrors).length) this.set({ itemErrors: {} });
  }

  // Na opslaan: de lijst bijwerken met de opgeslagen records.
  storeItems(saved) {
    const byId = new Map(this.state.dossier.map((it) => [it.id, it]));
    for (const it of saved) byId.set(it.id, it);
    this.set({ dossier: Array.from(byId.values()), itemErrors: {}, lastFullCheckAt: this.session.lastFullCheckAt });
  }

  async writeItem(kind, id, data, detail) {
    const item = { id: id || undefined, kind, data, schema: DOSSIER_SCHEMA };
    if (detail) item.detail = detail;
    const tx = await this.queue.run(this.session, (store, s, now) => V.putRecordsTx(store, s, { items: [item], now }));
    return { id: tx.putRecords[0].id, version: tx.putRecords[0].version, kind, data };
  }

  // Opslaan vanuit het formulier. `inputs`: de velden op het scherm. Bij
  // wijzigen en corrigeren blijven bewaarde velden die niet op het scherm
  // staan (einddatum, ICPC) staan. Corrigeren: logboek `update` met detail
  // `correction` (R7).
  async saveItem(inputs) {
    if (this.state.view !== 'ready') return false;
    const form = this.state.itemForm;
    const patientId = this.state.openPatientId;
    if (!form || !patientId) return false;
    const saved = form.id ? this.state.dossier.find((it) => it.id === form.id) : null;
    if (form.id && (!saved || saved.data.patient_id !== patientId)) return false;
    if (form.mode === 'new' && form.kind === EPISODE_KIND && !this.icpc) { this.say('dossier.noIcpc'); return false; }
    const merged = mergeInput(form.kind, { inputs, saved: saved ? saved.data : null });
    merged.patient_id = patientId;
    // Een afgesloten gegeven blijft afgesloten: de einddatum is aan te passen,
    // niet leeg te maken. Heropenen gaat alleen met Heropenen (review PR #65, R3).
    if (saved && saved.data.end_date && !String(merged.end_date || '').trim()) {
      this.set({ itemErrors: { end_date: 'dossier.error.required' } });
      this.say('dossier.invalid');
      return false;
    }
    // ICPC uit de naslag: code en titel horen bij elkaar (besluit 9).
    if (form.kind === EPISODE_KIND && Object.prototype.hasOwnProperty.call(inputs, 'icpc_code')) {
      const code = String(inputs.icpc_code || '').trim().toUpperCase();
      // Dezelfde code zonder nieuwe keuze: het bewaarde paar blijft. Opnieuw
      // gekozen in de lijst: titel, versie en vlag uit de ingeladen tabel
      // (review PR #65, R2).
      const keepSaved = saved && saved.data.icpc_code === code && inputs.icpc_reselect !== true;
      const row = keepSaved ? null : (this.icpc ? this.icpc.lookup(code) : null);
      if (keepSaved) {
        merged.icpc_title = saved.data.icpc_title;
        merged.icpc_version = saved.data.icpc_version;
        merged.icpc_addition = saved.data.icpc_addition === true;
      } else if (row) {
        merged.icpc_code = row.code;
        merged.icpc_title = row.title;
        merged.icpc_version = this.icpc.version;
        merged.icpc_addition = row.addition;
      } else {
        this.set({ itemErrors: { icpc_code: code ? 'dossier.error.icpcUnknown' : 'dossier.error.required' } });
        this.say('dossier.invalid');
        return false;
      }
    }
    const result = validateItem(form.kind, merged, { today: this.today() });
    if (result.errors) {
      this.set({ itemErrors: result.errors });
      this.say('dossier.invalid');
      return false;
    }
    return this.guard(async (gen) => {
      const it = await this.writeItem(form.kind, form.id, result.data, form.mode === 'correct' ? 'correction' : undefined);
      this.alive(gen);
      this.storeItems([it]);
      this.set({ openItemId: it.id, itemForm: null });
      this.showScreen('dossier', 'item');
      if (form.mode === 'correct') this.say('dossier.corrected');
      else if (form.mode === 'edit') this.say('dossier.updated');
      else this.say('dossier.saved');
    });
  }

  // Afsluiten met een einddatum; de attentievlag blijft zoals hij is
  // (besluit 13).
  async closeItem(endDate) {
    if (this.state.view !== 'ready') return false;
    const it = this.openItem();
    if (!it || !isOpen(it) || it.data.patient_id !== this.state.openPatientId) return false;
    // Zonder einddatum is er niets af te sluiten (review PR #65, R1).
    if (!String(endDate || '').trim()) {
      this.set({ itemErrors: { end_date: 'dossier.error.required' } });
      this.say('dossier.invalid');
      return false;
    }
    const result = validateItem(it.kind, Object.assign({}, it.data, { end_date: endDate }), { today: this.today() });
    if (result.errors) {
      this.set({ itemErrors: { end_date: result.errors.end_date || 'dossier.error.date' } });
      this.say('dossier.invalid');
      return false;
    }
    return this.guard(async (gen) => {
      const saved = await this.writeItem(it.kind, it.id, result.data);
      this.alive(gen);
      this.storeItems([saved]);
      this.say('dossier.closedDone');
    });
  }

  // Heropenen van een afgesloten gegeven: een nieuwe versie zonder
  // einddatum (besluit 12; voor overgevoeligheden ook, besluit B1 bij
  // review PR #65, R3).
  async reopenItem() {
    if (this.state.view !== 'ready') return false;
    const it = this.openItem();
    if (!it || isOpen(it) || it.data.patient_id !== this.state.openPatientId) return false;
    const data = Object.assign({}, it.data);
    delete data.end_date;
    return this.guard(async (gen) => {
      const saved = await this.writeItem(it.kind, it.id, data);
      this.alive(gen);
      this.storeItems([saved]);
      this.say('dossier.reopened');
    });
  }

  showDestroy() {
    if (!this.state.openPatientId) return;
    this.showScreen('dossier', 'destroy');
  }

  // Dossier vernietigen op verzoek van de patiënt: bevestigen met het
  // patiëntnummer, dan in één transactie alle records van de patiënt weg
  // (destroy per record, zonder inhoud). De teller blijft staan, dus het
  // nummer komt niet terug. Daarna de melding over de back-up (formaat §13).
  async destroyDossier(confirmation) {
    if (this.state.view !== 'ready') return false;
    const id = this.state.openPatientId;
    const p = this.state.patients.find((x) => x.id === id);
    if (!p) return false;
    const number = p.data.number;
    if (String(confirmation || '').trim().toUpperCase() !== number) {
      this.say('destroy.confirmWrong', { number });
      return false;
    }
    return this.guard(async (gen) => {
      // Alle records met dit patient_id uit de opslag zelf, ongeacht kind
      // (plan F2; R1 van plan fase 3), in dezelfde schrijfactie bepaald.
      let ids = [];
      await this.queue.run(this.session, async (store, s, now) => {
        ids = await storedPatientRecordIds(store, s, id);
        return V.destroyRecordsTx(store, s, { ids, patientId: id, now });
      });
      this.alive(gen);
      const gone = new Set(ids);
      this.pendingCheck = null;
      this.showScreen('dossier', 'destroyed', Object.assign({
        patients: this.state.patients.filter((x) => x.id !== id),
        dossier: this.state.dossier.filter((it) => !gone.has(it.id)),
        medication: this.state.medication.filter((it) => !gone.has(it.id)),
        openPatientId: null, openItemId: null, itemForm: null, itemErrors: {},
        destroyedNumber: number, lastFullCheckAt: this.session.lastFullCheckAt,
        recentPatients: this.state.recentPatients.filter((x) => x.id !== id),
      }, this.closeDossierLog(), this.closeVersions()));
    });
  }

  // --- Dossieroverzicht, inzage en bewaartermijn (E4) ------------------------------

  // Id's van de geopende patiënt, al zijn dossiergegevens en zijn medicatie
  // (plan F2, A1: telt mee voor de bewaartermijn en het dossierlog).
  patientRecordIds(id) {
    const mine = (it) => it.data.patient_id === id;
    return [id].concat(this.state.dossier.filter(mine).map((it) => it.id), this.state.medication.filter(mine).map((it) => it.id));
  }

  // Bewaren tot ten minste (JJJJ-MM-DD): twintig jaar na de laatste wijziging
  // van de patiënt of een van zijn gegevens (WGBO 7:454).
  retentionDate(id = this.state.openPatientId) {
    if (!id || !this.backend) return null;
    const ids = new Set(this.patientRecordIds(id));
    return retentionUntil(this.backend.store.records.filter((r) => ids.has(r.id)).map((r) => r.updated_at));
  }

  showOverview() {
    if (!this.state.openPatientId) return;
    this.showScreen('dossier', 'overview');
  }

  // Afdrukken of PDF van het overzicht (besluit 4 plan E4): de melding over
  // de onversleutelde afdruk staat al op het scherm. Eerst een regel `print`
  // (soort patiënt, record-id, geen inhoud); lukt dat niet, dan geeft dit
  // false en drukt app.js niets af.
  async printOverview(mode) {
    if (this.state.view !== 'ready' || !OVERVIEW_MODES.includes(mode)) return false;
    const id = this.state.openPatientId;
    const p = this.state.patients.find((x) => x.id === id);
    if (!p) return false;
    let ok = false;
    const done = await this.guard(async (gen) => {
      await this.queue.run(this.session, (store, s, now) => V.auditTx(store, s, [
        { action: 'print', kind: PATIENT_KIND, record_id: id, version: p.version, patient_id: id },
      ], { now }));
      this.alive(gen);
      if (this.state.openPatientId !== id) return;
      this.set({ lastFullCheckAt: this.session.lastFullCheckAt });
      ok = true;
    });
    return done && ok;
  }

  // Inzage en wijzigingen (E4): regels uit het logboek over deze patiënt en
  // zijn gegevens, nieuwste eerst, per AUDIT_PAGE_SIZE. Alleen lezen; het
  // bekijken komt zelf niet in het logboek (besluit 3).
  // Vaste regel (#79, zoals Eerdere versies): op het scherm is dossierLog
  // gezet (null zolang het laden loopt), elders is het null. Ingang alleen
  // hier; bij een leesfout terug naar het dossier, met de melding.
  async openDossierLog() {
    if (this.state.view !== 'ready' || this.state.busy || !this.state.openPatientId) return false;
    const token = ++this.dossierLogToken;
    this.enterLoaded('dossier', 'dossier-log', { dossierLog: null });
    const ok = await this.loadDossierLog(token, null);
    const current = token === this.dossierLogToken;
    if (!ok && current && this.state.view === 'ready' && this.state.work.sub === 'dossier-log') {
      this.showScreen('dossier', null);   // melding blijft staan
    }
    return ok && current;
  }

  async moreDossierLog() {
    const cur = this.state.dossierLog;
    if (this.state.view !== 'ready' || this.state.work.sub !== 'dossier-log' || !cur || cur.next === null) return false;
    return this.loadDossierLog(this.dossierLogToken, cur.next);
  }

  async loadDossierLog(token, before) {
    const id = this.state.openPatientId;
    const ids = new Set(this.patientRecordIds(id));
    return this.guard(async (gen) => {
      // Precies AUDIT_PAGE_SIZE treffers per keer: bij de laatste treffer
      // stoppen en vanaf die regel verder (review PR #74, R3).
      const found = [];
      let next = before;
      do {
        const page = await V.readAuditPage(this.backend.store, this.session, next === null ? {} : { before: next });
        this.alive(gen);
        next = page.next;
        for (const e of page.entries) {
          if (e.patient_id !== id && (!e.record_id || !ids.has(e.record_id))) continue;
          found.push(e);
          if (found.length === V.AUDIT_PAGE_SIZE) { next = e.seq > 1 ? e.seq : null; break; }
        }
      } while (next !== null && found.length < V.AUDIT_PAGE_SIZE);
      if (token !== this.dossierLogToken || this.state.openPatientId !== id) return;
      const earlier = before === null || !this.state.dossierLog ? [] : this.state.dossierLog.entries;
      this.set({ dossierLog: { entries: earlier.concat(found), next } });
    });
  }

  // Stopt een lopende leesactie en geeft terug wat er leeg moet; de
  // aanroeper zet dat samen met het nieuwe scherm (#81).
  closeDossierLog() {
    this.dossierLogToken += 1;
    return { dossierLog: null };
  }

  // --- Eerdere versies (#75) -----------------------------------------------------------

  // Aantal bewaarde versies van een record (zonder te ontsleutelen).
  versionCount(id) {
    if (!id || !this.backend) return 0;
    return this.backend.store.records.filter((r) => r.id === id).length;
  }

  // Eerdere versies (#75), één toestand met één ingang en één uitgang (review
  // PR #78, R4). Vaste regel: staat het scherm open (work.sub 'versions'), dan
  // is state.versions = {id, target, kind, list} gezet, met list null zolang
  // het laden loopt; staat het niet open, dan is state.versions null.
  // - Ingang: alleen openVersions (ook vanaf Terug op het zoekscherm);
  //   showScreen weigert het scherm.
  // - Uitgang: elk ander scherm via showScreen, vergrendelen (lock) en
  //   vernietigen ruimen de versies op; een leesuitkomst daarna telt niet.
  // - Leesfout op het scherm: terug naar het gegeven of de persoonsgegevens,
  //   met de foutmelding.
  //
  // Alleen lezen: het bekijken komt niet in het logboek (V4). De soort
  // wijziging: aangemaakt (versie 1), gecorrigeerd (detail correction in het
  // logboek), afgesloten of heropend (einddatum erbij of eraf), anders
  // gewijzigd (V1).
  async openVersions(target) {
    if (this.state.view !== 'ready' || this.state.busy || !this.state.openPatientId) return false;
    if (target !== 'item' && target !== 'patient') return false;
    const item = target === 'item' ? this.openItem() : null;
    if (target === 'item' && (!item || item.data.patient_id !== this.state.openPatientId)) return false;
    const id = item ? item.id : this.state.openPatientId;
    const token = ++this.versionsToken;
    this.enterLoaded('dossier', 'versions', { versions: { id, target, kind: null, list: null } });
    const ok = await this.guard(async (gen) => {
      const store = this.backend.store;
      const rows = await V.readRecordVersions(store, this.session, id);
      this.alive(gen);
      // Regels create en update van dit record, om een correctie te herkennen.
      const want = new Set(rows.map((r) => r.row.version).filter((v) => v > 1));
      const details = new Map();
      let before = null;
      while (want.size) {
        const page = await V.readAuditPage(store, this.session, before === null ? {} : { before });
        this.alive(gen);
        for (const e of page.entries) {
          if (e.record_id === id && e.action === 'update' && want.has(e.version)) {
            details.set(e.version, e.detail);
            want.delete(e.version);
          }
        }
        if (page.next === null) break;
        before = page.next;
      }
      const list = [];
      let prev = null;
      for (const { row, content } of rows) {
        const data = content.deleted ? null : content.data;
        let type = 'updated';
        if (row.version === 1) type = 'created';
        else if (!data) type = 'deleted';
        else if (details.get(row.version) === 'correction') type = 'corrected';
        else if (prev && prev.end_date && !data.end_date) type = 'reopened';
        else if (prev && !prev.end_date && data.end_date) type = 'closed';
        list.push({ version: row.version, at: row.updated_at, type, data });
        prev = data;
      }
      if (token !== this.versionsToken) return;   // scherm al verlaten
      this.set({ versions: { id, target, kind: rows.length ? rows[0].row.kind : null, list: list.reverse() } });
    });
    const current = token === this.versionsToken;
    if (!ok && current && this.state.view === 'ready' && this.state.work.sub === 'versions') {
      this.showScreen('dossier', this.versionsParent(target));   // melding blijft staan
    }
    return ok && current;
  }

  // Het scherm onder Eerdere versies: het gegeven, of de persoonsgegevens.
  versionsParent(target) {
    return target === 'item' && this.openItem() ? 'item' : 'patient-data';
  }

  // Zoals closeDossierLog: geeft terug wat er leeg moet (#81).
  closeVersions() {
    this.versionsToken += 1;
    return { versions: null };
  }

  // Het scherm van nu, om er later naar terug te gaan (het loepje), met bij
  // Eerdere versies het doel (review PR #78, R3).
  currentScreen() {
    const { tab, sub } = this.state.work;
    const vs = this.state.versions;
    return { tab, sub, versions: sub === 'versions' && vs ? vs.target : null };
  }

  // Terug naar een onthouden scherm. Schermen die hun inhoud zelf inlezen,
  // gaan via hun open-functie (opnieuw inlezen, zonder logregel). Alleen als
  // die vooraf weigert (het scherm schakelt dan niet om, wat direct na de
  // aanroep te zien is), dan het scherm eronder. Een leesfout handelt de
  // open-functie af; wie tijdens het laden een ander scherm kiest, blijft
  // daar (review PR #78, R5; #79).
  async returnTo(screen) {
    if (!screen) return false;
    if (!LOADED_SUBS.has(screen.sub)) {
      this.showScreen(screen.tab, screen.sub);
      return true;
    }
    let loading;
    if (screen.sub === 'versions') loading = this.openVersions(screen.versions);
    else if (screen.sub === 'dossier-log') loading = this.openDossierLog();
    else loading = this.openAuditLog();
    if (this.state.work.sub !== screen.sub) {
      await loading;
      if (this.state.view !== 'ready') return false;
      if (screen.sub === 'audit') this.showScreen('more', 'data');
      else if (this.state.openPatientId) {
        this.showScreen('dossier', screen.sub === 'versions' ? this.versionsParent(screen.versions) : null);
      }
      return false;
    }
    return loading;
  }

  // --- Zoeken: laatst geopende patiënten (#72) ----------------------------------------

  // Volgorde van de laatste regels `view` in het logboek, nieuwste eerst,
  // hooguit RECENT_PATIENTS bestaande patiënten. Alleen lezen; de volgorde
  // blijft in het geheugen (analyse 8 deelplan navigatie).
  async readRecentPatients(session, patients) {
    const known = new Set(patients.map((p) => p.id));
    const out = [];
    let before = null;
    for (let i = 0; i < RECENT_SCAN_PAGES && out.length < RECENT_PATIENTS; i++) {
      const page = await V.readAuditPage(this.backend.store, session, before === null ? {} : { before });
      for (const e of page.entries) {
        if (e.action === 'view' && e.kind === PATIENT_KIND && e.result === 'ok' && known.has(e.record_id) && !out.some((x) => x.id === e.record_id)) {
          out.push({ id: e.record_id, ts: e.ts });
          if (out.length >= RECENT_PATIENTS) break;
        }
      }
      if (page.next === null) break;
      before = page.next;
    }
    return out;
  }

  // --- Naslag (ICPC, buiten de kluis) -----------------------------------------------

  loadNaslag() {
    const loaded = this.deps.naslagStore.load();
    this.applyNaslag(loaded);
  }

  applyNaslag(loaded) {
    this.icpc = loaded ? loaded.table : null;
    this.set({
      naslag: loaded ? {
        version: loaded.table.version, published: loaded.table.published, count: loaded.table.count,
        additions: loaded.table.additionCount, loadedAt: loaded.loadedAt,
      } : null,
    });
  }

  // Een gekozen ICPC-bestand inladen (Instellingen → Naslag). Een ongeldig
  // bestand verandert niets.
  importNaslag(textValue) {
    if (this.state.view !== 'ready' || this.state.busy) return false;
    try {
      this.applyNaslag(this.deps.naslagStore.save(textValue, this.now()));
    } catch (err) {
      this.say(err instanceof NaslagError ? 'naslag.invalid' : 'error.unexpected', { name: err.name || 'Error' });
      return false;
    }
    this.say('naslag.loaded');
    return true;
  }

  // --- Naslag geneesmiddelen (F1, buiten de kluis) --------------------------------------

  async loadMedicines() {
    let doc = null;
    try {
      doc = await this.deps.medicineStore.load();
      if (doc) {
        const fresh = refreshDocument(doc);
        if (fresh !== doc) {
          // Nieuwere wetlijsten: kenmerken opnieuw afgeleid en bewaard.
          try { await this.deps.medicineStore.save(fresh); } catch (err) { /* volgende keer opnieuw */ }
        }
        doc = fresh;
      }
    } catch (err) {
      this.applyMedicines(null, 'error');
      return;
    }
    this.applyMedicines(doc, doc ? 'ready' : 'none');
  }

  applyMedicines(doc, status) {
    this.medicineTable = doc ? new MedicineTable(doc) : null;
    this.set({
      medicinesStatus: status,
      medicines: doc ? {
        stand: doc.stand, count: doc.products.length, skipped: doc.skipped, loadedAt: doc.loaded_at, sha256: doc.sha256,
      } : null,
    });
  }

  // Het gekozen CBG-bestand (metadata.csv) inladen (Meer → Algemeen →
  // Naslag). Een ongeldig bestand of een mislukte opslag verandert niets.
  async importMedicines(textValue) {
    if (this.state.view !== 'ready' || this.state.busy) return false;
    this.set({ busy: true, message: null });
    let doc;
    try {
      const sha256 = await this.deps.sha256(textValue);
      doc = buildDocument(textValue, { loadedAt: this.now(), sha256 });
      await this.deps.medicineStore.save(doc);
    } catch (err) {
      this.set({ busy: false });
      if (err instanceof MedicineError) {
        this.say(MEDICINE_ERROR_TEXT[err.code + 'Error'] || 'medicines.invalid', { detail: err.detail });
      } else {
        this.say('error.unexpected', { name: err.name || 'Error' });
      }
      return false;
    }
    this.set({ busy: false });
    this.applyMedicines(doc, 'ready');
    this.say('medicines.loaded', { count: doc.products.length });
    return true;
  }

  searchMedicines(query, limit) {
    return this.medicineTable ? this.medicineTable.search(query, limit) : { total: 0, items: [] };
  }

  // Meting op de ingeladen naslag: openen (lezen en opbouwen) en zoeken.
  async measureMedicines() {
    if (this.state.view !== 'ready' || this.state.busy || !this.medicineTable) return false;
    this.set({ busy: true });
    try {
      const timer = this.deps.timer;
      const t0 = timer();
      const doc = refreshDocument(await this.deps.medicineStore.load());
      const table = new MedicineTable(doc);
      const t1 = timer();
      for (const q of MEASURE_MEDICINE_QUERIES) table.search(q);
      const t2 = timer();
      this.set({
        busy: false,
        medicineMeasurement: {
          count: table.count, openMs: Math.round(t1 - t0), searchMs: (t2 - t1) / MEASURE_MEDICINE_QUERIES.length,
        },
      });
      return true;
    } catch (err) {
      this.set({ busy: false });
      this.say('error.unexpected', { name: err.name || 'Error' });
      return false;
    }
  }

  searchIcpc(query) {
    return this.icpc ? this.icpc.search(query) : [];
  }

  lookupIcpc(code) {
    return this.icpc ? this.icpc.lookup(code) : null;
  }

  // --- Instellingen -----------------------------------------------------------------

  // Leest en ontsleutelt; verandert niets aan de toestand.
  async readSettings(session) {
    const store = this.backend.store;
    const ids = Array.from(new Set(store.records.filter((r) => r.kind === SETTINGS_KIND).map((r) => r.id))).sort();
    const id = ids.length ? ids[0] : null;
    let data = null;
    if (id) {
      const rec = await V.readRecord(store, session, id);
      if (rec && !rec.content.deleted) data = rec.content.data;
    }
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

  // Volledige controle op verzoek (§9.4) op een vers ingelezen opslag, met
  // de duur (inlezen en controleren).
  async runFullCheck() {
    if (this.state.view !== 'ready') return false;
    return this.guard(async (gen) => {
      let ms = null;
      await this.queue.run(this.session, async (store, s, now) => {
        this.checkKind = 'full';
        this.set({ checking: true });
        const t0 = this.deps.timer();
        let fresh;
        try {
          fresh = await this.backend.reload();
          await V.fullCheck(fresh, s);
        } finally {
          // Ook bij een fout; checkKind ruimt guard() op (review PR #12, P2).
          this.set({ checking: false });
        }
        ms = Math.round(this.deps.timer() - t0);
        this.checkKind = null;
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
        this.checkKind = 'full';
        this.set({ checking: true });
        const t0 = this.deps.timer();
        let fresh;
        try {
          fresh = await this.backend.reload();
          if (!s.fullCheckPending) await V.fullCheck(fresh, s);
        } finally {
          this.set({ checking: false });
        }
        ms = Math.round(this.deps.timer() - t0);
        this.checkKind = null;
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
        const bytes = await readChosenFile(file);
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
        const bytes = await readChosenFile(file);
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

  // Eerste bladzijde (nieuwste regels) van het auditlog. Alleen lezen; een
  // onleesbare regel is een afwijking (§10).
  // Elk openen en sluiten verhoogt auditToken; een leesactie die daarvoor
  // begon, laat haar uitslag vallen (review PR #12, P3).
  // Vaste regel (#79, zoals Eerdere versies): op het scherm is auditOpen
  // waar en audit gezet (null zolang het laden loopt), elders is auditOpen
  // onwaar en audit null. Ingang alleen hier (geweigerd als de app bezig is);
  // bij een leesfout terug naar Gegevens, met de melding.
  async openAuditLog() {
    if (this.state.view !== 'ready' || this.state.busy) return false;
    const token = ++this.auditToken;
    this.auditOpen = true;
    this.enterLoaded('more', 'audit', { audit: null });
    const ok = await this.loadAuditPage(token, null);
    const current = token === this.auditToken && this.auditOpen;
    if (!ok && current && this.state.view === 'ready' && this.state.work.sub === 'audit') {
      this.showScreen('more', 'data');   // melding blijft staan
    }
    return ok && current;
  }

  // Volgende bladzijde met oudere regels.
  async moreAuditLog() {
    const current = this.state.audit;
    if (this.state.view !== 'ready' || !this.auditOpen || !current || current.next === null) return false;
    return this.loadAuditPage(this.auditToken, current.next);
  }

  async loadAuditPage(token, before) {
    let stale = false;
    const ok = await this.guard(async (gen) => {
      const page = await V.readAuditPage(this.backend.store, this.session, before === null ? {} : { before });
      this.alive(gen);
      if (token !== this.auditToken || !this.auditOpen) { stale = true; return; }
      const earlier = before === null ? [] : this.state.audit.entries;
      this.set({ audit: { entries: earlier.concat(page.entries), next: page.next } });
    });
    return ok && !stale;
  }

  // Zoals closeDossierLog: geeft terug wat er leeg moet (#81).
  closeAuditLog() {
    this.auditToken += 1;
    this.auditOpen = false;
    return { audit: null };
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

  // --- Vergrendelen en wissen ---------------------------------------------------------

  // Laat sessie en geheimen los, sluit opslag en slot, en herlaadt de pagina:
  // de enige betrouwbare manier om sleutels uit het geheugen te halen.
  // Er wordt niets geschreven (alleen ontgrendelingen worden gelogd).
  async lock() {
    if (this.state.view === 'locking' || this.erasing) return;
    this.generation += 1;
    this.clearAway();
    this.pickerArmedAt = null;
    const session = this.session;
    const work = this.state.view === 'ready' && session ? this.workEntry() : null;
    this.session = null;
    this.pending = null;
    this.recoverySecret = null;
    this.backupFile = null;
    this.auditToken += 1;
    this.auditOpen = false;
    this.dossierLogToken += 1;
    this.versionsToken += 1;
    this.set({
      view: 'locking', step: null, recoveryKey: null, groups: null, busy: false, message: null,
      audit: null, checking: false, backup: null, fileCheck: null, work: defaultWork(),
      prescriber: {}, prescriberErrors: {}, signature: null,
      patients: [], patientErrors: {}, patientWarnings: {}, patientTwins: [], openPatientId: null,
      ...EMPTY_DOSSIER,
    });
    this.prescriberId = null;
    this.highestNumber = 0;
    this.pendingCheck = null;
    this.signatureId = null;
    try {
      // Werkstand in meta (§5.4, #76). Vergrendelen wacht hooguit
      // WORK_STORE_MS op de opslag van de werkstand (review PR #23).
      if (work && session) await withTimeout(this.deps.workStore.save(work, session), this.deps.workStoreMs);
    } catch (err) {
      // de werkstand is nooit een reden om niet te vergrendelen
    }
    try {
      if (this.storage) await this.storage.close();
    } catch (err) {
      // herladen geeft het slot hoe dan ook vrij
    }
    this.storage = null;
    this.deps.reload();
  }

  // Volgorde (review PR #10, P2): eerst de eigen IndexedDB-verbinding
  // sluiten, dan de database verwijderen, en pas daarna het Web Lock
  // vrijgeven. Zo kan geen ander tabblad de opslag openen terwijl die
  // gewist wordt.
  async eraseAll(confirmation) {
    if (String(confirmation || '').trim() !== ERASE_WORD) {
      this.say('erase.confirmWrong', { word: ERASE_WORD });
      return false;
    }
    if (this.state.view === 'locking' || this.state.busy || this.erasing) return false;
    this.erasing = true;
    this.generation += 1;
    this.clearAway();
    this.session = null;
    this.pending = null;
    this.recoverySecret = null;
    this.backupFile = null;
    // Ontsleutelde gegevens meteen uit het geheugen, zoals bij vergrendelen,
    // ook als het wissen daarna lang duurt of mislukt (review PR #56, P2).
    this.prescriberId = null;
    this.highestNumber = 0;
    this.pendingCheck = null;
    this.signatureId = null;
    this.set({
      busy: true, message: null, prescriber: {}, prescriberErrors: {}, signature: null,
      patients: [], patientErrors: {}, patientWarnings: {}, patientTwins: [], openPatientId: null,
      ...EMPTY_DOSSIER,
    });
    const storage = this.storage;
    let ok = true;
    try {
      if (storage) storage.backend.close();
      // Het slot blijft vast tot IndexedDB succes of een definitieve fout
      // meldt; een geblokkeerd verzoek kan later nog slagen.
      await this.deps.deleteDatabase({ onBlocked: () => this.say('erase.waiting') });
    } catch (err) {
      ok = false;
    }
    try {
      if (storage) await storage.close();
    } catch (err) {
      // herladen geeft het slot hoe dan ook vrij
    }
    this.storage = null;
    this.erasing = false;
    try { await this.deps.workStore.clear(); } catch (err) { /* de database is al gewist */ }
    // Ook de naslag op het toestel (besluit 8).
    this.deps.naslagStore.clear();
    this.icpc = null;
    // Wacht tot IndexedDB het wissen van de naslag bevestigt; mislukt het,
    // dan meldt Alles wissen dat (review PR #98, R4).
    try {
      await this.deps.medicineStore.clear({ onBlocked: () => this.say('erase.waiting') });
    } catch (err) {
      ok = false;
    }
    this.medicineTable = null;
    if (!ok) {
      this.set({ busy: false, view: 'error', message: { key: 'erase.failed', params: {} } });
      return false;
    }
    this.set({ view: 'locking', busy: false });
    this.deps.reload();
    return true;
  }
}
