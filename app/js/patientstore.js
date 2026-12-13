// Patiënten in de kluis lezen en het volgende patiëntnummer veilig bepalen
// (fase 2: E1, review PR #56; E2, #58). Zonder DOM en zonder toestand, zodat
// de controller en de snelheidsmeting dezelfde code gebruiken.

import * as V from './vault.js';
import { PATIENT_KIND, PATIENT_COUNTER_KIND, readPatient, readCounter } from './patient.js';
import { DOSSIER_KINDS, readItem } from './dossier.js';
import { MEDICATION_KINDS, readMedication } from './medication.js';

function idsOf(store, kind) {
  return Array.from(new Set(store.records.filter((r) => r.kind === kind).map((r) => r.id))).sort();
}

export function numberValue(number) {
  return typeof number === 'string' && /^DH\d{6}$/.test(number) ? Number(number.slice(2)) : 0;
}

// Alle patiënten (nieuwste versie, verwijderde niet), plus het hoogste
// patiëntnummer daaronder. Eén ontsleuteling per patiënt.
export async function readAllPatients(store, session) {
  const patients = [];
  let highest = 0;
  for (const id of idsOf(store, PATIENT_KIND)) {
    const rec = await V.readRecord(store, session, id);
    if (!rec || rec.content.deleted) continue;
    const data = readPatient(rec.content.data);
    highest = Math.max(highest, numberValue(data.number));
    patients.push({ id, version: rec.row.version, data });
  }
  return { patients, highest };
}

// Alle dossiergegevens van alle patiënten (E3): nieuwste versie, verwijderde
// niet, en alleen als ze bij een patiënt te plaatsen zijn. Eén doorgang na
// ontgrendelen; de patient_id staat in de versleutelde inhoud.
export async function readAllDossier(store, session) {
  const items = [];
  for (const kind of DOSSIER_KINDS) {
    for (const id of idsOf(store, kind)) {
      const rec = await V.readRecord(store, session, id);
      if (!rec || rec.content.deleted) continue;
      const data = readItem(kind, rec.content.data);
      if (data) items.push({ id, version: rec.row.version, kind, data });
    }
  }
  return items;
}

// Alle medicatie van alle patiënten (F2): afspraken en verzoeken, nieuwste
// versie, verwijderde niet. Een gegeven dat niet volgens de regels is,
// blijft erin met `valid: false` (readMedication).
export async function readAllMedication(store, session) {
  const items = [];
  for (const kind of MEDICATION_KINDS) {
    for (const id of idsOf(store, kind)) {
      const rec = await V.readRecord(store, session, id);
      if (!rec || rec.content.deleted) continue;
      const read = readMedication(kind, rec.content.data);
      if (read) items.push({ id, version: rec.row.version, kind, data: read.data, valid: read.valid });
    }
  }
  return items;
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
