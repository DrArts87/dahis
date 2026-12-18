// Het receptscherm: per afspraak de hoeveelheid en verstrekkingsduur, de
// receptgegevens (apotheek, reden op het recept, handtekening) en Afdrukken.
// Afdrukken legt eerst de verstrekkingsverzoeken vast (met de regel `print`
// in het logboek) en opent daarna het afdrukvenster; de bladen (rxsheet.js)
// staan als afdrukweergave op dit scherm.
import { el } from '../dom.js';
import { t } from '../i18n.js';
import { formatDate } from '../patient.js';
import {
  MED_ERRORS, amountWithWords, doseText, durationLimit, proposedDuration, quantityFor, prescriptionStart, unitText,
} from '../medication.js';
import { app, k, render, root, ui } from './context.js';
import {
  backLink, button, focusFirstError, formInput, knownError, openPrintDialog, page, rowButton, workValue,
} from './common.js';
import { symbol } from '../dom.js';
import { patientHeader } from './dossier.js';
import { durationText, prescriptionSheets, signatureDrawable, signaturesDrawn } from './rxsheet.js';
import { hypersensitivityBox } from './medication.js';

const rxError = knownError(MED_ERRORS.concat([k('rx.error.asNeededQuantity')]), 'dossier.error.text');

const SIGNATURES = Object.freeze([['printed', k('rx.signature.printed')], ['blank', k('rx.signature.blank')]]);

function rxField(name, start) {
  return workValue('rx-', name, start);
}

function episodeText(id) {
  const ep = app.state.dossier.find((it) => it.id === id);
  return ep ? ep.data.icpc_code + ' · ' + ep.data.name : '';
}

function periodText(data) {
  if (!data.end_date) return t('rx.openEnd');
  return formatDate(data.start_date) + ' – ' + formatDate(data.end_date);
}

function requestById(id) {
  return id ? app.state.medication.find((it) => it.id === id) || null : null;
}

function opiumTag(agreement) {
  return agreement.data.product.opium === true ? el('span', { class: 'pill warn' }, t('rx.opium')) : null;
}

// "Was 60 tabletten, 60 dagen (03-01-2027)." onder een middel bij herhalen.
function wasText(previous) {
  const r = previous.data;
  return t(r.duration_days ? k('rx.was') : k('rx.wasNoDays'), {
    quantity: r.quantity, unit: unitText(r.unit, r.unit_version, r.quantity !== 1),
    days: r.duration_days ? durationText(r.duration_days) : '', date: formatDate(r.request_date),
  });
}

function lineError(i, field) {
  const e = app.state.medErrors[i + '.' + field];
  return e || null;
}

// Een nieuwe duur voor één regel. Voorbij de laatste gebruiksdag meteen een
// fout; anders rekent de hoeveelheid mee, behalve bij zo nodig.
function setDays(agreement, i, value, today) {
  const daysId = 'rx-days' + i;
  const qId = 'rx-q' + i;
  app.setWorkField(daysId, value);
  const daysNode = document.getElementById(daysId);
  if (daysNode && daysNode.value !== value) daysNode.value = value;
  const days = Number(value);
  const over = Number.isSafeInteger(days) && days > durationLimit(agreement.data, today, app.lastUseDayOf(agreement));
  app.markDurationPastEnd(i, over);
  const dose = agreement.data.dose;
  if (dose.as_needed || over) return;
  const q = Number.isSafeInteger(days) ? quantityFor(dose, days) : null;
  if (q === null) return;
  const node = document.getElementById(qId);
  if (node) node.value = String(q);
  app.setWorkField(qId, String(q));
}

