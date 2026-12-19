// Het lintblad Medicatie: het medicatieoverzicht, één behandeling (Med.
// afspraak), de formulieren voor starten, wijzigen, corrigeren en stoppen,
// en het zoeken in de naslag geneesmiddelen vanuit het formulier.
import { el, replace, symbol } from '../dom.js';
import { t } from '../i18n.js';
import { formatDate } from '../patient.js';
import { HYPERSENSITIVITY_KINDS, itemsOf } from '../dossier.js';
import {
  DAYPARTS, DOSE_PERIODS, MED_ERR, MED_ERRORS, STOP_REASON_OTHER, checkDose, doseText, planSuccessor, plannedStop, reasonCodes, sameStop, reasonText,
  startAhead, treatmentState, unitCodes, unitText, currentAgreement, focusAgreement, cancelledWithRequest,
  selectableStep, chainAfterPlan, shortages, NEW_STEP, STOP_STEP, endReason, lastRequestOf, coveredUntil, unitForForm,
} from '../medication.js';
import { productSnapshot } from '../medicines.js';
import { app, k, render, ui } from './context.js';
import {
  backLink, button, count, editForm, focusFirstError, formInput, hintFor, knownError, kv, openPatient, page, rowButton,
  segmented, sinceOrFrom, tabBar, workValue,
} from './common.js';
import { closePatientBack, itemRow, patientHeader, versionsButton } from './dossier.js';
import { standText } from './naslag.js';
import { searchScreen } from './patients.js';
import {
  lastRequestText, overviewRequests, prescriptionScreen, repeatChoiceScreen, treatmentRequests,
} from './prescription.js';
import { PRESCRIBER_LABEL } from './prescriber.js';

const MEDICINE_LIMIT = 30;
const HYPERSENSITIVITY_REASON = '1';

const medError = knownError(MED_ERRORS.concat([k('dossier.error.icpcUnknown'), k('dossier.error.icpc'), k('med.error.stopBeforeStart')]), 'dossier.error.text');

// De teksten bij de datum: dezelfde regels, maar het stopformulier spreekt
// van de stopdatum.
const END_WORDS = Object.freeze({
  temporary: k('med.endReason.temporary'), stop: k('med.endReason.stop'), change: k('med.endReason.change'),
});
const START_WORDS = Object.freeze({ ahead: k('med.ahead'), aheadOne: k('med.aheadOne'), confirm: k('med.confirmAhead') });
const STOP_WORDS = Object.freeze({
  ahead: k('med.stopAhead'), aheadOne: k('med.stopAheadOne'), confirm: k('med.confirmStopAhead'),
  errors: { [MED_ERR.beforePrevious]: k('med.error.stopBeforeStart') },
});

// --- Naslag geneesmiddelen --------------------------------------------------------------

// Kenmerken van een product uit de naslag (afgeleid; de arts controleert).
// Op de regel alleen wat de keuze raakt (Opiumwet, reden op het recept);
// de rest staat bij Achtergrondinformatie.
function medicineFlags(p) {
  return [
    p.opium ? el('span', { class: 'pill warn' }, t('medicines.flag.opium')) : null,
    p.reason ? el('span', { class: 'pill warn' }, t('medicines.flag.reason')) : null,
  ];
}

function moreFlags(p) {
  return [
    p.opiumExempt ? el('span', { class: 'pill' }, t('medicines.flag.exempt')) : null,
    p.monitoring ? el('span', { class: 'pill' }, t('medicines.flag.monitoring')) : null,
    p.statusCodes && p.statusCodes.length ? el('span', { class: 'pill muted-pill' }, p.statusCodes.join(' / ')) : null,
  ];
}

function atcText(p) {
  return p.atc ? p.atc + (p.atcName ? ' – ' + p.atcName : '') : '–';
}

function substancesText(substances) {
  return substances && substances.length ? substances.join(', ').toLowerCase() : '–';
}

// Gegevens uit de naslag bij een regel in de zoekresultaten: generiek
// middel (genericOf) of product.
function medicineDetail(p) {
  const flags = moreFlags(p).filter(Boolean);
  const rows = p.generic
    ? [
      kv(t('medicines.field.substances'), substancesText(p.substances)),
      kv(t('medicines.field.formRoute'), [p.form, p.route].filter(Boolean).join(' · ') || '–'),
      kv(t('medicines.field.atc'), atcText(p)),
      kv(t('medicines.field.products') + ' (' + count(p.products.length) + ')', p.products.map((x) => x.name).join('; ')),
    ]
    : [
      kv(t('medicines.field.substances'), substancesText(p.substances)),
      kv(t('medicines.field.formRoute'), [p.form, p.route].filter(Boolean).join(' · ') || '–'),
      p.strength ? kv(t('medicines.field.strength'), p.strength) : null,
      kv(t('medicines.field.reg'), p.reg + (p.kind ? ' (' + p.kind + ')' : '')),
      kv(t('medicines.field.atc'), atcText(p)),
      kv(t('medicines.field.status'), p.status || '–'),
      kv(t('medicines.field.holder'), p.holder || '–'),
      kv(t('medicines.field.excipients'), p.excipients.length ? p.excipients.join(', ').toLowerCase() : '–'),
    ];
  return backgroundInfo(rows, flags);
}

// Uitklapper Achtergrondinformatie, dicht tot de voorschrijver hem opent.
function backgroundInfo(rows, flags = []) {
  return el('details', { class: 'background-info' },
    el('summary', {}, t('med.background')),
    el('dl', { class: 'kv-list medicine-detail' }, rows),
    flags.length ? el('p', { class: 'flags' }, flags) : null);
}

// Eén regel per middel: een tik op de naam kiest het; de knop ⌄ klapt de
// regel open met de hele naam, Achtergrondinformatie en Kiezen. In
// Generiek staat een ster vóór een middel dat de voorschrijver eerder
// voorschreef, en heeft een product zonder generieke naam het label
// "product".
function medicineRow(p, onpick) {
  const generic = ui.medicineMode === 'generic';
  // Uitklappen per regel (p.key is uniek); de ster telt per groep, zoals
  // countKeyOf de sleutel uit de momentopname haalt.
  const open = ui.medicineOpen === p.key;
  const star = generic && app.prescribedCount(p.generic ? p.key : p.group) > 0;
  const toggle = () => { ui.medicineOpen = open ? null : p.key; render(); };
  return el('li', { class: open ? 'open' : null },
    el('div', { class: 'med-line' },
      el('button', { type: 'button', class: 'med-pick', onclick: () => onpick(p), disabled: app.state.busy },
        generic ? el('span', { class: 'star' }, star ? el('span', { role: 'img', 'aria-label': t('medicines.often') }, '☆') : null) : null,
        el('span', { class: 'name' }, p.name),
        generic && !p.generic ? el('span', { class: 'pill muted-pill' }, t('medicines.productLabel')) : null,
        medicineFlags(p)),
      el('button', {
        type: 'button', class: 'med-more', 'aria-expanded': String(open),
        'aria-label': t(open ? k('medicines.less') : k('medicines.more'), { name: p.name }), onclick: toggle,
      }, open ? '⌃' : '⌄')),
    open ? el('div', { class: 'med-open' },
      medicineDetail(p),
      button(t('med.pickProduct'), () => onpick(p), 'primary small')) : null);
}

function medicineResults(onpick) {
  const q = ui.medicineQuery;
  if (!q.trim()) return el('p', { class: 'hint' }, t('medicines.searchHint'));
  const r = app.searchMedicines(q, MEDICINE_LIMIT, ui.medicineMode);
  return [
    el('p', { class: 'muted count', role: 'status' }, r.total > r.items.length
      ? t('medicines.foundMore', { n: count(r.total), shown: r.items.length })
      : t(r.total === 1 ? k('medicines.foundOne') : k('medicines.found'), { n: count(r.total) })),
    r.items.length ? el('section', { class: 'card' }, el('ul', { class: 'list medicines', 'aria-label': t('medicines.results') },
      r.items.map((p) => medicineRow(p, onpick)))) : null,
  ];
}

