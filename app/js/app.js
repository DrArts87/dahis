// Start van de app: schermen, vergrendelen, service worker en bijwerken.
// De toestand van kluis en opslag staat in controller.js; dit bestand tekent
// alleen schermen. Teksten: i18n/nl.js.
import {
  el, replace, symbol, picture, collectInputs, restoreInputs, clearSecretInputs, isSecretInput,
  collectScroll, restoreScroll, collectCaret, restoreCaret,
} from './dom.js';
import { t } from './i18n.js';
import { MIN_PASSWORD_LENGTH, MAX_BACKUP_BYTES } from './crypto.js';
import { EARLIEST_DATE } from './fields.js';
import { readChosenFile, maxUtf8Bytes } from './io.js';
import { MAX_CSV_CHARS } from './medicines.js';
import { MAX_NASLAG_BYTES } from './icpc.js';
import { LISTS_VERSION, LISTS_SOURCES } from './wetlijsten.js';
import {
  AppController, ERASE_WORD, MEASURE_ITERATIONS, MEASURE_CHECK_SIZES, MEASURE_BACKUP_MIB, MEASURE_PATIENTS, backupDue,
  updateCheckDue,
} from './controller.js';
import { SETTINGS, PRESETS, isPreset } from './settings.js';
import { PATIENT_SUBS, loadedScreen } from './screens.js';
import { text as naslagText } from './naslag.js';
import { PRESCRIBER_FIELDS, PRESCRIBER_INPUT, formValues } from './prescriber.js';
import { SignatureError, fromSource, fromFile, drawSignature } from './signature.js';
import {
  PATIENT_FIELDS, NAME_USAGES, SEXES, RELATIONS, MULTIPLE_BIRTH, formValues as patientStart,
  displayName, formatDate, matchesQuery, readPatientForm, PATIENT_KIND,
} from './patient.js';
import {
  RETENTION_YEARS, MED_KIND, OTHER_KIND, EPISODE_KIND, HYPERSENSITIVITY_KINDS, SEVERITIES, DOSSIER_FIELDS, itemsOf, isOpen, overviewOf, overviewNameData, OVERVIEW_ITEM_FIELDS, OVERVIEW_PERSONAL,
} from './dossier.js';

// Nooit in een frame draaien (de header frame-ancestors werkt pas zodra de
// service worker de pagina serveert).
if (window.top !== window.self) {
  document.documentElement.replaceChildren();
  throw new Error('Dahis draait niet in een frame.');
}

// Tekstsleutel die elders wordt gebruikt (voor de test op ontbrekende teksten).
const k = (key) => key;

const app = new AppController();

// Scherm (tab, sub) staat in de werkstand van de controller (app.state.work).
const ui = {
  unlockMode: 'password',   // password | recovery
  lockedMode: 'unlock',     // unlock | file (back-up controleren op het vergrendelscherm)
  file: null,               // gekozen back-upbestand (File); overleeft opnieuw tekenen
  clearInputs: false,
  other: {},                // instellingen waarbij "Anders" open staat (#29); per tabblad
  patientQuery: '',         // zoektekst patiënten: alleen in het geheugen, nooit in de werkstand (E2)
  closedOpen: {},           // afgesloten gegevens uitgeklapt: {hyp, ep} (E3)
  closing: false,           // paneel "afsluiten" open bij het geopende gegeven
  icpcQuery: '',            // zoektekst ICPC in het formulier van een episode
  icpcChoice: null,         // gekozen ICPC-code in het formulier
  icpcPicked: false,        // code in dit formulier opnieuw gekozen in de lijst (review PR #65, R2)
  beforeSearch: null,       // {tab, sub, versions} vóór het loepje (#72; review PR #78, R3)
  overviewMode: 'full',     // dossieroverzicht: full | summary (E4)
  printAsk: false,          // melding "niet versleuteld" vóór het afdrukken staat open (E4)
  medicineQuery: '',        // zoektekst naslag geneesmiddelen (F1); geen patiëntgegeven
  medicineOpen: null,       // uitgeklapt product in de zoekresultaten (sleutel)
};

const sw = {
  status: 'installing',     // installing | ready | unsupported | error
  info: null,               // {version, codeHash} van de actieve versie
  waiting: null,            // {version, codeHash} van een versie die op akkoord wacht
  pendingActive: false,     // die versie is al actief maar serveert nog de oude (Chrome activeerde zelf)
  updateStatus: '',
  installPrompt: null,
  standalone: window.matchMedia('(display-mode: standalone)').matches,
};

let registration = null;
let updateRequested = false;
const root = document.getElementById('app');

// --- Service worker -------------------------------------------------------

// De CSP staat alleen de trusted-types-policy 'dahis-sw' toe, en die laat
// uitsluitend 'sw.js' door.
function serviceWorkerUrl() {
  if (!window.trustedTypes) return 'sw.js';
  const policy = window.trustedTypes.createPolicy('dahis-sw', {
    createScriptURL(url) {
      if (url !== 'sw.js') throw new TypeError('Onverwacht script: ' + url);
      return url;
    },
  });
  return policy.createScriptURL('sw.js');
}

function ask(worker, type, timeout = 3000) {
  return new Promise((resolve, reject) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => reject(new Error('Geen antwoord van de service worker')), timeout);
    channel.port1.onmessage = (event) => {
      clearTimeout(timer);
      resolve(event.data);
    };
    worker.postMessage({ type }, [channel.port2]);
  });
}

function askInfo(worker) {
  return ask(worker, 'info');
}

// De actieve worker meldt welke versie hij serveert, en of een nieuwere
// versie (die Chrome zelf heeft geactiveerd) nog op akkoord wacht.
async function refreshInfo() {
  const controller = navigator.serviceWorker.controller;
  if (!controller) return;
  try {
    const info = await askInfo(controller);
    sw.info = { version: info.version, codeHash: info.codeHash };
    sw.status = 'ready';
    if (info.pending && !(registration && registration.waiting)) {
      sw.waiting = info.pending;
      sw.pendingActive = true;
    } else if (!info.pending) {
      sw.pendingActive = false;
    }
  } catch (err) {
    sw.status = 'error';
  }
  render();
}

async function showWaiting(worker) {
  try {
    // Een wachtende worker meldt de goedgekeurde versie als geserveerd en
    // zichzelf als 'pending'.
    const info = await askInfo(worker);
    sw.waiting = info.pending || { version: info.version, codeHash: info.codeHash };
    sw.updateStatus = '';
  } catch (err) {
    sw.waiting = { version: '?', codeHash: '' };
  }
  render();
}

function watchInstalling(worker) {
  worker.addEventListener('statechange', () => {
    if (worker.state === 'installed' && navigator.serviceWorker.controller) {
      showWaiting(worker);
    } else if (worker.state === 'redundant' && !registration.waiting) {
      if (navigator.serviceWorker.controller) {
        sw.updateStatus = t('update.failed');
      } else {
        sw.status = 'error';   // eerste installatie mislukt
      }
      render();
    }
  });
}

async function initServiceWorker() {
  if (!('serviceWorker' in navigator) || !window.isSecureContext) {
    sw.status = 'unsupported';
    render();
    return;
  }
  try {
    registration = await navigator.serviceWorker.register(serviceWorkerUrl(), {
      scope: './',
      updateViaCache: 'none',
    });
  } catch (err) {
    sw.status = 'error';
    render();
    return;
  }
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (updateRequested) window.location.reload();
    else refreshInfo();
  });
  registration.addEventListener('updatefound', () => {
    if (registration.installing) watchInstalling(registration.installing);
  });
  if (registration.installing) watchInstalling(registration.installing);
  if (registration.waiting && navigator.serviceWorker.controller) showWaiting(registration.waiting);
  await refreshInfo();
  quietUpdateCheck();
}

async function activateUpdate() {
  if (!registration) return;
  if (registration.waiting) {
    updateRequested = true;
    registration.waiting.postMessage({ type: 'activate' });
    return;
  }
  const controller = navigator.serviceWorker.controller;
  if (!sw.pendingActive || !controller) return;
  try {
    const reply = await ask(controller, 'activate', 10000);
    if (reply && reply.ok) {
      window.location.reload();
      return;
    }
  } catch (err) {
    // valt door naar de melding
  }
  sw.updateStatus = t('update.failed');
  render();
}

// Stil zoeken naar een nieuwe versie op het vergrendelscherm (#67): een
// geïnstalleerde app blijft vaak in het geheugen en laadt de pagina dan niet
// opnieuw. Hooguit eens per 15 minuten; een fout is geen melding waard.
let lastQuietCheck = null;   // laatste gelukte controle (ms)
let lastQuietFail = null;    // laatste mislukte poging (ms)
let quietBusy = false;

function quietUpdateCheck() {
  if (!registration || app.state.view !== 'locked' || quietBusy) return;
  if (!updateCheckDue(lastQuietCheck, Date.now(), lastQuietFail)) return;
  quietBusy = true;
  registration.update()
    .then(() => { lastQuietCheck = Date.now(); lastQuietFail = null; })
    .catch(() => { lastQuietFail = Date.now(); })
    .finally(() => { quietBusy = false; });
}

async function checkForUpdate() {
  if (!registration) return;
  sw.updateStatus = t('update.checking');
  render();
  try {
    await registration.update();
    if (registration.waiting) sw.updateStatus = '';
    else if (registration.installing) sw.updateStatus = t('update.found');
    else sw.updateStatus = t('update.latest');
  } catch (err) {
    sw.updateStatus = t('update.checkFailed');
  }
  render();
}

// --- Installeren ------------------------------------------------------------

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  sw.installPrompt = event;
  render();
});

window.addEventListener('appinstalled', () => {
  sw.installPrompt = null;
  sw.standalone = true;
  render();
});

async function install() {
  const prompt = sw.installPrompt;
  if (!prompt) return;
  sw.installPrompt = null;
  await prompt.prompt();
  render();
}

// --- Vergrendelen bij verbergen en inactiviteit ---------------------------------------

// De beslissingen staan in de controller (stap D1): wachttijd na wisselen
// van app in 'ready', anders direct; inactiviteit; pagehide altijd.
for (const type of ['pointerdown', 'keydown', 'input', 'touchstart', 'wheel']) {
  window.addEventListener(type, () => app.activity(), { capture: true, passive: true });
}

// Bij verbergen eerst geheime invoer wissen, in elke toestand (review PR
// #23 P1-1); daarna beslist de controller over vergrendelen.
//
// Afdekken (0.4.2): Android maakt het voorbeeld in Recente apps zodra de app
// naar de achtergrond gaat, vóór vergrendelen of herladen (proef D1, stap
// 10). Daarom eerst de inhoud verbergen; bij terugkomen binnen de wachttijd
// weer tonen. Een web-app kan het voorbeeld niet blokkeren; of Android de
// afgedekte pagina vastlegt, blijkt uit de proef.
function cover(on) {
  document.body.classList.toggle('covered', on);
}

// Overgangen van de app (plan invoerregels, G1), één functie per overgang;
// de beslissing over vergrendelen staat in de controller.
// - uit beeld (wisselen van app, sluiten of in de cache): afdekken en geheime
//   invoer wissen, in elke toestand;
// - weer in beeld: afdekken weg.
function appOutOfView() {
  cover(true);
  clearSecretInputs(root.querySelectorAll('input'));
}

function appInView() {
  cover(false);
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    appOutOfView();
    app.hidden();
  } else {
    app.visible();
    appInView();
    quietUpdateCheck();
  }
});
window.addEventListener('pagehide', () => { appOutOfView(); app.pageClosed(); });
window.addEventListener('pageshow', appInView);

setInterval(() => app.idleTick(), 10 * 1000);

// --- Hulpmiddelen voor schermen ---------------------------------------------------------

const SUCCESS = new Set([
  k('recovery.done'), k('password.changed'), k('settings.saved'), k('check.ok'), k('backup.ready'), k('backup.confirmedDone'), k('fileCheck.ok'),
  k('prescriber.saved'), k('patient.saved'), k('patient.updated'),
]);

const HALT_TEXT = {
  checkpoint: k('halt.code.checkpoint'),
  chain: k('halt.code.chain'),
  head: k('halt.code.head'),
  state: k('halt.code.state'),
  record: k('halt.code.record'),
  keys: k('halt.code.keys'),
  conflict: k('halt.code.conflict'),
};

const HALT_CHECK = {
  quick: k('halt.check.quick'),
  full: k('halt.check.full'),
};

// Acties uit formaat §8.2 in gewone taal.
const AUDIT_TEXT = {
  create: k('audit.action.create'),
  view: k('audit.action.view'),
  update: k('audit.action.update'),
  delete: k('audit.action.delete'),
  destroy: k('audit.action.destroy'),
  unlock: k('audit.action.unlock'),
  unlock_failed: k('audit.action.unlock_failed'),
  lock: k('audit.action.lock'),
  password_change: k('audit.action.password_change'),
  recovery_used: k('audit.action.recovery_used'),
  key_rotation: k('audit.action.key_rotation'),
  write_key: k('audit.action.write_key'),
  export: k('audit.action.export'),
  import: k('audit.action.import'),
  verify_backup: k('audit.action.verify_backup'),
  integrity_check: k('audit.action.integrity_check'),
  print: k('audit.action.print'),
  app_update: k('audit.action.app_update'),
};

// Bijzondere combinaties van actie en detail.
const AUDIT_DETAIL_TEXT = {
  'create:install': k('audit.detail.install'),
  'unlock:password': k('audit.detail.unlockPassword'),
  'unlock:recovery': k('audit.detail.unlockRecovery'),
  'password_change:user': k('audit.detail.passwordUser'),
  'password_change:recovery': k('audit.detail.passwordRecovery'),
  'password_change:kdf_upgrade': k('audit.detail.passwordKdf'),
  'verify_backup:equal': k('audit.detail.verifyEqual'),
  'verify_backup:confirmed': k('audit.detail.verifyConfirmed'),
};

const AUDIT_RESULT = {
  error: k('audit.result.error'),
  denied: k('audit.result.denied'),
};

// Lint (#72): Dossier, SOEP en Medicatie (F1; eerder Recept) gaan over de
// geopende patiënt; zonder patiënt zijn ze vervaagd en werken ze niet. Meer
// werkt altijd. Het tabblad heet intern nog `recept` (werkstand, W5).
const NAV = [
  { tab: 'dossier', icon: 'i-person', label: k('nav.dossier'), patient: true },
  { tab: 'soep', icon: 'i-soep', label: k('nav.soep'), patient: true },
  { tab: 'recept', icon: 'i-capsule', label: k('nav.medication'), patient: true },
  { tab: 'more', icon: 'i-more', label: k('nav.more'), patient: false },
];

// Aantallen met punt als duizendtal-scheiding (nl-NL); één formatter.
const COUNT_FORMAT = new Intl.NumberFormat('nl-NL');

function count(value) {
  return COUNT_FORMAT.format(value);
}