// Het vak voor de duur van alle middelen tegelijk; zo nodig slaat het over.
function allDaysBlock(agreements, today) {
  const apply = () => {
    const wanted = Number(inputValue('rx-all'));
    if (!Number.isSafeInteger(wanted) || wanted < 1) return;
    agreements.forEach((a, i) => {
      if (a.data.dose.as_needed) return;
      const days = proposedDuration(a.data, today, wanted, app.lastUseDayOf(a));
      if (days) setDays(a, i, String(days), today);
    });
  };
  return el('section', { class: 'card form-group' },
    el('div', { class: 'dayparts rx-all' },
      el('div', {}, formInput('rx-all', t('rx.duration'), {
        value: workValue('rx-', 'all', { all: '' }), error: null,
        props: { inputmode: 'numeric', oninput: (event) => app.setWorkField('rx-all', event.target.value) },
      })),
      el('div', {}, button(t('rx.apply'), apply, 'secondary'))));
}

function lineBlock(agreement, i, start, previous, repeat, today) {
  const d = agreement.data;
  const dose = d.dose;
  const qId = 'rx-q' + i;
  const daysId = 'rx-days' + i;
  const qErr = lineError(i, 'quantity');
  const daysErr = lineError(i, 'duration_days');
  const shownError = qErr
    ? rxError(dose.as_needed && qErr === 'dossier.error.required' ? 'rx.error.asNeededQuantity' : qErr)
    : daysErr ? rxError(daysErr) : null;
  const recalc = (event) => setDays(agreement, i, event.target.value, today);
  return el('section', { class: 'card form-group rx-line' },
    el('p', { class: 'strong' }, d.product.name, ' ', opiumTag(agreement)),
    el('p', { class: 'muted' }, doseText(dose, { maxPerDay: d.product.opium === true }) + (repeat ? '' : ' · ' + periodText(d))),
    el('div', { class: 'dayparts' },
      el('div', {}, formInput(qId, t('rx.quantity', { unit: unitText(dose.unit, dose.unit_version, true) }), {
        value: rxField('q' + i, start), error: null,
        props: { inputmode: 'numeric', 'aria-invalid': qErr ? 'true' : null, oninput: (event) => app.setWorkField(qId, event.target.value) },
      })),
      el('div', {}, formInput(daysId, t('rx.duration'), {
        value: rxField('days' + i, start), error: null,
        props: { inputmode: 'numeric', 'aria-invalid': daysErr ? 'true' : null, oninput: recalc },
      }))),
    shownError ? el('p', { class: 'hint error' }, shownError) : null,
    previous ? el('p', { class: 'hint' }, wasText(previous)) : null);
}

// Reden op het recept: bij een stof waarvoor de wet het eist, aan en niet
// uit te zetten.
function reasonCheck(agreement, i, start) {
  const id = 'rx-reason' + i;
  const locked = agreement.data.product.reason_required === true;
  const reason = episodeText(agreement.data.episode_id);
  const checked = locked || rxField('reason' + i, start) === 'true';
  const err = lineError(i, 'reason_on_prescription');
  return [
    el('label', { class: 'check' },
      el('input', {
        id, type: 'checkbox', checked, disabled: locked, 'aria-invalid': err ? 'true' : null,
        onchange: (event) => app.setWorkField(id, String(event.target.checked)),
      }),
      el('span', {}, t('rx.reason', { reason }))),
    locked ? el('p', { class: 'hint' }, t('rx.reasonLocked')) : null,
    err ? el('p', { class: 'hint error' }, rxError(err)) : null,
  ];
}

function signatureChoice(start) {
  const cur = rxField('signature', start);
  return el('fieldset', { class: 'radios' },
    el('legend', {}, t('rx.signature')),
    SIGNATURES.map(([value, label]) => el('label', { class: 'check' },
      el('input', {
        type: 'radio', name: 'rx-signature', id: 'rx-signature-' + value, value, checked: cur === value,
        onchange: () => app.setWorkField('rx-signature', value),
      }),
      el('span', {}, t(label)))));
}

function checkedValue(name) {
  const node = document.querySelector('input[name="' + name + '"]:checked');
  return node ? node.value : '';
}

function inputValue(id) {
  const node = document.getElementById(id);
  return node ? node.value : '';
}

function isChecked(id) {
  const node = document.getElementById(id);
  return Boolean(node && node.checked);
}