const MEDICINE_MODES = Object.freeze([['generic', k('medicines.mode.generic')], ['product', k('medicines.mode.product')]]);

// --- Teksten van afspraken ---------------------------------------------------------------

function productName(data) {
  return data && data.product ? data.product.name : t('med.unreadable');
}

function reasonOf(data) {
  if (!data.reason_code) return '';
  const text = reasonText(data.reason_code, data.reason_version) || data.reason_code;
  return data.reason_text ? text + ' (' + data.reason_text + ')' : text;
}

// Een afspraak in een zin: de dosering, of "gestopt".
function entryText(entry) {
  return entry.stopped ? t('med.stoppedWord') : doseText(entry.data.dose);
}

// Naam van de behandeling: het middel van de afspraak waar het overzicht
// over gaat; ook bij een keten die niet te volgen is.
function groupName(group) {
  const shown = focusAgreement(group, app.today()) || group.chain[group.chain.length - 1] || group.cancelled[0];
  if (shown) return productName(shown.data);
  const any = app.patientAgreements().find((a) => a.data.treatment_id === group.treatmentId && a.valid !== false);
  return any ? productName(any.data) : t('med.unreadable');
}

// De eerstvolgende geplande afspraak na `today`.
function nextPlanned(group, today) {
  return group.chain.find((e) => e.from > today) || null;
}

function plannedText(entry) {
  return entry.stopped
    ? t('med.plannedStop', { date: formatDate(entry.from) })
    : t('med.plannedFrom', { date: formatDate(entry.from), dose: doseText(entry.data.dose) });
}

// --- Overzicht --------------------------------------------------------------------------

const PROBLEM_TEXT = {
  invalid: k('med.problem.invalid'), no_start: k('med.problem.no_start'), two_starts: k('med.problem.two_starts'),
  unknown_previous: k('med.problem.unknown_previous'), two_successors: k('med.problem.two_successors'),
  loop: k('med.problem.loop'), after_stop: k('med.problem.after_stop'), order: k('med.problem.order'),
  after_cancelled: k('med.problem.after_cancelled'),
};

function treatmentRow(group, today, lines, cls = '') {
  const highlight = app.state.medHighlight === group.treatmentId;
  return el('li', { class: [cls, highlight ? 'highlight' : ''].filter(Boolean).join(' ') || null },
    rowButton(() => { ui.medTreatmentTab = 'agreements'; app.say(null); app.showTreatment(group.treatmentId); }, [
      el('span', { class: 'stack' },
        el('span', { class: 'title' }, groupName(group)),
        lines.filter(Boolean).map((line) => el('span', { class: 'detail' }, line))),
      symbol('i-chev', 'chev'),
    ]));
}

// Een zelf gekozen einddatum; een einde door een stop of wijziging staat al
// als geplande regel eronder.
function temporaryEnd(group, entry) {
  return endReason(group, entry) === 'temporary' ? t('med.untilReason', { date: formatDate(entry.to), reason: t(END_WORDS.temporary) }) : null;
}

// De einddatum van een stap met de reden ervan, of onbepaald.
function endValue(group, entry) {
  const reason = endReason(group, entry);
  if (entry.to === null) return t('med.endOpen');
  return [formatDate(entry.to), reason ? [' ', el('span', { class: 'pill' }, t(END_WORDS[reason]))] : null];
}

// "recept 05-01-2027, dekt t/m 14-01-2027" bij een stap met een recept.
function requestLine(entry) {
  const request = lastRequestOf(entry.id, app.state.medication);
  if (!request) return '';
  const until = coveredUntil(request, entry.data);
  return until ? t('med.requestLine', { date: formatDate(request.data.request_date), until: formatDate(until) })
    : t('med.requestLineOpen', { date: formatDate(request.data.request_date) });
}

function currentRow(group, today) {
  const state = treatmentState(group, today);
  if (state === 'planned') {
    const first = focusAgreement(group, today);
    return treatmentRow(group, today, [t('med.plannedStart', { date: formatDate(first.from) }), doseText(first.data.dose)], 'planned');
  }
  const cur = currentAgreement(group, today);
  const next = nextPlanned(group, today);
  return treatmentRow(group, today, [
    [doseText(cur.data.dose), sinceOrFrom(cur.from, today), temporaryEnd(group, cur)].filter(Boolean).join(' · '),
    next ? plannedText(next) : null,
  ]);
}

// Een behandeling die helemaal geannuleerd of geschrapt is zonder recept,
// staat in geen enkele lijst meer.
function hiddenCancelled(group, today) {
  return treatmentState(group, today) === 'cancelled' && !cancelledWithRequest(group, app.state.medication).length;
}

function closedRow(group, today) {
  const state = treatmentState(group, today);
  if (state === 'cancelled') return treatmentRow(group, today, [t('med.cancelledWord')]);
  const last = group.chain[group.chain.length - 1];
  if (state === 'stopped') {
    return treatmentRow(group, today, [[t('med.stoppedOn', { date: formatDate(last.from) }), reasonOf(last.data)].filter(Boolean).join(' · ')]);
  }
  return treatmentRow(group, today, [t('med.endedOn', { date: formatDate(last.to) })]);
}

function problemRow(group, today) {
  return treatmentRow(group, today, [t(PROBLEM_TEXT[group.problem] || k('med.problem.invalid')), t('med.problemOpen')], 'problem');
}

// Overgevoeligheden van de patiënt: dicht een regel met het aantal, open de
// lijst; tik op een gegeven opent het in het dossier. Ook bovenaan het
// receptscherm: tonen, zonder koppeling met het middel.
export function hypersensitivityBox(patientId) {
  const hyp = itemsOf(app.state.dossier, patientId, HYPERSENSITIVITY_KINDS);
  const n = hyp.open.length;
  if (!n) return el('section', { class: 'card hyp-box' }, el('p', { class: 'muted' }, t('med.hypNone')));
  const open = ui.medHypOpen === true;
  return el('section', { class: 'card hyp-box warn' },
    el('ul', { class: 'list dossier' },
      el('li', {}, rowButton(() => { ui.medHypOpen = !open; render(); },
        [symbol('i-down', 'lead'), el('span', { class: 'label strong' }, t(n === 1 ? k('med.hypOne') : k('med.hypCount'), { n }))], open)),
      open ? hyp.open.map(itemRow) : null));
}

// Na stoppen: wat er gestopt is, en bij overgevoeligheid het aanbod om die
// vast te leggen (de arts beslist; er gebeurt niets vanzelf).
function stoppedNote() {
  const s = app.state.medStopped;
  const group = s ? app.treatmentGroup(s.treatmentId) : null;
  if (!group) return null;
  const last = group.chain[group.chain.length - 1];
  if (!last || !last.stopped) return null;
  const cancelled = group.cancelled.filter((c) => c.data.start_date > last.from);
  return el('section', { class: 'note ok', role: 'status' },
    el('p', {}, t('med.stoppedNote', { name: groupName(group), date: formatDate(last.from), reason: reasonOf(last.data) })),
    cancelled.length ? el('p', {}, t('med.cancelledNote', { dates: cancelled.map((c) => formatDate(c.data.start_date)).join(', ') })) : null,
    s.reasonCode === HYPERSENSITIVITY_REASON ? [
      button(t('med.recordHyp'), () => { app.say(null); app.showHypersensitivityFor(s.treatmentId); }, 'primary'),
      el('p', { class: 'hint' }, t('med.recordHypHint')),
    ] : null);
}

const PATIENT_FIELD_LABEL = Object.freeze({
  family_name: k('patient.field.family_name'), initials: k('patient.field.initials'), birth_date: k('patient.field.birth_date'),
  address: k('patient.field.address'), postcode: k('patient.field.postcode'), city: k('patient.field.city'),
});

