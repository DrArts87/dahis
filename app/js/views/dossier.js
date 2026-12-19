// Het dossier van de geopende patiënt: gegevens, Eerdere versies, formulieren,
// vernietigen, overzicht en Dossier log.
import { el, symbol } from '../dom.js';
import { t } from '../i18n.js';
import { MULTIPLE_BIRTH, displayName, formatDate, PATIENT_KIND } from '../patient.js';
import { RETENTION_YEARS, MED_KIND, OTHER_KIND, EPISODE_KIND, HYPERSENSITIVITY_KINDS, SEVERITIES, DOSSIER_FIELDS, itemsOf, isOpen, overviewOf, overviewNameData, OVERVIEW_ITEM_FIELDS, OVERVIEW_PERSONAL } from '../dossier.js';
import { AGREEMENT_KIND, REQUEST_KIND, currentAgreement, doseText, reasonText } from '../medication.js';
import { app, k, render, ui } from './context.js';
import { NAV, auditLabel, backLink, button, dateTime, editForm, emptyState, field, focusFirstError, form, formInput, go, goSub, header, knownError, listItem, logList, openPatient, openPrintDialog, page, rowButton, sinceOrFrom, value, workValue } from './common.js';
import { RELATION_LABEL, codeLabel, patientLine, searchScreen } from './patients.js';

const KIND_LABEL = { [MED_KIND]: k('dossier.kind.med'), [OTHER_KIND]: k('dossier.kind.other') };
function severityLabel(code) {
  return code ? codeLabel('severity', code) : t('dossier.severity.none');
}
const DOSSIER_ERRORS = [
  k('dossier.error.required'), k('dossier.error.text'), k('dossier.error.choice'), k('dossier.error.date'),
  k('dossier.error.icpc'), k('dossier.error.icpcUnknown'), k('dossier.error.endBeforeStart'), k('dossier.error.unknown'),
];

export function patientHeader(title, back) {
  const p = openPatient();
  return header({ title, back, tools: true, sub: patientLine(p.data), subClass: 'patient-line' });
}

// Op het eerste scherm van een tab met patiënt betekent terug: de patiënt
// sluiten.
export function closePatientBack() {
  return backLink(t('nav.patients'), () => {
    ui.closedOpen = {}; ui.closing = false; ui.medicineQuery = ''; ui.medicineOpen = null; ui.medHypOpen = false; ui.medClosedOpen = false; ui.medProduct = null; ui.medChange = false;
    ui.medOther = {}; ui.medPerOther = false; ui.medUnitTouched = false;
    ui.medOverviewTab = 'medication'; ui.medTreatmentTab = 'agreements'; ui.rxPick = null; ui.rxAll = false; app.say(null); app.closePatient();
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
    : sinceOrFrom(d.start_date);
}

function hypDetail(it) {
  const d = it.data;
  return [t(KIND_LABEL[it.kind]), d.reaction, d.severity ? severityLabel(d.severity).toLowerCase() : null, sinceText(d)]
    .filter(Boolean).join(' · ');
}

export function itemRow(it) {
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

export function dossierScreen() {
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
          listItem('i-eye', t('dossierLog.title'), { onclick: () => { app.say(null); app.openLoaded('dossier-log'); } }),
          el('li', { class: 'retention' }, symbol('i-hourglass', 'lead'),
            el('span', { class: 'label stack' }, el('span', {}, t('retention.title')), el('span', { class: 'detail' }, retentionText())))),
        el('p', { class: 'muted' }, t('dossier.destroyText', { number: d.number })),
        button(t('dossier.destroy'), () => { app.say(null); app.showDestroy(); }, 'warn-outline')),
    ],
    navbar: true,
  });
}