function number(value, digits = 1) {
  return new Intl.NumberFormat('nl-NL', { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(value);
}

function seconds(ms, digits = 1) {
  return number(ms / 1000, digits);
}

function dateTime(ms) {
  if (ms === null || ms === undefined) return t('check.never');
  return new Intl.DateTimeFormat('nl-NL', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(ms));
}

function checkValue() {
  const when = dateTime(app.state.lastFullCheckAt);
  const ms = app.state.lastCheckMs;
  return ms === null || ms === undefined ? when : t('check.withDuration', { when, s: seconds(ms, 2) });
}

function checkingNote() {
  if (!app.state.checking) return null;
  return el('p', { class: 'note', role: 'status' }, t('check.running'));
}

function megabytes(bytes) {
  return number(bytes / (1024 * 1024), 1);
}

// Grenzen die in meldingen staan, uit dezelfde constanten als de controle
// (plan invoerregels, E): een tekst kan zo niet achterlopen op de regel.
const TEXT_LIMITS = Object.freeze({
  mib: MAX_BACKUP_BYTES / (1024 * 1024),
  year: EARLIEST_DATE.slice(0, 4),
});

function limitText(key, params) {
  return t(key, Object.assign({}, TEXT_LIMITS, params));
}

function messageBox() {
  const m = app.state.message;
  if (!m) return null;
  const ok = SUCCESS.has(m.key);
  return el('p', { class: ok ? 'note ok' : 'note warn', role: ok ? 'status' : 'alert' }, limitText(m.key, m.params));
}

function button(label, onclick, cls = '', extra = {}) {
  return el('button', Object.assign({ type: 'button', class: 'btn ' + cls, onclick, disabled: app.state.busy }, extra), label);
}

function submit(label, cls = 'primary') {
  return el('button', { type: 'submit', class: 'btn ' + cls, disabled: app.state.busy }, app.state.busy ? t('common.busy') : label);
}

function field(id, label, input, hint) {
  return [
    el('label', { for: id }, label),
    input,
    hint ? el('p', { class: 'hint', id: id + '-hint' }, hint) : null,
  ];
}

// --- Formuliervelden (plan invoerregels, D1–D4) ---------------------------------------

// Hint of foutmelding onder een veld: {described, node}. `error` is de al
// vertaalde fouttekst (rood), anders `hint`; zonder beide geen regel.
function hintFor(id, error, hint) {
  const described = error || hint ? id + '-hint' : null;
  return {
    described,
    node: described ? el('p', { class: error ? 'hint error' : 'hint', id: id + '-hint' }, error || hint) : null,
  };
}

// Tekstveld van een formulier met label, hint of foutmelding en aria;
// het telt mee in de werkstand (data-work). `props` vult aan of overschrijft.
function formInput(id, label, { value, error = null, hint = null, props = {} } = {}) {
  const h = hintFor(id, error, hint);
  return [
    el('label', { for: id }, label),
    el('input', Object.assign({
      id, name: id, type: 'text', 'data-work': '', spellcheck: 'false', value,
      'aria-invalid': error ? 'true' : null, 'aria-describedby': h.described,
    }, props)),
    h.node,
  ];
}

// Fouttekst bij een sleutel uit een vaste lijst, anders de algemene tekst.
function knownError(list, fallback) {
  return (key) => limitText(list.includes(key) ? key : fallback);
}

// Waarde van een veld (`prefix` + naam) uit de werkstand, anders de
// beginwaarde; een vlag als 'true' of 'false'.
function workValue(prefix, name, start, flags = []) {
  const form = app.state.work.form;
  const id = prefix + name;
  if (form && Object.prototype.hasOwnProperty.call(form.fields, id)) return form.fields[id];
  if (flags.includes(name)) return start[name] ? 'true' : 'false';
  const v = start[name];
  return v === undefined || v === null ? '' : String(v);
}

// Na een mislukte opslag het eerste foute veld in beeld.
function focusFirstError() {
  const bad = root.querySelector('[aria-invalid="true"]');
  if (bad) bad.focus();
}

function passwordInput(id, autocomplete) {
  return el('input', {
    id, name: id, type: 'password', autocomplete, required: true, 'data-secret': '',
    autocapitalize: 'off', spellcheck: 'false', 'aria-describedby': id + '-hint',
  });
}

// Nieuw wachtwoord met herhaling; de minimale lengte komt uit crypto.js,
// zodat de hint en de controle nooit uiteenlopen.
function newPasswordFields(repeatHint = null) {
  return [
    field('pw1', t('password.new'), passwordInput('pw1', 'new-password'), t('password.minimum', { min: MIN_PASSWORD_LENGTH })),
    field('pw2', t('password.repeat'), passwordInput('pw2', 'new-password'), repeatHint),
  ];
}

// Tekstveld; standaard geheim (herstelsleutel, groepen): gewist bij
// verbergen en nooit in de werkstand (review PR #23 P1-1).
function textInput(id, extra = {}, secret = true) {
  return el('input', Object.assign({
    id, name: id, type: 'text', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false',
    'data-secret': secret ? '' : null,
  }, extra));
}

// Verborgen bestandsveld. De kiezer opent buiten de app; zodra hij dicht is
// (gekozen of geannuleerd) vervalt de uitzondering op vergrendelen die
// armPicker gaf (#43, review PR #47). `onFile` krijgt het bestand of null en
// het veld zelf. Het openen (armPicker) regelt de aanroeper: soms op het
// veld, soms op het label.
function filePicker(id, attrs, onFile) {
  return el('input', Object.assign({ id, type: 'file' }, attrs, {
    oncancel: () => app.disarmPicker(),
    onchange: (event) => {
      app.disarmPicker();
      onFile((event.target.files && event.target.files[0]) || null, event.target);
    },
  }));
}

// Bestandskiezer. De gekozen File staat in ui.file, want opnieuw tekenen
// maakt een nieuw invoerveld. Geen accept-filter: Android kent het type
// .dahis niet en zou het bestand dan grijs tonen.
// Het knopje van Chrome zelf is verborgen (wel bereikbaar met het
// toetsenbord): na opnieuw tekenen zei het weer "Geen bestand gekozen"
// terwijl er wel een bestand was gekozen (proef op de OnePlus, 0.3.0).
function fileInput() {
  const f = ui.file;
  return [
    el('p', { class: 'field-label' }, t('file.choose')),
    filePicker('file', {
      name: 'file', class: 'file-hidden', disabled: app.state.busy,
      onclick: () => app.armPicker(),   // vanuit Meer → Gegevens: niet meteen vergrendelen (#43)
    }, (file) => {
      ui.file = file;
      app.clearFileCheck();   // geen uitslag van een ander bestand tonen (review PR #14, 1)
      render();
    }),
    el('label', { for: 'file', class: app.state.busy ? 'btn file-btn disabled' : 'btn file-btn' },
      f ? t('file.other') : t('file.pick')),
    el('p', { class: f ? 'card file-chosen' : 'card file-chosen none', role: 'status' },
      f ? t('file.chosen', { name: f.name, size: fileSize(f.size) }) : t('file.notChosen')),
  ];
}

function fileSize(bytes) {
  return bytes < 1024 * 1024 ? t('file.kb', { kb: number(bytes / 1024, 0) }) : t('file.mb', { mb: megabytes(bytes) });
}

function chooseFileFirst() {
  if (ui.file) return true;
  app.say('file.none');
  return false;
}

// Wachtwoord of herstelsleutel, met wisselknop (ui.unlockMode).
function secretField(id) {
  const recovery = ui.unlockMode === 'recovery';
  return [
    field(id, recovery ? t('unlock.recoveryLabel') : t('unlock.passwordLabel'),
      recovery ? textInput(id, { 'aria-describedby': id + '-hint' }) : passwordInput(id, 'off'),
      recovery ? t('unlock.recoveryHint') : null),
    secretModeToggle(),
  ];
}

// Wissel tussen wachtwoord en herstelsleutel (ui.unlockMode); een oude
// melding hoort bij de andere invoer en verdwijnt.
function secretModeToggle() {
  const recovery = ui.unlockMode === 'recovery';
  return button(recovery ? t('unlock.usePassword') : t('unlock.useRecovery'), () => {
    ui.unlockMode = recovery ? 'password' : 'recovery';
    app.say(null);
    render();
  }, 'link');
}

function secretValue(id) {
  return ui.unlockMode === 'recovery' ? { recoveryKey: value(id) } : { password: value(id) };
}

function value(id) {
  const node = document.getElementById(id);
  return node ? node.value : '';
}

// Formulier: Enter verstuurt, de pagina navigeert nooit.
function form(onsubmit, ...children) {
  return el('form', {
    novalidate: true,
    onsubmit: (event) => {
      event.preventDefault();
      ui.clearInputs = true;
      onsubmit();
    },
  }, ...children);
}

// Formulier om een gegeven te bewaren (patiënt, dossiergegeven): Enter of
// Opslaan bewaart (niet tijdens een handeling), Annuleren gaat terug. De
// invoer blijft staan: bij een fout moet de gebruiker hem kunnen verbeteren.
function editForm(save, groups, cancel) {
  return el('form', {
    novalidate: true,
    onsubmit: (event) => { event.preventDefault(); if (!app.state.busy) save(); },
  }, groups,
  el('button', { type: 'submit', class: 'btn primary', disabled: app.state.busy }, app.state.busy ? t('common.busy') : t('common.save')),
  button(t('common.cancel'), cancel, 'secondary'));
}

// Terug-icoon in de kop (#72): rond, zonder tekst; `aria` zegt waarheen.
function backLink(label, onclick, aria = null) {
  return { aria: aria || (label === t('common.back') ? label : t('nav.backTo', { where: label })), onclick };
}

// Kop met vaste hoogte (#72): links de titel, rechts naast elkaar het
// terug-icoon en het loepje. In de werkstand staan beide er altijd; niet van
// toepassing = vervaagd en uitgeschakeld, net als het lint. Daaronder de
// patiëntregel of een lege regel. Buiten de werkstand alleen terug, als dat er is.
function header({ title, sub, subClass, back, chip, tools = false }) {
  const busy = app.state.busy;
  const backBtn = back
    ? el('button', { type: 'button', class: 'round', 'aria-label': back.aria, disabled: busy, onclick: back.onclick }, symbol('i-arrow'))
    : tools ? el('button', { type: 'button', class: 'round', 'aria-label': t('common.back'), disabled: true }, symbol('i-arrow')) : null;
  const searching = app.state.work.sub === 'search';
  const searchBtn = tools
    ? el('button', {
      type: 'button', class: 'round', 'aria-label': t('search.open'), disabled: busy || searching, onclick: goSearch,
    }, symbol('i-search'))
    : null;
  return el('header', { class: 'top' },
    picture('fern', 'fern'),
    el('div', { class: 'row' },
      el('h1', {}, title),
      chip ? el('span', { class: 'chip' }, chip) : null,
      backBtn, searchBtn),
    el('p', { class: subClass ? 'sub ' + subClass : 'sub' }, sub || '\u00A0'));
}

// --- Schermwissels (plan invoerregels, G3) -------------------------------------------

// De gebruiker gaat naar een ander scherm (terug, menu, lint): de melding van
// het vorige scherm vervalt, in dezelfde set() als het nieuwe scherm. Na een
// handeling (opslaan) blijft de melding staan: dan app.showScreen.
function go(tab, sub = null) {
  app.navigate(tab, sub);
}

function goSub(sub) {
  app.navigate(app.state.work.tab, sub);
}

// Het loepje: zoekscherm openen; terug brengt je naar het scherm van nu.
function goSearch() {
  leaveBackup(() => {
    ui.beforeSearch = app.currentScreen();
    ui.patientQuery = '';
    app.closeBackup();
    goSub('search');            // laat Dossier log, Logboek en versies los (#79)
  });
}

// Terug op Meer (#76, W5): naar het zoekscherm, zonder terug naar Meer.
function toSearchStart() {
  ui.beforeSearch = null;
  ui.patientQuery = '';
  go('dossier', 'search');
}

function updateBanner() {
  if (!sw.waiting) return null;
  const { version } = sw.waiting;
  return el('div', { class: 'banner', role: 'status' },
    el('span', {}, t('update.ready', { version })),
    el('button', { type: 'button', onclick: activateUpdate }, t('update.activate')));
}

function nav() {
  const patient = Boolean(openPatient());
  return el('nav', { class: 'navbar', 'aria-label': t('nav.label') },
    NAV.map((item) => {
      const off = item.patient && !patient;
      return el('button', {
        type: 'button',
        'aria-current': app.state.work.tab === item.tab && !off ? 'page' : null,
        disabled: off,
        'aria-describedby': off ? 'nav-hint' : null,
        onclick: () => leaveBackup(() => {
          app.closeBackup(); go(item.tab); onTab(); render();
        }),
      }, symbol(item.icon), t(item.label));
    }),
    patient ? null : el('span', { id: 'nav-hint', class: 'sr-only' }, t('nav.needPatient')));
}

function onTab() {
  ui.other = {};
  if (app.state.work.tab === 'more') app.refreshStorage();
}

// Knop over de hele regel van een lijst. Een regel die opent of dichtklapt
// (`expanded` true of false) blijft ook tijdens een handeling bruikbaar;
// een regel die naar een ander scherm of gegeven gaat niet.
function rowButton(onclick, content, expanded = null) {
  return el('button', {
    type: 'button', class: 'row-btn',
    'aria-expanded': expanded === null ? null : String(expanded),
    disabled: expanded === null ? app.state.busy : null,
    onclick,
  }, content);
}

function listItem(iconId, label, { value: val, onclick, danger, chevron = true, control } = {}) {
  const content = [
    iconId ? symbol(iconId, 'lead') : null,
    el('span', { class: danger ? 'label danger-text' : 'label' }, label),
    val ? el('span', { class: 'value' }, val) : null,
    control || null,
    onclick && chevron ? symbol('i-chev', 'chev') : null,
  ];
  if (onclick) {
    return el('li', {}, rowButton(onclick, content));
  }
  return el('li', {}, content);
}

// Een "pagina": kopregel, inhoud met randen, en zo nodig het lint.
function page({ head, body, navbar = false, green = false }) {
  return el('div', { class: green ? 'shell green' : 'shell' },
    head || null,
    el('main', { class: 'content' },
      picture('borderTop', 'rand rand-boven'),
      el('div', { class: 'inner' }, updateBanner(), checkingNote(), messageBox(), body),
      picture('borderBottom', 'rand rand-onder')),
    navbar ? nav() : null,
    printBlocked());
}

// Afdrukken via het menu van de browser geeft alleen deze regel: het dossier
// komt alleen op papier via Dossieroverzicht, na de melding en de regel
// `print` (review PR #74, R1).
function printBlocked() {
  return el('p', { class: 'print-blocked' }, t('overview.printBlocked'));
}

function heroPage(title, ...children) {
  return el('div', { class: 'shell green' },
    picture('fern', 'fern fern-hero'),
    el('main', { class: 'content' },
      el('div', { class: 'inner' },
        el('div', { class: 'hero' }, symbol('logo-w', 'mark'), el('h1', {}, title)),
        updateBanner(), children, checkingNote(), messageBox())),
    printBlocked());
}

// --- Schermen: opstarten -------------------------------------------------------------------

function startingScreen() {
  return heroPage(t('app.name'), el('p', { class: 'center' }, t('start.opening')));
}

function alreadyOpenScreen() {
  return heroPage(t('open.title'),
    el('p', { class: 'center' }, t('open.text')),
    button(t('open.retry'), () => window.location.reload(), 'primary'));
}

function errorScreen() {
  return page({
    head: header({ title: t('error.title') }),
    body: [
      el('p', {}, t('error.text')),
      button(t('open.retry'), () => window.location.reload(), 'primary'),
    ],
  });
}

function lockingScreen() {
  return heroPage(t('app.name'), el('p', { class: 'center' }, t('lock.busy')));
}

// --- Schermen: onboarding --------------------------------------------------------------------

// Stappen van de onboarding in volgorde (#40): nummer en totaal komen uit
// deze lijst, zodat een extra of verplaatste stap vanzelf klopt.
export const ONBOARDING_STEPS = Object.freeze(['intro', 'password', 'key', 'check', 'done', 'prescriber']);

function step(name) {
  return t('onboarding.step', { n: ONBOARDING_STEPS.indexOf(name) + 1, total: ONBOARDING_STEPS.length });
}

// Loopt de onboarding nog (na Klaar en het eerste ontgrendelen volgt de
// vaste stap Jouw gegevens)? Een vlag in sessionStorage overleeft het
// herladen bij vergrendelen in hetzelfde tabblad; hij bevat niets geheims.
const ONBOARDING_FLAG = 'dahis.onboarding';

function onboardingFlag(value) {
  try {
    if (value === true) sessionStorage.setItem(ONBOARDING_FLAG, '1');
    else if (value === false) sessionStorage.removeItem(ONBOARDING_FLAG);
    return sessionStorage.getItem(ONBOARDING_FLAG) === '1';
  } catch (err) {
    return false;
  }
}

// Bronnen van de wetlijsten (wetlijsten.js): welke wettekst en welke toestand.
function lawListsCard() {
  return el('section', { class: 'card' },
    el('h3', {}, t('about.lawLists', { version: LISTS_VERSION })),
    el('ul', {}, LISTS_SOURCES.map((s) => el('li', {}, s))),
    el('p', { class: 'muted' }, t('about.lawListsNote')));
}

function installCard() {
  if (sw.standalone) return null;
  return el('section', { class: 'card' },
    el('h3', {}, t('install.title')),
    sw.installPrompt
      ? button(t('install.button'), install, 'primary')
      : el('p', { class: 'muted' }, t('install.hint')));
}

function onboardingIntro() {
  return page({
    head: header({ title: t('onboarding.intro.title'), sub: step('intro') }),
    body: [
      el('p', {}, t('onboarding.intro.text')),
      el('section', { class: 'card' },
        el('h3', {}, t('onboarding.intro.choose')),
        el('ol', { class: 'steps' },
          el('li', {}, t('onboarding.intro.password')),
          el('li', {}, t('onboarding.intro.recovery'))),
        el('p', { class: 'muted' }, t('onboarding.intro.warning'))),
      el('p', { class: 'muted' }, t('onboarding.intro.testOnly')),
      button(t('onboarding.intro.start'), () => app.goToStep('password'), 'primary'),
      button(t('onboarding.intro.restore'), () => {
        ui.file = null;
        ui.unlockMode = 'password';
        app.goToStep('restore');
      }),
      installCard(),
    ],
  });
}

function onboardingRestore() {
  const recovery = ui.unlockMode === 'recovery';
  return page({
    head: header({
      title: t('restore.title'),
      back: backLink(t('common.back'), () => { ui.file = null; app.say(null); app.goToStep('intro'); }),
    }),
    body: form(() => {
      if (!chooseFileFirst()) return;
      app.restoreBackup(ui.file, secretValue('secret'), value('pw1'), value('pw2'));
    },
    el('p', {}, t('restore.text')),
    fileInput(),
    secretField('secret'),
    recovery ? [
      el('p', { class: 'muted' }, t('restore.newPassword')),
      newPasswordFields(),
    ] : null,
    el('p', { class: 'muted' }, t('restore.empty')),
    submit(t('restore.submit'))),
  });
}

function onboardingRestored() {
  return page({
    head: header({ title: t('restore.doneTitle') }),
    body: [
      el('p', {}, t('restore.doneText')),
      el('p', { class: 'note warn' }, t('restore.doneBackup')),
      button(t('onboarding.done.button'), () => app.lock(), 'primary'),
    ],
  });
}

function onboardingPassword() {
  return page({
    head: header({
      title: t('onboarding.password.title'), sub: step('password'),
      back: backLink(t('common.back'), () => app.goToStep('intro')),
    }),
    body: form(() => app.choosePassword(value('pw1'), value('pw2')),
      el('p', { class: 'muted' }, t('onboarding.password.advice')),
      newPasswordFields(),
      el('p', { class: 'muted' }, t('onboarding.password.slow')),
      submit(t('common.next'))),
  });
}

function onboardingKey() {
  const groups = app.state.recoveryKey || [];
  return page({
    head: header({ title: t('onboarding.key.title'), sub: step('key') }),
    body: [
      el('p', {}, t('onboarding.key.text')),
      el('div', { class: 'key', 'aria-label': t('onboarding.key.label') },
        groups.map((g, i) => el('span', { title: t('onboarding.check.group', { n: i + 1 }) }, g))),
      el('p', { class: 'hint' }, t('onboarding.key.format')),
      el('p', { class: 'note warn' }, t('onboarding.key.noPhoto')),
      button(t('onboarding.key.done'), () => app.goToStep('check'), 'primary'),
    ],
  });
}

function onboardingCheck() {
  const [a, b] = app.state.groups || [0, 1];
  return page({
    head: header({ title: t('onboarding.check.title'), sub: step('check') }),
    body: form(async () => {
      if (await app.confirmRecoveryGroups([value('g1'), value('g2')])) onboardingFlag(true);
    },
      el('p', {}, t('onboarding.check.text')),
      field('g1', t('onboarding.check.group', { n: a + 1 }), textInput('g1', { maxlength: 8, inputmode: 'text' })),
      field('g2', t('onboarding.check.group', { n: b + 1 }), textInput('g2', { maxlength: 8, inputmode: 'text' }),
        t('onboarding.check.hint')),
      submit(t('onboarding.check.submit')),
      button(t('onboarding.check.showAgain'), () => app.goToStep('key'), 'link')),
  });
}

function onboardingDone() {
  const s = app.state.storage;
  const protectedText = s && s.persisted ? t('storage.protected') : t('storage.notProtected');
  return page({
    head: header({ title: t('onboarding.done.title'), sub: step('done') }),
    body: [
      el('section', { class: 'card' },
        el('dl', {},
          el('dt', {}, t('onboarding.done.storage')), el('dd', {}, protectedText),
          el('dt', {}, t('onboarding.done.unlock')),
          el('dd', {}, t('onboarding.done.unlockTime', { s: seconds(app.state.pbkdfMs || 0) })),
          el('dt', {}, t('onboarding.done.lock')),
          el('dd', {}, t('onboarding.done.lockText', {
            min: SETTINGS['lock.idleMinutes'].default, away: SETTINGS['lock.awayMinutes'].default,
          })))),
      el('p', { class: 'note warn' }, t('onboarding.done.noBackup')),
      el('p', {}, t('onboarding.done.next')),
      button(t('onboarding.done.button'), () => app.lock(), 'primary'),
    ],
  });
}

// --- Schermen: voorschrijver (stap D2) ------------------------------------------------------


// Teksten per veld; de foutsleutels komen uit prescriber.js.
const PRESCRIBER_LABEL = {
  name: k('prescriber.field.name'),
  profession: k('prescriber.field.profession'),
  big: k('prescriber.field.big'),
  agb: k('prescriber.field.agb'),
  practice: k('prescriber.field.practice'),
  address: k('prescriber.field.address'),
  postcode: k('prescriber.field.postcode'),
  city: k('prescriber.field.city'),
  phone: k('prescriber.field.phone'),
  email: k('prescriber.field.email'),
};
const PRESCRIBER_ERRORS = [
  k('prescriber.error.required'), k('prescriber.error.text'), k('prescriber.error.big'), k('prescriber.error.agb'),
  k('prescriber.error.postcode'), k('prescriber.error.phone'), k('prescriber.error.email'), k('prescriber.error.unknown'),
];

const errorText = knownError(PRESCRIBER_ERRORS, 'prescriber.error.text');

function prescriberValues() {
  const out = {};
  for (const f of PRESCRIBER_FIELDS) out[f.field] = value('p-' + f.field);
  return out;
}

// --- Handtekening (0.5.2) ---------------------------------------------------------------
//
// ui.sig: tekening in uitvoering (lijnen als fracties van het vak), een
// verwerkte gekozen afbeelding (pending), of het wijzigen van een opgeslagen
// handtekening (editing). Alleen in het geheugen; herladen bij vergrendelen
// wist het.
// Elk concept heeft een eigen nummer: de uitkomst van een verwerking voor een
// verlaten of geannuleerd concept wordt genegeerd (review PR #47, 2).
let sigSerial = 0;

function freshSignature() {
  sigSerial += 1;
  return { id: sigSerial, strokes: [], pending: null, editing: false, working: false, error: null };
}

ui.sig = freshSignature();

function resetSignature() {
  ui.sig = freshSignature();
}

// Is het formulier met de handtekening zichtbaar? Zo niet, dan vervalt een
// concept, hoe de gebruiker het formulier ook verliet (review PR #47, 1).
function signatureFormVisible() {
  const s = app.state;
  return s.view === 'prescriber' || (s.view === 'ready' && s.work.sub === 'prescriber');
}

const SIG_ERRORS = {
  empty: k('signature.error.empty'), type: k('signature.error.type'), size: k('signature.error.size'),
  image: k('signature.error.image'), file: k('signature.error.image'),
};
const SIG_FORM_ERRORS = [k('signature.error.required'), k('signature.error.invalid')];

const PAD_W = 680;   // interne resolutie van het tekenvak (ongeveer 2× de breedte)
const PAD_H = 420;

function strokeWidth(w) {
  return Math.max(2, w / 150);
}

function drawStrokes(ctx, strokes, w, h) {
  ctx.clearRect(0, 0, w, h);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = strokeWidth(w);
  for (const line of strokes) {
    ctx.beginPath();
    line.forEach(([x, y], i) => (i ? ctx.lineTo(x * w, y * h) : ctx.moveTo(x * w, y * h)));
    if (line.length === 1) ctx.lineTo(line[0][0] * w + 0.1, line[0][1] * h);
    ctx.stroke();
  }
}

function padPoint(canvas, event) {
  const r = canvas.getBoundingClientRect();
  return [Math.min(1, Math.max(0, (event.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (event.clientY - r.top) / r.height))];
}

function signaturePad() {
  const canvas = el('canvas', { width: PAD_W, height: PAD_H, 'aria-label': t('signature.padLabel'), role: 'img' });
  const ctx = canvas.getContext('2d');
  drawStrokes(ctx, ui.sig.strokes, PAD_W, PAD_H);
  const label = ui.sig.strokes.length ? null : el('span', { class: 'sig-empty', 'aria-hidden': 'true' }, t('signature.drawHere'));
  let line = null;
  canvas.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    canvas.setPointerCapture(event.pointerId);
    line = [padPoint(canvas, event)];
    ui.sig.strokes.push(line);
    ui.sig.error = null;
    drawStrokes(ctx, ui.sig.strokes, PAD_W, PAD_H);
    if (label) label.remove();   // "Teken hier" weg, zonder opnieuw te tekenen
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!line) return;
    line.push(padPoint(canvas, event));
    drawStrokes(ctx, ui.sig.strokes, PAD_W, PAD_H);
  });
  // Een melding over de handtekening verdwijnt na de lijn (niet tijdens het
  // tekenen: opnieuw tekenen zou het vak vervangen).
  const end = () => { if (line) { line = null; app.clearSignatureError(); } };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  return el('div', { class: 'sig-box' },
    el('span', { class: 'sig-line', 'aria-hidden': 'true' }), label, canvas);
}

