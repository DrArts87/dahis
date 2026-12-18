// Hulpen die de kern van de controller en meer dan één deel gebruiken.
import { isTimestamp } from '../crypto.js';
import * as V from '../vault.js';
import { idsOf } from '../patientstore.js';
import { WORK_SUBS } from '../screens.js';

function metaTime(meta, key) {
  const v = meta && meta[key];
  return typeof v === 'string' && isTimestamp(v) ? Date.parse(v) : null;
}

export function lastBackupOf(meta) {
  return metaTime(meta, 'last_backup_at');
}

// Tabbladen rond de geopende patiënt: Dossier, SOEP, Medicatie en Meer. De
// subschermen staan in screens.js.
export const WORK_TABS = Object.freeze(['dossier', 'soep', 'medication', 'more']);

// Zoekscherm: zoveel laatst ingeziene patiënten.
export const RECENT_PATIENTS = 10;

export const MAX_WORK_FIELD = 10000;

// Startscherm: het zoekscherm.
export function defaultWork() {
  return { tab: 'dossier', sub: 'search', form: null };
}

// Werkstand strikt overnemen: alleen bekende schermen en tekstvelden.
export function normalizeWork(work) {
  const out = defaultWork();
  if (!work || typeof work !== 'object') return out;
  if (WORK_TABS.includes(work.tab)) {
    out.tab = work.tab;
    out.sub = null;
  }
  if (work.sub === null || WORK_SUBS.includes(work.sub)) out.sub = work.sub === undefined ? null : work.sub;
  const f = work.form;
  if (f && typeof f === 'object' && f.fields && typeof f.fields === 'object' && !Array.isArray(f.fields)) {
    const fields = {};
    for (const [id, v] of Object.entries(f.fields)) {
      if (typeof v === 'string' && v.length <= MAX_WORK_FIELD) fields[id] = v;
    }
    out.form = { fields };
  }
  return out;
}

// Eén record van een kind (voorschrijver, handtekening, instellingen): het
// eerste id, met de data van de nieuwste versie; verwijderd geeft data null.
export async function readSingle(store, session, kind) {
  const ids = idsOf(store, kind);
  const id = ids.length ? ids[0] : null;
  let data = null;
  if (id) {
    const rec = await V.readRecord(store, session, id);
    if (rec && !rec.content.deleted) data = rec.content.data;
  }
  return { id, data };
}

// Delen van de toestand die samen leeg worden. Elke
// aanroep geeft nieuwe lege objecten.

// Formulier van een patiënt zonder meldingen.
export function patientFormClear() {
  return { patientErrors: {}, patientWarnings: {}, patientTwins: [] };
}

// Geen geopend dossiergegeven en geen formulier daarvan.
export function noItem() {
  return { openItemId: null, itemForm: null, itemErrors: {} };
}

// Geen geopende behandeling, geen formulier en geen melding van medicatie.
export function noMedForm() {
  return {
    medTreatmentId: null, medForm: null, medErrors: {}, medWarning: null, medCancel: [], medHighlight: null, medStopped: null,
    medRx: null, medBlocked: null, medReprint: null, medEnd: null, medStepId: null,
  };
}
