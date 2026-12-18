// Het receptblad zoals het wordt afgedrukt (alleen zichtbaar in de afdruk).
// Eén A4 per blad: kop met de voorschrijver, patiënt en apotheek, de
// middelen, de handtekening en onderaan de contactgegevens. Opiumwetmiddelen
// elk op een eigen blad, met de extra's van art. 3 Opiumwetbesluit.
import { el, picture, symbol } from '../dom.js';
import { t } from '../i18n.js';
import { formatDate, initialsOf, surname } from '../patient.js';
import { amountWithWords, doseText, planSheets, unitText } from '../medication.js';
import { drawSignature } from '../signature.js';
import { app } from './context.js';

// Pixels van het getekende vak; de handtekening wordt erin geschaald.
const SIGNATURE_W = 300;
const SIGNATURE_H = 92;

function episodeText(id) {
  const ep = app.state.dossier.find((it) => it.id === id);
  return ep ? ep.data.icpc_code + ' ' + ep.data.name : '';
}

function head(v, date, reprint) {
  return el('div', { class: 'rx-band' },
    el('div', { class: 'rx-who' },
      symbol('logo-w', 'rx-logo'),
      el('div', {},
        el('p', { class: 'rx-name' }, v.name),
        el('p', {}, [v.profession, v.practice].filter(Boolean).join(' · ')),
        el('p', {}, t('rx.sheet.big', { big: v.big })))),
    el('div', { class: 'rx-title' },
      el('p', { class: 'rx-name' }, t('rx.sheet.title')),
      reprint ? el('p', { class: 'rx-badge' }, t('rx.sheet.reprintBadge')) : null,
      el('p', {}, t('rx.sheet.date', { date: formatDate(date) }))));
}

function box(label, ...content) {
  return el('div', { class: 'rx-box' }, el('p', { class: 'rx-label' }, label), el('div', {}, ...content));
}

function patientBox(p) {
  return box(t('rx.sheet.patient'),
    el('p', {}, el('b', { class: 'rx-big' }, [surname(p), initialsOf(p)].filter(Boolean).join(', ')),
      ' · ' + t('rx.sheet.born', { date: formatDate(p.birth_date) })),
    el('p', {}, p.address + ', ' + p.postcode + ' ' + p.city));
}

function quantityText(r, opium) {
  const n = opium ? amountWithWords(r.data.quantity) : String(r.data.quantity);
  return n + ' ' + unitText(r.data.unit, r.data.unit_version, r.data.quantity !== 1);
}

export function durationText(days) {
  return days === 1 ? t('rx.sheet.dayOne') : t('rx.sheet.days', { n: days });
}

function item({ agreement, request }, i, n, opium) {
  const a = agreement.data;
  const r = request.data;
  return el('div', { class: 'rx-item' },
    el('p', { class: 'rx-r' }, 'R/'),
    el('div', { class: 'rx-what' },
      el('p', { class: 'rx-big strong' }, a.product.name),
      el('p', {}, t('rx.sheet.quantity') + ' ', el('b', {}, quantityText(request, opium))),
      el('p', {}, el('b', {}, 'S/'), ' ' + doseText(a.dose, { maxPerDay: opium, inWords: opium })),
      r.duration_days ? el('p', {}, t('rx.sheet.duration', { days: durationText(r.duration_days) })) : null,
      r.reason_on_prescription ? el('p', {}, t('rx.sheet.reason', { reason: episodeText(a.episode_id) })) : null,
      opium ? el('p', {}, t('rx.sheet.repeats') + ' ', el('b', {}, t('rx.sheet.repeatsNone'))) : null),
    el('p', { class: 'rx-count' }, t('rx.sheet.line', { i: i + 1, n })));
}

// Het tekenen op het canvas loopt na het opbouwen van het blad door
// (beelddecodering); afdrukken wacht erop (signaturesDrawn).
const drawing = new WeakMap();

function drawInto(canvas) {
  drawing.set(canvas, drawSignature(canvas, app.state.signature).catch(() => false));
}

