// Gedeelde onderdelen van de schermen: getallen en datums, velden en
// formulieren, kop, lint, schermwissels, logboekregels en kaarten.
import { el, symbol, picture } from '../dom.js';
import { t } from '../i18n.js';
import { MIN_PASSWORD_LENGTH, MAX_BACKUP_BYTES } from '../crypto.js';
import { EARLIEST_DATE, formatDate } from '../fields.js';
import { LISTS_VERSION, LISTS_SOURCES } from '../wetlijsten.js';
import { app, k, render, root, ui } from './context.js';
import { activateUpdate, install, sw } from '../update.js';

const SUCCESS = new Set([
  k('recovery.done'), k('password.changed'), k('settings.saved'), k('check.ok'), k('backup.ready'), k('backup.confirmedDone'), k('fileCheck.ok'),
  k('prescriber.saved'), k('patient.saved'), k('patient.updated'),
  k('med.saved'), k('med.changed'), k('med.stopped'), k('med.corrected'),
]);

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

// Lint: Dossier, SOEP en Medicatie gaan over de
// geopende patiënt; zonder patiënt zijn ze vervaagd en werken ze niet. Meer
// werkt altijd.
export const NAV = [
  { tab: 'dossier', icon: 'i-person', label: k('nav.dossier'), patient: true },
  { tab: 'soep', icon: 'i-soep', label: k('nav.soep'), patient: true },
  { tab: 'medication', icon: 'i-capsule', label: k('nav.medication'), patient: true },
  { tab: 'more', icon: 'i-more', label: k('nav.more'), patient: false },
];

// Aantallen met punt als duizendtal-scheiding (nl-NL); één formatter.
const COUNT_FORMAT = new Intl.NumberFormat('nl-NL');

export function count(value) {
  return COUNT_FORMAT.format(value);
}

