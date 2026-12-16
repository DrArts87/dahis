// Voorschrijver en handtekening, bij het inrichten en onder Meer.
import { el } from '../dom.js';
import { t } from '../i18n.js';
import { PRESCRIBER_FIELDS, PRESCRIBER_INPUT, formValues } from '../prescriber.js';
import { SignatureError, fromSource, fromFile, drawSignature } from '../signature.js';
import { app, k, render, ui } from './context.js';
import { backLink, button, filePicker, formInput, header, knownError, page, value } from './common.js';
import { onboardingFlag, step } from './unlock.js';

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

export function resetSignature() {
  ui.sig = freshSignature();
}

// Is het formulier met de handtekening zichtbaar? Zo niet, dan vervalt een
// concept, hoe de gebruiker het formulier ook verliet (review PR #47, 1).
export function signatureFormVisible() {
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
export function prescriberSetupScreen() {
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
export function prescriberEditScreen() {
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
