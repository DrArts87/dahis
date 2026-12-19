// Start van de app: vergrendelen bij verbergen, de keuze van het scherm en
// het tekenen. De schermen staan in views/, de service worker in update.js en
// de toestand van kluis en opslag in controller.js. Teksten: i18n/nl.js.
import './frame.js';
import { replace, collectInputs, restoreInputs, clearSecretInputs, isSecretInput, collectScroll, restoreScroll, collectCaret, restoreCaret } from './dom.js';
import { t } from './i18n.js';
import { PATIENT_SUBS, loadedScreen, loadedTab } from './screens.js';
import { AppController } from './controller.js';
import { app, bindViews, k, root, ui } from './views/context.js';
import { allowPrint, backLink, header, openPatient, page, toSearchStart } from './views/common.js';
import { destroyScreen, destroyedScreen, dossierLogScreen, dossierScreen, itemFormScreen, itemScreen, laterScreen, overviewScreen, patientDataScreen, versionsScreen } from './views/dossier.js';
import { medicationScreen } from './views/medication.js';
import { aboutScreen, auditScreen, backupScreen, changePasswordScreen, dataScreen, eraseScreen, generalScreen, measureScreen, moreTab } from './views/more.js';
import { allPatientsScreen, patientFormScreen, searchScreen } from './views/patients.js';
import { prescriberEditScreen, prescriberSetupScreen, resetSignature, signatureFormVisible } from './views/prescriber.js';
import { alreadyOpenScreen, errorScreen, fileCheckScreen, haltedScreen, lockedScreen, lockingScreen, onboardingCheck, onboardingDone, onboardingIntro, onboardingKey, onboardingPassword, onboardingRestore, onboardingRestored, recoveryPasswordScreen, startingScreen } from './views/unlock.js';
import { initServiceWorker, quietUpdateCheck } from './update.js';

bindViews(new AppController(), render);

// De beslissingen staan in de controller: wachttijd na wisselen
// van app in 'ready', anders direct; inactiviteit; pagehide altijd.
for (const type of ['pointerdown', 'keydown', 'input', 'touchstart', 'wheel']) {
  window.addEventListener(type, () => app.activity(), { capture: true, passive: true });
}

// Bij verbergen eerst geheime invoer wissen, in elke toestand; daarna beslist de controller over vergrendelen.
//
// Afdekken: Android maakt het voorbeeld in Recente apps zodra de app naar
// de achtergrond gaat, vóór vergrendelen of herladen. Daarom eerst de inhoud verbergen; bij terugkomen binnen de wachttijd
// weer tonen. Een web-app kan het voorbeeld niet blokkeren; of Android de
// afgedekte pagina vastlegt, blijkt uit de proef.
function cover(on) {
  document.body.classList.toggle('covered', on);
}

// Overgangen van de app, één functie per overgang;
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

// Weergave van elk laadscherm uit screens.js; een test controleert dat ze
// er allemaal staan.
const LOADED_VIEWS = Object.freeze({
  audit: () => auditScreen(),
  'dossier-log': () => dossierLogScreen(),
  versions: () => versionsScreen(),
});

function loadedView(tab, sub, patient) {
  const screen = loadedScreen(sub);
  if (!screen || loadedTab(screen, screen.target(app.state)) !== tab || (PATIENT_SUBS.has(sub) && !patient)) return null;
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
  if (tab === 'medication') return medicationScreen();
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

// Welk formulier staat er? Ander formulier: geen invoer terugzetten
// (Ontgrendelen en Back-up controleren delen veld-id's).
let lastFormKey = null;

// Blijft de vrijgave voor het afdrukken staan? Alleen op het scherm dat de
// regel `print` schreef: het overzicht na bevestigen, het receptscherm na
// het opslaan van het recept, de behandeling bij opnieuw afdrukken.
function printAllowed() {
  const s = app.state;
  if (s.view !== 'ready') return false;
  if (s.work.sub === 'overview') return !ui.printAsk;
  if (s.work.sub === 'med-prescription') return Boolean(s.medRx && s.medRx.printed);
  if (s.work.sub === 'med-treatment') return Boolean(s.medReprint);
  return false;
}

function formKey() {
  const s = app.state;
  return [s.view, s.step, s.work.tab, s.work.sub, ui.lockedMode, ui.unlockMode].join('|');
}

// Invoer bewaren bij opnieuw tekenen (bijvoorbeeld een melding van de
// service worker tijdens het typen), behalve direct na versturen.
function render() {
  if (app.state.view === 'locked') {
    quietUpdateCheck();
    ui.medicineMode = 'generic';   // de keuze Generiek | Product geldt tot vergrendelen
    ui.countsConfirm = false;
  }
  if (!printAllowed()) allowPrint(false);
  const focused = document.activeElement && document.activeElement.id;
  const caret = collectCaret(document.activeElement);   // cursor in het veld met focus
  const saved = ui.clearInputs ? new Map() : collectInputs(root.querySelectorAll('input[id]'), lastFormKey);
  const scroll = collectScroll(root.querySelector('.inner'), lastFormKey);
  replace(root, view());
  // Werkvelden uit de werkstand; de invoer van dit moment gaat voor.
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