// Een recept kan nog niet: wat er ontbreekt, met de weg ernaartoe.
function blockedNote() {
  const b = app.state.medBlocked;
  if (!b) return null;
  return el('section', { class: 'note warn rx-blocked', role: 'status' },
    el('p', { class: 'strong' }, t('rx.blocked')),
    el('p', {}, t('rx.blockedMissing')),
    el('ul', {},
      b.patient.map((f) => el('li', {}, t('rx.blockedPatient', { field: t(PATIENT_FIELD_LABEL[f]) }))),
      b.prescriber.map((f) => el('li', {}, t('rx.blockedPrescriber', { field: t(PRESCRIBER_LABEL[f]) })))),
    el('div', { class: 'pair' },
      b.patient.length ? button(t('rx.toPatientData'), () => { app.say(null); app.showPatientData(); }, 'secondary small') : null,
      b.prescriber.length ? button(t('rx.toPrescriber'), () => { app.say(null); app.showScreen('more', 'prescriber'); }, 'secondary small') : null),
    b.saved ? el('p', { class: 'hint' }, t('rx.blockedSaved')) : null);
}

export function medicationScreen() {
  const p = openPatient();
  if (!p) return searchScreen();
  const sub = app.state.work.sub;
  if (sub === 'med-treatment' && app.openTreatment()) return treatmentScreen();
  if (sub === 'med-prescription' && app.state.medRx) return prescriptionScreen();
  if (sub === 'med-repeat') return repeatChoiceScreen();
  if (sub === 'med-form' && app.state.medForm) {
    return app.state.medForm.mode === 'stop' ? stopFormScreen() : agreementFormScreen();
  }
  const today = app.today();
  const groups = app.medicationGroups();
  const problems = groups.filter((g) => g.problem);
  const current = groups.filter((g) => !g.problem && ['active', 'planned'].includes(treatmentState(g, today)));
  const closed = groups.filter((g) => !g.problem && !['active', 'planned'].includes(treatmentState(g, today)) && !hiddenCancelled(g, today));
  const closedOpen = ui.medClosedOpen === true;
  const tab = ui.medOverviewTab === 'requests' ? 'requests' : 'medication';
  const tabs = tabBar([['medication', k('nav.medication')], ['requests', k('rx.requests')]], tab, (value) => {
    ui.medOverviewTab = value; app.say(null); render();
  });
  if (tab === 'requests') {
    return page({
      head: patientHeader(t('nav.medication'), closePatientBack()),
      body: [tabs, stoppedNote(), blockedNote(), overviewRequests()],
      navbar: true,
    });
  }
  return page({
    head: patientHeader(t('nav.medication'), closePatientBack()),
    body: [
      tabs,
      stoppedNote(),
      blockedNote(),
      hypersensitivityBox(p.id),
      el('div', { class: 'btn-pair' },
        button(t('med.prescribe'), () => { startForm('new'); }, 'primary'),
        button(t('rx.repeatTitle'), () => { app.say(null); app.showRepeat(); }, 'secondary', { disabled: app.state.busy || !app.repeatChoices().length })),
      problems.length ? el('p', { class: 'note warn' }, t(problems.length === 1 ? k('med.problemsOne') : k('med.problems'), { n: problems.length })) : null,
      el('h3', {}, t('med.current')),
      current.length
        ? el('section', { class: 'card' }, el('ul', { class: 'list dossier medication' }, current.map((g) => currentRow(g, today))))
        : el('p', { class: 'muted' }, t('med.noneCurrent')),
      problems.length ? [
        el('h3', {}, t('med.problemTitle')),
        el('section', { class: 'card' }, el('ul', { class: 'list dossier medication' }, problems.map((g) => problemRow(g, today)))),
      ] : null,
      el('h3', {}, t('med.closed')),
      closed.length
        ? el('section', { class: 'card' }, el('ul', { class: 'list dossier medication' },
          el('li', {}, rowButton(() => { ui.medClosedOpen = !closedOpen; render(); },
            [symbol('i-down', 'lead'), el('span', { class: 'label muted' }, t('med.closedCount', { n: closed.length }))], closedOpen)),
          closedOpen ? closed.map((g) => closedRow(g, today)) : null))
        : el('p', { class: 'muted' }, t('med.noneClosed')),
    ],
    navbar: true,
  });
}

// --- Eén behandeling ----------------------------------------------------------------------

function toOverview() {
  app.say(null);
  app.showMedication();
}

function toTreatment() {
  const form = app.state.medForm;
  app.say(null);
  if (form && form.treatmentId) app.showTreatment(form.treatmentId);
  else app.showMedication();
}

function episodeText(id) {
  const ep = app.state.dossier.find((it) => it.id === id);
  return ep ? ep.data.icpc_code + ' · ' + ep.data.name : '–';
}

function entryStatus(entry, today, cancelled) {
  if (cancelled) return t('med.status.cancelled');
  if (entry.from > today) return t('med.status.planned');
  if (entry.stopped) return t('med.status.stopped');
  if (entry.to !== null && entry.to < today) return '';
  return t('med.status.current');
}

function periodText(entry) {
  // Op de eigen ingangsdatum vervangen: geldt geen dag, dus alleen die datum.
  if (entry.to !== null && entry.to < entry.from) return formatDate(entry.from);
  if (entry.stopped || entry.to === null) return t('date.from', { date: formatDate(entry.from) });
  return formatDate(entry.from) + ' – ' + formatDate(entry.to);
}

// Verloop: de keten en de geannuleerde afspraken met een recept, de nieuwste
// bovenaan.
function historyList(group, today) {
  const rows = group.chain.map((e, i) => ({ entry: e, first: i === 0, cancelled: false }))
    .concat(cancelledWithRequest(group, app.state.medication).map((c) => ({
      entry: { id: c.id, data: c.data, from: c.data.start_date, to: null, stopped: c.data.stopped === true }, first: false, cancelled: true,
    })));
  rows.sort((a, b) => b.entry.from.localeCompare(a.entry.from) || (a.cancelled ? -1 : 1));
  const chosen = app.state.medStepId;
  return el('ul', { class: 'list dossier history' }, rows.map(({ entry, first, cancelled }) => {
    const status = entryStatus(entry, today, cancelled);
    const text = el('span', { class: 'stack' },
      el('span', { class: 'title' }, entryText(entry)),
      el('span', { class: 'detail' }, [periodText(entry), status].filter(Boolean).join(' · ')),
      el('span', { class: 'detail' }, entry.data.reason_code ? t('med.reasonLine', { reason: reasonOf(entry.data) }) : (first ? t('med.started') : '')),
      !cancelled && endReason(group, entry) === 'temporary' ? el('span', { class: 'detail' }, t('med.endLine', { reason: t(END_WORDS.temporary) })) : null,
      el('span', { class: 'detail' }, requestLine(entry)));
    if (cancelled || !selectableStep(entry, today)) return el('li', { class: cancelled ? 'row-static cancelled' : 'row-static' }, text);
    return el('li', { class: chosen === entry.id ? 'sel' : null },
      rowButton(() => { app.say(null); app.chooseStep(entry.id); }, [text, symbol('i-chev', 'chev')], null, { pressed: chosen === entry.id }));
  }));
}

function plannedSummary(group, today) {
  const planned = group.chain.filter((e) => e.from > today);
  if (!planned.length || !currentAgreement(group, today)) return null;
  return el('p', { class: 'note' }, planned.map(plannedText).join('; ') + '.');
}

// Waarom Corrigeren uit staat: met de datum van het eerste recept, als die
// te lezen is.
function correctBlockedText(agreementId) {
  const request = app.correctionBlocker(agreementId);
  const date = request && request.data.request_date;
  return date ? t('med.correctBlockedOn', { date: formatDate(date) }) : t('med.correctBlocked');
}

