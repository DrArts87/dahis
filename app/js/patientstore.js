// Patiënten in de kluis lezen en het volgende patiëntnummer veilig bepalen
// (fase 2: E1, review PR #56; E2, #58). Zonder DOM en zonder toestand, zodat
// de controller en de snelheidsmeting dezelfde code gebruiken.

import * as V from './vault.js';
import { PATIENT_KIND, PATIENT_COUNTER_KIND, readPatient, readCounter, isPatientNumber } from './patient.js';
import { DOSSIER_KINDS, DOSSIER_SCHEMA, readItem } from './dossier.js';
import { MEDICATION_KINDS, MEDICATION_SCHEMA, readMedication } from './medication.js';

// Id's van alle records van één kind, gesorteerd.
export function idsOf(store, kind) {
  return Array.from(new Set(store.records.filter((r) => r.kind === kind).map((r) => r.id))).sort();
}

// Eén voor één doorgeven in plaats van een lijst: zo staat er bij een grote
// kluis niet ook nog een tweede, ontsleutelde kopie van alle records van een
// kind tegelijk in het geheugen. `data` is nog niet gecontroleerd.
export async function* eachLatestRecord(store, session, kind) {
  for (const id of idsOf(store, kind)) {
    const rec = await V.readRecord(store, session, id);
    if (rec && !rec.content.deleted) yield { id, version: rec.row.version, data: rec.content.data };
  }
}

// --- Register van gegevens bij een patiënt (plan invoerregels, B1) ------------

// Elk soort gegeven met een patient_id: het kind, het schema, het deel van
// de toestand van de controller waar het in staat (`state`), en de lezer.
// `read(data)` geeft {data} of {data, valid}, of null als het gegeven niet
// bij een patiënt te plaatsen is. Een nieuw soort gegeven komt hier bij en
// in vault.RECORD_SCHEMAS (test); dan tellen inlezen, de lijst records van
// een patiënt (bewaartermijn, Dossier log), vernietigen en leegmaken bij
// vergrendelen het vanzelf mee.
function entry(kind, schema, state, read) {
  return Object.freeze({ kind, schema, state, read });
}

export const PATIENT_DATA = Object.freeze([
  ...DOSSIER_KINDS.map((kind) => entry(kind, DOSSIER_SCHEMA, 'dossier', (data) => {
    const item = readItem(kind, data);
    return item ? { data: item } : null;
  })),
  ...MEDICATION_KINDS.map((kind) => entry(kind, MEDICATION_SCHEMA, 'medication', (data) => readMedication(kind, data))),
]);

// De delen van de toestand met gegevens bij een patiënt, in vaste volgorde.
export const PATIENT_DATA_STATES = Object.freeze(Array.from(new Set(PATIENT_DATA.map((e) => e.state))));

// Alle gegevens van één deel (`state`) van alle patiënten: nieuwste versie,
// verwijderde niet, alleen als ze bij een patiënt te plaatsen zijn.
// Items: {id, version, kind, data} plus `valid` als de lezer die geeft.
export async function readAllOf(store, session, state) {
  const items = [];
  for (const e of PATIENT_DATA) {
    if (e.state !== state) continue;
    for await (const rec of eachLatestRecord(store, session, e.kind)) {
      const read = e.read(rec.data);
      if (read) items.push(Object.assign({ id: rec.id, version: rec.version, kind: e.kind }, read));
    }
  }
  return items;
}

export function numberValue(number) {
  return isPatientNumber(number) ? Number(number.slice(2)) : 0;
}

// Alle patiënten (nieuwste versie, verwijderde niet), plus het hoogste
// patiëntnummer daaronder. Eén ontsleuteling per patiënt.
export async function readAllPatients(store, session) {
  const patients = [];
  let highest = 0;
  for await (const rec of eachLatestRecord(store, session, PATIENT_KIND)) {
    const data = readPatient(rec.data);
    highest = Math.max(highest, numberValue(data.number));
    patients.push({ id: rec.id, version: rec.version, data });
  }
  return { patients, highest };
}

