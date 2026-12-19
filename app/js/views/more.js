// Meer: algemeen, gegevens, back-up, wachtwoord, over deze app, Logboek,
// metingen en alles wissen.
import { el, symbol } from '../dom.js';
import { t } from '../i18n.js';
import { ERASE_WORD, MEASURE_ITERATIONS, MEASURE_CHECK_SIZES, MEASURE_BACKUP_MIB, MEASURE_PATIENTS } from '../controller.js';
import { SETTINGS, PRESETS, isPreset } from '../settings.js';
import { app, k, render, ui } from './context.js';
import { auditLabel, backLink, button, count, dateTime, field, fileSize, form, goSub, header, installCard, lastCheckText, lawListsCard, leaveBackup, listItem, logList, megabytes, newPasswordFields, page, passwordInput, seconds, secretModeToggle, submit, textInput, value } from './common.js';
import { medicinesCard, naslagCard } from './naslag.js';
import { checkForUpdate, registration, sw } from '../update.js';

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

// Kaart met vaste keuzes en "Anders". "Anders" staat open als de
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

// Meer → Algemeen: het vroegere scherm Instellingen.
export function generalScreen() {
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
    el('h3', {}, t('counts.title')),
    countsCard(),
  ];
}

function countsCard() {
  const n = Object.keys(app.state.prescribeCounts).length;
  if (ui.countsConfirm && n) {
    return el('section', { class: 'card confirm-panel', role: 'group', 'aria-labelledby': 'counts-confirm-title' },
      el('p', { class: 'strong', id: 'counts-confirm-title' }, t('counts.confirmTitle')),
      el('p', { class: 'muted' }, t('counts.confirmText')),
      button(t('counts.clear'), async () => {
        if (await app.clearPrescribeCounts()) ui.countsConfirm = false;
        render();
      }, 'danger'),
      button(t('common.back'), () => { ui.countsConfirm = false; render(); }, 'secondary'));
  }
  return el('section', { class: 'card' },
    el('p', {}, n ? t(n === 1 ? k('counts.textOne') : k('counts.text'), { n: count(n) }) : t('counts.none')),
    n ? button(t('counts.start'), () => { ui.countsConfirm = true; render(); }, 'danger') : null,
    el('p', { class: 'hint' }, t('counts.hint')));
}

function toSub(name) {
  return () => goSub(name);
}

// Meer: Acties, Instellingen en Ondersteuning.
export function moreTab() {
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

// Meer → Gegevens: back-up, opslag, logboek en de
// gevarenzone met Alles wissen.
export function dataScreen() {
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
        listItem('i-shield', t('more.check'), { value: lastCheckText(), onclick: () => app.runFullCheck() }))),
      el('h3', {}, t('more.audit')),
      el('section', { class: 'card' }, el('ul', { class: 'list' },
        listItem('i-clock', t('more.audit'), {
          onclick: () => { app.say(null); app.openLoaded('audit'); },   // opent zelf het scherm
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

// Alleen downloaden: Delen via het deelmenu mislukte op een Android-toestel
// in een proef, en in een eerdere versie vergrendelde het deelmenu de app.
// Of delen kan werken, staat nog open.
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

// Na downloaden: alleen de laatste vier bewaren, met de datum
// van de vorige back-up zodat zichtbaar is welke bestanden weg kunnen.
function cleanupNote(b) {
  if (!b.confirmed) return null;
  const text = b.previousAt === null
    ? t('backup.cleanupFirst')
    : t('backup.cleanup', { when: dateTime(b.previousAt) });
  return el('p', { class: 'note', role: 'status' }, text);
}

// Na downloaden: het vinkje "Het bestand staat op de afgesproken plek". Eén keer; daarna vast (een bevestiging staat in het logboek).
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

export function backupScreen() {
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

export function changePasswordScreen() {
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

export function aboutScreen() {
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

export function auditScreen() {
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

export function measureScreen() {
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

export function eraseScreen(halted) {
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