export function treatmentScreen() {
  const group = app.openTreatment();
  const today = app.today();
  const state = group.problem ? 'problem' : treatmentState(group, today);
  const shown = app.shownAgreement();
  const isCurrent = shown && currentAgreement(group, today) && currentAgreement(group, today).id === shown.id;
  const d = shown ? shown.data : null;
  const canAct = shown && (state === 'active' || state === 'planned') && selectableStep(shown, today);
  const chosen = app.chosenStep(group);
  const stepIndex = chosen ? group.chain.findIndex((e) => e.id === chosen.id) : -1;
  const correctable = shown && app.canCorrect(shown.id);
  const tab = ui.medTreatmentTab === 'requests' ? 'requests' : 'agreements';
  const tabs = tabBar([['agreements', k('med.agreements')], ['requests', k('rx.requests')]], tab, (value) => {
    ui.medTreatmentTab = value; app.say(null); render();
  });
  const last = shown ? lastRequestOf(shown.id, app.state.medication) : null;
  if (tab === 'requests') {
    return page({
      head: patientHeader(t('med.treatment'), backLink(t('nav.medication'), toOverview)),
      body: [tabs, el('p', { class: 'strong' }, groupName(group)), treatmentRequests(group)],
      navbar: true,
    });
  }
  return page({
    head: patientHeader(t('med.treatment'), backLink(t('nav.medication'), toOverview)),
    body: [
      tabs,
      group.problem ? el('p', { class: 'note warn' }, t(PROBLEM_TEXT[group.problem] || k('med.problem.invalid'))) : null,
      plannedSummary(group, today),
      d ? [
        chosen ? el('p', { class: 'hint' }, t('med.stepChosen', { n: stepIndex + 1, total: group.chain.length })) : null,
        el('h3', {}, t(isCurrent ? k('med.currentAgreement') : shown.from > today ? k('med.plannedStep') : k('med.agreement'))),
        el('section', { class: 'card' }, el('dl', { class: 'kv-list kv-stack' },
          kv(t('med.field.product'), productName(d)),
          d.stopped ? null : kv(t('med.field.dose'), doseText(d.dose)),
          d.instructions ? kv(t('med.field.instructions'), d.instructions) : null,
          kv(t('med.field.start'), formatDate(d.start_date)),
          d.stopped ? null : kv(t('med.field.end'), endValue(group, shown)),
          kv(t('med.field.episode'), episodeText(d.episode_id)),
          kv(t('med.field.agreementDate'), formatDate(d.agreement_date)),
          d.stopped ? null : kv(t('rx.last'), last ? lastRequestText(last) : t('rx.noRequest')))),
      ] : null,
      canAct ? [
        el('div', { class: 'pair' },
          button(t('med.change'), () => startForm('change'), 'primary'),
          button(t('med.correct'), () => startForm('correct'), 'secondary', { disabled: app.state.busy || !correctable })),
        el('p', { class: 'hint' }, correctable ? t('med.changeOrCorrect') : correctBlockedText(shown.id)),
        app.state.medEnd ? cancelConfirm(group, today) : endButtons(group, shown, today),
        d.stopped ? null : button(t('rx.title'), () => { app.say(null); app.openPrescription([shown.id]); }, 'secondary'),
      ] : null,
      el('h3', {}, t('med.history')),
      group.problem ? el('p', { class: 'muted' }, t('med.problemOpen'))
        : el('section', { class: 'card' }, historyList(group, today)),
      el('p', { class: 'hint' }, t('med.historyHint')),
      chosen ? button(t('med.backToCurrent'), () => { app.say(null); app.chooseStep(chosen.id); }, 'link') : null,
      shown ? versionsButton(shown.id, 'agreement') : null,
    ],
    navbar: true,
  });
}

// Stoppen, annuleren of schrappen, zoals endActions het zegt. Een geplande
// staking kan ook bij een behandeling die nog niet begonnen is: dan alleen
// de stopdatum wijzigen.
function endButtons(group, shown, today) {
  const actions = app.endActionsFor(shown.id);
  const stopLabel = t(plannedStop(group, today) ? k('med.changeStopDate') : k('med.stop'));
  const stop = () => button(stopLabel, () => startForm('stop'), 'warn-outline');
  const cancel = (type, label) => button(t(label), () => { app.askCancel(type); }, 'warn-outline', { disabled: app.state.busy });
  if (actions.includes('annul')) return [cancel('annulled', k('med.annul')), plannedStop(group, today) ? stop() : null];
  if (actions.includes('erase')) {
    return [el('div', { class: 'pair' }, stop(), cancel('erased', k('med.erase'))), el('p', { class: 'hint' }, t('med.stopOrErase'))];
  }
  return stop();
}

// De bevestiging van annuleren of schrappen: welke afspraak, wat er met de
// stappen hierna gebeurt (geen voorkeuze), bij alles annuleren de reden van
// stoppen, en hoe de keten wordt.
function cancelConfirm(group, today) {
  const { type, agreementId } = app.state.medEnd;
  const target = group.chain.find((e) => e.id === agreementId);
  if (!target) return null;
  const erase = type === 'erased';
  const at = group.chain.indexOf(target);
  const stopDate = target.from > today ? target.from : today;
  const later = medField('cancel_later', {});
  const plan = app.shiftPlan(group, { type: 'cancel', targetId: agreementId, later: later || null });
  const blocked = plan.blocked ? t('med.shiftBlockedBy', { step: entryText(plan.blocked), date: formatDate(plan.blocked.from) }) : null;
  const choices = plan.choices.length ? choiceGroup('cancel_later', t('med.laterTitle'), [
    ['annul', k('med.cancelLater.annul'), at > 0
      ? t('med.cancelLater.annulStopHint', { date: formatDate(stopDate), dose: entryText(group.chain[at - 1]) })
      : t('med.cancelLater.annulHint')],
    ['forward', k('med.cancelLater.forward'), blocked || t('med.cancelLater.forwardHint'), !plan.choices.includes('forward')],
    ['keep', k('med.cancelLater.keep'), t('med.cancelLater.keepHint')],
  ], later) : null;
  const confirm = async () => {
    const inputs = { later: radioValue('cancel_later') || undefined };
    if (document.getElementById('med-reason_code')) {
      inputs.reason_code = fieldValue('med-reason_code');
      inputs.reason_text = fieldValue('med-reason_text');
    }
    if (!(await app.confirmCancel(inputs))) focusFirstError();
  };
  return el('section', { class: 'card form-group warn', role: 'alertdialog', 'aria-labelledby': 'med-cancel-title' },
    el('h3', { id: 'med-cancel-title' }, t(erase ? k('med.eraseTitle') : k('med.annulTitle'), { dose: entryText(target) })),
    el('p', {}, t(erase ? k('med.eraseHint') : k('med.annulHint'), { from: formatDate(target.from) })),
    choices,
    plan.cancel.length > 1 && !plan.choices.length
      ? el('p', { class: 'note' }, t('med.cancelStopToo', { date: formatDate(plan.cancel[plan.cancel.length - 1].from) })) : null,
    plan.stopAt ? reasonField({}) : null,
    plan.needs ? null : plan.choices.length ? previewChain(group, plan, null) : shortageNotes(group, chainAfterPlan(group, plan)),
    el('p', { class: 'hint' }, t('med.cancelKept')),
    el('div', { class: 'pair' },
      button(t(erase ? k('med.erase') : k('med.annul')), confirm, 'danger', { disabled: app.state.busy }),
      button(t('common.back'), () => { app.closeCancel(); }, 'secondary')));
}

// --- Formulieren ---------------------------------------------------------------------

function startForm(mode) {
  ui.medicineQuery = '';
  ui.medProduct = null;
  ui.medChange = false;
  ui.medFree = false;
  ui.medOther = {};
  ui.medPerOther = false;
  ui.medUnitTouched = false;
  ui.icpcQuery = '';
  ui.icpcChoice = null;
  ui.icpcPicked = false;
  app.say(null);
  app.showMedForm(mode);
}

function medField(name, start) {
  return workValue('med-', name, start, ['as_needed', 'show_max']);
}

function errorOf(name) {
  const e = app.state.medErrors[name];
  return e ? medError(e) : null;
}

function medInput(name, label, start, { type = 'text', hint = null, required = false, errorKey = name, errors = {}, extra = {} } = {}) {
  const id = 'med-' + name;
  const e = app.state.medErrors[errorKey];
  return formInput(id, label + (required ? ' ' + t('patient.required') : ''), {
    value: medField(name, start), error: e ? medError(errors[e] || e) : null, hint,
    props: Object.assign({ type, oninput: (event) => app.setWorkField(id, event.target.value) }, extra),
  });
}