export function prescriptionScreen() {
  const rx = app.state.medRx;
  const today = app.today();
  const agreements = rx.agreementIds.map((id) => app.agreementById(id)).filter(Boolean);
  const patient = app.patientById(app.state.openPatientId);
  const start = { pharmacy: patient && patient.data.pharmacy ? patient.data.pharmacy : '', signature: 'printed' };
  const previous = agreements.map((a) => (rx.repeat ? requestById((rx.previous || {})[a.id]) : null));
  agreements.forEach((a, i) => {
    const line = prescriptionStart(a.data, today, previous[i], app.lastUseDayOf(a));
    start['q' + i] = line.quantity;
    start['days' + i] = line.days;
  });
  const back = () => { app.say(null); app.showMedication(); };
  const print = async () => {
    const lines = agreements.map((a, i) => ({
      quantity: inputValue('rx-q' + i), duration_days: inputValue('rx-days' + i),
      reason_on_prescription: a.data.product.reason_required === true || isChecked('rx-reason' + i),
    }));
    const signature = checkedValue('rx-signature') || 'printed';
    ui.rxSignature = signature;
    if (signature === 'printed' && !(await signatureDrawable())) { app.say('rx.error.signature'); return; }
    const ok = await app.savePrescription({ lines, pharmacy: inputValue('rx-pharmacy') });
    if (!ok) { focusFirstError(); return; }
    render();
    if (!(await signaturesDrawn(root))) { app.finishPrescription(); app.say('rx.error.signatureSaved'); return; }
    openPrintDialog('med-prescription', () => app.finishPrescription());
  };
  const pharmacyError = Object.keys(app.state.medErrors).find((key) => key.endsWith('.pharmacy'));
  const printed = rx.printed ? rx.printed.map((id) => app.state.medication.find((it) => it.id === id)).filter(Boolean) : null;
  return page({
    head: patientHeader(t(rx.repeat ? k('rx.repeatTitle') : k('rx.title')), backLink(t('nav.medication'), back)),
    body: [
      el('div', { class: 'no-print' },
        hypersensitivityBox(app.state.openPatientId),
        rx.repeat ? allDaysBlock(agreements, today) : null,
        agreements.map((a, i) => lineBlock(a, i, start, previous[i], rx.repeat, today)),
        el('h3', {}, t('rx.details')),
        el('section', { class: 'card form-group' },
          formInput('rx-pharmacy', t('rx.pharmacy'), {
            value: rxField('pharmacy', start),
            error: pharmacyError ? rxError(app.state.medErrors[pharmacyError]) : null,
            props: { oninput: (event) => app.setWorkField('rx-pharmacy', event.target.value) },
          }),
          agreements.map((a, i) => reasonCheck(a, i, start)),
          signatureChoice(start)),
        button(t('rx.print'), print, 'primary', { disabled: app.state.busy || Boolean(rx.printed) }),
        button(t('common.cancel'), back, 'secondary'),
        el('section', { class: 'note warn' },
          el('p', { class: 'strong' }, t('overview.warnTitle')),
          el('p', {}, t('overview.warnText')))),
      printed && printed.length === agreements.length
        ? prescriptionSheets(agreements.map((agreement, i) => ({ agreement, request: printed[i] })), { signature: ui.rxSignature || 'printed' })
        : null,
    ],
    navbar: true,
  });
}

// --- Herhaalrecept: middelen kiezen ----------------------------------------------------------

// Actuele middelen staan aangevinkt, geplande niet.
function choiceRow(choice, today) {
  const a = choice.entry;
  const id = 'rep-' + a.id;
  const planned = a.from > today;
  const checked = workValue('rep-', a.id, { [a.id]: planned ? 'false' : 'true' }) === 'true';
  const r = choice.previous ? choice.previous.data : null;
  const last = r
    ? t('rx.lastRequest', { date: formatDate(r.request_date), quantity: r.quantity, unit: unitText(r.unit, r.unit_version, r.quantity !== 1) })
    : t('rx.noRequest');
  const sub = [doseText(a.data.dose), planned ? t('date.from', { date: formatDate(a.from) }) : null, last].filter(Boolean).join(' · ');
  return el('label', { class: 'check' },
    el('input', { id, type: 'checkbox', checked, onchange: (event) => { app.setWorkField(id, String(event.target.checked)); render(); } }),
    el('span', {}, el('span', { class: 'strong' }, a.data.product.name), ' ', opiumTag(a), el('span', { class: 'detail' }, sub)));
}