// Toont een (opgeslagen of gekozen) handtekening; tekent na het plaatsen.
function signaturePreview(data, saved) {
  const canvas = el('canvas', { width: PAD_W, height: PAD_H, role: 'img', 'aria-label': t('signature.previewLabel') });
  drawSignature(canvas, data).catch(() => {});
  return el('div', { class: saved ? 'sig-box saved' : 'sig-box' },
    el('span', { class: 'sig-line', 'aria-hidden': 'true' }), canvas);
}

async function pickSignatureFile(file) {
  if (!file) return;
  const draft = ui.sig;
  draft.working = true;
  draft.error = null;
  app.clearSignatureError();
  render();
  let result = null;
  let error = null;
  try {
    result = await fromFile(file);
  } catch (err) {
    error = err instanceof SignatureError ? err.code : 'image';
  }
  if (ui.sig !== draft || draft.id !== ui.sig.id) return;   // concept intussen verlaten
  draft.working = false;
  if (result) { draft.pending = result; draft.strokes = []; } else draft.error = error;
  render();
}

// De handtekening om op te slaan: een gekozen afbeelding, of de tekening;
// null als er niets nieuws is (dan blijft de opgeslagen).
async function signatureToSave() {
  if (ui.sig.pending) return ui.sig.pending;
  if (!ui.sig.strokes.length) return null;
  const canvas = document.createElement('canvas');
  canvas.width = PAD_W; canvas.height = PAD_H;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, PAD_W, PAD_H);
  drawStrokes(ctx, ui.sig.strokes, PAD_W, PAD_H);
  return fromSource(canvas, PAD_W, PAD_H);
}

function signatureBlock() {
  const saved = app.state.signature;
  const editing = !saved || ui.sig.editing;
  const formError = app.state.prescriberErrors.signature;
  const busy = app.state.busy || ui.sig.working;
  const fileInput = filePicker('sig-file', {
    accept: 'image/*', class: 'file-hidden', tabindex: '-1', 'aria-hidden': 'true',
  }, (file) => pickSignatureFile(file));
  // Wissen begint een nieuw concept: een opslag die nog op de omzetting van
  // de oude tekening wacht, slaat dan niets op (review PR #47, ronde 3).
  const clear = () => {
    const editing = ui.sig.editing;
    resetSignature();
    ui.sig.editing = editing;
    render();
  };
  const parts = [el('h3', { id: 'sig-h' }, t('signature.title'))];
  if (!editing) {
    parts.push(signaturePreview(saved, true),
      el('div', { class: 'sig-actions' },
        button(t('signature.change'), () => { ui.sig.editing = true; render(); }, 'small')),
      el('p', { class: 'hint' }, t('signature.onRecipes')));
  } else {
    parts.push(el('p', { class: 'hint' }, t('signature.text')),
      ui.sig.pending ? signaturePreview(ui.sig.pending, false) : signaturePad(),
      el('div', { class: 'sig-actions' },
        button(t('signature.clear'), clear, 'small', { disabled: busy }),
        button(ui.sig.working ? t('signature.working') : t('signature.pick'), () => {
          app.armPicker();   // bestandskiezer: tijdelijk niet vergrendelen (review PR #47, 3)
          document.getElementById('sig-file').click();
        }, 'small', { disabled: busy })),
      fileInput,
      saved ? button(t('signature.cancel'), () => { resetSignature(); render(); }, 'link') : null,
      ui.sig.error ? el('p', { class: 'hint error', role: 'alert' }, t(SIG_ERRORS[ui.sig.error] || SIG_ERRORS.image)) : null,
      el('p', { class: 'hint' }, t('signature.photoHint')));
  }
  if (formError) {
    parts.push(el('p', { class: 'hint error', role: 'alert' }, t(SIG_FORM_ERRORS.includes(formError) ? formError : SIG_FORM_ERRORS[0])));
  }
  return el('section', { class: formError ? 'card sig-card invalid' : 'card sig-card', 'aria-labelledby': 'sig-h' }, parts);
}

const PRESCRIBER_HINT = Object.freeze({ practice: k('prescriber.hint.practice'), profession: k('prescriber.hint.profession') });

// Formulier zonder ui.clearInputs: bij een fout blijft de invoer staan.
function prescriberForm(submitLabel, after) {
  const start = formValues(app.state.prescriber);
  const errors = app.state.prescriberErrors;
  const fields = PRESCRIBER_FIELDS.map((f) => {
    const id = 'p-' + f.field;
    const extra = PRESCRIBER_INPUT[f.field] || {};   // zonder maxlength (review PR #39, P1)
    const err = errors[f.field];
    // Fout in rood (canvas-voorstel D2).
    return formInput(id, t(PRESCRIBER_LABEL[f.field]), {
      value: start[f.field], error: err ? errorText(err) : null,
      hint: PRESCRIBER_HINT[f.field] ? t(PRESCRIBER_HINT[f.field]) : null,
      props: Object.assign({ required: true }, extra),
    });
  });
  return el('form', {
    novalidate: true,
    onsubmit: async (event) => {
      event.preventDefault();
      if (ui.sig.working || app.state.busy) return;   // afbeelding nog in verwerking (review PR #47, 2)
      const draft = ui.sig;
      let sig = null;
      try {
        sig = await signatureToSave();
      } catch (err) {
        if (ui.sig !== draft) return;
        ui.sig.error = err instanceof SignatureError ? err.code : 'image';
        render();
        return;
      }
      // Intussen geannuleerd of verlaten: niet opslaan (review PR #47, ronde 2).
      if (ui.sig !== draft) return;
      const wasSetup = app.state.view === 'prescriber';
      if (await app.savePrescriber(prescriberValues(), sig)) {
        resetSignature();
        if (wasSetup) onboardingFlag(false);
        if (after) after();
        render();
      }
    },
  }, fields, signatureBlock(), el('button', {
    type: 'submit', class: 'btn primary', disabled: app.state.busy || ui.sig.working,
  }, app.state.busy || ui.sig.working ? t('common.busy') : submitLabel));
}

// Vaste stap na het ontgrendelen zolang de gegevens niet compleet zijn.
function prescriberSetupScreen() {
  return page({
    head: header({
      title: t('prescriber.setupTitle'), tools: true,
      sub: onboardingFlag() ? t('prescriber.setupSubStep', { step: step('prescriber') }) : t('prescriber.setupSub'),
    }),
    body: [
      el('p', {}, t('prescriber.setupText')),
      prescriberForm(t('prescriber.save')),
      el('p', { class: 'muted' }, t('prescriber.encrypted')),
    ],
  });
}

// Wijzigen vanuit Instellingen.
function prescriberEditScreen() {
  const close = () => { app.showSub('general'); app.clearPrescriberErrors(); resetSignature(); render(); };
  return page({
    head: header({
      title: t('prescriber.title'), tools: true,
      back: backLink(t('nav.general'), () => { close(); app.say(null); }),
    }),
    body: [
      prescriberForm(t('prescriber.save'), close),
      el('p', { class: 'muted' }, t('prescriber.encrypted')),
    ],
    navbar: true,
  });
}

// --- Schermen: patiënten (fase 2, E2) ------------------------------------------------------
//
// Formulier volgens patient.js (NHG HIS-Referentiemodel, dossierdeel
// Persoonsgegevens). Velden zijn werkvelden (alleen in het geheugen; bij
// vergrendelen bewaart de werkstand geen formuliervelden, #76); keuzelijsten, relatie en de vlag meerling staan ook in de
// werkstand, zodat ze opnieuw tekenen overleven.

const PATIENT_GROUPS = [
  [k('patient.group.name'), ['family_name', 'family_prefix', 'given_names', 'initials', 'call_name', 'name_usage', 'partner_name', 'partner_prefix', 'pseudonym']],
  [k('patient.group.birth'), ['birth_date', 'sex', MULTIPLE_BIRTH]],
  [k('patient.group.relation'), ['relation']],
  [k('patient.group.id'), ['bsn']],
  [k('patient.group.contact'), ['address', 'postcode', 'city', 'phone', 'email']],
  [k('patient.group.care'), ['gp', 'pharmacy', 'insurer', 'policy_number']],
];

const PATIENT_LABEL = {
  family_name: k('patient.field.family_name'), family_prefix: k('patient.field.family_prefix'),
  partner_name: k('patient.field.partner_name'), partner_prefix: k('patient.field.partner_prefix'),
  name_usage: k('patient.field.name_usage'), pseudonym: k('patient.field.pseudonym'),
  given_names: k('patient.field.given_names'), initials: k('patient.field.initials'), call_name: k('patient.field.call_name'),
  sex: k('patient.field.sex'), birth_date: k('patient.field.birth_date'), relation: k('patient.field.relation'),
  bsn: k('patient.field.bsn'), address: k('patient.field.address'), postcode: k('patient.field.postcode'),
  city: k('patient.field.city'), phone: k('patient.field.phone'), email: k('patient.field.email'),
  gp: k('patient.field.gp'), pharmacy: k('patient.field.pharmacy'), insurer: k('patient.field.insurer'),
  policy_number: k('patient.field.policy_number'), [MULTIPLE_BIRTH]: k('patient.multipleBirth'),
};
const PATIENT_HINT = {
  family_name: k('patient.hint.family_name'), family_prefix: k('patient.hint.family_prefix'),
  initials: k('patient.hint.initials'), name_usage: k('patient.hint.name_usage'), sex: k('patient.hint.sex'),
  bsn: k('patient.hint.bsn'), relation: k('patient.hint.relation'),
};
// Omschrijving uit een NHG-tabel (naslag.js), met een hoofdletter als label.
function codeLabel(kind, code) {
  const s = naslagText(kind, code);
  return s === null ? '' : s.charAt(0).toUpperCase() + s.slice(1);
}
const PATIENT_ERRORS = [
  k('patient.error.required'), k('patient.error.text'), k('patient.error.choice'), k('patient.error.initials'),
  k('patient.error.date'), k('patient.error.bsn'), k('patient.error.postcode'), k('patient.error.phone'),
  k('patient.error.email'), k('patient.error.nameOrInitials'), k('patient.error.unknown'),
];
const PATIENT_WARNINGS = [k('patient.warn.bsn'), k('patient.warn.twin')];
const REQUIRED = new Set(['family_name', 'name_usage', 'birth_date', 'relation']);
const PATIENT_INPUT = {
  family_name: { autocapitalize: 'words' }, partner_name: { autocapitalize: 'words' }, pseudonym: { autocapitalize: 'words' },
  given_names: { autocapitalize: 'words' }, call_name: { autocapitalize: 'words' },
  family_prefix: { autocapitalize: 'none' }, partner_prefix: { autocapitalize: 'none' }, initials: { autocapitalize: 'characters' },
  birth_date: { type: 'date' }, bsn: { inputmode: 'numeric' }, address: { autocapitalize: 'words' },
  postcode: { autocapitalize: 'characters' }, city: { autocapitalize: 'words' },
  phone: { type: 'tel', inputmode: 'tel' }, email: { type: 'email', autocapitalize: 'none' },
};

function openPatient() {
  return app.patientById(app.state.openPatientId);
}

// Huidige waarde van een veld: de werkstand, anders de beginwaarde.
function patientField(name, start) {
  return workValue('pt-', name, start, [MULTIPLE_BIRTH]);
}

// Invoer van het formulier: wat op het scherm staat, anders de werkstand,
// anders het bewaarde dossier (review PR #59, R1).
function patientValues(saved = null) {
  const inputs = {};
  for (const f of PATIENT_FIELDS) {
    const node = document.getElementById('pt-' + f.field);
    if (node) inputs[f.field] = node.value;
  }
  const flag = document.getElementById('pt-' + MULTIPLE_BIRTH);
  if (flag) inputs[MULTIPLE_BIRTH] = flag.checked;
  const form = app.state.work.form;
  return readPatientForm({ inputs, work: form ? form.fields : {}, saved });
}

// Na een wijziging in het formulier vervalt een getoonde waarschuwing: er
// kan alleen bevestigd worden wat er staat (review PR #59, R2).
function patientFormChanged() {
  if (Object.keys(app.state.patientWarnings).length) app.clearPatientMessages();
}

function updatePreview() {
  const node = document.getElementById('pt-preview');
  const current = app.state.work.sub === 'patient-edit' ? openPatient() : null;
  if (node) node.textContent = displayName(patientValues(current ? current.data : null)) || '–';
}

function choose(name, val) {
  app.setWorkField('pt-' + name, val);
  patientFormChanged();
  render();
}

