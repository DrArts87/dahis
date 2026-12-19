// Toestand en handelingen van de app, zonder DOM.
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
// of terugzetten: restore, restored
//   locked             vergrendeld; ontgrendelen met wachtwoord of herstelsleutel
//   recovery-password  na de herstelsleutel eerst een nieuw wachtwoord (§12.3)
//   prescriber         ontgrendeld, maar de gegevens van de voorschrijver zijn
// nog niet compleet: eerst invullen (vaste stap)
//   ready              ontgrendeld en in orde
//   halted             afwijking gevonden (§10): alleen vergrendelen of wissen
//   locking            bezig met vergrendelen of wissen; de pagina herlaadt
//
// Werkstand (state.work): het scherm (tab, sub) en de velden van
// een formulier die daarvoor zijn aangemerkt. Bij vergrendelen bewaart
// deps.workStore.save() alleen het scherm, de geopende patiënt en het
// geopende gegeven, versleuteld in meta (formaat §5.4); nooit
// formuliervelden, wachtwoorden of de herstelsleutel. Na ontgrendelen binnen
// WORK_RESTORE_MS komt de gebruiker daar terug, met een nieuwe regel `view`
// bij een patiënt; anders op het zoekscherm.
//
// Vergrendelen bij verbergen: in 'ready' zonder lopende handeling
// geldt de wachttijd lock.awayMinutes; in elke andere toestand met geheimen
// vergrendelt de app direct (besluit gebruiker 2026-11-26).
//
// Meldingen staan als tekstsleutel in state.message ({key, params}); de
// teksten zelf staan in i18n/nl.js.
import { IntegrityError, DEFAULT_ITERATIONS, randomBytes } from './crypto.js';
import * as V from './vault.js';
import { IdbBackend, openStorage, storageStatus, requestPersist } from './store.js';
import { defaultSettings } from './settings.js';
import { measureChecks, measureBackup, measurePatients } from './benchmark.js';
import { PATIENT_DATA_STATES } from './patientstore.js';
import { NaslagStore } from './naslag.js';
import { WORK_SUBS, SECRET_SUBS, PATIENT_SUBS, loadedScreen, loadedTab, emptyLoaded } from './screens.js';
import { sha256Hex } from './medicines.js';
import { MAX_WORK_FIELD, defaultWork, normalizeWork, patientFormClear, noItem, noMedForm } from './controller/shared.js';
import { UnlockPart } from './controller/unlock.js';
import { PrescriberPart } from './controller/prescriber.js';
import { PatientsPart } from './controller/patients.js';
import { DossierPart } from './controller/dossier.js';
import { MedicationPart } from './controller/medication.js';
import { NaslagPart } from './controller/naslag.js';
import { DataPart } from './controller/data.js';

export { WORK_TABS, RECENT_PATIENTS, normalizeWork } from './controller/shared.js';
export { planRestore, normalizeGroup } from './controller/unlock.js';
export { MEASURE_MEDICINE_QUERIES } from './controller/naslag.js';
export { MEASURE_ITERATIONS, MEASURE_CHECK_SIZES, MEASURE_BACKUP_MIB, MEASURE_PATIENTS, backupFileName } from './controller/data.js';

export const ERASE_WORD = 'WISSEN';

// Herinnering aan een back-up (na 7 dagen).
export const BACKUP_REMINDER_MS = 7 * 24 * 60 * 60 * 1000;

// Is een herinnering nodig? Ook als er nooit een back-up is gemaakt, of als
// het tijdstip in de toekomst ligt (klok verzet).
export function backupDue(lastBackupAt, now = Date.now()) {
  if (lastBackupAt === null || lastBackupAt === undefined) return true;
  return now - lastBackupAt >= BACKUP_REMINDER_MS || lastBackupAt > now;
}