// Id's van het patient-record en van alle records waarvan een versie dit
// patient_id heeft, ongeacht kind: ook een onbekend kind of een nieuwer
// schema (vernietigen, plan F2 A2; R1 van plan fase 3). Leest de opslag zelf,
// niet het geheugen. Records van het kind patient zijn andere patiënten.
export async function storedPatientRecordIds(store, session, patientId) {
  const ids = new Set();
  if (store.records.some((r) => r.id === patientId && r.kind === PATIENT_KIND)) ids.add(patientId);
  for (const row of store.records) {
    if (row.kind === PATIENT_KIND || ids.has(row.id)) continue;
    if (await V.patientIdOfRow(session, row) === patientId) ids.add(row.id);
  }
  return Array.from(ids).sort((a, b) => (a === patientId ? -1 : b === patientId ? 1 : a.localeCompare(b)));
}

// Leest de teller van de patiëntnummers (alle versies) alleen om het schema te
// controleren: een nieuwer schema geeft V.NewerSchemaError (review PR #84, R5).
export async function readCounterRecords(store, session) {
  for (const id of idsOf(store, PATIENT_COUNTER_KIND)) await V.readRecordVersions(store, session, id);
}

// Toont het logboek ooit een patiënt of een teller? Alleen nodig als de teller
// ontbreekt, dus in de praktijk één keer: bij de eerste patiënt.
export async function auditShowsPatients(store, session) {
  let before = null;
  do {
    const page = await V.readAuditPage(store, session, { before });
    if (page.entries.some((e) => e.kind === PATIENT_KIND || e.kind === PATIENT_COUNTER_KIND)) return true;
    before = page.next;
  } while (before !== null);
  return false;
}

// Het hoogste uitgegeven patiëntnummer, of null als dat niet zeker is.
// Wordt in de schrijfwachtrij aangeroepen, op de opslag van de transactie:
// - er is hooguit één teller; de laatste versie is geldig en niet verwijderd;
// - geen eerdere tellerstand is hoger (review PR #56: een teruggevallen
//   teller zou het nummer van een vernietigd dossier opnieuw uitgeven);
// - ontbreekt de teller, dan mogen er geen patiënten zijn en mag het logboek
//   geen eerdere patiënt of teller tonen;
// - vangnet: `knownHighest`, het hoogste nummer van de bestaande patiënten.
//   Besluit B1 (plan E2, #58): dat getal komt uit het geheugen, opgebouwd bij
//   het inlezen na ontgrendelen (readAllPatients) en daarna bijgehouden, in
//   plaats van per registratie alle dossiers te ontsleutelen.
// Een teruggezette oudere back-up is een apart geval: die bevat ook een
// oudere geschiedenis (restrisico, plan E1).
export async function safeLastNumber(store, session, knownHighest = 0) {
  const counters = idsOf(store, PATIENT_COUNTER_KIND);
  if (counters.length > 1) return null;
  let last;
  if (counters.length === 1) {
    const versions = await V.readRecordVersions(store, session, counters[0]);
    const latest = versions[versions.length - 1];
    if (!latest || latest.content.deleted) return null;
    last = readCounter(latest.content.data);
    if (last === null) return null;
    for (const v of versions.slice(0, -1)) {
      if (v.content.deleted) continue;
      const earlier = readCounter(v.content.data);
      if (earlier === null || earlier > last) return null;
    }
  } else {
    if (store.records.some((r) => r.kind === PATIENT_KIND)) return null;
    if (await auditShowsPatients(store, session)) return null;
    last = 0;
  }
  if (knownHighest > last) return null;
  return last;
}

export function counterId(store) {
  const ids = idsOf(store, PATIENT_COUNTER_KIND);
  return ids.length === 1 ? ids[0] : undefined;
}