function patientInput(name, start, errors) {
  const id = 'pt-' + name;
  const err = errors[name];
  const hintKey = err ? null : PATIENT_HINT[name];
  const label = t(PATIENT_LABEL[name]) + (REQUIRED.has(name) ? ' ' + t('patient.required') : '');
  const h = hintFor(id, err ? patientErrorText(err) : null, hintKey ? t(hintKey) : null);
  const described = h.described;
  let input;
  if (name === 'name_usage' || name === 'sex') {
    const options = name === 'name_usage'
      ? NAME_USAGES.map((c) => [c, codeLabel('name_usage', c)])
      : [['', t('patient.sex.none')]].concat(SEXES.map((c) => [c, codeLabel('sex', c)]));
    const cur = patientField(name, start) || (name === 'name_usage' ? 'N' : '');
    input = el('select', {
      id, name: id, 'aria-invalid': err ? 'true' : null, 'aria-describedby': described,
      onchange: (event) => choose(name, event.target.value),
    }, options.map(([v, text]) => el('option', { value: v, selected: v === cur }, text)));
  } else if (name === 'relation') {
    const cur = patientField(name, start);
    return el('div', { class: 'field-group' },
      el('p', { class: 'field-label', id: id + '-label' }, label),
      el('div', { class: 'choices', role: 'group', 'aria-labelledby': id + '-label', 'aria-describedby': described },
        RELATIONS.map((r) => el('button', {
          type: 'button', class: cur === r ? 'choice on' : 'choice', 'aria-pressed': cur === r ? 'true' : 'false',
          onclick: () => choose('relation', r),
        }, t(RELATION_LABEL[r])))),
      h.node);
  } else if (name === MULTIPLE_BIRTH) {
    return el('label', { class: 'check' },
      el('input', {
        id, type: 'checkbox', checked: patientField(name, start) === 'true',
        onchange: (event) => { app.setWorkField(id, String(event.target.checked)); patientFormChanged(); },
      }),
      el('span', {}, t('patient.multipleBirthLabel')));
  } else {
    return formInput(id, label, {
      value: patientField(name, start), error: err ? patientErrorText(err) : null, hint: hintKey ? t(hintKey) : null,
      props: Object.assign({
        oninput: () => {
          patientFormChanged();
          if (['family_name', 'family_prefix', 'given_names', 'initials', 'partner_name', 'partner_prefix', 'pseudonym'].includes(name)) updatePreview();
        },
      }, PATIENT_INPUT[name] || {}),
    });
  }
  return [el('label', { for: id }, label), input, h.node];
}

const patientErrorText = knownError(PATIENT_ERRORS, 'patient.error.text');

function visibleField(name, start) {
  const usage = patientField('name_usage', start) || 'N';
  if (name === 'partner_name' || name === 'partner_prefix') return ['E', 'EN', 'NE'].includes(usage);
  if (name === 'pseudonym') return usage === 'P';
  return true;
}

// Controle bij opslaan (BSN, meerling): eigen keuze, niets opgeslagen tot de
// gebruiker kiest.
function patientWarningPanel(save) {
  const w = app.state.patientWarnings;
  const keys = Object.keys(w);
  if (!keys.length) return null;
  const twins = app.state.patientTwins;
  return el('div', { class: 'note warn check-panel', role: 'alert', tabindex: '-1' },
    el('p', { class: 'strong' }, t('patient.checkTitle')),
    el('ul', {}, keys.map((key) => el('li', {},
      PATIENT_WARNINGS.includes(w[key]) ? t(w[key]) : t('patient.warn.bsn'),
      key === 'twin' && twins.length ? el('span', { class: 'twins' }, ' ' + twins.map((x) => x.name + ' (' + x.number + ')').join(', ')) : null))),
    w.twin ? button(t('patient.saveTwin'), () => save({ acceptWarnings: true, multipleBirth: true }), 'primary') : null,
    button(w.twin ? t('patient.saveNoTwin') : t('patient.saveAnyway'), () => save({ acceptWarnings: true }), w.twin ? '' : 'primary'),
    button(t('patient.backToForm'), () => { app.clearPatientMessages(); app.say(null); }, 'link'));
}

function patientForm(mode) {
  const current = mode === 'edit' ? openPatient() : null;
  const start = patientStart(current ? current.data : null);
  if (current && current.data[MULTIPLE_BIRTH]) start[MULTIPLE_BIRTH] = true;
  const errors = app.state.patientErrors;
  const save = async (options = {}) => {
    const values = patientValues(current ? current.data : null);
    const ok = mode === 'edit'
      ? await app.updatePatient(current.id, values, options)
      : await app.createPatient(values, options);
    if (!ok) {
      // Waarschuwing of fout: bovenaan het paneel, of het eerste foute veld, in beeld.
      const panel = root.querySelector('.check-panel');
      if (panel) { const inner = root.querySelector('.inner'); if (inner) inner.scrollTop = 0; panel.focus(); }
      else focusFirstError();
      return;
    }
    if (mode === 'edit') app.showScreen('dossier', 'patient-data');
    else { ui.patientQuery = ''; app.showScreen('more', 'patients'); }
  };
  const groups = PATIENT_GROUPS.map(([title, names]) => el('section', { class: 'card form-group' },
    el('h3', {}, t(title)),
    names.filter((n) => visibleField(n, start)).map((n) => patientInput(n, start, errors)),
    title === 'patient.group.name'
      ? el('p', { class: 'preview' }, t('patient.preview') + ' ', el('strong', { id: 'pt-preview' }, displayName(Object.assign({}, start, {
        family_name: patientField('family_name', start), family_prefix: patientField('family_prefix', start),
        given_names: patientField('given_names', start), initials: patientField('initials', start),
        partner_name: patientField('partner_name', start), partner_prefix: patientField('partner_prefix', start),
        pseudonym: patientField('pseudonym', start), name_usage: patientField('name_usage', start) || 'N',
      })) || '–'))
      : null));
  return [
    patientWarningPanel(save),
    el('p', {}, mode === 'edit' ? t('patient.editText') : t('patient.newText')),
    editForm(save, groups, () => {
      app.clearPatientMessages(); app.say(null);
      if (mode === 'edit') app.showScreen('dossier', 'patient-data'); else app.showScreen('more', 'patients');
    }),
    el('p', { class: 'muted' }, t('patient.encrypted')),
  ];
}

function patientFormScreen(mode) {
  const back = mode === 'edit'
    ? backLink(t('patient.personal'), () => { app.clearPatientMessages(); go('dossier', 'patient-data'); })
    : backLink(t('nav.patients'), () => { app.clearPatientMessages(); go('more', 'patients'); });
  const p = mode === 'edit' ? openPatient() : null;
  return page({
    head: header({
      title: mode === 'edit' ? t('patient.editTitle') : t('patients.new'), back, tools: true,
      sub: p ? patientLine(p.data) : null, subClass: 'patient-line',
    }),
    body: patientForm(mode),
    navbar: true,
  });
}

// --- Dossier van de geopende patiënt (E3) ------------------------------------------------
//
// Alle patiëntschermen tonen in de kop de schermtitel en daaronder één regel:
// geslachtssymbool, naam, geboortedatum en patiëntnummer (canvas E3).

const SEX_SYMBOL = { M: '\u2642\uFE0E', V: '\u2640\uFE0E', N: '\u26A7\uFE0E' };   // N: transgendersymbool (besluit 2026-11-28)
const KIND_LABEL = { [MED_KIND]: k('dossier.kind.med'), [OTHER_KIND]: k('dossier.kind.other') };
function severityLabel(code) {
  return code ? codeLabel('severity', code) : t('dossier.severity.none');
}
const DOSSIER_ERRORS = [
  k('dossier.error.required'), k('dossier.error.text'), k('dossier.error.choice'), k('dossier.error.date'),
  k('dossier.error.icpc'), k('dossier.error.icpcUnknown'), k('dossier.error.endBeforeStart'), k('dossier.error.unknown'),
];

function patientLine(d) {
  const sex = d.sex && SEX_SYMBOL[d.sex] ? d.sex : null;
  return [
    el('span', { class: 'sex', 'aria-hidden': 'true' }, sex ? SEX_SYMBOL[sex] : '?'),
    el('span', { class: 'sr-only' }, t('patient.field.sex') + ' ' + (d.sex ? codeLabel('sex', d.sex) : t('patient.sex.none')).toLowerCase() + ', '),
    el('strong', {}, displayName(d)),
    ' · ' + [formatDate(d.birth_date), d.number].filter(Boolean).join(' · '),
  ];
}

function patientHeader(title, back) {
  const p = openPatient();
  return header({ title, back, tools: true, sub: patientLine(p.data), subClass: 'patient-line' });
}

// Op het eerste scherm van een tab met patiënt betekent terug: de patiënt
// sluiten (#72, analyse 4).
function closePatientBack() {
  return backLink(t('nav.patients'), () => {
    ui.closedOpen = {}; ui.closing = false; ui.medicineQuery = ''; ui.medicineOpen = null; app.say(null); app.closePatient();
  }, t('nav.closePatient'));
}

function toDossier() {
  ui.closing = false;
  app.clearItemErrors();
  app.say(null);
  app.showDossier();
}

const dossierError = knownError(DOSSIER_ERRORS, 'dossier.error.text');

function flagIcon(on, label = true) {
  if (!on) return el('span', { class: 'noflag' });
  return el('span', { class: 'flag' }, symbol('i-flag', 'flag'), label ? el('span', { class: 'sr-only' }, t('dossier.attention')) : null);
}

function sinceText(d) {
  return d.end_date
    ? formatDate(d.start_date) + ' – ' + formatDate(d.end_date)
    : t('dossier.since', { date: formatDate(d.start_date) });
}

function hypDetail(it) {
  const d = it.data;
  return [t(KIND_LABEL[it.kind]), d.reaction, d.severity ? severityLabel(d.severity).toLowerCase() : null, sinceText(d)]
    .filter(Boolean).join(' · ');
}

function itemRow(it) {
  const d = it.data;
  const isEpisode = it.kind === EPISODE_KIND;
  const content = [
    flagIcon(d.attention),
    isEpisode ? el('span', { class: 'code' }, d.icpc_code) : null,
    el('span', { class: 'stack' },
      el('span', { class: isEpisode ? '' : 'title' }, isEpisode ? d.name : d.agent),
      el('span', { class: 'detail' }, isEpisode ? sinceText(d) : hypDetail(it))),
  ];
  return el('li', {}, rowButton(() => { ui.closing = false; app.say(null); app.showItem(it.id); },
    [content, symbol('i-chev', 'chev')]));
}

function closedGroup(key, list) {
  if (!list.length) return null;
  const open = ui.closedOpen[key] === true;
  return [
    el('li', {}, rowButton(() => { ui.closedOpen = Object.assign({}, ui.closedOpen, { [key]: !open }); render(); },
      [symbol('i-down', 'lead'), el('span', { class: 'label muted' }, t('dossier.closedCount', { n: list.length }))], open)),
    open ? list.map(itemRow) : null,
  ];
}

function addButton(label, onclick) {
  return el('button', { type: 'button', class: 'add-btn', disabled: app.state.busy, onclick }, symbol('i-plus'), label);
}

function kvStack(rows) {
  return el('dl', { class: 'kv-list kv-stack' }, rows.filter(([, v]) => v).map(([key, v]) => el('div', { class: 'kv' }, el('dt', {}, t(key)), el('dd', {}, v))));
}

function addressLines(d) {
  const lines = [d.address, [d.postcode, d.city].filter(Boolean).join(' ')].filter(Boolean);
  return lines.length ? lines.flatMap((line, i) => (i ? [el('br'), line] : [line])) : null;
}

function dossierScreen() {
  const p = openPatient();
  const d = p.data;
  const hyp = itemsOf(app.state.dossier, p.id, HYPERSENSITIVITY_KINDS);
  const eps = itemsOf(app.state.dossier, p.id, [EPISODE_KIND]);
  return page({
    head: patientHeader(t('dossier.title'), closePatientBack()),
    body: [
      el('h3', {}, t('patient.personal')),
      el('section', { class: 'card' },
        kvStack([
          ['patient.field.relation', d.relation ? t(RELATION_LABEL[d.relation]) : ''],
          ['patient.field.address', addressLines(d)],
          ['patient.field.phone', d.phone],
          ['patient.field.email', d.email],
        ]),
        el('ul', { class: 'list' }, listItem(null, t('dossier.allPersonal'), { onclick: () => { app.say(null); app.showPatientData(); } }))),
      el('h3', {}, t('dossier.hypersensitivities')),
      el('section', { class: 'card' },
        el('ul', { class: 'list dossier' }, hyp.open.map(itemRow), closedGroup('hyp', hyp.closed)),
        addButton(t('dossier.addHypersensitivity'), () => { app.say(null); app.showItemForm(MED_KIND, 'new'); })),
      el('h3', {}, t('dossier.episodes')),
      el('section', { class: 'card' },
        el('ul', { class: 'list dossier' }, eps.open.map(itemRow), closedGroup('ep', eps.closed)),
        addButton(t('dossier.addEpisode'), () => {
          ui.icpcQuery = ''; ui.icpcChoice = null; ui.icpcPicked = false; app.say(null); app.showItemForm(EPISODE_KIND, 'new');
        })),
      el('h3', {}, t('dossier.actions')),
      el('section', { class: 'card' },
        el('ul', { class: 'list' },
          listItem('i-doc', t('overview.title'), { onclick: () => { ui.overviewMode = 'full'; ui.printAsk = false; app.say(null); app.showOverview(); } }),
          listItem('i-eye', t('dossierLog.title'), { onclick: () => { app.say(null); app.openDossierLog(); } }),
          el('li', { class: 'retention' }, symbol('i-hourglass', 'lead'),
            el('span', { class: 'label stack' }, el('span', {}, t('retention.title')), el('span', { class: 'detail' }, retentionText())))),
        el('p', { class: 'muted' }, t('dossier.destroyText', { number: d.number })),
        button(t('dossier.destroy'), () => { app.say(null); app.showDestroy(); }, 'warn-outline')),
    ],
    navbar: true,
  });
}

// Alle persoonsgegevens (het scherm van vóór E3), met Wijzigen.
function patientDataScreen() {
  const p = openPatient();
  const d = p.data;
  const rows = [];
  const add = (key, val) => { if (val) rows.push(el('div', { class: 'kv' }, el('dt', {}, t(key)), el('dd', {}, val))); };
  add(k('patient.field.number'), d.number);
  add('patient.field.family_name', [d.family_prefix, d.family_name].filter(Boolean).join(' '));
  add('patient.field.partner_name', [d.partner_prefix, d.partner_name].filter(Boolean).join(' '));
  add('patient.field.name_usage', d.name_usage ? codeLabel('name_usage', d.name_usage) : '');
  add('patient.field.pseudonym', d.pseudonym);
  add('patient.field.given_names', d.given_names);
  add('patient.field.initials', d.initials);
  add('patient.field.call_name', d.call_name);
  add('patient.field.birth_date', formatDate(d.birth_date));
  add('patient.field.sex', d.sex ? codeLabel('sex', d.sex) : '');
  add('patient.multipleBirth', d[MULTIPLE_BIRTH] ? t('common.yes') : '');
  add('patient.field.relation', d.relation ? t(RELATION_LABEL[d.relation]) : '');
  add('patient.field.bsn', d.bsn);
  add('patient.field.address', addressLines(d));
  add('patient.field.phone', d.phone);
  add('patient.field.email', d.email);
  add('patient.field.gp', d.gp);
  add('patient.field.pharmacy', d.pharmacy);
  add('patient.field.insurer', [d.insurer, d.policy_number].filter(Boolean).join(' · '));
  return page({
    head: patientHeader(t('patient.personal'), backLink(t('dossier.title'), toDossier)),
    body: [
      el('section', { class: 'card' }, el('dl', { class: 'kv-list' }, rows)),
      button(t('patient.edit'), () => { app.say(null); app.showPatientForm('edit'); }, 'primary'),
      versionsButton(p.id, 'patient'),
    ],
    navbar: true,
  });
}

// --- Eén gegeven bekijken ------------------------------------------------------------------