// Weergaven waarin sleutels of geheimen in het geheugen kunnen staan; bij
// verbergen van de app wordt dan vergrendeld.
const SECRET_VIEWS = new Set(['recovery-password', 'ready', 'prescriber', 'halted']);
// Weergaven met een open sessie waarin de wachttijd na wisselen van app
// geldt (de velden van de voorschrijver zijn geen geheimen; opzoeken in een
// andere app moet kunnen).
const AWAY_VIEWS = new Set(['ready', 'prescriber']);
// Bestandskiezer voor de handtekening (besluit gebruiker 2026-11-26): de kiezer stuurt de app naar de achtergrond. Ook bij "Direct"
// blijft de app dan hooguit PICKER_AWAY_MS open, één keer, als het wegzijn
// binnen PICKER_ARM_MS na de tik op "Afbeelding kiezen" begint.
export const PICKER_AWAY_MS = 3 * 60 * 1000;
export const PICKER_ARM_MS = 60 * 1000;
const SECRET_STEPS = new Set(['key', 'check', 'done']);

export { WORK_SUBS, SECRET_SUBS };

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

// Zoeken naar een nieuwe versie op het vergrendelscherm: na een
// gelukte controle hooguit eens per UPDATE_CHECK_MS. Een mislukte poging
// (geen verbinding) zet die wachttijd niet in gang; dan opnieuw na
// UPDATE_RETRY_MS, zodat een herstelde verbinding meteen telt. Alleen eigen app-code; nooit gegevens.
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

// Een handeling die liep toen de app werd vergrendeld of gewist; ze mag
// niets meer schrijven of tonen.
class StaleError extends Error {
  constructor() { super('Vergrendeld tijdens de handeling'); this.name = 'StaleError'; }
}