export function repeatChoiceScreen() {
  const today = app.today();
  const choices = app.repeatChoices();
  const chosen = () => choices.filter((c) => isChecked('rep-' + c.entry.id)).map((c) => c.entry.id);
  const current = choices.filter((c) => c.entry.from <= today);
  const planned = choices.filter((c) => c.entry.from > today);
  const n = choices.filter((c) => workValue('rep-', c.entry.id, { [c.entry.id]: c.entry.from > today ? 'false' : 'true' }) === 'true').length;
  const back = () => { app.say(null); app.showMedication(); };
  const group = (title, list) => (list.length
    ? [el('h3', {}, t(title)), el('section', { class: 'card form-group' }, list.map((c) => choiceRow(c, today)))]
    : null);
  return page({
    head: patientHeader(t('rx.repeatTitle'), backLink(t('nav.medication'), back)),
    body: [
      hypersensitivityBox(app.state.openPatientId),
      choices.length ? null : el('p', { class: 'muted' }, t('rx.noRepeat')),
      group(k('med.current'), current),
      group(k('rx.planned'), planned),
      button(t(n === 1 ? k('rx.repeatOne') : k('rx.repeatMany'), { n }), () => app.repeatPrescription(chosen()), 'primary', { disabled: app.state.busy || n === 0 }),
      button(t('common.cancel'), back, 'secondary'),
    ],
    navbar: true,
  });
}

// --- Recepten: lijsten en opnieuw afdrukken -------------------------------------------------

// RECENT_REQUESTS: zoveel recepten toont de tab Recepten van het
// medicatieoverzicht, tot Alle tonen.
export const RECENT_REQUESTS = 10;

// "01-03-2027 · 90 tabletten voor 90 dagen"; op een Opiumwetrecept ook in
// letters.
function requestLine(request, agreement) {
  const r = request.data;
  const opium = Boolean(agreement && agreement.data.product.opium === true);
  const n = opium ? amountWithWords(r.quantity) : String(r.quantity);
  const what = n + ' ' + unitText(r.unit, r.unit_version, r.quantity !== 1);
  return formatDate(r.request_date) + ' · '
    + (r.duration_days ? t('rx.forDays', { what, days: durationText(r.duration_days) }) : what);
}

function warnNote() {
  return el('section', { class: 'note warn' },
    el('p', { class: 'strong' }, t('overview.warnTitle')),
    el('p', {}, t('overview.warnText')));
}

// Tab Recepten van een behandeling: kies een recept en druk het opnieuw af.
// Het nieuwste staat gekozen.
export function treatmentRequests(group) {
  const requests = app.patientRequests(group.treatmentId);
  if (!requests.length) return el('p', { class: 'muted' }, t('rx.none'));
  const picked = requests.find((r) => r.id === ui.rxPick) || requests[0];
  const reprint = app.state.medReprint;
  const print = async () => {
    app.say(null);
    if (!(await signatureDrawable())) { app.say('rx.error.signature'); return; }
    if (!(await app.reprintPrescription([picked.id]))) return;
    render();
    if (!(await signaturesDrawn(root))) { app.cancelReprint(); app.say('rx.error.signature'); return; }
    openPrintDialog('med-treatment', () => app.finishReprint());
  };
  const items = reprint ? reprint.requestIds.map((id) => app.state.medication.find((it) => it.id === id)).filter(Boolean)
    .map((request) => ({ request, agreement: app.agreementById(request.data.agreement_id) })).filter((it) => it.agreement) : [];
  return [
    el('div', { class: 'no-print' },
      el('section', { class: 'card' }, el('ul', { class: 'list dossier medication' }, requests.map((r) => {
        const a = app.agreementById(r.data.agreement_id);
        return el('li', { class: r === picked ? 'highlight' : null },
          rowButton(() => { ui.rxPick = r.id; render(); }, el('span', { class: 'stack' },
            el('span', { class: 'title' }, requestLine(r, a)),
            a ? el('span', { class: 'detail' }, t('rx.withDose', { dose: doseText(a.data.dose) })) : null,
            r.data.pharmacy ? el('span', { class: 'detail' }, t('rx.sheet.pharmacy') + ': ' + r.data.pharmacy) : null),
          null, { pressed: r === picked }));
      }))),
      button(t('rx.reprint'), print, 'primary', { disabled: app.state.busy || Boolean(reprint) }),
      warnNote()),
    items.length ? prescriptionSheets(items, { signature: 'printed', reprintDate: reprint.date }) : null,
  ];
}