function itemScreen() {
  const it = app.openItem();
  const d = it.data;
  const isEpisode = it.kind === EPISODE_KIND;
  const open = isOpen(it);
  const attention = d.attention
    ? el('span', { class: 'with-icon' }, flagIcon(true, false), t('common.yes'))
    : t('common.no');
  const facts = isEpisode
    ? [
      [k('dossier.status'), open ? t('dossier.open') : t('dossier.closed')],
      [k('dossier.field.start_date'), formatDate(d.start_date)],
      [k('dossier.field.end_date'), formatDate(d.end_date)],
      [k('dossier.field.onset_date'), formatDate(d.onset_date)],
      [k('dossier.attention'), attention],
    ]
    : [
      [k('dossier.kind'), t(KIND_LABEL[it.kind])],
      [it.kind === MED_KIND ? k('dossier.field.agent') : k('dossier.field.agentOther'), d.agent],
      [k('dossier.field.reaction'), d.reaction],
      [k('dossier.field.severity'), d.severity ? severityLabel(d.severity) : ''],
      [k('dossier.field.source'), d.source],
      [k('dossier.field.start_date_hyp'), formatDate(d.start_date)],
      [k('dossier.field.end_date'), formatDate(d.end_date)],
      [k('dossier.status'), open ? t('dossier.current') : t('dossier.closed')],
      [k('dossier.attention'), attention],
    ];
  const errors = app.state.itemErrors;
  const closePanel = ui.closing && open ? el('section', { class: 'card form-group' },
    el('h3', {}, isEpisode ? t('dossier.closeEpisode') : t('dossier.closeHyp')),
    el('label', { for: 'it-end' }, t('dossier.field.end_date') + ' ' + t('patient.required')),
    el('input', {
      id: 'it-end', type: 'date', value: app.today(), 'aria-invalid': errors.end_date ? 'true' : null, 'aria-describedby': 'it-end-hint',
    }),
    el('p', { class: errors.end_date ? 'hint error' : 'hint', id: 'it-end-hint' },
      errors.end_date ? dossierError(errors.end_date) : t(d.attention ? k('dossier.flagStaysOn') : k('dossier.flagStaysOff'))),
    el('div', { class: 'pair' },
      button(t('common.cancel'), () => { ui.closing = false; app.clearItemErrors(); app.say(null); render(); }, 'secondary'),
      button(t('dossier.close'), async () => {
        if (await app.closeItem(value('it-end'))) { ui.closing = false; render(); }
      }, 'primary'))) : null;
  return page({
    head: patientHeader(isEpisode ? t('dossier.episode') : t('dossier.hypersensitivity'), backLink(t('dossier.title'), toDossier)),
    body: [
      isEpisode ? [
        el('h3', {}, t('dossier.icpc')),
        el('section', { class: 'card' },
          el('p', { class: 'icpc-big' }, el('span', { class: 'code' }, d.icpc_code), el('span', {}, d.icpc_title)),
          el('p', { class: 'hint' }, t('dossier.icpcVersion', { version: d.icpc_version }) + (d.icpc_addition ? ' · ' + t('dossier.icpcAddition') : ''))),
        el('h3', {}, t('dossier.ownText')),
        el('section', { class: 'card' }, el('p', { class: 'big-text' }, d.name)),
      ] : null,
      el('h3', {}, t('dossier.facts')),
      el('section', { class: 'card' }, kvStack(facts)),
      el('div', { class: 'pair' },
        button(t('dossier.edit'), () => { app.say(null); startItemForm(it, 'edit'); }, 'primary'),
        button(t('dossier.correct'), () => { app.say(null); startItemForm(it, 'correct'); }, 'secondary')),
      el('p', { class: 'hint' }, t('dossier.editOrCorrect')),
      versionsButton(it.id, 'item'),
      open && !ui.closing ? button(isEpisode ? t('dossier.closeEpisodeStart') : t('dossier.closeHypStart'), () => { ui.closing = true; app.say(null); render(); }, 'secondary') : null,
      closePanel,
      !open ? [
        button(t('dossier.reopen'), () => { app.say(null); app.reopenItem(); }, 'secondary'),
        el('p', { class: 'hint' }, t('dossier.reopenHint')),
      ] : null,
    ],
    navbar: true,
  });
}

// --- Eerdere versies (#75) ------------------------------------------------------------------

// Ingang bij een gegeven of de persoonsgegevens; alleen als er een eerdere
// versie is.
function versionsButton(id, target) {
  const n = app.versionCount(id);
  if (n < 2) return null;
  return button(t('versions.open', { n }), () => { ui.closing = false; app.say(null); app.openVersions(target); }, 'secondary');
}

// Velden van één versie als tekst [[tekstsleutel, waarde]], in de volgorde
// van het scherm; lege velden doen mee, zodat ook leegmaken zichtbaar is.
function versionRows(kind, d) {
  if (!d) return [];
  const date = (v) => formatDate(v) || '';
  const flag = d.attention ? t('common.yes') : t('common.no');
  if (kind === PATIENT_KIND) {
    return personalRows(d, 'full').map(([key, v]) => [key, Array.isArray(v) ? v.filter((x) => typeof x === 'string').join(', ') : (v || '')]);
  }
  if (kind === EPISODE_KIND) {
    return [
      [k('dossier.icpc'), [d.icpc_code, d.icpc_title].filter(Boolean).join(' ')
        + (d.icpc_version ? ' (' + t('dossier.icpcVersion', { version: d.icpc_version }) + ')' : '')
        + (d.icpc_addition ? ' · ' + t('dossier.icpcAddition') : '')],
      [k('dossier.ownText'), d.name || ''],
      [k('dossier.field.start_date'), date(d.start_date)],
      [k('dossier.field.onset_date'), date(d.onset_date)],
      [k('dossier.field.end_date'), date(d.end_date)],
      [k('dossier.attention'), flag],
    ];
  }
  return [
    [k('dossier.kind'), KIND_LABEL[kind] ? t(KIND_LABEL[kind]) : ''],
    [kind === MED_KIND ? k('dossier.field.agent') : k('dossier.field.agentOther'), d.agent || ''],
    [k('dossier.field.reaction'), d.reaction || ''],
    [k('dossier.field.severity'), d.severity ? severityLabel(d.severity) : ''],
    [k('dossier.field.source'), d.source || ''],
    [k('dossier.field.start_date_hyp'), date(d.start_date)],
    [k('dossier.field.end_date'), date(d.end_date)],
    [k('dossier.attention'), flag],
  ];
}

const VERSION_TYPE = {
  created: k('versions.type.created'), updated: k('versions.type.updated'), corrected: k('versions.type.corrected'),
  closed: k('versions.type.closed'), reopened: k('versions.type.reopened'), deleted: k('versions.type.deleted'),
};

function emptyText(v) {
  return v === '' ? t('versions.empty') : v;
}

function versionCard(kind, v, older, current) {
  const rows = versionRows(kind, v.data);
  const before = older ? new Map(versionRows(kind, older.data)) : null;
  const changed = before ? rows.filter(([key, val]) => before.get(key) !== val) : [];
  const ms = Date.parse(v.at);
  return el('section', { class: 'card version' },
    el('p', { class: 'version-head' },
      el('strong', {}, t('versions.title', { n: v.version, type: t(VERSION_TYPE[v.type] || VERSION_TYPE.updated) })),
      current ? el('span', { class: 'badge' }, t('versions.current')) : null,
      el('span', { class: 'muted version-at' }, Number.isFinite(ms) ? dateTime(ms) : '')),
    before
      ? (changed.length
        ? el('dl', { class: 'kv-list' }, changed.map(([key, val]) => el('div', { class: 'kv' }, el('dt', {}, t(key)),
          el('dd', {}, el('span', { class: 'muted' }, t('versions.was')), ' ', emptyText(before.get(key) || ''), el('br'),
            el('span', { class: 'muted' }, t('versions.now')), ' ', el('strong', {}, emptyText(val))))))
        : el('p', { class: 'muted' }, t('versions.noChange')))
      : el('p', { class: 'muted' }, t('versions.first')),
    rows.length ? el('details', { class: 'version-full' },
      el('summary', {}, t('versions.full')),
      el('dl', { class: 'kv-list' }, rows.map(([key, val]) => el('div', { class: 'kv' }, el('dt', {}, t(key)), el('dd', {}, emptyText(val)))))) : null);
}

// Alleen via app.openVersions; state.versions is gezet zolang dit scherm open
// is (review PR #78, R4). Terug gaat via showSub, dat de versies loslaat.
function versionsScreen() {
  const vs = app.state.versions;
  const target = vs ? vs.target : (app.openItem() ? 'item' : 'patient');
  const back = target === 'item' && app.openItem()
    ? backLink(app.openItem().kind === EPISODE_KIND ? t('dossier.episode') : t('dossier.hypersensitivity'), () => {
      goSub('item');
    })
    : backLink(t('patient.personal'), () => goSub('patient-data'));
  const list = vs ? vs.list : null;
  return page({
    head: patientHeader(t('versions.screen'), back),
    body: list === null
      ? el('p', { class: 'muted', role: 'status' }, t('common.busy'))
      : [
        el('p', {}, t('versions.intro')),
        list.map((v, i) => versionCard(vs.kind, v, list[i + 1] || null, i === 0)),
        el('p', { class: 'hint' }, t('versions.readOnly')),
      ],
    navbar: true,
  });
}

function startItemForm(it, mode) {
  ui.icpcQuery = '';
  ui.icpcChoice = it.kind === EPISODE_KIND ? it.data.icpc_code : null;
  ui.icpcPicked = false;
  ui.closing = false;
  app.showItemForm(it.kind, mode);
}

// --- Formulier van een gegeven -------------------------------------------------------------

function itemField(name, start) {
  return workValue('it-', name, start, ['attention']);
}

function itemInput(name, label, start, errors, { type = 'text', hint = null, required = false, extra = {} } = {}) {
  const id = 'it-' + name;
  const err = errors[name];
  return formInput(id, label + (required ? ' ' + t('patient.required') : ''), {
    value: itemField(name, start), error: err ? dossierError(err) : null, hint,
    props: Object.assign({ type, oninput: (event) => app.setWorkField(id, event.target.value) }, extra),
  });
}

function attentionInput(start) {
  return el('label', { class: 'check' },
    el('input', {
      id: 'it-attention', type: 'checkbox', checked: itemField('attention', start) === 'true',
      onchange: (event) => app.setWorkField('it-attention', String(event.target.checked)),
    }),
    el('span', {}, t('dossier.attention')));
}

function severityInput(start, errors) {
  const cur = itemField('severity', start);
  return el('div', { class: 'field-group' },
    el('p', { class: 'field-label', id: 'it-severity-label' }, t('dossier.field.severity')),
    el('div', { class: 'choices severity', role: 'group', 'aria-labelledby': 'it-severity-label', 'aria-describedby': 'it-severity-hint' },
      [''].concat(SEVERITIES).map((v) => el('button', {
        type: 'button', class: cur === v ? 'choice on' : 'choice', 'aria-pressed': cur === v ? 'true' : 'false',
        onclick: () => { app.setWorkField('it-severity', v); render(); },
      }, severityLabel(v)))),
    el('p', { class: errors.severity ? 'hint error' : 'hint', id: 'it-severity-hint' }, errors.severity ? dossierError(errors.severity) : t('dossier.severityHint')));
}

// Velden op het scherm (voor de controller); wat er niet staat, komt uit
// het bewaarde gegeven.
function itemInputs(kind) {
  const inputs = {};
  for (const f of DOSSIER_FIELDS[kind]) {
    const node = document.getElementById('it-' + f.field);
    if (node) inputs[f.field] = node.value;
  }
  const form = app.state.work.form;
  if (HYPERSENSITIVITY_KINDS.includes(kind) && form && Object.prototype.hasOwnProperty.call(form.fields, 'it-severity')) inputs.severity = form.fields['it-severity'];
  const flag = document.getElementById('it-attention');
  if (flag) inputs.attention = flag.checked;
  if (kind === EPISODE_KIND) {
    inputs.icpc_code = ui.icpcChoice || '';
    inputs.icpc_reselect = ui.icpcPicked;
  }
  return inputs;
}

const FORM_TITLE = {
  hyp: { new: k('dossier.form.hypNew'), edit: k('dossier.form.hypEdit'), correct: k('dossier.form.hypCorrect') },
  ep: { new: k('dossier.form.epNew'), edit: k('dossier.form.epEdit'), correct: k('dossier.form.epCorrect') },
};

function itemFormScreen() {
  const { kind, mode } = app.state.itemForm;
  const saved = mode === 'new' ? null : app.openItem();
  const isEpisode = kind === EPISODE_KIND;
  const start = saved ? Object.assign({}, saved.data) : { start_date: isEpisode ? app.today() : '' };
  const errors = app.state.itemErrors;
  const cancel = () => {
    app.clearItemErrors(); app.say(null);
    if (saved) app.showItem(saved.id); else app.showDossier();
  };
  const save = async () => {
    const ok = await app.saveItem(itemInputs(kind));
    if (!ok) focusFirstError();
  };
  let body;
  if (isEpisode && mode === 'new' && !app.state.naslag && app.state.icpcStatus === 'loading') {
    body = el('p', { role: 'status' }, t('common.busy'));
  } else if (isEpisode && mode === 'new' && !app.state.naslag) {
    body = el('section', { class: 'note warn' },
      el('p', { class: 'strong' }, t('dossier.noIcpcTitle')),
      el('p', {}, t('dossier.noIcpcText')),
      button(t('dossier.toSettings'), () => go('more', 'general'), 'primary'));
  } else {
    const groups = isEpisode ? episodeGroups(start, errors, mode) : hypGroups(kind, start, errors, mode, saved);
    body = [
      mode === 'correct' ? el('p', { class: 'note' }, t('dossier.correctText')) : null,
      editForm(save, groups, cancel),
      !saved && !isEpisode ? el('p', { class: 'muted' }, t('dossier.closeLater')) : null,
    ];
  }
  return page({
    head: patientHeader(t(FORM_TITLE[isEpisode ? 'ep' : 'hyp'][mode]), backLink(t('dossier.title'), toDossier)),
    body,
    navbar: true,
  });
}

function hypGroups(kind, start, errors, mode, saved) {
  const med = kind === MED_KIND;
  return [
    el('section', { class: 'card form-group' },
      el('h3', {}, t('dossier.kind')),
      mode === 'new'
        ? el('div', { class: 'choices', role: 'group', 'aria-label': t('dossier.kind') },
          HYPERSENSITIVITY_KINDS.map((kd) => el('button', {
            type: 'button', class: kind === kd ? 'choice on' : 'choice', 'aria-pressed': kind === kd ? 'true' : 'false',
            onclick: () => { app.setItemKind(kd); },
          }, t(KIND_LABEL[kd]))))
        : el('p', {}, t(KIND_LABEL[kind])),
      itemInput('agent', med ? t('dossier.field.agent') : t('dossier.field.agentOther'), start, errors, {
        required: true, hint: med ? t('dossier.agentHint') : t('dossier.agentOtherHint'),
      })),
    el('section', { class: 'card form-group' },
      el('h3', {}, t('dossier.field.reaction')),
      itemInput('reaction', t('dossier.field.reaction'), start, errors),
      severityInput(start, errors),
      itemInput('source', t('dossier.field.source'), start, errors, { hint: t('dossier.sourceHint') })),
    el('section', { class: 'card form-group' },
      el('h3', {}, t('dossier.dateAndAttention')),
      itemInput('start_date', t('dossier.field.start_date_hyp'), start, errors, { type: 'date', required: true, hint: t('dossier.yearHint') }),
      saved && saved.data.end_date ? itemInput('end_date', t('dossier.field.end_date'), start, errors, { type: 'date' }) : null,
      attentionInput(start)),
  ];
}

function episodeGroups(start, errors, mode) {
  const table = app.state.naslag;
  const chosen = ui.icpcChoice;
  // Zonder nieuwe keuze het bewaarde paar tonen, zoals het wordt opgeslagen;
  // na een keuze in de lijst de ingeladen tabel (review PR #65, R2).
  const keep = !ui.icpcPicked && chosen && start.icpc_code === chosen;
  const row = !keep && chosen ? app.lookupIcpc(chosen) : null;
  const chosenTitle = keep ? start.icpc_title : (row ? row.title : null);
  const chosenVersion = keep ? start.icpc_version : (row ? table.version : null);
  const results = table && ui.icpcQuery ? app.searchIcpc(ui.icpcQuery) : [];
  const pick = (r) => {
    ui.icpcChoice = r.code;
    ui.icpcPicked = true;
    ui.icpcQuery = '';
    const nameNode = document.getElementById('it-name');
    if (nameNode && !nameNode.value.trim()) { nameNode.value = r.title; app.setWorkField('it-name', r.title); }
    app.clearItemErrors();
    render();
  };
  return [
    el('section', { class: 'card form-group' },
      el('h3', {}, t('dossier.icpc')),
      table ? [
        el('label', { for: 'it-icpc-q' }, t('dossier.icpcSearch') + (mode === 'new' ? ' ' + t('patient.required') : '')),
        el('div', { class: 'search' }, symbol('i-search'),
          el('input', {
            id: 'it-icpc-q', type: 'search', value: ui.icpcQuery, autocomplete: 'off', spellcheck: 'false',
            'aria-invalid': errors.icpc_code ? 'true' : null, 'aria-describedby': 'it-icpc-hint',
            oninput: (event) => { ui.icpcQuery = event.target.value; render(); },
          })),
        results.length ? el('ul', { class: 'icpc-results', 'aria-label': t('dossier.icpcFound') },
          results.map((r) => el('li', {}, el('button', {
            type: 'button', 'aria-pressed': r.code === chosen ? 'true' : 'false', onclick: () => pick(r),
          }, el('span', { class: 'code' }, r.code), el('span', {}, r.title))))) : null,
        ui.icpcQuery && !results.length ? el('p', { class: 'hint' }, t('dossier.icpcNone')) : null,
      ] : el('p', { class: 'hint' }, t('dossier.icpcNoTableEdit')),
      chosen && chosenTitle ? el('div', { class: 'chosen' },
        el('span', { class: 'small' }, t('dossier.icpcChosen', { version: chosenVersion })),
        el('span', { class: 'big' }, chosen + ' · ' + chosenTitle)) : null,
      el('p', { class: errors.icpc_code ? 'hint error' : 'hint', id: 'it-icpc-hint' },
        errors.icpc_code ? dossierError(errors.icpc_code) : t('dossier.icpcHint'))),
    el('section', { class: 'card form-group' },
      el('h3', {}, t('dossier.ownText')),
      itemInput('name', t('dossier.field.name'), start, errors, { required: true, hint: t('dossier.nameHint') })),
    el('section', { class: 'card form-group' },
      el('h3', {}, t('dossier.dateAndAttention')),
      itemInput('start_date', t('dossier.field.start_date'), start, errors, { type: 'date', required: true, hint: t('dossier.startHint') }),
      itemInput('onset_date', t('dossier.field.onset_date'), start, errors, { type: 'date', hint: t('dossier.yearHint') }),
      start.end_date ? itemInput('end_date', t('dossier.field.end_date'), start, errors, { type: 'date' }) : null,
      attentionInput(start)),
  ];
}

// --- Dossier vernietigen -------------------------------------------------------------------

function destroyScreen() {
  const p = openPatient();
  const number = p.data.number;
  const matches = (v) => String(v || '').trim().toUpperCase() === number;
  return page({
    head: patientHeader(t('destroy.title'), backLink(t('dossier.title'), toDossier)),
    body: [
      el('div', { class: 'note warn' },
        el('p', { class: 'strong' }, t('destroy.onRequest')),
        el('p', {}, t('destroy.warning', { name: displayName(p.data), number }))),
      form(() => app.destroyDossier(value('destroy-confirm')),
        field('destroy-confirm', t('destroy.label', { number }), el('input', {
          id: 'destroy-confirm', type: 'text', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false',
          oninput: (event) => {
            const btn = document.getElementById('destroy-submit');
            if (btn) btn.disabled = app.state.busy || !matches(event.target.value);
          },
        })),
        el('button', { type: 'submit', id: 'destroy-submit', class: 'btn danger', disabled: true }, t('destroy.submit')),
        button(t('common.cancel'), toDossier, 'secondary')),
    ],
    navbar: true,
  });
}

