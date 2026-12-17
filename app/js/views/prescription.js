// Het receptscherm: per afspraak de hoeveelheid en verstrekkingsduur, de
// receptgegevens (apotheek, reden op het recept, handtekening) en Afdrukken.
// Afdrukken legt eerst de verstrekkingsverzoeken vast (met de regel `print`
// in het logboek) en opent daarna het afdrukvenster; het blad zelf staat
// als afdrukweergave op dit scherm.
import { el } from '../dom.js';
import { t } from '../i18n.js';
import { formatDate, initialsOf, surname } from '../patient.js';
import {
  MED_ERRORS, doseText, proposedDuration, quantityFor, unitText,
} from '../medication.js';
import { app, k, render, ui } from './context.js';
import {
  backLink, button, focusFirstError, formInput, knownError, openPrintDialog, page, workValue,
} from './common.js';
import { patientHeader } from './dossier.js';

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

// Beginwaarden per afspraak: de voorgestelde duur en de hoeveelheid daarbij
// (bij zo nodig leeg: die vult de arts in).
function startLine(agreement, today) {
  const days = proposedDuration(agreement.data, today);
  const quantity = days ? quantityFor(agreement.data.dose, days) : null;
  return { days: days || '', quantity: quantity === null ? '' : quantity };
}

function lineError(i, field) {
  const e = app.state.medErrors[i + '.' + field];
  return e || null;
}

// Hoeveelheid en verstrekkingsduur naast elkaar; een fout over de hele
// breedte eronder. Een andere duur rekent de hoeveelheid opnieuw uit,
// behalve bij zo nodig.
function lineBlock(agreement, i, start) {
  const d = agreement.data;
  const dose = d.dose;
  const qId = 'rx-q' + i;
  const daysId = 'rx-days' + i;
  const qErr = lineError(i, 'quantity');
  const daysErr = lineError(i, 'duration_days');
  const shownError = qErr
    ? rxError(dose.as_needed && qErr === 'dossier.error.required' ? 'rx.error.asNeededQuantity' : qErr)
    : daysErr ? rxError(daysErr) : null;
  const recalc = (event) => {
    app.setWorkField(daysId, event.target.value);
    if (dose.as_needed) return;
    const days = Number(event.target.value);
    const q = Number.isSafeInteger(days) ? quantityFor(dose, days) : null;
    if (q === null) return;
    const node = document.getElementById(qId);
    if (node) node.value = String(q);
    app.setWorkField(qId, String(q));
  };
  return el('section', { class: 'card form-group rx-line' },
    el('p', { class: 'strong' }, d.product.name),
    el('p', { class: 'muted' }, doseText(dose) + ' · ' + periodText(d)),
    el('div', { class: 'dayparts' },
      el('div', {}, formInput(qId, t('rx.quantity', { unit: unitText(dose.unit, dose.unit_version, true) }), {
        value: rxField('q' + i, start), error: null,
        props: { inputmode: 'numeric', 'aria-invalid': qErr ? 'true' : null, oninput: (event) => app.setWorkField(qId, event.target.value) },
      })),
      el('div', {}, formInput(daysId, t('rx.duration'), {
        value: rxField('days' + i, start), error: null,
        props: { inputmode: 'numeric', 'aria-invalid': daysErr ? 'true' : null, oninput: recalc },
      }))),
    shownError ? el('p', { class: 'hint error' }, shownError) : null);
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

// Het blad zoals het wordt afgedrukt: alleen zichtbaar in de afdruk.
function sheet(agreements, requests, signature) {
  const patient = app.patientById(app.state.openPatientId);
  const v = app.state.prescriber;
  const p = patient.data;
  return el('div', { class: 'print-only rx-sheet' },
    el('div', { class: 'rx-head' },
      el('p', { class: 'strong' }, v.name), el('p', {}, v.profession + ' · BIG ' + v.big + ' · AGB ' + v.agb),
      el('p', {}, v.practice), el('p', {}, v.address + ', ' + v.postcode + ' ' + v.city), el('p', {}, v.phone + ' · ' + v.email)),
    el('p', {}, t('rx.sheetDate', { date: formatDate(requests[0].data.request_date) })),
    el('div', { class: 'rx-patient' },
      el('p', { class: 'strong' }, [surname(p), initialsOf(p)].filter(Boolean).join(', ')),
      el('p', {}, formatDate(p.birth_date)), el('p', {}, p.address + ', ' + p.postcode + ' ' + p.city)),
    requests.map((r, i) => {
      const a = agreements[i].data;
      return el('div', { class: 'rx-item' },
        el('p', { class: 'strong' }, 'R/ ' + a.product.name),
        el('p', {}, t('rx.sheetQuantity', {
          n: r.data.quantity, unit: unitText(r.data.unit, r.data.unit_version, r.data.quantity !== 1),
        })),
        el('p', {}, 'S/ ' + doseText(a.dose)),
        r.data.reason_on_prescription ? el('p', {}, t('rx.reason', { reason: episodeText(a.episode_id) })) : null);
    }),
    requests[0].data.pharmacy ? el('p', {}, t('rx.sheetPharmacy', { pharmacy: requests[0].data.pharmacy })) : null,
    el('div', { class: 'rx-sign' }, signature === 'blank' ? el('p', {}, t('rx.signHere')) : el('p', {}, v.name)));
}

export function prescriptionScreen() {
  const rx = app.state.medRx;
  const today = app.today();
  const agreements = rx.agreementIds.map((id) => app.agreementById(id)).filter(Boolean);
  const patient = app.patientById(app.state.openPatientId);
  const start = { pharmacy: patient && patient.data.pharmacy ? patient.data.pharmacy : '', signature: 'printed' };
  agreements.forEach((a, i) => {
    const line = startLine(a, today);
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
    const ok = await app.savePrescription({ lines, pharmacy: inputValue('rx-pharmacy') });
    if (!ok) { focusFirstError(); return; }
    render();
    openPrintDialog('med-prescription', () => app.finishPrescription());
  };
  const pharmacyError = Object.keys(app.state.medErrors).find((key) => key.endsWith('.pharmacy'));
  const printed = rx.printed ? rx.printed.map((id) => app.state.medication.find((it) => it.id === id)).filter(Boolean) : null;
  return page({
    head: patientHeader(t('rx.title'), backLink(t('nav.medication'), back)),
    body: [
      el('div', { class: 'no-print' },
        agreements.map((a, i) => lineBlock(a, i, start)),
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
      printed && printed.length === agreements.length ? sheet(agreements, printed, ui.rxSignature || 'printed') : null,
    ],
    navbar: true,
  });
}