// Kan de opgeslagen handtekening getekend worden? Vóór het opslaan van een
// recept, zodat een kapotte handtekening niet pas na het opslaan blijkt.
export function signatureDrawable() {
  const canvas = el('canvas', { width: SIGNATURE_W, height: SIGNATURE_H });
  return drawSignature(canvas, app.state.signature).catch(() => false);
}

// Wacht tot de handtekening op elk blad in `root` getekend is; false als er
// één mislukte.
export async function signaturesDrawn(root) {
  const canvases = Array.from(root.querySelectorAll('canvas.rx-sig'));
  const results = await Promise.all(canvases.map((c) => drawing.get(c) || false));
  return results.every((r) => r === true);
}

// De datum van ondertekening is de dag van deze afdruk (bij een herdruk de
// herdrukdatum). Bij een lege regel vult de arts die zelf in.
function signatureBlock(v, mode, signedOn, showDate) {
  let ink = el('div', { class: 'rx-sig-space' });
  if (mode === 'printed') {
    ink = el('canvas', { class: 'rx-sig', width: SIGNATURE_W, height: SIGNATURE_H, role: 'img', 'aria-label': t('rx.sheet.signatureLabel') });
    drawInto(ink);
  }
  return el('div', { class: 'rx-sign' },
    el('div', {},
      ink,
      el('p', { class: 'rx-sig-name' }, [v.name, v.profession].filter(Boolean).join(', ')),
      showDate ? el('p', { class: 'rx-small' },
        t('rx.sheet.signed', { date: mode === 'printed' ? formatDate(signedOn) : t('rx.sheet.blankDate') })) : null));
}

function foot(v, date, reprintDate, opium, page, pages) {
  const what = [t('rx.sheet.footRecept'), formatDate(date)];
  if (reprintDate) what.push(t('rx.sheet.footReprint', { date: formatDate(reprintDate) }));
  if (opium) what.push(t('rx.sheet.footOpium'));
  const dot = () => el('span', { 'aria-hidden': 'true' }, '●');
  return [
    el('div', { class: 'rx-foot' },
      el('span', {}, what.join(' · ')), el('span', {}, t('rx.sheet.page', { i: page, n: pages }))),
    el('div', { class: 'rx-contact' },
      el('span', {}, v.address + ', ' + v.postcode + ' ' + v.city), dot(),
      el('span', {}, t('rx.sheet.phone', { phone: v.phone })), dot(),
      el('span', {}, v.email), dot(),
      el('span', {}, t('rx.sheet.agb', { agb: v.agb }))),
  ];
}

// `items`: [{agreement, request}] in de volgorde van het receptscherm.
// `signature`: 'printed' of 'blank'. `reprintDate`: de dag van een herdruk,
// anders null; de receptdatum blijft die van het verzoek.
export function prescriptionSheets(items, { signature = 'printed', reprintDate = null } = {}) {
  const v = app.state.prescriber;
  const patient = app.patientById(app.state.openPatientId);
  const p = patient.data;
  const date = items[0].request.data.request_date;
  const signedOn = reprintDate || date;
  const sheets = planSheets(items, (it) => it.agreement.data.product.opium === true);
  const pharmacy = items[0].request.data.pharmacy;
  return el('div', { class: 'print-only rx-sheets' }, sheets.map((sheet, s) => el('section', { class: 'rx-sheet' },
    picture('borderBottom', 'rx-rand'),
    head(v, date, reprintDate),
    sheet.opium ? el('p', { class: 'rx-flag' }, t('rx.sheet.opium')) : null,
    reprintDate ? el('p', { class: 'rx-flag' }, t('rx.sheet.reprint', { date: formatDate(date), today: formatDate(reprintDate) })) : null,
    el('div', { class: 'rx-boxes' },
      patientBox(p),
      pharmacy ? box(t('rx.sheet.pharmacy'), el('p', {}, pharmacy)) : null),
    sheet.lines.map((it, i) => item(it, i, sheet.lines.length, sheet.opium)),
    el('div', { class: 'rx-fill' }),
    signatureBlock(v, signature, signedOn, sheet.opium || Boolean(reprintDate)),
    foot(v, date, reprintDate, sheet.opium, s + 1, sheets.length))));
}