function destroyedScreen() {
  return page({
    head: header({ title: t('destroy.doneTitle'), tools: true }),
    body: [
      el('div', { class: 'note ok' },
        el('p', { class: 'strong' }, t('destroy.done', { number: app.state.destroyedNumber })),
        el('p', {}, t('destroy.backupText'))),
      button(t('destroy.makeBackup'), () => go('more', 'backup'), 'primary'),
      button(t('destroy.toPatients'), () => go('more', 'patients'), 'secondary'),
    ],
    navbar: true,
  });
}

// --- Dossieroverzicht, inzage en bewaartermijn (E4) ----------------------------------------

function retentionText() {
  const date = app.retentionDate();
  return date ? t('retention.until', { date: formatDate(date), years: RETENTION_YEARS }) : null;
}

const OVERVIEW_EXPLAIN = { full: k('overview.fullText'), summary: k('overview.summaryText') };

// Regel in een overzicht: altijd zichtbaar (geen knop), met attentievlag.
// Welke velden erin staan, hangt af van de soort overzicht
// (OVERVIEW_ITEM_FIELDS; review PR #74, R2).
function overviewRow(it, mode) {
  const d = it.data;
  const isEpisode = it.kind === EPISODE_KIND;
  const fields = OVERVIEW_ITEM_FIELDS[isEpisode ? 'episode' : 'hyp'][mode];
  const has = (f) => fields.includes(f) && d[f] !== undefined && d[f] !== '';
  const date = (label, f) => (has(f) ? t(label) + ': ' + formatDate(d[f]) : null);
  const lines = isEpisode
    ? [
      has('icpc_title') ? t('overview.icpc', { title: d.icpc_title }) + (has('icpc_version') ? ' · ' + t('dossier.icpcVersion', { version: d.icpc_version }) : '')
        + (fields.includes('icpc_addition') && d.icpc_addition ? ' · ' + t('dossier.icpcAddition') : '') : null,
      [date('dossier.field.start_date', 'start_date'), date('dossier.field.onset_date', 'onset_date'), date('dossier.field.end_date', 'end_date')]
        .filter(Boolean).join(' · '),
    ]
    : [
      [t(KIND_LABEL[it.kind]), has('reaction') ? d.reaction : null, has('severity') ? severityLabel(d.severity).toLowerCase() : null,
        has('source') ? t('dossier.field.source') + ': ' + d.source : null].filter(Boolean).join(' · '),
      [date('dossier.field.start_date_hyp', 'start_date'), date('dossier.field.end_date', 'end_date')].filter(Boolean).join(' · '),
    ];
  return el('li', { class: 'row-static' },
    flagIcon(fields.includes('attention') && d.attention),
    isEpisode ? el('span', { class: 'code' }, d.icpc_code) : null,
    el('span', { class: 'stack' },
      el('span', { class: 'title' }, isEpisode ? d.name : d.agent),
      lines.filter(Boolean).map((line) => el('span', { class: 'detail' }, line))));
}

function overviewPart(title, part, closedKey, mode) {
  return [
    el('h3', {}, t(title)),
    part.open.length
      ? el('section', { class: 'card' }, el('ul', { class: 'list dossier overview' }, part.open.map((it) => overviewRow(it, mode))))
      : el('p', { class: 'muted nothing' }, t('overview.nothing')),
    part.closed.length ? [
      el('p', { class: 'subhead' }, t(closedKey)),
      el('section', { class: 'card' }, el('ul', { class: 'list dossier overview' }, part.closed.map((it) => overviewRow(it, mode)))),
    ] : null,
  ];
}

// Persoonsgegevens per soort overzicht (OVERVIEW_PERSONAL; review PR #74, R2).
function personalRows(d, mode) {
  const join = (...parts) => parts.filter(Boolean).join(' ');
  const value = {
    number: () => d.number,
    family_name: () => join(d.family_prefix, d.family_name),
    partner_name: () => join(d.partner_prefix, d.partner_name),
    name_usage: () => (d.name_usage ? codeLabel('name_usage', d.name_usage) : ''),
    pseudonym: () => d.pseudonym,
    given_names: () => d.given_names,
    initials: () => d.initials,
    call_name: () => d.call_name,
    birth_date: () => formatDate(d.birth_date),
    sex: () => (d.sex ? codeLabel('sex', d.sex) : ''),
    multiple_birth: () => (d[MULTIPLE_BIRTH] ? t('common.yes') : ''),
    relation: () => (d.relation ? t(RELATION_LABEL[d.relation]) : ''),
    bsn: () => d.bsn,
    address: () => addressLines(d),
    phone: () => d.phone,
    email: () => d.email,
    gp: () => d.gp,
    pharmacy: () => d.pharmacy,
    insurer: () => [d.insurer, d.policy_number].filter(Boolean).join(' · '),
  };
  const label = { multiple_birth: 'patient.multipleBirth' };
  return OVERVIEW_PERSONAL[mode].map((f) => [label[f] || 'patient.field.' + f, value[f]()]);
}

// Afdrukken: eerst de melding dat de afdruk niet versleuteld is (besluit 4),
// dan de regel `print` in het logboek, en pas daarna het afdrukvenster.
// De afdrukweergave staat alleen open tussen de regel `print` en het sluiten
// van het afdrukvenster (of het verlaten van het overzicht); anders geeft
// afdrukken een leeg blad (review PR #74, R1).
function allowPrint(on) {
  document.body.classList.toggle('print-ok', on);
}

async function printNow() {
  const ok = await app.printOverview(ui.overviewMode);
  if (!ok) return;
  ui.printAsk = false;
  render();
  if (app.state.work.sub !== 'overview' || !openPatient()) return;
  allowPrint(true);
  globalThis.addEventListener('afterprint', () => allowPrint(false), { once: true });
  app.armPicker();   // het afdrukvenster kan de app naar de achtergrond sturen
  globalThis.print();   // de uitzondering vervalt vanzelf na PICKER_ARM_MS
}

function overviewScreen() {
  const p = openPatient();
  const d = p.data;
  const mode = ui.overviewMode === 'summary' ? 'summary' : 'full';
  const parts = overviewOf(app.state.dossier, p.id, mode);
  const seg = (m, label) => el('button', {
    type: 'button', class: 'choice', 'aria-pressed': mode === m ? 'true' : 'false',
    onclick: () => { ui.overviewMode = m; ui.printAsk = false; render(); },
  }, t(label));
  const today = formatDate(app.today());
  return page({
    head: patientHeader(t('overview.title'), backLink(t('dossier.title'), () => { ui.printAsk = false; toDossier(); })),
    body: [
      el('div', { class: 'print-only print-head' },
        el('h1', {}, t(mode === 'full' ? k('overview.printFull') : k('overview.printSummary'))),
        el('p', {}, el('strong', {}, displayName(overviewNameData(d, mode))), ' · ' + [formatDate(d.birth_date), d.number].filter(Boolean).join(' · ')),
        el('p', { class: 'muted' }, t('overview.printed', { date: today }))),
      el('div', { class: 'no-print' },
        el('div', { class: 'choices two', role: 'group', 'aria-label': t('overview.kind') }, seg('full', k('overview.full')), seg('summary', k('overview.summary'))),
        el('p', { class: 'muted' }, t(OVERVIEW_EXPLAIN[mode]))),
      el('h3', {}, t('patient.personal')),
      el('section', { class: 'card' }, kvStack(personalRows(d, mode))),
      overviewPart('dossier.hypersensitivities', parts.hyp, k('overview.closed'), mode),
      overviewPart('dossier.episodes', parts.eps, mode === 'full' ? k('overview.closed') : k('overview.closedFlagged'), mode),
      el('h3', {}, t('overview.medication')),
      el('p', { class: 'muted nothing' }, t('overview.nothing')),
      el('p', { class: 'print-only print-foot' }, t('overview.printFoot', { number: d.number })),
      el('div', { class: 'no-print' },
        ui.printAsk
          ? el('section', { class: 'note warn', role: 'alert', tabindex: '-1' },
            el('p', { class: 'strong' }, t('overview.warnTitle')),
            el('p', {}, t('overview.warnText')),
            el('div', { class: 'pair' },
              button(t('common.cancel'), () => { ui.printAsk = false; render(); }, 'secondary'),
              button(t('overview.print'), printNow, 'primary')))
          : button(t('overview.printOrPdf'), () => { ui.printAsk = true; app.say(null); render(); }, 'primary')),
    ],
    navbar: true,
  });
}

const LOG_KIND = {
  [PATIENT_KIND]: k('dossierLog.kind.patient'), [MED_KIND]: k('dossierLog.kind.hyp'),
  [OTHER_KIND]: k('dossierLog.kind.hyp'), [EPISODE_KIND]: k('dossierLog.kind.episode'),
};

const LOG_ACTION = {
  create: k('dossierLog.action.create'), update: k('dossierLog.action.update'),
  delete: k('dossierLog.action.delete'), destroy: k('dossierLog.action.destroy'),
};

// Korte regel: soort gegeven en handeling; afdrukken heeft een eigen tekst.
function logLabel(e) {
  if (e.action === 'print') return t('dossierLog.print');
  if (e.action === 'view') return t('dossierLog.open');
  const what = t(LOG_KIND[e.kind] || k('dossierLog.kind.other'));
  const did = e.action === 'update' && e.detail === 'correction' ? t('dossierLog.action.correction')
    : LOG_ACTION[e.action] ? t(LOG_ACTION[e.action]) : auditLabel(e).toLowerCase();
  return what + ' ' + did;
}

// Dossier log (E4): regels uit het logboek over deze patiënt.
function dossierLogScreen() {
  const log = app.state.dossierLog;
  const entries = log ? log.entries : [];
  return page({
    head: patientHeader(t('dossierLog.title'), backLink(t('dossier.title'), toDossier)),
    body: [
      el('p', { class: 'muted' }, t('dossierLog.text')),
      !log ? el('p', { role: 'status' }, t('common.busy'))
        : entries.length ? logList(entries, logLabel)
          : el('p', {}, t('dossierLog.none')),
      log && log.next !== null ? button(t('audit.more'), () => app.moreDossierLog()) : null,
      log && log.next === null && entries.length ? el('p', { class: 'muted' }, t('dossierLog.end')) : null,
    ],
    navbar: true,
  });
}

// --- Naslag geneesmiddelen (F1) --------------------------------------------------------------

const DAY_MONTH_YEAR = new Intl.DateTimeFormat('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' });

function standText(stand) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(stand || '');
  return m ? DAY_MONTH_YEAR.format(new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))) : '–';
}

async function pickMedicinesFile(file) {
  if (!file) return;
  let textValue = '';
  // Een veel te groot bestand niet eerst inlezen; zelfde melding als de lezer.
  try { textValue = await readChosenFile(file, maxUtf8Bytes(MAX_CSV_CHARS), { as: 'text' }); } catch (err) { app.say('medicines.invalid', { detail: '' }); return; }
  await app.importMedicines(textValue);
}

// Kaart voor een naslagbestand (geneesmiddelen, ICPC): kop, stand, kiezer en
// uitleg. Zonder geladen bestand is de kiesknop de hoofdknop. Na het kiezen
// gaat het veld leeg, zodat hetzelfde bestand opnieuw kan.
function referenceCard({ id, icon, title, accept, loaded, choose, other, onFile, status, picker = true, hints }) {
  const input = filePicker(id, {
    accept, class: 'file-hidden', disabled: app.state.busy,
  }, (file, node) => { onFile(file); node.value = ''; });
  const label = el('label', {
    for: id, class: loaded ? 'btn file-btn' : 'btn primary file-btn',
    onclick: () => app.armPicker(),
  }, loaded ? other : choose);
  return el('section', { class: 'card naslag' },
    el('div', { class: 'head' }, symbol(icon, 'lead'), el('h4', {}, title)),
    status,
    picker ? [input, label] : null,
    hints.map((h) => el('p', { class: 'hint' }, h)));
}

function medicinesCard() {
  const n = app.state.medicines;
  let status;
  if (n) {
    status = [
      el('p', {}, t('medicines.loadedStand', { stand: standText(n.stand), count: count(n.count) })),
      n.loadedAt ? el('p', { class: 'hint' }, t('medicines.loadedAt', { date: dateTime(n.loadedAt) })) : null,
      n.sha256 ? el('p', { class: 'hint tech' }, t('medicines.fingerprint', { hash: n.sha256.slice(0, 16) })) : null,
    ];
  } else if (app.state.medicinesStatus === 'loading') {
    status = el('p', { role: 'status' }, t('common.busy'));
  } else if (app.state.medicinesStatus === 'error') {
    status = el('p', { class: 'note warn' }, t('medicines.readFailed'));
  } else {
    status = el('p', {}, t('medicines.none'));
  }
  return referenceCard({
    id: 'medicines-file', icon: 'i-capsule', title: t('medicines.title'), accept: '.csv,text/csv,text/plain',
    loaded: Boolean(n), choose: t('medicines.choose'), other: t('medicines.other'), onFile: pickMedicinesFile,
    status, picker: !(app.state.busy && !n), hints: [t('medicines.how'), t('medicines.note')],
  });
}

// Kenmerken van een product uit de naslag (afgeleid; de arts controleert).
function medicineFlags(p) {
  return [
    p.opium ? el('span', { class: 'pill warn' }, t('medicines.flag.opium')) : null,
    p.reason ? el('span', { class: 'pill warn' }, t('medicines.flag.reason')) : null,
    p.opiumExempt ? el('span', { class: 'pill' }, t('medicines.flag.exempt')) : null,
    p.monitoring ? el('span', { class: 'pill' }, t('medicines.flag.monitoring')) : null,
    p.statusCodes && p.statusCodes.length ? el('span', { class: 'pill muted-pill' }, p.statusCodes.join(' / ')) : null,
  ];
}

function medicineRow(p) {
  const open = ui.medicineOpen === p.key;
  return el('li', { class: open ? 'open' : null },
    rowButton(() => { ui.medicineOpen = open ? null : p.key; render(); },
      el('span', { class: 'label stack' },
        el('span', { class: 'name' }, p.name),
        el('span', { class: 'value' }, p.substances.join(' + ').toLowerCase()),
        el('span', { class: 'value' }, [p.form, p.strength ? t('medicines.strength', { strength: p.strength }) : null].filter(Boolean).join(' · ')),
        el('span', { class: 'flags' }, medicineFlags(p))), open),
    open ? el('dl', { class: 'kv-list medicine-detail' },
      kv(t('medicines.field.reg'), p.reg + (p.kind ? ' (' + p.kind + ')' : '')),
      kv(t('medicines.field.route'), p.route || '–'),
      kv(t('medicines.field.atc'), p.atc ? p.atc + (p.atcName ? ' – ' + p.atcName : '') : '–'),
      kv(t('medicines.field.status'), p.status || '–'),
      kv(t('medicines.field.holder'), p.holder || '–'),
      kv(t('medicines.field.excipients'), p.excipients.length ? p.excipients.join(', ').toLowerCase() : '–')) : null);
}

function kv(label, value) {
  return [el('dt', {}, label), el('dd', {}, value)];
}

function medicineResults() {
  const q = ui.medicineQuery;
  if (!q.trim()) return el('p', { class: 'muted' }, t('medicines.searchHint'));
  const r = app.searchMedicines(q, MEDICINE_LIMIT);
  return [
    el('p', { class: 'muted count', role: 'status' }, r.total > r.items.length
      ? t('medicines.foundMore', { n: count(r.total), shown: r.items.length })
      : t(r.total === 1 ? k('medicines.foundOne') : k('medicines.found'), { n: count(r.total) })),
    r.items.length ? el('section', { class: 'card' }, el('ul', { class: 'list medicines', 'aria-label': t('medicines.results') }, r.items.map(medicineRow))) : null,
  ];
}

const MEDICINE_LIMIT = 30;

// Tabblad Medicatie (F1): voorlopig alleen zoeken in de naslag; het
// medicatieoverzicht komt in F3.
function medicationScreen() {
  const p = openPatient();
  if (!p) return searchScreen();
  const status = app.state.medicinesStatus;
  let search;
  if (app.state.medicines) {
    search = [
      el('div', { class: 'search' }, symbol('i-search'),
        el('input', {
          id: 'medicine-search', type: 'search', value: ui.medicineQuery, placeholder: t('medicines.search'),
          'aria-label': t('medicines.searchLabel'), autocomplete: 'off', spellcheck: 'false',
          oninput: (event) => { ui.medicineQuery = event.target.value; ui.medicineOpen = null; render(); },
        })),
      medicineResults(),
      el('p', { class: 'hint' }, t('medicines.derived', { stand: standText(app.state.medicines.stand) })),
    ];
  } else if (status === 'loading') {
    search = el('p', { role: 'status' }, t('common.busy'));
  } else {
    search = el('p', { class: 'note' }, t('medicines.noneHere'));
  }
  return page({
    head: patientHeader(t('nav.medication'), closePatientBack()),
    body: [
      el('h3', {}, t('medicines.searchTitle')),
      search,
      el('h3', {}, t('medication.overviewTitle')),
      el('p', { class: 'muted' }, t('medication.overviewLater')),
    ],
    navbar: true,
  });
}

// --- Instellingen: naslag (ICPC) -----------------------------------------------------------

const MONTH_YEAR = new Intl.DateTimeFormat('nl-NL', { month: 'long', year: 'numeric' });

function publishedText(published) {
  const m = /^(\d{4})-(\d{2})$/.exec(published || '');
  return m ? MONTH_YEAR.format(new Date(Number(m[1]), Number(m[2]) - 1, 1)) : null;
}

async function pickNaslagFile(file) {
  if (!file) return;
  let textValue = '';
  try { textValue = await readChosenFile(file, maxUtf8Bytes(MAX_NASLAG_BYTES), { as: 'text' }); } catch (err) { app.say('naslag.invalid'); return; }
  app.importNaslag(textValue);
}