function medSelect(name, label, start, options, { errorKey = name, hint = null, onchange = null, aria = null } = {}) {
  const id = 'med-' + name;
  const cur = medField(name, start);
  const h = hintFor(id, errorOf(errorKey), hint);
  return [
    label ? el('label', { for: id }, label) : null,
    el('select', {
      id, name: id, 'aria-label': aria, 'aria-invalid': errorOf(errorKey) ? 'true' : null,
      'aria-describedby': h.described,
      onchange: (event) => { app.setWorkField(id, event.target.value); if (onchange) onchange(); },
    }, options.map(([v, text]) => el('option', { value: v, selected: v === cur }, text))),
    h.node,
  ];
}

function medCheck(name, label, start, errorKey = name) {
  const id = 'med-' + name;
  const err = errorOf(errorKey);
  return [
    el('label', { class: 'check' },
      el('input', {
        id, type: 'checkbox', checked: medField(name, start) === 'true', 'aria-invalid': err ? 'true' : null,
        onchange: (event) => { app.setWorkField(id, String(event.target.checked)); render(); },
      }),
      el('span', {}, label)),
    err ? el('p', { class: 'hint error' }, err) : null,
  ];
}

// Een bevestiging hoort bij wat de arts zag (`key`: de datum of de id's van
// de afspraken die geannuleerd worden). Een andere datum geeft een andere sleutel; het
// vakje staat dan weer uit.
function confirmCheck(name, label, key) {
  const id = 'med-' + name;
  const err = errorOf(name);
  return [
    el('label', { class: 'check' },
      el('input', {
        id, type: 'checkbox', value: key, checked: medField(name, {}) === key, 'aria-invalid': err ? 'true' : null,
        onchange: (event) => { app.setWorkField(id, event.target.checked ? key : ''); render(); },
      }),
      el('span', {}, label)),
    err ? el('p', { class: 'hint error' }, err) : null,
  ];
}

// Beginwaarden van het formulier uit een afspraak (wijzigen, corrigeren).
function startValues(d, mode, today) {
  const out = { per: 'day', unit: '', start_date: today, episode_id: '' };
  if (!d) return out;
  const dose = d.dose || {};
  Object.assign(out, {
    per: dose.type === 'dayparts' ? 'dayparts' : (dose.per || 'day'), unit: dose.unit || '',
    times: dose.times, amount: dose.amount, as_needed: dose.as_needed === true, show_max: dose.show_max === true,
    instructions: d.instructions, end_date: mode === 'correct' ? d.end_date : '',
    episode_id: d.episode_id,
  });
  for (const part of DAYPARTS) out[part] = dose[part];
  if (mode === 'correct') { out.start_date = d.start_date; out.reason_code = d.reason_code; out.reason_text = d.reason_text; }
  // Een geplande stap wijzigen begint bij haar eigen datum.
  if (mode === 'change' && d.start_date > today) out.start_date = d.start_date;
  return out;
}

// De dosering uit de velden, zoals validateAgreement hem leest.
function doseInput() {
  const v = (id) => { const node = document.getElementById('med-' + id); return node ? node.value : ''; };
  const per = v('per');
  const dose = per === 'dayparts' ? { type: 'dayparts' } : { type: 'frequency', per, times: v('times'), amount: v('amount') };
  if (per === 'dayparts') for (const part of DAYPARTS) dose[part] = v(part);
  dose.unit = v('unit');
  const asNeeded = document.getElementById('med-as_needed');
  if (asNeeded && asNeeded.checked) {
    dose.as_needed = true;
    const showMax = document.getElementById('med-show_max');
    if (showMax && showMax.checked) dose.show_max = true;
  }
  return dose;
}

// De dosering zoals op het overzicht, met de opmerking erachter; leeg tot
// de dosering volledig is.
function updatePreview() {
  const node = document.getElementById('med-preview');
  if (!node) return;
  const dose = checkDose(doseInput());
  const remark = fieldValue('med-instructions').trim();
  node.textContent = dose ? doseText(dose) + (remark ? ', ' + remark : '') : '';
}

// Daags en per week als knop; de andere perioden en dagdelen onder anders.
const PER_BUTTONS = Object.freeze(['day', 'week']);
const PER_LABEL = {
  other_day: k('med.per.other_day'), two_weeks: k('med.per.two_weeks'), month: k('med.per.month'),
  three_months: k('med.per.three_months'), year: k('med.per.year'),
};
const PER_MORE = DOSE_PERIODS.filter((per) => !PER_BUTTONS.includes(per)).map((per) => [per, PER_LABEL[per]]).concat([['dayparts', k('med.per.dayparts')]]);
const PER_OTHER = 'other';
const DAYPART_LABEL = { morning: k('med.daypart.morning'), noon: k('med.daypart.noon'), evening: k('med.daypart.evening'), night: k('med.daypart.night') };
const QUICK_NUMBERS = Object.freeze(['1', '2', '3', '4']);
const OTHER_NUMBER = 'n';

// Een getal kiezen met 1–4 of n; n geeft een invoerveld voor een ander
// getal (ook 1,5). Zonder invoerveld leest doseInput het verborgen veld.
function numberChoice(name, label, otherLabel, start, decimal) {
  const id = 'med-' + name;
  const cur = medField(name, start);
  const other = ui.medOther[name] || (cur !== '' && !QUICK_NUMBERS.includes(cur));
  const err = errorOf('dose.' + name);
  const errId = err ? id + '-choice-error' : null;
  const choose = (value) => {
    if (value === OTHER_NUMBER) {
      ui.medOther = Object.assign({}, ui.medOther, { [name]: true });
      app.setWorkField(id, '');
      render();
      const input = document.getElementById(id);
      if (input) input.focus();
      return;
    }
    ui.medOther = Object.assign({}, ui.medOther, { [name]: false });
    app.setWorkField(id, value);
    render();
  };
  return [
    segmented(QUICK_NUMBERS.map((n) => [n, n]).concat([[OTHER_NUMBER, OTHER_NUMBER, otherLabel]]), other ? OTHER_NUMBER : cur, choose, label,
      { plain: true, error: other ? null : errId }),
    other
      ? medInput(name, otherLabel, start, {
        errorKey: 'dose.' + name,
        extra: { inputmode: decimal ? 'decimal' : 'numeric', oninput: (event) => { app.setWorkField(id, event.target.value); updatePreview(); } },
      })
      : [el('input', { type: 'hidden', id, value: cur }), err ? el('p', { class: 'hint error', id: errId }, err) : null],
  ];
}

function periodChoice(start) {
  const per = medField('per', start) || 'day';
  const other = ui.medPerOther || !PER_BUTTONS.includes(per);
  const choose = (value) => {
    ui.medPerOther = value === PER_OTHER;
    app.setWorkField('med-per', value === PER_OTHER ? '' : value);
    render();
  };
  return [
    segmented([['day', k('med.per.short.day')], ['week', k('med.per.short.week')], [PER_OTHER, k('med.per.other')]],
      other ? PER_OTHER : per, choose, t('med.field.per')),
    other ? medSelect('per', null, start, [['', t('med.per.choose')]].concat(PER_MORE.map(([v, key]) => [v, t(key)])),
      { errorKey: 'dose.per', onchange: render, aria: t('med.field.perOther') }) : el('input', { type: 'hidden', id: 'med-per', value: per }),
  ];
}