function number(value, digits = 1) {
  return new Intl.NumberFormat('nl-NL', { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(value);
}

export function seconds(ms, digits = 1) {
  return number(ms / 1000, digits);
}

export function dateTime(ms) {
  if (ms === null || ms === undefined) return t('check.never');
  return new Intl.DateTimeFormat('nl-NL', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(ms));
}

// "sinds" voor wat al geldt (vandaag of eerder), "vanaf" voor wat nog moet beginnen.
export function sinceOrFrom(iso, today = app.today()) {
  return t(iso > today ? k('date.from') : k('date.since'), { date: formatDate(iso) });
}

export function lastCheckText() {
  const when = dateTime(app.state.lastFullCheckAt);
  const ms = app.state.lastCheckMs;
  return ms === null || ms === undefined ? when : t('check.withDuration', { when, s: seconds(ms, 2) });
}

function checkingNote() {
  if (!app.state.checking) return null;
  return el('p', { class: 'note', role: 'status' }, t('check.running'));
}

export function megabytes(bytes) {
  return number(bytes / (1024 * 1024), 1);
}

// Grenzen die in meldingen staan, uit dezelfde constanten als de controle
// (E): een tekst kan zo niet achterlopen op de regel.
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

export function button(label, onclick, cls = '', extra = {}) {
  return el('button', Object.assign({ type: 'button', class: 'btn ' + cls, onclick, disabled: app.state.busy }, extra), label);
}

export function submit(label, cls = 'primary') {
  return el('button', { type: 'submit', class: 'btn ' + cls, disabled: app.state.busy }, app.state.busy ? t('common.busy') : label);
}

export function field(id, label, input, hint) {
  return [
    el('label', { for: id }, label),
    input,
    hint ? el('p', { class: 'hint', id: id + '-hint' }, hint) : null,
  ];
}

// --- Formuliervelden ---------------------------------------

// Hint of foutmelding onder een veld: {described, node}. `error` is de al
// vertaalde fouttekst (rood), anders `hint`; zonder beide geen regel.
export function hintFor(id, error, hint) {
  const described = error || hint ? id + '-hint' : null;
  return {
    described,
    node: described ? el('p', { class: error ? 'hint error' : 'hint', id: id + '-hint' }, error || hint) : null,
  };
}

// Tekstveld van een formulier met label, hint of foutmelding en aria;
// het telt mee in de werkstand (data-work). `props` vult aan of overschrijft.
export function formInput(id, label, { value, error = null, hint = null, props = {} } = {}) {
  const h = hintFor(id, error, hint);
  return [
    label ? el('label', { for: id }, label) : null,
    el('input', Object.assign({
      id, name: id, type: 'text', 'data-work': '', spellcheck: 'false', value,
      'aria-invalid': error ? 'true' : null, 'aria-describedby': h.described,
    }, props)),
    h.node,
  ];
}

// Fouttekst bij een sleutel uit een vaste lijst, anders de algemene tekst.
export function knownError(list, fallback) {
  return (key) => limitText(list.includes(key) ? key : fallback);
}

// De afdrukweergave staat alleen open tussen de regel `print` in het
// logboek en het sluiten van het afdrukvenster (of het verlaten van het
// scherm); anders geeft afdrukken een leeg blad. app.js trekt de vrijgave in
// bij elk ander scherm (printAllowed).
// Tabbladen boven een scherm: tekst met een streep onder het actieve.
// `tabs`: [[waarde, tekstsleutel]].
export function tabBar(tabs, current, select) {
  return el('div', { class: 'tabs', role: 'tablist' }, tabs.map(([value, label]) => el('button', {
    type: 'button', role: 'tab', class: value === current ? 'tab on' : 'tab', 'aria-selected': String(value === current),
    onclick: () => { if (value !== current) select(value); },
  }, t(label))));
}

// Een keuze uit een paar standen naast elkaar (Generiek | Product, 1–4 of
// n): knoppen met aria-pressed, geen tabbladen, want de inhoud eronder
// blijft hetzelfde scherm.
// `plain`: de teksten staan er al (getallen), niet via t(). Een derde
// element per keuze is de naam voor de schermlezer als de tekst kort is (n).
// `error`: de id van de foutmelding; de eerste knop krijgt dan de focus.
export function segmented(options, current, select, label, { plain = false, error = null } = {}) {
  return el('div', { class: 'segmented', role: 'group', 'aria-label': label, 'aria-describedby': error },
    options.map(([value, text, aria], i) => el('button', {
      type: 'button', class: value === current ? 'on' : null, 'aria-pressed': String(value === current), 'aria-label': aria || null,
      'aria-invalid': error && i === 0 ? 'true' : null,
      onclick: () => { if (value !== current) select(value); },
    }, plain ? text : t(text))));
}

export function allowPrint(on) {
  document.body.classList.toggle('print-ok', on);
}

// Het afdrukvenster voor scherm `sub`, als dat nog open is; de regel `print`
// staat dan al in het logboek. `after` volgt op het sluiten van het venster.
export function openPrintDialog(sub, after = null) {
  if (app.state.work.sub !== sub) return false;
  allowPrint(true);
  globalThis.addEventListener('afterprint', () => { allowPrint(false); if (after) after(); }, { once: true });
  app.armPicker();   // het afdrukvenster kan de app naar de achtergrond sturen
  globalThis.print();   // de uitzondering vervalt vanzelf na PICKER_ARM_MS
  return true;
}

// Waarde van een veld (`prefix` + naam) uit de werkstand, anders de
// beginwaarde; een vlag als 'true' of 'false'.
export function workValue(prefix, name, start, flags = []) {
  const form = app.state.work.form;
  const id = prefix + name;
  if (form && Object.prototype.hasOwnProperty.call(form.fields, id)) return form.fields[id];
  if (flags.includes(name)) return start[name] ? 'true' : 'false';
  const v = start[name];
  return v === undefined || v === null ? '' : String(v);
}

// Na een mislukte opslag het eerste foute veld in beeld.
export function focusFirstError() {
  const bad = root.querySelector('[aria-invalid="true"]');
  if (bad) bad.focus();
}

export function passwordInput(id, autocomplete) {
  return el('input', {
    id, name: id, type: 'password', autocomplete, required: true, 'data-secret': '',
    autocapitalize: 'off', spellcheck: 'false', 'aria-describedby': id + '-hint',
  });
}

// Nieuw wachtwoord met herhaling; de minimale lengte komt uit crypto.js,
// zodat de hint en de controle nooit uiteenlopen.
export function newPasswordFields(repeatHint = null) {
  return [
    field('pw1', t('password.new'), passwordInput('pw1', 'new-password'), t('password.minimum', { min: MIN_PASSWORD_LENGTH })),
    field('pw2', t('password.repeat'), passwordInput('pw2', 'new-password'), repeatHint),
  ];
}

// Tekstveld; standaard geheim (herstelsleutel, groepen): gewist bij
// verbergen en nooit in de werkstand.
export function textInput(id, extra = {}, secret = true) {
  return el('input', Object.assign({
    id, name: id, type: 'text', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false',
    'data-secret': secret ? '' : null,
  }, extra));
}

// Verborgen bestandsveld. De kiezer opent buiten de app; zodra hij dicht is
// (gekozen of geannuleerd) vervalt de uitzondering op vergrendelen die
// armPicker gaf. `onFile` krijgt het bestand of null en
// het veld zelf. Het openen (armPicker) regelt de aanroeper: soms op het
// veld, soms op het label.
export function filePicker(id, attrs, onFile) {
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
export function fileInput() {
  const f = ui.file;
  return [
    el('p', { class: 'field-label' }, t('file.choose')),
    filePicker('file', {
      name: 'file', class: 'file-hidden', disabled: app.state.busy,
      onclick: () => app.armPicker(),   // vanuit Meer → Gegevens: niet meteen vergrendelen
    }, (file) => {
      ui.file = file;
      app.clearFileCheck();   // geen uitslag van een ander bestand tonen
      render();
    }),
    el('label', { for: 'file', class: app.state.busy ? 'btn file-btn disabled' : 'btn file-btn' },
      f ? t('file.other') : t('file.pick')),
    el('p', { class: f ? 'card file-chosen' : 'card file-chosen none', role: 'status' },
      f ? t('file.chosen', { name: f.name, size: fileSize(f.size) }) : t('file.notChosen')),
  ];
}

export function fileSize(bytes) {
  return bytes < 1024 * 1024 ? t('file.kb', { kb: number(bytes / 1024, 0) }) : t('file.mb', { mb: megabytes(bytes) });
}

export function chooseFileFirst() {
  if (ui.file) return true;
  app.say('file.none');
  return false;
}

// Wachtwoord of herstelsleutel, met wisselknop (ui.unlockMode).
export function secretField(id) {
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
export function secretModeToggle() {
  const recovery = ui.unlockMode === 'recovery';
  return button(recovery ? t('unlock.usePassword') : t('unlock.useRecovery'), () => {
    ui.unlockMode = recovery ? 'password' : 'recovery';
    app.say(null);
    render();
  }, 'link');
}

export function secretValue(id) {
  return ui.unlockMode === 'recovery' ? { recoveryKey: value(id) } : { password: value(id) };
}

export function value(id) {
  const node = document.getElementById(id);
  return node ? node.value : '';
}

// Formulier: Enter verstuurt, de pagina navigeert nooit.
export function form(onsubmit, ...children) {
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
// `lead`: [tekst, handeling] van een knop vóór Opslaan, die dan de
// hoofdknop is (zoals Opslaan met recept); Opslaan wordt dan secundair.
export function editForm(save, groups, cancel, lead = null) {
  const busy = app.state.busy;
  return el('form', {
    novalidate: true,
    onsubmit: (event) => { event.preventDefault(); if (!busy) save(); },
  }, groups,
  lead ? button(lead[0], () => { if (!app.state.busy) lead[1](); }, 'primary', { disabled: busy }) : null,
  el('button', { type: 'submit', class: lead ? 'btn secondary' : 'btn primary', disabled: busy }, busy ? t('common.busy') : t('common.save')),
  button(t('common.cancel'), cancel, 'secondary'));
}

// Terug-icoon in de kop: rond, zonder tekst; `aria` zegt waarheen.
export function backLink(label, onclick, aria = null) {
  return { aria: aria || (label === t('common.back') ? label : t('nav.backTo', { where: label })), onclick };
}

// Kop met vaste hoogte: links de titel, rechts naast elkaar het
// terug-icoon en het loepje. In de werkstand staan beide er altijd; niet van
// toepassing = vervaagd en uitgeschakeld, net als het lint. Daaronder de
// patiëntregel of een lege regel. Buiten de werkstand alleen terug, als dat er is.
export function header({ title, sub, subClass, back, chip, tools = false }) {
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

// --- Schermwissels -------------------------------------------

// De gebruiker gaat naar een ander scherm (terug, menu, lint): de melding van
// het vorige scherm vervalt, in dezelfde set() als het nieuwe scherm. Na een
// handeling (opslaan) blijft de melding staan: dan app.showScreen.
export function go(tab, sub = null) {
  app.navigate(tab, sub);
}

export function goSub(sub) {
  app.navigate(app.state.work.tab, sub);
}

// Het loepje: zoekscherm openen; terug brengt je naar het scherm van nu.
function goSearch() {
  leaveBackup(() => {
    ui.beforeSearch = app.currentScreen();
    ui.patientQuery = '';
    app.closeBackup();
    goSub('search');            // laat Dossier log, Logboek en versies los
  });
}

// Terug op Meer: naar het zoekscherm, zonder terug naar Meer.
export function toSearchStart() {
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

export function onTab() {
  ui.other = {};
  if (app.state.work.tab === 'more') app.refreshStorage();
}

// Knop over de hele regel van een lijst. Een regel die opent of dichtklapt
// (`expanded` true of false) blijft ook tijdens een handeling bruikbaar;
// een regel die naar een ander scherm of gegeven gaat niet.
// `pressed`: een regel die je kiest (true/false), zoals een recept om
// opnieuw af te drukken.
export function rowButton(onclick, content, expanded = null, { pressed = null } = {}) {
  return el('button', {
    type: 'button', class: 'row-btn',
    'aria-expanded': expanded === null ? null : String(expanded),
    'aria-pressed': pressed === null ? null : String(pressed),
    disabled: expanded === null ? app.state.busy : null,
    onclick,
  }, content);
}

export function listItem(iconId, label, { value: val, onclick, danger, chevron = true, control } = {}) {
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
export function page({ head, body, navbar = false, green = false }) {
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
// `print`.
function printBlocked() {
  return el('p', { class: 'print-blocked' }, t('overview.printBlocked'));
}

export function heroPage(title, ...children) {
  return el('div', { class: 'shell green' },
    picture('fern', 'fern fern-hero'),
    el('main', { class: 'content' },
      el('div', { class: 'inner' },
        el('div', { class: 'hero' }, symbol('logo-w', 'mark'), el('h1', {}, title)),
        updateBanner(), children, checkingNote(), messageBox())),
    printBlocked());
}

// Bronnen van de wetlijsten (wetlijsten.js): welke wettekst en welke toestand.
export function lawListsCard() {
  return el('section', { class: 'card' },
    el('h3', {}, t('about.lawLists', { version: LISTS_VERSION })),
    el('ul', {}, LISTS_SOURCES.map((s) => el('li', {}, s))),
    el('p', { class: 'muted' }, t('about.lawListsNote')));
}

export function installCard() {
  if (sw.standalone) return null;
  return el('section', { class: 'card' },
    el('h3', {}, t('install.title')),
    sw.installPrompt
      ? button(t('install.button'), install, 'primary')
      : el('p', { class: 'muted' }, t('install.hint')));
}

export function openPatient() {
  return app.patientById(app.state.openPatientId);
}

// Kaart voor een naslagbestand (geneesmiddelen, ICPC): kop, stand, kiezer en
// uitleg. Zonder geladen bestand is de kiesknop de hoofdknop. Na het kiezen
// gaat het veld leeg, zodat hetzelfde bestand opnieuw kan.
export function referenceCard({ id, icon, title, accept, loaded, choose, other, onFile, status, picker = true, hints }) {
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

export function kv(label, value) {
  return [el('dt', {}, label), el('dd', {}, value)];
}

// Lege toestand met de galago op de achtergrond: decoratief, geen tekst
// voor schermlezers.
export function emptyState(title, text) {
  return el('div', { class: 'empty with-galago' },
    picture('galago', 'empty-galago'),
    el('p', { class: 'empty-title' }, title),
    text ? el('p', {}, text) : null);
}

// Het back-upscherm verlaten (terug, of een tab). Is het bestand nog niet
// gedownload, dan eerst één waarschuwing.
export function leaveBackup(then) {
  if (!app.leaveBackup()) { render(); return; }
  then();
}

export function auditLabel(e) {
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
export function logList(entries, labelOf) {
  return el('section', { class: 'card' }, el('ol', { class: 'list log' },
    entries.map((e) => el('li', {},
      el('span', { class: 'when' }, dateTime(Date.parse(e.ts))),
      el('span', { class: e.result === 'ok' ? 'label' : 'label danger-text' },
        labelOf(e), e.result !== 'ok' ? ' (' + t(AUDIT_RESULT[e.result]) + ')' : ''),
      el('span', { class: 'tech hash' }, auditTech(e))))));
}