function icpcStatus(n) {
  if (n) {
    return [
      el('p', {}, t('naslag.loadedVersion', { version: n.version, published: publishedText(n.published) || '–', count: count(n.count), additions: count(n.additions) })),
      n.loadedAt ? el('p', { class: 'hint' }, t('naslag.loadedAt', { date: dateTime(n.loadedAt) })) : null,
    ];
  }
  if (app.state.icpcStatus === 'loading') return el('p', { role: 'status' }, t('common.busy'));
  if (app.state.icpcStatus === 'error') return el('p', { class: 'note warn' }, t('naslag.readFailed'));
  return el('p', {}, t('naslag.none'));
}

function naslagCard() {
  const n = app.state.naslag;
  return referenceCard({
    id: 'naslag-file', icon: 'i-book', title: t('naslag.icpc'), accept: '.json,application/json',
    loaded: Boolean(n), choose: t('naslag.choose'), other: t('naslag.other'), onFile: pickNaslagFile,
    status: icpcStatus(n),
    hints: [t('naslag.note')],
  });
}

// --- Schermen: ontgrendelen en herstel ------------------------------------------------------

function lockedScreen() {
  if (ui.lockedMode === 'file') return fileCheckScreen();
  const recovery = ui.unlockMode === 'recovery';
  const failed = app.state.failedUnlocks;
  const input = recovery
    ? textInput('secret', { autocomplete: 'off', 'aria-describedby': 'secret-hint' })
    : passwordInput('secret', 'current-password');
  return heroPage(t('app.name'),
    el('p', { class: 'center muted' }, t('unlock.locked')),
    form(() => app.unlock(recovery ? { recoveryKey: value('secret') } : { password: value('secret') }),
      field('secret', recovery ? t('unlock.recoveryLabel') : t('unlock.passwordLabel'), input,
        recovery ? t('unlock.recoveryHint') : (failed > 0 ? t('unlock.failedCount', { n: failed }) : null)),
      submit(t('unlock.submit'))),
    secretModeToggle(),
    button(t('fileCheck.link'), () => {
      setLockedMode('file');
      render();
    }, 'link'));
}

// Wissel op het vergrendelscherm tussen ontgrendelen en een bestand
// controleren: altijd zonder gekozen bestand, uitslag of herstelsleutel.
function setLockedMode(mode) {
  ui.lockedMode = mode;
  ui.file = null;
  ui.unlockMode = 'password';
  app.clearFileCheck();
}

// Een (ouder) back-upbestand controleren, zonder sessie: er wordt niets
// opgeslagen (formaat §11.4, besluit gebruiker 2026-11-25).
// Sinds 0.7.2 ook vanuit Meer → Gegevens (#43): hetzelfde scherm, zonder
// regel in het logboek.
function fileCheckScreen() {
  const r = app.state.fileCheck;
  const ready = app.state.view === 'ready';
  const leave = () => {
    setLockedMode('unlock');
    if (ready) app.showSub('data');
    render();
  };
  return page({
    head: header({
      title: t('fileCheck.title'),
      back: ready ? backLink(t('more.data'), leave) : backLink(t('common.back'), leave),
      tools: ready,
    }),
    body: [
      form(() => {
        if (!chooseFileFirst()) return;
        app.checkFile(ui.file, secretValue('secret'));
      },
      el('p', {}, t('fileCheck.text')),
      fileInput(),
      secretField('secret'),
      submit(t('fileCheck.submit'))),
      r && r.ok ? el('section', { class: 'card' }, el('dl', {},
        el('dt', {}, t('fileCheck.created')), el('dd', {}, dateTime(Date.parse(r.summary.createdAt))),
        el('dt', {}, t('fileCheck.version')), el('dd', {}, r.summary.appVersion),
        el('dt', {}, t('fileCheck.contents')),
        el('dd', {}, t('fileCheck.contentsValue', { records: count(r.summary.records), audit: count(r.summary.audit) })))) : null,
      r && !r.ok ? el('p', { class: 'muted' }, t('fileCheck.code', { code: r.code })) : null,
    ],
    navbar: ready,
  });
}

function recoveryPasswordScreen() {
  return page({
    head: header({ title: t('recovery.title'), chip: t('recovery.chip') }),
    body: form(() => app.setRecoveryPassword(value('pw1'), value('pw2')),
      el('p', {}, t('recovery.text')),
      newPasswordFields(t('recovery.oldBackups')),
      submit(t('common.save'))),
  });
}

// --- Schermen: ontgrendeld ---------------------------------------------------------------------

// Lege toestand met de galago op de achtergrond (#46): decoratief, geen tekst
// voor schermlezers.
function emptyState(title, text) {
  return el('div', { class: 'empty with-galago' },
    picture('galago', 'empty-galago'),
    el('p', { class: 'empty-title' }, title),
    text ? el('p', {}, text) : null);
}

// De herinnering telt vanaf de laatste bevestigde externe kopie (#24, X3).
function backupReminder() {
  const confirmed = app.state.backupConfirmedAt;
  if (!backupDue(confirmed)) return null;
  const last = app.state.lastBackupAt;
  let text;
  if (confirmed !== null) text = t('backup.reminderOld', { when: dateTime(confirmed) });
  else if (last !== null) text = t('backup.reminderUnconfirmed', { when: dateTime(last) });
  else text = t('backup.reminderNever');
  return el('div', { class: 'note warn reminder', role: 'status' },
    el('span', {}, text),
    button(t('backup.reminderButton'), () => go('more', 'backup'), 'small'));
}

// Bestaande kluis zonder de instelling van 0.4.0: één keer melden.
function awayNotice() {
  if (!app.state.awayNotice) return null;
  return el('div', { class: 'note reminder', role: 'status' },
    el('span', {}, t('settings.awayNew', { n: app.state.settings['lock.awayMinutes'] })),
    button(t('settings.awayNewOk'), () => app.acknowledgeAwayNotice(), 'small'),
    button(t('settings.awayNewChange'), () => { go('more', 'general'); onTab(); render(); }, 'small'));
}

function searchField(id) {
  return el('div', { class: 'search' }, symbol('i-search'),
    el('input', {
      id, type: 'search', value: ui.patientQuery, placeholder: t('patients.search'),
      'aria-label': t('patients.searchLabel'), autocomplete: 'off', spellcheck: 'false',
      oninput: (event) => { ui.patientQuery = event.target.value; render(); },
    }));
}

// Zoekresultaat in alle patiënten, met het aantal.
function foundList(all) {
  const q = ui.patientQuery;
  const found = all.filter((p) => matchesQuery(p.data, q));
  return [
    el('p', { class: 'muted count', role: 'status' }, t(found.length === 1 ? k('patients.foundOne') : k('patients.found'), { n: found.length })),
    found.length
      ? el('section', { class: 'card' }, el('ul', { class: 'list patients', 'aria-label': t('nav.patients') }, found.map((p) => patientRow(p))))
      : el('div', { class: 'empty' }, el('p', { class: 'empty-title' }, t('patients.noneFound')), el('p', {}, t('patients.noneFoundHint'))),
  ];
}

function whenText(ts) {
  const ms = Date.parse(ts);
  return Number.isFinite(ms) ? dateTime(ms) : null;
}

// Het loepje (#72, analyse 2): laatst geopende patiënten (hooguit 10);
// typen zoekt in alle patiënten.
// Ook het startscherm (#76, W5): zonder geopende patiënt, of na
// ontgrendelen zonder werkstand. Terug gaat naar het scherm vóór het loepje,
// of naar het dossier van de geopende patiënt; anders is er geen terug.
function searchTarget() {
  const before = ui.beforeSearch;
  const patient = Boolean(openPatient());
  if (before && before.sub !== 'search' && (before.tab === 'more' || patient)) return before;
  return patient ? { tab: 'dossier', sub: null } : null;
}

function searchScreen() {
  const all = app.state.patients;
  const target = searchTarget();
  const back = target ? backLink(t('common.back'), () => {
    ui.patientQuery = '';
    ui.beforeSearch = null;
    app.say(null);
    app.returnTo(target);   // versies, Dossier log en Logboek opnieuw inlezen (review PR #78, R3; #79)
    onTab();
    render();
  }) : null;
  const byId = new Map(all.map((p) => [p.id, p]));
  const recent = app.state.recentPatients.map((r) => ({ p: byId.get(r.id), ts: r.ts })).filter((r) => r.p);
  let body;
  if (!all.length) {
    body = [emptyState(t('patients.emptyTitle'), t('search.emptyText'))];
  } else if (ui.patientQuery) {
    body = foundList(all);
  } else {
    body = [
      el('h3', {}, t('search.recent')),
      recent.length
        ? el('section', { class: 'card' }, el('ul', { class: 'list patients', 'aria-label': t('search.recent') }, recent.map((r) => patientRow(r.p, whenText(r.ts)))))
        : el('p', { class: 'muted' }, t('search.noRecent')),
    ];
  }
  return page({
    head: header({ title: t('search.title'), back, tools: true }),
    body: [
      openPatient() ? null : [awayNotice(), backupReminder()],
      el('label', { class: 'h3-label', for: 'patient-search' }, t('search.label')),
      all.length ? searchField('patient-search') : null,
      body,
      all.length ? el('p', { class: 'muted' }, t('search.allHint')) : null,
    ],
    navbar: true,
  });
}

// Meer → Patiënten (#72): Nieuwe patiënt, zoeken, en alle patiënten op naam.
function allPatientsScreen() {
  const all = app.state.patients;
  const back = backLink(t('nav.more'), () => { ui.patientQuery = ''; goSub(null); });
  const list = !all.length
    ? [emptyState(t('patients.emptyTitle'), t('patients.emptyText')), el('p', { class: 'muted center' }, t('patients.testOnly'))]
    : [
      searchField('all-search'),
      ui.patientQuery ? foundList(all) : [
        el('h3', {}, el('strong', {}, t('patients.all', { n: all.length }))),
        el('section', { class: 'card' }, el('ul', { class: 'list patients', 'aria-label': t('nav.patients') }, all.map((p) => patientRow(p)))),
      ],
    ];
  return page({
    head: header({ title: t('nav.patients'), back, tools: true }),
    body: [
      el('h3', {}, t('more.actions')),
      button(t('patients.new'), () => { app.showPatientForm('new'); app.say(null); render(); }, 'primary'),
      list,
    ],
    navbar: true,
  });
}

const RELATION_LABEL = {
  self: k('patient.relation.self'), household: k('patient.relation.household'), family: k('patient.relation.family'),
  acquaintance: k('patient.relation.acquaintance'), business: k('patient.relation.business'), other: k('patient.relation.other'),
};

function patientRow(p, when = null) {
  return el('li', {}, rowButton(() => { app.say(null); ui.patientQuery = ''; app.openPatient(p.id); }, [
    el('span', { class: 'label stack' },
      el('span', { class: 'name' }, displayName(p.data)),
      el('span', { class: 'value' }, formatDate(p.data.birth_date) + ' · ' + (p.data.number || '')),
      when ? el('span', { class: 'value when' }, t('search.openedAt', { when })) : null),
    p.data[MULTIPLE_BIRTH] ? el('span', { class: 'pill' }, t('patient.multipleBirth')) : null,
    el('span', { class: 'pill' }, t(RELATION_LABEL[p.data.relation] || k('patient.relation.other'))),
    symbol('i-chev', 'chev'),
  ]));
}

// SOEP (#72): lege pagina; SOEP na fase 3.
function laterScreen(tab, title, text) {
  const p = openPatient();
  if (!p) return searchScreen();
  return page({
    head: patientHeader(t(NAV.find((n) => n.tab === tab).label), closePatientBack()),
    body: emptyState(t(title), t(text)),
    navbar: true,
  });
}

// Keuzelijst in minuten voor een instelling; 0 heet "Direct".
function minutesSelect(id, key, label) {
  const def = SETTINGS[key];
  const current = app.state.settings[key];
  const options = [];
  for (let m = def.min; m <= def.max; m++) {
    options.push(el('option', { value: String(m), selected: m === current },
      m === 0 ? t('settings.immediately') : t('settings.minutes', { n: m })));
  }
  return el('select', {
    id, 'aria-label': label || null, disabled: app.state.busy,
    onchange: (event) => app.saveSetting(key, Number(event.target.value)),
  }, options);
}

function storageText() {
  const s = app.state.storage;
  if (!s || !s.supported) return t('storage.unknown');
  const status = s.persisted ? t('storage.protected') : t('storage.notProtected');
  return s.usage === null || s.usage === undefined ? status : t('storage.usage', { status, mb: megabytes(s.usage) });
}

function minutesLabel(m) {
  return m === 0 ? t('settings.immediately') : t('settings.minutes', { n: m });
}

// Kaart met vaste keuzes en "Anders" (#29). "Anders" staat open als de
// gebruiker erop tikte of als de bewaarde waarde geen vaste keuze is; dan
// verschijnt de keuzelijst met alle toegestane minuten.
function minutesChoice(id, key, iconId, label, extra = null) {
  const current = app.state.settings[key];
  const other = Boolean(ui.other[key]) || !isPreset(key, current);
  const choice = (bid, text, pressed, onclick) => el('button', {
    type: 'button', id: bid, class: 'choice', 'aria-pressed': pressed ? 'true' : 'false',
    disabled: app.state.busy, onclick,
  }, text);
  return el('section', { class: 'card setting' },
    el('div', { class: 'setting-head' }, symbol(iconId, 'lead'), el('h4', {}, label)),
    el('div', { class: 'choices', role: 'group', 'aria-label': label },
      PRESETS[key].map((m) => choice(id + '-' + m, minutesLabel(m), !other && current === m, () => {
        ui.other[key] = false;
        app.saveSetting(key, m);
      })),
      choice(id + '-other', t('settings.other'), other, () => { ui.other[key] = true; render(); })),
    other ? el('div', { class: 'setting-other' },
      el('label', { for: id }, t('settings.otherLabel')),
      minutesSelect(id, key, null)) : null,
    extra);
}

// Meer → Algemeen (#72): het vroegere scherm Instellingen.
function generalScreen() {
  return page({
    head: header({ title: t('nav.general'), back: backLink(t('nav.more'), () => goSub(null)), tools: true }),
    body: generalBody(),
    navbar: true,
  });
}

function generalBody() {
  const direct = app.state.settings['lock.awayMinutes'] === 0;
  return [
    el('h3', {}, t('settings.security')),
    minutesChoice('idle', 'lock.idleMinutes', 'i-clock', t('settings.idle')),
    minutesChoice('away', 'lock.awayMinutes', 'i-swap', t('settings.away'),
      direct ? el('p', { class: 'note warn' }, t('settings.directWarn')) : null),
    el('section', { class: 'card' }, el('ul', { class: 'list' },
      listItem('i-key', t('settings.password'), { onclick: () => goSub('password') }))),
    el('h3', {}, t('prescriber.title')),
    el('section', { class: 'card' }, el('ul', { class: 'list' },
      listItem('i-people', t('prescriber.edit'), {
        value: app.state.prescriber.name || null,
        onclick: () => goSub('prescriber'),
      }))),
    el('p', { class: 'muted' }, t('settings.encrypted')),
    el('h3', {}, t('naslag.title')),
    naslagCard(),
    medicinesCard(),
  ];
}

function toSub(name) {
  return () => goSub(name);
}

// Meer (#72, E5 #44): Acties, Instellingen en Ondersteuning.
function moreTab() {
  return [
    el('h3', {}, t('more.actions')),
    el('section', { class: 'card' }, el('ul', { class: 'list' },
      listItem('i-lock', t('more.lock'), { onclick: () => app.lock(), chevron: false }),
      listItem('i-people', t('nav.patients'), { value: String(app.state.patients.length), onclick: () => { ui.patientQuery = ''; toSub('patients')(); } }))),
    el('h3', {}, t('more.settings')),
    el('section', { class: 'card' }, el('ul', { class: 'list' },
      listItem('i-gear', t('nav.general'), { onclick: () => { ui.other = {}; toSub('general')(); } }),
      listItem('i-db', t('more.data'), { onclick: () => { app.refreshStorage(); toSub('data')(); } }))),
    el('h3', {}, t('more.support')),
    el('section', { class: 'card' }, el('ul', { class: 'list' },
      listItem('i-gauge', t('more.measure'), { onclick: toSub('measure') }),
      listItem('i-info', t('more.about'), { value: appVersion(), onclick: toSub('about') }))),
  ];
}

// Meer → Gegevens (E5, #43 en #44): back-up, opslag, logboek en de
// gevarenzone met Alles wissen.
function dataScreen() {
  return page({
    head: header({ title: t('more.data'), back: backLink(t('nav.more'), () => goSub(null)), tools: true }),
    body: [
      el('h3', {}, t('more.backupGroup')),
      el('section', { class: 'card' }, el('ul', { class: 'list' },
        listItem('i-archive', t('more.backupMake'), { value: dateTime(app.state.lastBackupAt), onclick: toSub('backup') }),
        listItem('i-filecheck', t('fileCheck.title'), {
          onclick: () => { ui.file = null; ui.unlockMode = 'password'; app.clearFileCheck(); toSub('file-check')(); },
        }))),
      el('h3', {}, t('more.storageGroup')),
      el('section', { class: 'card' }, el('ul', { class: 'list' },
        listItem('i-db', t('more.storage'), { value: storageText() }),
        listItem('i-shield', t('more.check'), { value: checkValue(), onclick: () => app.runFullCheck() }))),
      el('h3', {}, t('more.audit')),
      el('section', { class: 'card' }, el('ul', { class: 'list' },
        listItem('i-clock', t('more.audit'), {
          onclick: () => { app.say(null); app.openAuditLog(); },   // opent zelf het scherm (#79)
        }))),
      el('section', { class: 'danger-zone', 'aria-labelledby': 'danger-zone' },
        el('h3', { id: 'danger-zone' }, t('more.danger')),
        el('section', { class: 'card' }, el('ul', { class: 'list' },
          listItem('i-trash', t('more.erase'), { danger: true, onclick: toSub('erase') })))),
    ],
    navbar: true,
  });
}

function appVersion() {
  return (sw.info && sw.info.version) || '0.0.0';
}