// Alle persoonsgegevens, met Wijzigen.
export function patientDataScreen() {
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

export function itemScreen() {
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

// --- Eerdere versies ------------------------------------------------------------------

// Ingang bij een gegeven of de persoonsgegevens; alleen als er een eerdere
// versie is.
export function versionsButton(id, target) {
  const n = app.versionCount(id);
  if (n < 2) return null;
  return button(t('versions.open', { n }), () => { ui.closing = false; app.say(null); app.openLoaded('versions', target); }, 'secondary');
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
  if (kind === AGREEMENT_KIND) {
    const ep = app.state.dossier.find((it) => it.id === d.episode_id);
    const reason = d.reason_code ? (reasonText(d.reason_code, d.reason_version) || d.reason_code) : '';
    return [
      [k('med.field.product'), d.product ? d.product.name : ''],
      [k('med.field.dose'), d.stopped ? t('med.stoppedWord') : doseText(d.dose)],
      [k('med.field.instructions'), d.instructions || ''],
      [k('med.field.start'), date(d.start_date)],
      [k('med.field.end'), date(d.end_date)],
      [k('med.field.episode'), ep ? ep.data.icpc_code + ' · ' + ep.data.name : ''],
      [k('med.field.reason'), [reason, d.reason_text].filter(Boolean).join(' · ')],
      [k('med.field.agreementDate'), date(d.agreement_date)],
      [k('med.status.cancelled'), d.cancelled ? t('common.yes') : t('common.no')],
    ];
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
  cancelled: k('versions.type.cancelled'), chain: k('versions.type.chain'),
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

// Alleen via app.openLoaded; state.versions is gezet zolang dit scherm open
// is. Terug gaat via showSub, dat de versies loslaat.
export function versionsScreen() {
  const vs = app.state.versions;
  const target = vs ? vs.target : (app.openItem() ? 'item' : 'patient');
  const back = target === 'agreement'
    ? backLink(t('med.treatment'), () => { app.say(null); app.showTreatment(app.state.medTreatmentId); })
    : target === 'item' && app.openItem()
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

// Een nieuw gegeven met een begindatum begint op vandaag; de arts past die
// aan als het eerder begon.
function newItemStart(kind) {
  return DOSSIER_FIELDS[kind].some((f) => f.field === 'start_date') ? { start_date: app.today() } : {};
}

export function itemFormScreen() {
  const { kind, mode } = app.state.itemForm;
  const saved = mode === 'new' ? null : app.openItem();
  const isEpisode = kind === EPISODE_KIND;
  // Een nieuw gegeven kan voorgevuld zijn (overgevoeligheid na stoppen met
  // een middel); de arts vult de rest zelf in.
  const start = saved ? Object.assign({}, saved.data) : Object.assign(newItemStart(kind), app.state.itemForm.prefill || {});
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
  // na een keuze in de lijst de ingeladen tabel.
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

export function destroyScreen() {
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

export function destroyedScreen() {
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

// --- Dossieroverzicht, inzage en bewaartermijn ----------------------------------------

function retentionText() {
  const date = app.retentionDate();
  return date ? t('retention.until', { date: formatDate(date), years: RETENTION_YEARS }) : null;
}

const OVERVIEW_EXPLAIN = { full: k('overview.fullText'), summary: k('overview.summaryText') };

// Regel in een overzicht: altijd zichtbaar (geen knop), met attentievlag.
// Welke velden erin staan, hangt af van de soort overzicht
// (OVERVIEW_ITEM_FIELDS).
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

// Alleen de actuele middelen, elk op twee regels: het middel en de dosering
// kort. Gepland en gestopt horen niet in een samenvatting van wat nu geldt.
function medicationPart() {
  const today = app.today();
  const current = app.medicationGroups().map((g) => currentAgreement(g, today)).filter(Boolean);
  return [
    el('h3', {}, t('overview.medication')),
    current.length
      ? el('section', { class: 'card' }, el('ul', { class: 'list dossier overview' }, current.map((entry) => el('li', { class: 'row-static' },
        el('span', { class: 'stack' },
          el('span', { class: 'title' }, entry.data.product.name),
          el('span', { class: 'detail' }, doseText(entry.data.dose, { short: true })))))))
      : el('p', { class: 'muted nothing' }, t('overview.nothing')),
  ];
}

// Persoonsgegevens per soort overzicht (OVERVIEW_PERSONAL).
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

// Afdrukken: eerst de melding dat de afdruk niet versleuteld is,
// dan de regel `print` in het logboek, en pas daarna het afdrukvenster.
async function printOverviewNow() {
  const ok = await app.printOverview(ui.overviewMode);
  if (!ok) return;
  ui.printAsk = false;
  render();
  if (openPatient()) openPrintDialog('overview');
}

export function overviewScreen() {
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
      medicationPart(),
      el('p', { class: 'print-only print-foot' }, t('overview.printFoot', { number: d.number })),
      el('div', { class: 'no-print' },
        ui.printAsk
          ? el('section', { class: 'note warn', role: 'alert', tabindex: '-1' },
            el('p', { class: 'strong' }, t('overview.warnTitle')),
            el('p', {}, t('overview.warnText')),
            el('div', { class: 'pair' },
              button(t('common.cancel'), () => { ui.printAsk = false; render(); }, 'secondary'),
              button(t('overview.print'), printOverviewNow, 'primary')))
          : button(t('overview.printOrPdf'), () => { ui.printAsk = true; app.say(null); render(); }, 'primary')),
    ],
    navbar: true,
  });
}

const LOG_KIND = {
  [PATIENT_KIND]: k('dossierLog.kind.patient'), [MED_KIND]: k('dossierLog.kind.hyp'),
  [OTHER_KIND]: k('dossierLog.kind.hyp'), [EPISODE_KIND]: k('dossierLog.kind.episode'),
  [AGREEMENT_KIND]: k('dossierLog.kind.agreement'), [REQUEST_KIND]: k('dossierLog.kind.request'),
};

// Vaste codes bij een nieuwe versie (vault.putRecordsTx).
const LOG_DETAIL = {
  correction: k('dossierLog.action.correction'), cancelled: k('dossierLog.action.cancelled'), chain: k('dossierLog.action.chain'),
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
  const did = e.action === 'update' && LOG_DETAIL[e.detail] ? t(LOG_DETAIL[e.detail])
    : LOG_ACTION[e.action] ? t(LOG_ACTION[e.action]) : auditLabel(e).toLowerCase();
  return what + ' ' + did;
}

// Dossier log: regels uit het logboek over deze patiënt.
export function dossierLogScreen() {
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

// SOEP: lege pagina; SOEP na fase 3.
export function laterScreen(tab, title, text) {
  const p = openPatient();
  if (!p) return searchScreen();
  return page({
    head: patientHeader(t(NAV.find((n) => n.tab === tab).label), closePatientBack()),
    body: emptyState(t(title), t(text)),
    navbar: true,
  });
}
