// Patiënten: zoeken, de lijst, het formulier en de regel met de patiënt.
import { el, symbol } from '../dom.js';
import { t } from '../i18n.js';
import { backupDue } from '../controller.js';
import { text as naslagText } from '../naslag.js';
import { PATIENT_FIELDS, NAME_USAGES, SEXES, RELATIONS, MULTIPLE_BIRTH, formValues as patientStart, displayName, formatDate, matchesQuery, readPatientForm } from '../patient.js';
import { app, k, render, root, ui } from './context.js';
import { backLink, button, dateTime, editForm, emptyState, focusFirstError, formInput, go, goSub, header, hintFor, knownError, onTab, openPatient, page, rowButton, workValue } from './common.js';

// Formulier volgens patient.js (NHG HIS-Referentiemodel, dossierdeel
// Persoonsgegevens). Velden zijn werkvelden (alleen in het geheugen; bij
// vergrendelen bewaart de werkstand geen formuliervelden); keuzelijsten,
// relatie en de vlag meerling staan ook in de werkstand, zodat ze opnieuw
// tekenen overleven.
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
export function codeLabel(kind, code) {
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

// Huidige waarde van een veld: de werkstand, anders de beginwaarde.
function patientField(name, start) {
  return workValue('pt-', name, start, [MULTIPLE_BIRTH]);
}

// Invoer van het formulier: wat op het scherm staat, anders de werkstand,
// anders het bewaarde dossier.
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
// kan alleen bevestigd worden wat er staat.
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

export function patientFormScreen(mode) {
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

// --- Dossier van de geopende patiënt ------------------------------------------------
//
// Alle patiëntschermen tonen in de kop de schermtitel en daaronder één regel:
// geslachtssymbool, naam, geboortedatum en patiëntnummer.

const SEX_SYMBOL = { M: '\u2642\uFE0E', V: '\u2640\uFE0E', N: '\u26A7\uFE0E' };   // N: transgendersymbool (besluit 2026-11-28)
export function patientLine(d) {
  const sex = d.sex && SEX_SYMBOL[d.sex] ? d.sex : null;
  return [
    el('span', { class: 'sex', 'aria-hidden': 'true' }, sex ? SEX_SYMBOL[sex] : '?'),
    el('span', { class: 'sr-only' }, t('patient.field.sex') + ' ' + (d.sex ? codeLabel('sex', d.sex) : t('patient.sex.none')).toLowerCase() + ', '),
    el('strong', {}, displayName(d)),
    ' · ' + [formatDate(d.birth_date), d.number].filter(Boolean).join(' · '),
  ];
}

// De herinnering telt vanaf de laatste bevestigde externe kopie.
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

// Het loepje: laatst geopende patiënten (hooguit 10);
// typen zoekt in alle patiënten.
// Ook het startscherm: zonder geopende patiënt, of na
// ontgrendelen zonder werkstand. Terug gaat naar het scherm vóór het loepje,
// of naar het dossier van de geopende patiënt; anders is er geen terug.
function searchTarget() {
  const before = ui.beforeSearch;
  const patient = Boolean(openPatient());
  if (before && before.sub !== 'search' && (before.tab === 'more' || patient)) return before;
  return patient ? { tab: 'dossier', sub: null } : null;
}

export function searchScreen() {
  const all = app.state.patients;
  const target = searchTarget();
  const back = target ? backLink(t('common.back'), () => {
    ui.patientQuery = '';
    ui.beforeSearch = null;
    app.say(null);
    app.returnTo(target);   // versies, Dossier log en Logboek opnieuw inlezen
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

// Meer → Patiënten: Nieuwe patiënt, zoeken, en alle patiënten op naam.
export function allPatientsScreen() {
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

export const RELATION_LABEL = {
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