function doseGroup(start) {
  const per = medField('per', start) || 'day';
  const dayparts = per === 'dayparts';
  const units = [['', t('med.unitChoose')]].concat(unitCodes().map((c) => [c, unitText(c)]));
  const watch = { oninput: (event) => { app.setWorkField(event.target.id, event.target.value); updatePreview(); } };
  return el('section', { class: 'card form-group dose' },
    el('h3', {}, t('med.field.dose')),
    el('div', { class: 'dose-part' },
      el('p', { class: 'field-label' }, t('med.field.frequency')),
      dayparts ? null : numberChoice('times', t('med.field.times'), t('med.field.timesOther'), start, false),
      periodChoice(start)),
    el('div', { class: 'dose-part' },
      el('p', { class: 'field-label' }, t('med.field.quantity')),
      dayparts
        ? el('div', { class: 'dayparts' }, DAYPARTS.map((part) => medInput(part, t(DAYPART_LABEL[part]), start, {
          errorKey: 'dose.' + part, extra: Object.assign({ inputmode: 'decimal' }, watch),
        })))
        : numberChoice('amount', t('med.field.amount'), t('med.field.amountOther'), start, true),
      medSelect('unit', null, start, units, {
        errorKey: 'dose.unit', aria: t('med.field.unit'),
        onchange: () => { ui.medUnitTouched = true; updatePreview(); },
      }),
      app.state.medErrors['dose.dayparts'] ? el('p', { class: 'hint error' }, medError(app.state.medErrors['dose.dayparts'])) : null),
    el('div', { class: 'dose-part' },
      el('div', { class: 'as-needed' },
        medCheck('as_needed', t('med.field.asNeeded'), start),
        formInput('med-instructions', null, {
          value: medField('instructions', start),
          error: errorOf('instructions'),
          props: { placeholder: t('med.field.instructions'), 'aria-label': t('med.field.instructions'), oninput: (event) => { app.setWorkField('med-instructions', event.target.value); updatePreview(); } },
        })),
      medField('as_needed', start) === 'true' ? medCheck('show_max', t('med.field.showMax'), start) : null),
    el('div', { class: 'dose-part' },
      el('p', { class: 'field-label' }, t('med.field.display')),
      el('p', { class: 'dose-preview', id: 'med-preview', 'aria-live': 'polite' })));
}

function chosenText(product) {
  if (product.source === 'cbg') return t('med.chosenCbg', { stand: standText(product.source_version) });
  if (product.source === 'generic') return t('med.chosenGeneric', { stand: standText(product.source_version) });
  return t('med.chosenFree');
}

// Achtergrondinformatie bij het gekozen middel, uit de momentopname; bij
// een generiek middel ook de producten uit de ingeladen naslag.
function chosenInfo(product) {
  const products = product.source === 'generic' ? app.productsOfGroup(product.generic_key) : [];
  return backgroundInfo([
    kv(t('medicines.field.substances'), substancesText(product.substances)),
    kv(t('medicines.field.formRoute'), [product.form, product.route].filter(Boolean).join(' · ') || '–'),
    product.strength ? kv(t('medicines.field.strength'), product.strength) : null,
    product.registration ? kv(t('medicines.field.reg'), product.registration) : null,
    kv(t('medicines.field.atc'), atcText({ atc: product.atc, atcName: product.atc_name })),
    products.length ? kv(t('medicines.field.products') + ' (' + count(products.length) + ')', products.join('; ')) : null,
    kv(t('medicines.field.source'), chosenText(product)),
  ]);
}

function focusSearch() {
  const input = document.getElementById('medicine-search');
  if (input) input.focus();
}

// Vrije tekst vervangt het gekozen middel; een voorgevulde eenheid hoorde
// bij dat middel en gaat mee weg, een zelf gekozen eenheid blijft.
function startFree() {
  ui.medFree = true;
  ui.medProduct = null;
  if (app.state.medForm.mode === 'new' && !ui.medUnitTouched) app.setWorkField('med-unit', '');
  render();
}

function productGroup(saved) {
  const chosen = ui.medProduct || (saved ? saved.product : null);
  const err = errorOf('product') || errorOf('product.name');
  const pick = (p) => {
    ui.medProduct = productSnapshot(p, app.state.medicines.stand);
    if (app.state.medForm.mode === 'new' && !ui.medUnitTouched) app.setWorkField('med-unit', unitForForm(p.form) || '');
    ui.medFree = false;
    ui.medChange = false;
    ui.medicineQuery = '';
    ui.medicineOpen = null;
    render();
  };
  if (chosen && !ui.medChange && !ui.medFree) {
    return el('section', { class: 'card form-group' },
      el('h3', {}, t('med.field.product')),
      el('div', { class: 'chosen' }, el('span', { class: 'big' }, chosen.name),
        chosen.opium || chosen.reason_required ? el('span', { class: 'flags' },
          chosen.opium ? el('span', { class: 'pill warn' }, t('medicines.flag.opium')) : null,
          chosen.reason_required ? el('span', { class: 'pill warn' }, t('medicines.flag.reason')) : null) : null),
      chosen.source === 'free' ? null : chosenInfo(chosen),
      err ? el('p', { class: 'hint error' }, err) : null,
      button(t('med.changeProduct'), () => { ui.medChange = true; render(); focusSearch(); }, 'secondary small'));
  }
  let search;
  if (ui.medFree) {
    search = medInput('free', t('med.field.freeName'), {}, { required: true, errorKey: 'product.name', hint: t('med.freeHint') });
  } else if (app.state.medicines) {
    search = [
      el('p', { class: 'field-label' }, t('med.searchProduct') + (chosen ? '' : ' ' + t('patient.required'))),
      el('div', { class: 'search' }, symbol('i-search'),
        el('input', {
          id: 'medicine-search', type: 'search', value: ui.medicineQuery, placeholder: t('medicines.search'),
          'aria-label': t('medicines.searchLabel'), autocomplete: 'off', spellcheck: 'false', 'aria-invalid': err ? 'true' : null,
          oninput: (event) => { ui.medicineQuery = event.target.value; ui.medicineOpen = null; render(); },
        })),
      segmented(MEDICINE_MODES, ui.medicineMode, (mode) => { ui.medicineMode = mode; ui.medicineOpen = null; render(); }, t('medicines.mode.label')),
      medicineResults(pick),
      ui.medicineMode === 'generic' && ui.medicineQuery.trim() ? el('p', { class: 'hint' }, t('medicines.genericHint')) : null,
    ];
  } else {
    search = el('p', { class: 'hint' }, app.state.medicinesStatus === 'loading' ? t('common.busy') : t('medicines.noneHere'));
  }
  return el('section', { class: 'card form-group' },
    el('h3', {}, t('med.field.product')),
    chosen ? el('div', { class: 'chosen' },
      el('span', { class: 'small' }, chosenText(chosen)),
      el('span', { class: 'big' }, chosen.name)) : null,
    search,
    err ? el('p', { class: 'hint error' }, err) : null,
    ui.medFree ? null : button(t('med.freeStart'), startFree, 'link'));
}

function episodeGroup(start, allowNew) {
  const eps = app.openEpisodes();
  const choice = medField('episode_id', start);
  const table = app.state.naslag;
  const results = table && ui.icpcQuery ? app.searchIcpc(ui.icpcQuery) : [];
  const chosenRow = ui.icpcChoice ? app.lookupIcpc(ui.icpcChoice) : null;
  const icpcErr = errorOf('icpc_code');
  return el('section', { class: 'card form-group' },
    el('h3', {}, t('med.field.episodeTitle')),
    medSelect('episode_id', null, start,
      [['', t('med.episodeChoose')]].concat(eps.map((it) => [it.id, it.data.icpc_code + ' · ' + it.data.name]), allowNew ? [['icpc', t('med.episodeIcpc')]] : []),
      { onchange: render, aria: t('med.field.episode') + ' ' + t('patient.required') }),
    choice === 'icpc' ? [
      table ? [
        el('label', { for: 'med-icpc-q' }, t('med.icpcSearch')),
        el('div', { class: 'search' }, symbol('i-search'),
          el('input', {
            id: 'med-icpc-q', type: 'search', value: ui.icpcQuery, autocomplete: 'off', spellcheck: 'false',
            'aria-invalid': icpcErr ? 'true' : null,
            oninput: (event) => { ui.icpcQuery = event.target.value; render(); },
          })),
        results.length ? el('ul', { class: 'icpc-results', 'aria-label': t('dossier.icpcFound') },
          results.map((r) => el('li', {}, el('button', {
            type: 'button', 'aria-pressed': r.code === ui.icpcChoice ? 'true' : 'false',
            onclick: () => { ui.icpcChoice = r.code; ui.icpcQuery = ''; render(); },
          }, el('span', { class: 'code' }, r.code), el('span', {}, r.title))))) : null,
      ] : el('p', { class: 'hint' }, t('dossier.noIcpcText')),
      chosenRow ? el('div', { class: 'chosen' }, el('span', { class: 'big' }, chosenRow.code + ' · ' + chosenRow.title)) : null,
      el('p', { class: icpcErr ? 'hint error' : 'hint' }, icpcErr || t('med.newEpisodeHint')),
    ] : null);
}