// Een nieuw deel van de toestand met gegevens uit de kluis hoort hier; de
// controllertest met de vaste lijst CLEARED faalt anders.
export function emptyUnlocked() {
  const out = Object.assign({
    recoveryKey: null,
    prescriber: {}, prescriberErrors: {}, signature: null, patients: [], openPatientId: null,
    prescribeCounts: {},
    destroyedNumber: null, recentPatients: [],
    backup: null, work: defaultWork(),
  }, patientFormClear(), noItem(), noMedForm(), emptyLoaded());
  for (const key of PATIENT_DATA_STATES) out[key] = [];
  return out;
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
      // Naslag op het toestel (ICPC en geneesmiddelen): de IndexedDB-database
      // 'dahis-naslag', buiten de kluis en de back-up.
      naslagStore: new NaslagStore(),
      sha256: (text) => sha256Hex(text),
      // PBKDF2-rondes voor nieuwe wraps en de grens van de KDF-upgrade. De app
      // laat dit altijd op de standaard; alleen tests kiezen minder.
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
    this.generation = 0;          // hoger bij vergrendelen, stoppen of wissen
    this.erasing = false;
    this.checkKind = null;        // lopende controle: 'quick' of 'full'
    this.loadToken = 0;           // hoger bij openen of verlaten van een laadscherm
    this.loadedOpen = null;       // naam van het open laadscherm (screens.js) of null
    this.backupFile = null;       // gemaakte en gecontroleerde back-up: {id, text, name}
    this.backupSerial = 0;        // volgnummer van de exports in deze sessie
    this.hiddenAt = null;         // ms: verborgen met wachttijd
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
      measurements: {},
      checkMeasurements: {},      // index in MEASURE_CHECK_SIZES -> {buildMs, fullMs, quickMs}
      patientMeasurements: {},    // aantal uit MEASURE_PATIENTS -> {buildMs, readMs, createMs}
      backupMeasurements: {},     // MiB uit MEASURE_BACKUP_MIB -> {bytes, buildMs, writeMs, readMs} of {error}
      lastBackupAt: null,         // ms of null (meta.last_backup_at)
      backupConfirmedAt: null,    // ms of null: laatste verify_backup confirmed na de laatste import
      backup: null,               // klaar om te downloaden: {id, name, bytes, createdAt, previousAt, saved, warned, confirmed}
      fileCheck: null,            // uitslag van een gecontroleerd bestand (vergrendelscherm)
      work: defaultWork(),        // werkstand: scherm en formulier
      awayNotice: false,          // melding: nieuwe instelling wachttijd nog niet bewaard
      prescriber: {},             // geldige velden van de voorschrijver
      prescriberErrors: {},       // veld -> tekstsleutel van de fout bij opslaan
      signature: null,            // opgeslagen handtekening {type, width, height, png} (0.5.2)
      patients: [],               // [{id, version, data}] na ontsleutelen, op naam
      patientErrors: {},          // veld -> tekstsleutel van de fout bij opslaan
      patientWarnings: {},        // veld -> tekstsleutel van een waarschuwing (11-proef, meerling)
      patientTwins: [],           // mogelijke meerlingen bij de waarschuwing: [{id, number, name}]
      openPatientId: null,        // geopende patiënt
      dossier: [],                // [{id, version, kind, data}] van alle patiënten
      medication: [],             // [{id, version, kind, data, valid}]: afspraken en verzoeken van alle patiënten
      prescribeCounts: {},        // groepssleutel -> {n, last}: vaak voorgeschreven (medication.js)
      openItemId: null,           // geopend dossiergegeven
      itemForm: null,             // {kind, id, mode} van het formulier
      itemErrors: {},             // veld -> tekstsleutel van de fout bij opslaan
      // Medicatie: geopende behandeling, formulier {mode, treatmentId,
      // agreementId}, fouten, waarschuwing ingangsdatum {date, days},
      // vervallende afspraken [id], gemarkeerde en zojuist gestopte behandeling.
      ...noMedForm(),
      destroyedNumber: null,      // patiëntnummer van het zojuist vernietigde dossier
      naslag: null,               // ICPC: {version, published, count, additions, loadedAt} of null
      icpcStatus: 'loading',      // loading | ready | none | error
      medicines: null,            // naslag geneesmiddelen: {stand, count, skipped, loadedAt, sha256} of null
      medicinesStatus: 'loading', // loading | ready | none | error
      medicineMeasurement: null,  // {count, openMs, searchMs} (Meer → Snelheid meten)
      recentPatients: [],         // laatst geopende patiënten [{id, ts}], nieuwste eerst (alleen in het geheugen)
      // Laadschermen (screens.js): audit {entries, next}, dossierLog
      // {entries, next}, versions {id, target, kind, list}.
      ...emptyLoaded(),
    };
    this.icpc = null;             // IcpcTable uit de naslag (niet in state: groot)
    this.medicineTable = null;    // MedicineTable uit de naslag geneesmiddelen (niet in state: groot)
    this.medicinesLoading = null; // Promise van het inlezen bij het opstarten
    this.prescriberId = null;
    this.signatureId = null;
    this.prescribeCountId = null;
    this.highestNumber = 0;       // hoogste bestaande patiëntnummer (vangnet)
    this.pendingCheck = null;     // vingerafdruk van de getoonde waarschuwing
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
  // die kan anders verborgen alsnog een sessie openen.
  shouldLockOnHide() {
    if (this.state.view === 'locking') return false;
    if (this.state.busy) return true;
    if (SECRET_VIEWS.has(this.state.view)) return true;
    return this.state.view === 'onboarding' && SECRET_STEPS.has(this.state.step);
  }

  now() {
    return this.deps.clock().getTime();
  }

  // --- Vergrendelen bij verbergen en inactiviteit ----------------------

  // Geldt de wachttijd na wisselen van app? Alleen ontgrendeld, zonder
  // lopende handeling, niet op een scherm voor geheime invoer, en met een
  // wachttijd groter dan 0.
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
  // (ICPC-bestand inladen), Back-up controleren (bestand kiezen) en
  // het dossieroverzicht (afdrukvenster).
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

  // De kiezer is gesloten (gekozen of geannuleerd): de uitzondering vervalt.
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
  // Anders telt terugkomen als activiteit.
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

  // Ander scherm: het formulier van het vorige scherm vervalt. Een laadscherm
  // (screens.js) opent alleen via openLoaded(); wie het verlaat, laat de
  // inhoud los. Het nieuwe scherm, het loslaten van de inhoud en `patch` (wat
  // de aanroeper erbij wijzigt) gaan in één set(), zodat de vaste regel bij
  // iedere melding geldt. Blijft het scherm gelijk, dan wordt alleen `patch`
  // gezet.
  showScreen(tab, sub = null, patch = null) {
    const next = normalizeWork({ tab, sub });
    const cur = this.state.work;
    if ((next.tab === cur.tab && next.sub === cur.sub) || loadedScreen(next.sub)) {
      if (patch) this.set(patch);
      return;
    }
    this.set(Object.assign({}, patch, this.leaveLoaded(cur.sub), { work: next }));
  }

  // Wat er leeg moet bij het verlaten van een laadscherm; de aanroeper zet
  // het samen met het nieuwe scherm. Een lopende leesactie telt daarna niet
  // meer.
  leaveLoaded(sub) {
    const screen = loadedScreen(sub);
    if (!screen) return null;
    this.loadToken += 1;
    if (this.loadedOpen === sub) this.loadedOpen = null;
    return { [screen.state]: null };
  }

  // Bij een andere of geen patiënt: de laadschermen van de patiënt los.
  leavePatientScreens() {
    const out = {};
    for (const sub of PATIENT_SUBS) Object.assign(out, this.leaveLoaded(sub));
    return out;
  }

  // De enige ingang van een laadscherm. Het scherm en zijn beginwaarde gaan
  // in één set(); bij een leesfout naar het scherm eronder, met de melding.
  async openLoaded(sub, target = null) {
    const screen = loadedScreen(sub);
    if (!screen || this.state.view !== 'ready' || this.state.busy) return false;
    if (PATIENT_SUBS.has(sub) && !this.state.openPatientId) return false;
    const initial = screen.initial(this, target);
    if (initial === undefined) return false;
    const leave = this.leaveLoaded(this.state.work.sub);
    const token = ++this.loadToken;
    this.loadedOpen = sub;
    this.set(Object.assign({}, leave, { work: { tab: loadedTab(screen, target), sub, form: null }, [screen.state]: initial }));
    const ok = await screen.read(this, token, target);
    const current = token === this.loadToken;
    if (!ok && current && this.state.view === 'ready' && this.state.work.sub === sub) {
      const parent = screen.parent(this, target);
      this.showScreen(parent.tab, parent.sub);   // melding blijft staan
    }
    return ok && current;
  }

  // Is de leesactie met dit token nog van het open scherm?
  loadCurrent(token, sub) {
    return token === this.loadToken && this.loadedOpen === sub;
  }

  get auditOpen() {
    return this.loadedOpen === 'audit';
  }

  showSub(sub) {
    this.showScreen(this.state.work.tab, sub);
  }

  // De gebruiker kiest een ander scherm (terug, menu, lint): de melding van
  // het vorige scherm vervalt in dezelfde set().
  navigate(tab, sub = null) {
    this.showScreen(tab, sub, { message: null });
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

  // Werkvelden die bij een nieuwe vraag leeg moeten beginnen; geen
  // opnieuw tekenen, de aanroeper doet dat met zijn eigen set().
  dropWorkFields(ids) {
    const cur = this.state.work;
    if (!cur.form) return;
    const fields = Object.assign({}, cur.form.fields);
    for (const id of ids) delete fields[id];
    this.state.work = Object.assign({}, cur, { form: { fields } });
  }

  // Geladen werkstand (de inhoud van §5.4, of null); de aanroeper past hem
  // pas toe na alive(gen).
  async loadWork(session) {
    let saved = null;
    try { saved = await withTimeout(this.deps.workStore.load(session), this.deps.workStoreMs); } catch (err) { saved = null; }
    return saved && typeof saved === 'object' ? saved : null;
  }

  // Wat bij vergrendelen wordt bewaard (§5.4): scherm en id's, geen velden.
  // Het gegeven alleen als het scherm erover gaat: het gegeven zelf, het
  // formulier om het te wijzigen of te corrigeren, of zijn eerdere versies.
  workEntry() {
    const w = normalizeWork(this.state.work);
    const open = this.state.openItemId || null;
    let itemId = null;
    if (w.tab === 'dossier' && open) {
      const form = this.state.itemForm;
      if (w.sub === 'item') itemId = open;
      else if (w.sub === 'item-form') itemId = form && form.mode !== 'new' && form.id === open ? open : null;
      else if (loadedScreen(w.sub)) itemId = loadedScreen(w.sub).item(this.state) ? open : null;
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
      // tonen als lopend.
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

  // Eén set() met `patch`: een luisteraar ziet nooit het nieuwe scherm met
  // nog oude gegevens of een oude werkstand.
  forgetUnlocked(patch) {
    // Een leesactie die hierna klaar is, ziet een andere generatie en zet niets terug.
    this.generation += 1;
    this.session = null;
    this.pending = null;
    this.recoverySecret = null;
    this.backupFile = null;
    this.prescriberId = null;
    this.signatureId = null;
    this.prescribeCountId = null;
    this.highestNumber = 0;
    this.pendingCheck = null;
    this.loadToken += 1;
    this.loadedOpen = null;
    this.set(Object.assign({}, patch, emptyUnlocked()));
  }

  halt(err) {
    const code = err instanceof IntegrityError ? err.code : 'conflict';
    this.forgetUnlocked({
      view: 'halted', busy: false, haltCode: code, haltCheck: this.checkKind, checking: false, step: null,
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

  // Het scherm van nu, om er later naar terug te gaan (het loepje). Het doel
  // van een laadscherm heet `versions`: alleen Eerdere versies heeft er een,
  // en zo blijft de vorm gelijk aan die van de routetests.
  currentScreen() {
    const { tab, sub } = this.state.work;
    const screen = loadedScreen(sub);
    return { tab, sub, versions: screen ? screen.target(this.state) : null };
  }

  // Terug naar een onthouden scherm. Een laadscherm leest zijn inhoud
  // opnieuw in (zonder logregel). Weigert het openen vooraf (het scherm
  // schakelt dan niet om, wat direct na de aanroep te zien is), dan het
  // scherm eronder. Een leesfout handelt openLoaded() af; wie tijdens het
  // laden een ander scherm kiest, blijft daar.
  async returnTo(screen) {
    if (!screen) return false;
    const loaded = loadedScreen(screen.sub);
    if (!loaded) {
      this.showScreen(screen.tab, screen.sub);
      return true;
    }
    const loading = this.openLoaded(screen.sub, screen.versions);
    if (this.state.work.sub !== screen.sub) {
      await loading;
      if (this.state.view !== 'ready') return false;
      if (!PATIENT_SUBS.has(screen.sub) || this.state.openPatientId) {
        const parent = loaded.parent(this, screen.versions);
        this.showScreen(parent.tab, parent.sub);
      }
      return false;
    }
    return loading;
  }

  // --- Vergrendelen en wissen ---------------------------------------------------------

  // Laat sessie en geheimen los, sluit opslag en slot, en herlaadt de pagina:
  // de enige betrouwbare manier om sleutels uit het geheugen te halen.
  // Er wordt niets geschreven (alleen ontgrendelingen worden gelogd).
  async lock() {
    if (this.state.view === 'locking' || this.erasing) return;
    this.clearAway();
    this.pickerArmedAt = null;
    const session = this.session;
    const work = this.state.view === 'ready' && session ? this.workEntry() : null;
    this.forgetUnlocked({
      view: 'locking', step: null, groups: null, busy: false, message: null,
      checking: false, fileCheck: null,
    });
    try {
      // Werkstand in meta (§5.4). Vergrendelen wacht hooguit
      // WORK_STORE_MS op de opslag van de werkstand.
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

  // Volgorde: eerst de eigen IndexedDB-verbinding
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
    this.clearAway();
    // Ontsleutelde gegevens meteen uit het geheugen, zoals bij vergrendelen,
    // ook als het wissen daarna lang duurt of mislukt.
    this.forgetUnlocked({ busy: true, message: null });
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
    // Ook de naslag op het toestel.
    this.icpc = null;
    // Wacht tot IndexedDB het wissen van de naslag bevestigt; mislukt het,
    // dan meldt Alles wissen dat.
    try {
      await this.deps.naslagStore.clear({ onBlocked: () => this.say('erase.waiting') });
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

// De methoden per onderdeel staan in controller/*.js. Een naam die de klasse
// al heeft, stopt het laden: zo kan een deel geen methode ongemerkt vervangen.
for (const part of [UnlockPart, PrescriberPart, PatientsPart, DossierPart, MedicationPart, NaslagPart, DataPart]) {
  for (const name of Object.getOwnPropertyNames(part.prototype)) {
    if (name === 'constructor') continue;
    if (Object.hasOwn(AppController.prototype, name)) throw new Error('Methode staat dubbel: ' + name);
    Object.defineProperty(AppController.prototype, name, Object.getOwnPropertyDescriptor(part.prototype, name));
  }
}