// Tab Recepten van het medicatieoverzicht: de laatste recepten, nieuwste
// eerst. Aanvinken om te herhalen (alleen bij een actueel of gepland
// middel, één recept per middel); een tik op de regel opent het recept in
// de behandeling.
export function overviewRequests() {
  const all = app.patientRequests();
  if (!all.length) return el('p', { class: 'muted' }, t('rx.none'));
  const shown = ui.rxAll ? all : all.slice(0, RECENT_REQUESTS);
  const repeatable = new Set(app.repeatChoices().map((c) => c.group.treatmentId));
  const chosen = all.filter((r) => repeatable.has(r.data.treatment_id) && workValue('rxsel-', r.id, {}) === 'true');
  const open = (r) => { ui.medTreatmentTab = 'requests'; ui.rxPick = r.id; app.say(null); app.showTreatment(r.data.treatment_id); };
  return [
    button(t('rx.repeatSelected', { n: chosen.length }), () => app.repeatRequests(chosen.map((r) => r.id)), 'primary',
      { disabled: app.state.busy || chosen.length === 0 }),
    el('section', { class: 'card' }, el('ul', { class: 'list dossier medication rx-list' }, shown.map((r) => {
      const a = app.agreementById(r.data.agreement_id);
      const can = repeatable.has(r.data.treatment_id);
      const id = 'rxsel-' + r.id;
      return el('li', { class: can ? null : 'muted-row' },
        el('input', {
          id, type: 'checkbox', disabled: !can, checked: can && workValue('rxsel-', r.id, {}) === 'true',
          'aria-label': t('rx.select', { name: a ? a.data.product.name : '' }),
          onchange: (event) => {
            // Eén recept per middel: een ander recept van hetzelfde middel gaat uit.
            if (event.target.checked) {
              for (const other of all) if (other !== r && other.data.treatment_id === r.data.treatment_id) app.setWorkField('rxsel-' + other.id, 'false');
            }
            app.setWorkField(id, String(event.target.checked)); render();
          },
        }),
        rowButton(() => open(r), [
          el('span', { class: 'stack' },
            el('span', { class: 'title' }, a ? a.data.product.name : t('rx.unknown'), ' ', a ? opiumTag(a) : null),
            el('span', { class: 'detail' }, [requestLine(r, a), can ? null : t('rx.notRepeatable')].filter(Boolean).join(' · '))),
          symbol('i-chev', 'chev'),
        ]));
    }))),
    all.length > shown.length ? button(t('rx.showAll', { n: all.length }), () => { ui.rxAll = true; render(); }, 'secondary') : null,
    el('p', { class: 'hint' }, t('rx.listHint')),
  ];
}

// "01-03-2027 · 90 tabletten" bij de actuele afspraak.
export function lastRequestText(request) {
  const r = request.data;
  return formatDate(r.request_date) + ' · ' + r.quantity + ' ' + unitText(r.unit, r.unit_version, r.quantity !== 1);
}