// Geplande afspraken die bij een stop geannuleerd worden, bij de gekozen datum.
function cancelPart(group, start) {
  const date = medField('start_date', start);
  if (!group || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const plan = planSuccessor(group, date, app.today(), { stopping: true });
  if (plan.error || !plan.cancel.length) return null;
  return el('section', { class: 'card form-group warn' },
    el('h3', {}, t('med.cancelTitle')),
    el('ul', { class: 'plain' }, plan.cancel.map((e) => el('li', {}, plannedText(e)))),
    confirmCheck('confirm_cancel', t(plan.cancel.length === 1 ? k('med.confirmCancelOne') : k('med.confirmCancelMany')), plan.cancel.map((e) => e.id).join(',')),
    el('p', { class: 'hint' }, t('med.cancelHint')));
}

// Waarschuwing bij een datum na vandaag, met bevestigen.
function aheadPart(start, words = START_WORDS) {
  const date = medField('start_date', start);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const ahead = startAhead(date, app.today());
  if (!ahead) return null;
  return [
    el('p', { class: 'note warn' }, t(ahead.days === 1 ? words.aheadOne : words.ahead, { date: formatDate(ahead.date), days: count(ahead.days) })),
    confirmCheck('confirm_start', t(words.confirm), ahead.date),
  ];
}

function dateField(start, label, words = START_WORDS) {
  return medInput('start_date', label, start, {
    type: 'date', required: true, errors: words.errors,
    extra: { onchange: (event) => { app.setWorkField('med-start_date', event.target.value); render(); } },
  });
}

function reasonField(start, onTextInput = null) {
  const options = [['', t('med.reasonChoose')]].concat(reasonCodes().map((c) => [c, reasonText(c)]));
  const id = 'med-reason_text';
  // Geen render() bij het verlaten van het veld: die vervangt ook de knop
  // Opslaan, en dan gaat een klik vanuit dit veld verloren.
  const extra = onTextInput ? { oninput: (event) => { app.setWorkField(id, event.target.value); onTextInput(); } } : {};
  return [
    medSelect('reason_code', t('med.field.reason') + ' ' + t('patient.required'), start, options, { hint: t('med.reasonHint'), onchange: render }),
    medInput('reason_text', t('med.field.reasonText') + (medField('reason_code', start) === STOP_REASON_OTHER ? ' ' + t('patient.required') : ''), start,
      { extra }),
  ];
}

// De bevestigde datum of id's, of leeg.
function confirmed(id) {
  const node = document.getElementById(id);
  return node && node.checked ? node.value : '';
}

function confirmedIds(id) {
  return confirmed(id).split(',').filter(Boolean);
}

function fieldValue(id) {
  const node = document.getElementById(id);
  return node ? node.value : undefined;
}

const FORM_TITLE = { new: k('med.form.new'), change: k('med.form.change'), correct: k('med.form.correct') };

function radioValue(name) {
  const node = document.querySelector('input[name="med-' + name + '"]:checked');
  return node ? node.value : '';
}

// Een keuze met rondjes; `options`: [waarde, tekstsleutel, toelichting,
// uit]. Kiezen tekent het scherm opnieuw, want het plan hangt ervan af.
function choiceGroup(name, legend, options, current) {
  const id = 'med-' + name;
  const err = errorOf(name);
  return el('fieldset', { class: 'radios' },
    el('legend', {}, legend),
    options.map(([value, label, hint, disabled]) => el('label', { class: 'check' },
      el('input', {
        type: 'radio', name: id, id: id + '-' + value, value, checked: current === value, disabled: Boolean(disabled),
        'aria-invalid': err ? 'true' : null, onchange: () => { app.setWorkField(id, value); render(); },
      }),
      el('span', {}, t(label), hint ? el('span', { class: 'detail' }, hint) : null))),
    err ? el('p', { class: 'hint error' }, err) : null);
}

// De keten zoals ze na het plan wordt, voor "Zo wordt het": de nieuwe stap
// (`newData`) en een stopafspraak doen mee; null als de keten niet te volgen
// is.
// Melding "mogelijk tekort" per stap die langer gaat lopen dan haar recept dekt.
function shortageNotes(group, after) {
  return shortages(group, after, app.state.medication).map(({ entry, until }) => el('p', { class: 'note warn', role: 'status' },
    t('med.shortage', { step: entryText(entry), until: formatDate(until), to: entry.to ? formatDate(entry.to) : t('med.endOpen') })));
}

function previewChain(group, plan, newData) {
  const after = chainAfterPlan(group, plan, newData);
  if (!after) return null;
  const changed = new Set(plan.updates.map((u) => u.entry.id).concat(NEW_STEP, STOP_STEP));
  const rows = after.chain.slice().reverse().map((e) => el('li', { class: changed.has(e.id) ? 'row-static new' : 'row-static' },
    el('span', { class: 'stack' },
      el('span', { class: 'title' }, e.id === NEW_STEP ? t('med.newStep') : entryText(e)),
      el('span', { class: 'detail' }, periodText(e)))));
  const gone = plan.cancel.map((e) => el('li', { class: 'row-static cancelled' },
    el('span', { class: 'stack' }, el('span', { class: 'title' }, entryText(e)), el('span', { class: 'detail' }, t('med.status.cancelled')))));
  return [el('h3', {}, t('med.previewTitle')), shortageNotes(group, after), el('section', { class: 'card' }, el('ul', { class: 'list dossier history preview' }, rows, gone))];
}

// Wordt de gekozen eerste stap verplaatst? Dan wordt de nieuwe stap de
// eerste afspraak van de behandeling, en die heeft geen reden van wijzigen.
function movesFirstStep(group, form, start) {
  const date = medField('start_date', start);
  if (!group || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const plan = app.shiftPlan(group, { type: 'change', targetId: form.agreementId, startDate: date, place: medField('place', {}) || null });
  return !plan.error && plan.place === 'replace' && !plan.previous;
}

// Wijzigen in de keten: verplaatsen of invoegen, wat er met de stappen
// hierna gebeurt, hoe het wordt, en de bevestiging van wat geannuleerd wordt.
function chainPart(group, form, start) {
  const date = medField('start_date', start);
  if (!group || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const end = medField('end_date', start);
  const plan = app.shiftPlan(group, {
    type: 'change', targetId: form.agreementId, startDate: date, endDate: /^\d{4}-\d{2}-\d{2}$/.test(end) ? end : null,
    place: medField('place', {}) || null, later: medField('later', {}) || null,
  });
  if (plan.error) return null;
  const target = group.chain.find((e) => e.id === form.agreementId);
  const parts = [];
  if (plan.places.length > 1) {
    parts.push(choiceGroup('place', t('med.placeTitle'), [
      ['replace', k('med.place.replace'), target === group.chain[0] ? t('med.place.replaceFirstHint', { date: formatDate(target.from) }) : t('med.place.replaceHint', { date: formatDate(target.from) })],
      ['insert', k('med.place.insert'), t('med.place.insertHint', { dose: entryText(target) })],
    ], medField('place', {})));
  }
  if (plan.choices.length) {
    const blocked = plan.blocked ? t('med.shiftBlockedBy', { step: entryText(plan.blocked), date: formatDate(plan.blocked.from) }) : null;
    parts.push(choiceGroup('later', t('med.laterTitle'), [
      ['shift', k('med.later.shift'), blocked || t('med.later.shiftHint'), !plan.choices.includes('shift')],
      ['keep', k('med.later.keep'), t('med.later.keepHint')],
      ['annul', k('med.later.annul'), t('med.later.annulHint')],
    ], plan.later));
  }
  if (plan.needs) return el('section', { class: 'card form-group' }, parts);
  const confirm = plan.cancel.filter((e) => e.id !== form.agreementId || plan.place !== 'replace');
  const newData = { treatment_id: group.treatmentId, previous_id: plan.previous ? plan.previous.id : undefined, start_date: date, end_date: /^\d{4}-\d{2}-\d{2}$/.test(end) ? end : undefined };
  return [
    parts.length ? el('section', { class: 'card form-group' }, parts) : null,
    group.chain.length > 1 || plan.cancel.length ? previewChain(group, plan, newData) : null,
    confirm.length ? el('section', { class: 'card form-group warn' },
      el('h3', {}, t('med.cancelTitle')),
      el('ul', { class: 'plain' }, confirm.map((e) => el('li', {}, plannedText(e)))),
      confirmCheck('confirm_cancel', t(confirm.length === 1 ? k('med.confirmCancelOne') : k('med.confirmCancelMany')), confirm.map((e) => e.id).join(',')),
      el('p', { class: 'hint' }, t('med.cancelHint'))) : null,
  ];
}

export function agreementFormScreen() {
  const form = app.state.medForm;
  const today = app.today();
  const group = form.treatmentId ? app.treatmentGroup(form.treatmentId) : null;
  const saved = form.agreementId ? app.agreementById(form.agreementId) : null;
  const start = startValues(saved ? saved.data : null, form.mode, today);
  const save = async (prescription = false) => {
    const inputs = {
      dose: doseInput(), instructions: fieldValue('med-instructions'), start_date: fieldValue('med-start_date'),
      end_date: fieldValue('med-end_date'), confirm_start: confirmed('med-confirm_start'), confirm_cancel: confirmedIds('med-confirm_cancel'),
    };
    if (form.mode !== 'change') {
      if (ui.medFree) inputs.product = { source: 'free', name: fieldValue('med-free') || '' };
      else if (ui.medProduct) inputs.product = ui.medProduct;
      else if (form.mode === 'new') inputs.product = null;
      const ep = fieldValue('med-episode_id');
      if (ep === 'icpc') inputs.icpc_code = ui.icpcChoice || '';
      else inputs.episode_id = ep;
    }
    if (document.getElementById('med-reason_code')) {
      inputs.reason_code = fieldValue('med-reason_code');
      inputs.reason_text = fieldValue('med-reason_text');
    }
    if (form.mode === 'correct' && !ui.medProduct && !ui.medFree) delete inputs.product;
    if (form.mode === 'change') {
      inputs.place = radioValue('place') || undefined;
      inputs.later = radioValue('later') || undefined;
    }
    if (!(await app.saveAgreement(inputs, { prescription }))) focusFirstError();
  };
  const withPrescription = form.mode === 'new' || form.mode === 'change' ? [t('med.saveWithRx'), () => save(true)] : null;
  const groups = [
    form.mode === 'correct' ? el('p', { class: 'note' }, t('med.correctText')) : null,
    form.mode === 'change' || (form.mode === 'correct' && !app.canCorrectProduct(saved.id))
      ? el('section', { class: 'card form-group' }, el('h3', {}, t('med.field.product')), el('p', { class: 'big-text' }, productName(saved.data)),
        form.mode === 'correct' ? el('p', { class: 'hint' }, t('med.productLocked')) : null)
      : productGroup(saved ? saved.data : null),
    form.mode === 'correct' && group && group.chain.length > 1 && app.canCorrectProduct(saved.id) ? el('p', { class: 'hint' }, t('med.productAllSteps')) : null,
    doseGroup(start),
    form.mode === 'change' ? null : episodeGroup(start, form.mode === 'new'),
    el('section', { class: 'card form-group' },
      el('h3', {}, t('med.dates')),
      dateField(start, t('med.field.start')),
      aheadPart(start),
      medInput('end_date', t('med.field.end'), start, {
        type: 'date', hint: t('med.endHint'),
        extra: form.mode === 'change' ? { onchange: (event) => { app.setWorkField('med-end_date', event.target.value); render(); } } : {},
      }),
      form.mode === 'change' && saved.data.start_date > today ? el('p', { class: 'hint' }, t('med.stepWas', { date: formatDate(saved.data.start_date) })) : null),
    form.mode === 'change' && movesFirstStep(group, form, start) ? el('p', { class: 'note' }, t('med.firstStepMoved'))
      : form.mode === 'change' || (saved && saved.data.previous_id) ? el('section', { class: 'card form-group' }, el('h3', {}, t('med.field.reason')), reasonField(start)) : null,
    form.mode === 'change' ? chainPart(group, form, start) : null,
  ];
  // Na het tekenen: de zin bij de dosering.
  queueMicrotask(updatePreview);
  return page({
    head: patientHeader(t(FORM_TITLE[form.mode]), backLink(form.treatmentId ? t('med.treatment') : t('nav.medication'), toTreatment)),
    body: [
      editForm(() => save(), groups, toTreatment, withPrescription),
      form.mode !== 'change' && app.state.medicines && !ui.medFree
        ? el('p', { class: 'hint source-note' }, t('medicines.derived', { stand: standText(app.state.medicines.stand) })) : null,
    ],
    navbar: true,
  });
}

export function stopFormScreen() {
  const form = app.state.medForm;
  const today = app.today();
  const group = app.treatmentGroup(form.treatmentId);
  const saved = app.agreementById(form.agreementId);
  const stop = plannedStop(group, today);
  const title = t(stop ? k('med.changeStopDate') : k('med.stop'));
  // Bij een geplande staking begint het formulier met haar datum en reden.
  const start = stop ? { start_date: stop.from, reason_code: stop.data.reason_code, reason_text: stop.data.reason_text } : { start_date: today };
  const next = group ? nextPlanned(group, today) : null;
  // Zolang datum en reden die van de geplande staking zijn, verandert
  // opslaan niets: dan geen waarschuwing en niets dat geannuleerd wordt.
  const isUnchanged = () => sameStop(stop, medField('start_date', start), { reason_code: medField('reason_code', start), reason_text: medField('reason_text', start) });
  let unchanged = isUnchanged();
  const ahead = () => (unchanged ? null : aheadPart(start, STOP_WORDS));
  const cancel = () => (unchanged ? null : cancelPart(group, start));
  const aheadBox = el('div', {}, ahead());
  const cancelBox = el('div', {}, cancel());
  // Typen in de toelichting kan 'ongewijzigd' omzetten; dan alleen deze
  // twee blokken opnieuw, zodat focus, vinkjes en de knop blijven staan.
  const reasonTyped = () => {
    if (isUnchanged() === unchanged) return;
    unchanged = !unchanged;
    replace(aheadBox, ahead());
    replace(cancelBox, cancel());
  };
  const save = async () => {
    const ok = await app.saveAgreement({
      start_date: fieldValue('med-start_date'), reason_code: fieldValue('med-reason_code'), reason_text: fieldValue('med-reason_text'),
      confirm_start: confirmed('med-confirm_start'), confirm_cancel: confirmedIds('med-confirm_cancel'),
    });
    if (!ok) focusFirstError();
  };
  return page({
    head: patientHeader(title, backLink(t('med.treatment'), toTreatment)),
    body: editForm(save, [
      el('section', { class: 'card' },
        el('p', { class: 'strong' }, productName(saved.data)),
        el('p', { class: 'muted' }, doseText(saved.data.dose) + ' · ' + sinceOrFrom(saved.data.start_date)),
        next ? el('p', { class: 'muted' }, plannedText(next)) : null),
      el('section', { class: 'card form-group' },
        el('h3', {}, title),
        dateField(start, t('med.field.stopDate'), STOP_WORDS),
        aheadBox,
        reasonField(start, reasonTyped)),
      cancelBox,
    ], toTreatment),
    navbar: true,
  });
}

