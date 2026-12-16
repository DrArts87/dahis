// De kaarten van de naslag onder Meer → Algemeen: ICPC en geneesmiddelen.
import { el } from '../dom.js';
import { t } from '../i18n.js';
import { readChosenFile, maxUtf8Bytes } from '../io.js';
import { MAX_CSV_CHARS } from '../medicines.js';
import { MAX_NASLAG_BYTES } from '../icpc.js';
import { app } from './context.js';
import { count, dateTime, referenceCard } from './common.js';

const DAY_MONTH_YEAR = new Intl.DateTimeFormat('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' });

export function standText(stand) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(stand || '');
  return m ? DAY_MONTH_YEAR.format(new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))) : '–';
}

async function pickMedicinesFile(file) {
  if (!file) return;
  let textValue = '';
  // Een veel te groot bestand niet eerst inlezen; zelfde melding als de lezer.
  try { textValue = await readChosenFile(file, maxUtf8Bytes(MAX_CSV_CHARS), { as: 'text' }); } catch (err) { app.say('medicines.invalid', { detail: '' }); return; }
  await app.importMedicines(textValue);
}

export function medicinesCard() {
  const n = app.state.medicines;
  let status;
  if (n) {
    status = [
      el('p', {}, t('medicines.loadedStand', { stand: standText(n.stand), count: count(n.count) })),
      n.loadedAt ? el('p', { class: 'hint' }, t('medicines.loadedAt', { date: dateTime(n.loadedAt) })) : null,
      n.sha256 ? el('p', { class: 'hint tech' }, t('medicines.fingerprint', { hash: n.sha256.slice(0, 16) })) : null,
    ];
  } else if (app.state.medicinesStatus === 'loading') {
    status = el('p', { role: 'status' }, t('common.busy'));
  } else if (app.state.medicinesStatus === 'error') {
    status = el('p', { class: 'note warn' }, t('medicines.readFailed'));
  } else {
    status = el('p', {}, t('medicines.none'));
  }
  return referenceCard({
    id: 'medicines-file', icon: 'i-capsule', title: t('medicines.title'), accept: '.csv,text/csv,text/plain',
    loaded: Boolean(n), choose: t('medicines.choose'), other: t('medicines.other'), onFile: pickMedicinesFile,
    status, picker: !(app.state.busy && !n), hints: [t('medicines.how'), t('medicines.note')],
  });
}

const MONTH_YEAR = new Intl.DateTimeFormat('nl-NL', { month: 'long', year: 'numeric' });

function publishedText(published) {
  const m = /^(\d{4})-(\d{2})$/.exec(published || '');
  return m ? MONTH_YEAR.format(new Date(Number(m[1]), Number(m[2]) - 1, 1)) : null;
}

async function pickNaslagFile(file) {
  if (!file) return;
  let textValue = '';
  try { textValue = await readChosenFile(file, maxUtf8Bytes(MAX_NASLAG_BYTES), { as: 'text' }); } catch (err) { app.say('naslag.invalid'); return; }
  app.importNaslag(textValue);
}

function icpcStatus(n) {
  if (n) {
    return [
      el('p', {}, t('naslag.loadedVersion', { version: n.version, published: publishedText(n.published) || '–', count: count(n.count), additions: count(n.additions) })),
      n.loadedAt ? el('p', { class: 'hint' }, t('naslag.loadedAt', { date: dateTime(n.loadedAt) })) : null,
    ];
  }
  if (app.state.icpcStatus === 'loading') return el('p', { role: 'status' }, t('common.busy'));
  if (app.state.icpcStatus === 'error') return el('p', { class: 'note warn' }, t('naslag.readFailed'));
  return el('p', {}, t('naslag.none'));
}

export function naslagCard() {
  const n = app.state.naslag;
  return referenceCard({
    id: 'naslag-file', icon: 'i-book', title: t('naslag.icpc'), accept: '.json,application/json',
    loaded: Boolean(n), choose: t('naslag.choose'), other: t('naslag.other'), onFile: pickNaslagFile,
    status: icpcStatus(n),
    hints: [t('naslag.note')],
  });
}

// --- Schermen: ontgrendelen en herstel ------------------------------------------------------