// Alleen downloaden (0.4.2): Delen via het deelmenu mislukte op de OnePlus
// in de proef van D1 (0.4.0); uitzoeken in issue #30. Onder 0.3.0 vergrendelde
// het deelmenu de app (proef taak 7).
function downloadBackup() {
  const b = app.backupForDownload();
  if (!b) return;
  app.backupSaved(b.id);
  const url = URL.createObjectURL(new Blob([b.text], { type: 'application/octet-stream' }));
  const a = el('a', { href: url, download: b.name, hidden: true });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60 * 1000);
}

// Het back-upscherm verlaten (terug, of een tab). Is het bestand nog niet
// gedownload, dan eerst één waarschuwing (review PR #23 P1-2).
function leaveBackup(then) {
  if (!app.leaveBackup()) { render(); return; }
  then();
}

// Na downloaden: alleen de laatste vier bewaren (#19), met de datum
// van de vorige back-up zodat zichtbaar is welke bestanden weg kunnen.
function cleanupNote(b) {
  if (!b.confirmed) return null;
  const text = b.previousAt === null
    ? t('backup.cleanupFirst')
    : t('backup.cleanup', { when: dateTime(b.previousAt) });
  return el('p', { class: 'note', role: 'status' }, text);
}

// Na downloaden: het vinkje "Het bestand staat op de afgesproken plek" (#24,
// besluit X2). Eén keer; daarna vast (een bevestiging staat in het logboek).
function confirmPanel(b) {
  return el('section', { class: 'card confirm-panel' },
    el('label', { class: 'check' },
      el('input', {
        id: 'backup-confirm', type: 'checkbox', checked: b.confirmed, disabled: b.confirmed || app.state.busy,
        'aria-describedby': 'backup-confirm-hint',
        onchange: async (event) => {
          event.target.checked = false;
          app.say(null);
          await app.confirmBackup(b.id);
          render();
        },
      }),
      el('span', {}, t('backup.confirm'))),
    el('p', { class: 'hint', id: 'backup-confirm-hint' }, b.confirmed
      ? t('backup.confirmedHint', { when: dateTime(app.state.backupConfirmedAt) })
      : t('backup.confirmHint')));
}

function backupScreen() {
  const b = app.state.backup;
  return page({
    head: header({
      title: t('backup.title'), tools: true,
      back: backLink(t('more.data'), () => leaveBackup(() => { app.closeBackup(); goSub('data'); })),
    }),
    body: [
      el('p', {}, t('backup.text')),
      el('section', { class: 'card' }, el('dl', { class: 'kv-list' },
        el('div', { class: 'kv' }, el('dt', {}, t('backup.last')), el('dd', {}, dateTime(app.state.lastBackupAt))),
        el('div', { class: 'kv' }, el('dt', {}, t('backup.confirmedAt')), el('dd', {}, app.state.backupConfirmedAt === null
          ? el('span', { class: 'warn-text' }, t('backup.notConfirmed'))
          : dateTime(app.state.backupConfirmedAt))))),
      el('p', { class: 'muted' }, t('backup.policy')),
      b ? [
        el('section', { class: 'card' }, el('p', { class: 'hash' }, t('backup.file', { name: b.name, size: fileSize(b.bytes) }))),
        button(t('backup.download'), downloadBackup, 'primary'),
        el('p', { class: 'muted' }, t('backup.afterDownload')),
        b.saved ? confirmPanel(b) : el('p', { class: 'muted' }, t('backup.notSavedYet')),
        cleanupNote(b),
      ] : button(t('backup.make'), () => app.makeBackup({ appVersion: appVersion() }), 'primary'),
    ],
    navbar: true,
  });
}

function changePasswordScreen() {
  const recovery = ui.unlockMode === 'recovery';
  return page({
    head: header({
      title: t('settings.password'), tools: true,
      back: backLink(t('nav.general'), () => goSub('general')),
    }),
    body: form(() => {
      const current = recovery ? { recoveryKey: value('cur') } : { password: value('cur') };
      app.changePassword(current, value('pw1'), value('pw2'));
    },
    field('cur', recovery ? t('unlock.recoveryLabel') : t('password.current'),
      recovery ? textInput('cur') : passwordInput('cur', 'current-password')),
    secretModeToggle(),
    newPasswordFields(t('password.oldBackups')),
    submit(t('common.save'))),
    navbar: true,
  });
}

function shortHash(hash) {
  return hash ? hash.slice(0, 8) : '';
}

function groupedHash(hash) {
  return hash ? hash.match(/.{1,8}/g).join(' ') : '—';
}

function swStatusText() {
  switch (sw.status) {
    case 'installing': return t('sw.installing');
    case 'ready': return t('sw.ready');
    case 'unsupported': return t('sw.unsupported');
    default: return t('sw.error');
  }
}

function aboutScreen() {
  const info = sw.info || { version: '—', codeHash: '' };
  return page({
    head: header({
      title: t('more.about'), tools: true,
      back: backLink(t('nav.more'), () => goSub(null)),
    }),
    body: [
      el('section', { class: 'card' },
        el('dl', {},
          el('dt', {}, t('about.version')), el('dd', {}, t('about.devVersion', { version: info.version })),
          el('dt', {}, t('about.codeHash')), el('dd', { class: 'hash', title: shortHash(info.codeHash) }, groupedHash(info.codeHash)),
          el('dt', {}, t('about.status')), el('dd', {}, swStatusText()))),
      el('p', { class: 'muted' }, t('about.compare')),
      button(t('update.check'), checkForUpdate, '', { disabled: !registration }),
      sw.updateStatus ? el('p', { class: 'muted', role: 'status' }, sw.updateStatus) : null,
      lawListsCard(),
      installCard(),
    ],
    navbar: true,
  });
}

function auditLabel(e) {
  if (e.action === 'unlock_failed') return t('audit.detail.failedCount', { n: e.detail });
  const special = AUDIT_DETAIL_TEXT[e.action + ':' + e.detail];
  return special ? t(special) : t(AUDIT_TEXT[e.action] || k('audit.action.unknown'));
}

// Technische regel voor debugging en forensisch onderzoek: volgnummer,
// schrijfsleutel, soort en versie, het begin van het record-id en de detailcode.
function auditTech(e) {
  const parts = ['#' + e.seq, 'kid ' + e.kid];
  if (e.kind) parts.push(e.kind + (e.version ? ' v' + e.version : ''));
  if (e.record_id) parts.push(e.record_id.slice(0, 8));
  if (e.detail !== null && e.detail !== undefined) parts.push(e.action + ':' + e.detail);
  return parts.join(' · ');
}

// Regels van het auditlog of het dossierlog: tijd, wat, uitkomst, techniek.
function logList(entries, labelOf) {
  return el('section', { class: 'card' }, el('ol', { class: 'list log' },
    entries.map((e) => el('li', {},
      el('span', { class: 'when' }, dateTime(Date.parse(e.ts))),
      el('span', { class: e.result === 'ok' ? 'label' : 'label danger-text' },
        labelOf(e), e.result !== 'ok' ? ' (' + t(AUDIT_RESULT[e.result]) + ')' : ''),
      el('span', { class: 'tech hash' }, auditTech(e))))));
}

function auditScreen() {
  const log = app.state.audit;
  const entries = log ? log.entries : [];
  return page({
    head: header({
      title: t('more.audit'), tools: true,
      back: backLink(t('more.data'), () => goSub('data')),
    }),
    body: [
      el('p', { class: 'muted' }, t('audit.text')),
      !log ? el('p', { role: 'status' }, t('common.busy')) : logList(entries, auditLabel),
      log && log.next !== null ? button(t('audit.more'), () => app.moreAuditLog()) : null,
      log && log.next === null ? el('p', { class: 'muted' }, t('audit.end', { n: entries.length })) : null,
    ],
    navbar: true,
  });
}

function checkMeasureItem(size, i) {
  const r = app.state.checkMeasurements[i];
  return listItem(null, t('measure.checkSize', { audit: count(size.auditRows), records: count(size.recordVersions) }), {
    value: r ? t('measure.checkResult', { full: seconds(r.fullMs, 2), quick: seconds(r.quickMs, 2), build: seconds(r.buildMs) })
      : t('measure.notYet'),
    onclick: () => app.measureCheck(i),
  });
}

function backupMeasureItem(mib) {
  const r = app.state.backupMeasurements[mib];
  let val = t('measure.notYet');
  if (r && r.error) val = t('measure.backupFailed', { name: r.error });
  else if (r) val = t('measure.backupResult', { write: seconds(r.writeMs), read: seconds(r.readMs), mb: megabytes(r.bytes) });
  return listItem(null, t('measure.backupSize', { mb: mib }), { value: val, onclick: () => app.measureBackup(mib) });
}

function patientMeasureItem(size) {
  const r = app.state.patientMeasurements[size];
  return listItem(null, t('measure.patientsSize', { n: count(size) }), {
    value: r ? t('measure.patientsResult', { read: seconds(r.readMs, 2), create: seconds(r.createMs, 2) }) : t('measure.notYet'),
    onclick: () => app.measurePatientCount(size),
  });
}

function medicineMeasureItem() {
  const r = app.state.medicineMeasurement;
  if (!app.state.medicines) return listItem(null, t('measure.medicinesNone'), {});
  return listItem(null, t('measure.medicinesSize', { n: count(app.state.medicines.count) }), {
    value: r ? t('measure.medicinesResult', { open: seconds(r.openMs, 2), search: count(Math.round(r.searchMs * 10) / 10) }) : t('measure.notYet'),
    onclick: () => app.measureMedicines(),
  });
}

function measureScreen() {
  const m = app.state.measurements;
  return page({
    head: header({
      title: t('more.measure'), tools: true,
      back: backLink(t('nav.more'), () => goSub(null)),
    }),
    body: [
      el('p', {}, t('measure.text')),
      el('section', { class: 'card' }, el('ul', { class: 'list' },
        MEASURE_ITERATIONS.map((n) => listItem(null, t('measure.rounds', { n: count(n) }), {
          value: m[n] !== undefined ? t('measure.result', { s: seconds(m[n]) }) : t('measure.notYet'),
          onclick: () => app.measure(n),
        })))),
      el('p', { class: 'muted' }, t('measure.note')),
      el('h3', {}, t('measure.checkTitle')),
      el('p', {}, t('measure.checkText')),
      el('section', { class: 'card' }, el('ul', { class: 'list' }, MEASURE_CHECK_SIZES.map(checkMeasureItem))),
      el('p', { class: 'muted' }, t('measure.checkNote')),
      el('h3', {}, t('measure.backupTitle')),
      el('p', {}, t('measure.backupText')),
      el('section', { class: 'card' }, el('ul', { class: 'list' }, MEASURE_BACKUP_MIB.map(backupMeasureItem))),
      el('p', { class: 'muted' }, t('measure.backupNote')),
      el('h3', {}, t('measure.patientsTitle')),
      el('p', {}, t('measure.patientsText')),
      el('section', { class: 'card' }, el('ul', { class: 'list' }, MEASURE_PATIENTS.map(patientMeasureItem))),
      el('h3', {}, t('measure.medicinesTitle')),
      el('p', {}, t('measure.medicinesText')),
      el('section', { class: 'card' }, el('ul', { class: 'list' }, medicineMeasureItem())),
    ],
    navbar: true,
  });
}

function eraseScreen(halted) {
  return page({
    head: header({
      title: t('erase.title'),
      back: backLink(halted ? t('halt.back') : t('more.data'), () => goSub(halted ? null : 'data')),
    }),
    body: form(() => app.eraseAll(value('erase')),
      el('p', { class: 'note warn' }, t('erase.warning')),
      field('erase', t('erase.label', { word: ERASE_WORD }), textInput('erase', {}, false)),
      submit(t('erase.submit'), 'danger'),
      button(t('common.cancel'), () => goSub(halted ? null : 'data'), 'link')),
  });
}

function haltedScreen() {
  if (app.state.work.sub === 'erase') return eraseScreen(true);
  const code = app.state.haltCode;
  return page({
    head: header({ title: t('halt.title'), chip: t('halt.chip') }),
    body: [
      el('p', { class: 'note warn' }, t('halt.found', { code }), ' ', t(HALT_TEXT[code] || k('halt.code.unknown'))),
      HALT_CHECK[app.state.haltCheck] ? el('p', { class: 'muted' }, t(HALT_CHECK[app.state.haltCheck])) : null,
      el('p', {}, t('halt.text')),
      el('p', { class: 'muted' }, t('halt.options')),
      button(t('common.lock'), () => app.lock(), 'primary'),
      button(t('halt.erase'), () => goSub('erase')),
    ],
  });
}

// Weergave van elk laadscherm uit screens.js; een test controleert dat ze
// er allemaal staan.
const LOADED_VIEWS = Object.freeze({
  audit: () => auditScreen(),
  'dossier-log': () => dossierLogScreen(),
  versions: () => versionsScreen(),
});

function loadedView(tab, sub, patient) {
  const screen = loadedScreen(sub);
  if (!screen || screen.tab !== tab || (PATIENT_SUBS.has(sub) && !patient)) return null;
  return LOADED_VIEWS[sub]();
}

function readyScreen() {
  const { tab, sub } = app.state.work;
  const patient = openPatient();
  if (sub === 'search') return searchScreen();
  const loaded = loadedView(tab, sub, patient);
  if (loaded) return loaded;
  if (tab === 'more') {
    if (sub === 'patients') return allPatientsScreen();
    if (sub === 'patient-new') return patientFormScreen('new');
    if (sub === 'general') return generalScreen();
    if (sub === 'password') return changePasswordScreen();
    if (sub === 'prescriber') return prescriberEditScreen();
    if (sub === 'data') return dataScreen();
    if (sub === 'backup') return backupScreen();
    if (sub === 'file-check') return fileCheckScreen();
    if (sub === 'erase') return eraseScreen(false);
    if (sub === 'about') return aboutScreen();
    if (sub === 'measure') return measureScreen();
    return page({ head: header({ title: t('nav.more'), back: backLink(t('search.title'), toSearchStart), tools: true }), body: moreTab(), navbar: true });
  }
  if (tab === 'soep') return laterScreen('soep', k('soep.emptyTitle'), k('soep.emptyText'));
  if (tab === 'recept') return medicationScreen();
  if (sub === 'destroyed' && app.state.destroyedNumber) return destroyedScreen();
  if (!patient) return searchScreen();
  if (sub === 'patient-data') return patientDataScreen();
  if (sub === 'patient-edit') return patientFormScreen('edit');
  if (sub === 'item' && app.openItem()) return itemScreen();
  if (sub === 'item-form' && app.state.itemForm) return itemFormScreen();
  if (sub === 'destroy') return destroyScreen();
  if (sub === 'overview') return overviewScreen();
  return dossierScreen();
}

// --- Tekenen ----------------------------------------------------------------------------

function view() {
  const s = app.state;
  if (!signatureFormVisible() && (ui.sig.strokes.length || ui.sig.pending || ui.sig.editing || ui.sig.working)) {
    resetSignature();
  }
  switch (s.view) {
    case 'starting': return startingScreen();
    case 'already-open': return alreadyOpenScreen();
    case 'error': return errorScreen();
    case 'locking': return lockingScreen();
    case 'locked': return lockedScreen();
    case 'recovery-password': return recoveryPasswordScreen();
    case 'halted': return haltedScreen();
    case 'ready': return readyScreen();
    case 'prescriber': return prescriberSetupScreen();
    case 'onboarding':
      switch (s.step) {
        case 'password': return onboardingPassword();
        case 'key': return onboardingKey();
        case 'check': return onboardingCheck();
        case 'done': return onboardingDone();
        case 'restore': return onboardingRestore();
        case 'restored': return onboardingRestored();
        default: return onboardingIntro();
      }
    default: return startingScreen();
  }
}

// Welk formulier staat er? Ander formulier: geen invoer terugzetten (review
// PR #23, tweede ronde: Ontgrendelen en Back-up controleren delen veld-id's).
let lastFormKey = null;

function formKey() {
  const s = app.state;
  return [s.view, s.step, s.work.tab, s.work.sub, ui.lockedMode, ui.unlockMode].join('|');
}

// Invoer bewaren bij opnieuw tekenen (bijvoorbeeld een melding van de
// service worker tijdens het typen), behalve direct na versturen.
function render() {
  if (app.state.view === 'locked') quietUpdateCheck();
  if (app.state.view !== 'ready' || app.state.work.sub !== 'overview' || ui.printAsk) allowPrint(false);
  const focused = document.activeElement && document.activeElement.id;
  const caret = collectCaret(document.activeElement);   // cursor in het veld met focus (#62)
  const saved = ui.clearInputs ? new Map() : collectInputs(root.querySelectorAll('input[id]'), lastFormKey);
  const scroll = collectScroll(root.querySelector('.inner'), lastFormKey);
  replace(root, view());
  // Werkvelden uit de werkstand (stap D1); de invoer van dit moment gaat voor.
  const form = app.state.work.form;
  if (form) {
    for (const input of root.querySelectorAll('input[data-work]')) {
      if (isWorkField(input) && Object.prototype.hasOwnProperty.call(form.fields, input.id)) input.value = form.fields[input.id];
    }
  }
  lastFormKey = formKey();
  restoreInputs(saved, root.querySelectorAll('input[id]'), lastFormKey);
  // Vóór de focus: een veld met focus schuift zo nodig daarna in beeld.
  restoreScroll(scroll, root.querySelector('.inner'), lastFormKey);
  if (!app.state.busy) ui.clearInputs = false;
  const target = (focused && document.getElementById(focused)) || root.querySelector('[role="alert"]');
  if (target && typeof target.focus === 'function' && target.tagName !== 'P') {
    target.focus();
    restoreCaret(caret, target);
  }
  document.title = t('app.name');
}

// Alleen velden met data-work gaan in de werkstand, en nooit een
// wachtwoordveld; passwordInput en textInput (herstelsleutel) zetten
// data-work niet.
function isWorkField(input) {
  return input.dataset.work !== undefined && !isSecretInput(input) && input.type !== 'file' && Boolean(input.id);
}

root.addEventListener('input', (event) => {
  const input = event.target;
  if (input instanceof HTMLInputElement && isWorkField(input)) app.setWorkField(input.id, input.value);
});

app.subscribe(() => render());
render();
app.start();
initServiceWorker();
