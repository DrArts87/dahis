// Dossier van een patiënt (fase 2, taak E3: docs/plans/2026-11-28-e3-dossier.md).
//
// Elk gegeven is een eigen record met `patient_id` in de versleutelde inhoud
// (raakpunt R1, optie B):
// - `med_hypersensitivity`: medicatie-overgevoeligheid (NHG: Contra-indicaties
//   en overgevoeligheden), het middel als tekst; geen medicatiebewaking (MDR);
// - `other_hypersensitivity`: overige overgevoeligheid;
// - `episode`: episode met verplichte ICPC-code uit de naslag (besluit 10,
//   bewuste afwijking van het referentiemodel), plus de ICPC-titel en de
//   tabelversie op het moment van kiezen (besluit 9).
// Niet meer actueel = afsluiten met een einddatum; verwijderen kan niet.
// Ernst volgens NHG-Tabel 55: 1 licht, 2 matig, 3 ernstig.
//
// Alleen verzonnen voorbeelden in code, tests en documentatie (CLAUDE.md §1);
// geen inhoud van NHG-Tabel 24 (CLAUDE.md §4, inzage alleen onder fair use).
import { codes } from './naslag.js';
import {
  own, isDataObject, checkSpec, readRef, readStored, storedValue, mergeForm, textRule, dateRule, isCalendarDate,
  VERSION_TEXT_RE,
} from './fields.js';

// Gedeeld (fields.js); hier ook te importeren.
export { isCalendarDate };

export const MED_KIND = 'med_hypersensitivity';
export const OTHER_KIND = 'other_hypersensitivity';
export const EPISODE_KIND = 'episode';
export const DOSSIER_KINDS = Object.freeze([MED_KIND, OTHER_KIND, EPISODE_KIND]);
export const HYPERSENSITIVITY_KINDS = Object.freeze([MED_KIND, OTHER_KIND]);
export const DOSSIER_SCHEMA = 1;

// NHG-Tabel 55 (ernst overgevoeligheidsreactie).
export const SEVERITIES = Object.freeze(codes('severity'));

export const ICPC_CODE_RE = /^[ABDFHKLNPRSTUWXYZ]\d{2}(?:\.\d{2})?$/;

const text = textRule;

// Ook dd-mm-jjjj; opgeslagen als jjjj-mm-dd; niet vóór 1900 of na vandaag.
function date() {
  return Object.assign(dateRule(), { error: 'dossier.error.date' });
}

// Via uuidOf, dezelfde regel als de kluis bij vernietigen (review PR #100, R3).
const PATIENT_ID = Object.freeze({ field: 'patient_id', max: 36, required: true, uuid: true, error: 'dossier.error.unknown' });
const SEVERITY = Object.freeze({ field: 'severity', max: 1, check: (v) => SEVERITIES.includes(v), error: 'dossier.error.choice' });
const REACTION = Object.freeze(Object.assign({ field: 'reaction', error: 'dossier.error.text' }, text(200)));
const START = Object.freeze(Object.assign({ field: 'start_date', required: true }, date()));
const END = Object.freeze(Object.assign({ field: 'end_date' }, date()));
// Bron: bij beide soorten overgevoeligheid (#70).
const SOURCE = Object.freeze(Object.assign({ field: 'source', error: 'dossier.error.text' }, text(100)));

// Overgevoeligheid voor een geneesmiddel of iets anders: dezelfde velden.
const HYPERSENSITIVITY_FIELDS = Object.freeze([
  PATIENT_ID,
  Object.freeze(Object.assign({ field: 'agent', required: true, error: 'dossier.error.text' }, text(100))),
  REACTION,
  SEVERITY,
  SOURCE,
  START,
  END,
]);

// Velden per kind in de volgorde van het formulier. Vlaggen (alleen `true`
// wordt bewaard) staan in FLAGS.
export const DOSSIER_FIELDS = Object.freeze({
  [MED_KIND]: HYPERSENSITIVITY_FIELDS,
  [OTHER_KIND]: HYPERSENSITIVITY_FIELDS,
  [EPISODE_KIND]: Object.freeze([
    PATIENT_ID,
    Object.freeze(Object.assign({ field: 'name', required: true, error: 'dossier.error.text' }, text(200))),
    Object.freeze({ field: 'icpc_code', max: 6, required: true, normalize: (v) => v.toUpperCase(), check: (v) => ICPC_CODE_RE.test(v), error: 'dossier.error.icpc' }),
    Object.freeze(Object.assign({ field: 'icpc_title', required: true, error: 'dossier.error.icpc' }, text(200))),
    Object.freeze({ field: 'icpc_version', max: 3, required: true, check: (v) => VERSION_TEXT_RE.test(v), error: 'dossier.error.icpc', number: true }),
    START,
    Object.freeze(Object.assign({ field: 'onset_date' }, date())),
    END,
  ]),
});

export const FLAGS = Object.freeze({
  [MED_KIND]: Object.freeze(['attention']),
  [OTHER_KIND]: Object.freeze(['attention']),
  [EPISODE_KIND]: Object.freeze(['attention', 'icpc_addition']),
});

function fieldsOf(kind) {
  const fields = DOSSIER_FIELDS[kind];
  if (!fields) throw new TypeError('Onbekend dossiergegeven');
  return fields;
}

// Eén veld: getrimd en genormaliseerd ({value}, leeg = ''), of een fout.
// Een verwijzing via readRef, dezelfde regel als de kluis (R3); een getal
// dat geen geheel getal is, telt als leeg.
function checkValue(f, raw, ctx) {
  if (f.uuid) {
    const r = readRef(raw);
    return r.error ? { error: f.error } : r;
  }
  if (f.number && typeof raw === 'number') raw = Number.isSafeInteger(raw) ? String(raw) : '';
  return checkSpec(f, raw, ctx);
}

// Invoer van een formulier (alle velden, ook de bewaarde die niet op het
// scherm staan). Uitkomst {data} of {errors}; `data` bevat alleen ingevulde
// velden en vlaggen met `true`. `ctx.today` (jjjj-mm-dd) begrenst de datums.
export function validateItem(kind, input, ctx = {}) {
  const src = input && typeof input === 'object' ? input : {};
  const values = {};
  const errors = {};
  for (const f of fieldsOf(kind)) {
    const r = checkValue(f, own(src, f.field), ctx);
    if (r.error) errors[f.field] = r.error;
    else if (r.value === '' && f.required) errors[f.field] = f.field === 'patient_id' ? 'dossier.error.unknown' : 'dossier.error.required';
    else values[f.field] = r.value;
  }
  if (!errors.end_date && values.end_date && values.start_date && values.end_date < values.start_date) {
    errors.end_date = 'dossier.error.endBeforeStart';
  }
  if (Object.keys(errors).length) return { errors };
  const data = {};
  for (const f of fieldsOf(kind)) if (values[f.field] !== '') data[f.field] = storedValue(f, values[f.field]);
  for (const flag of FLAGS[kind]) if (own(src, flag) === true) data[flag] = true;
  return { data };
}

// Opgeslagen data strikt inlezen: alleen geldige velden blijven, of null
// als het gegeven niet bij een patiënt te plaatsen is.
export function readItem(kind, data) {
  if (!DOSSIER_FIELDS[kind] || !isDataObject(data)) return null;
  const out = readStored(fieldsOf(kind), data, (f, raw) => checkValue(f, raw, {}));
  if (!out.patient_id) return null;
  if (out.end_date && out.start_date && out.end_date < out.start_date) delete out.end_date;
  for (const flag of FLAGS[kind]) if (data[flag] === true) out[flag] = true;
  return out;
}

export function isOpen(item) {
  return !item.data.end_date;
}

// Gegevens van één patiënt per soort: actueel eerst (nieuwste begindatum
// bovenaan), dan afgesloten (laatst afgesloten bovenaan).
export function itemsOf(items, patientId, kinds) {
  const list = items.filter((it) => it.data.patient_id === patientId && kinds.includes(it.kind));
  const byStart = (a, b) => (b.data.start_date || '').localeCompare(a.data.start_date || '') || a.id.localeCompare(b.id);
  const byEnd = (a, b) => (b.data.end_date || '').localeCompare(a.data.end_date || '') || byStart(a, b);
  return {
    open: list.filter(isOpen).sort(byStart),
    closed: list.filter((it) => !isOpen(it)).sort(byEnd),
  };
}

// Invoer van een formulier samenstellen: velden op het scherm (`inputs`)
// gaan voor, anders de bewaarde waarde (`saved`). Zo blijven de einddatum en
// de ICPC-gegevens staan als ze niet op het scherm staan.
export function mergeInput(kind, { inputs = {}, saved = null } = {}) {
  return mergeForm(fieldsOf(kind), FLAGS[kind], { inputs, saved });
}

// --- Dossieroverzicht (E4) ---------------------------------------------------------

// Soort overzicht bij het afdrukken (besluit 1 plan E4): het volledige
// dossier (inzage of afschrift, WGBO 7:456) of een samenvatting zoals de
// medische samenvatting van het NHG.
export const OVERVIEW_MODES = Object.freeze(['full', 'summary']);

const flagFirst = (list) => list.filter((it) => it.data.attention === true).concat(list.filter((it) => it.data.attention !== true));

// Wat een overzicht toont, per deel. Volledig: alles, afgesloten gegevens
// apart. Samenvatting: actuele overgevoeligheden, actuele episodes met
// attentievlag eerst, en afgesloten episodes alleen met attentievlag.
export function overviewOf(items, patientId, mode) {
  const hyp = itemsOf(items, patientId, HYPERSENSITIVITY_KINDS);
  const eps = itemsOf(items, patientId, [EPISODE_KIND]);
  if (mode === 'summary') {
    return {
      hyp: { open: hyp.open, closed: [] },
      eps: { open: flagFirst(eps.open), closed: eps.closed.filter((it) => it.data.attention === true) },
    };
  }
  return { hyp, eps };
}

// Bewaartermijn (WGBO 7:454): twintig jaar na de laatste wijziging van de
// patiënt of een van zijn gegevens. `updatedAt` zijn ISO-tijdstempels van
// de records; geeft een datum JJJJ-MM-DD (UTC), of null zonder tijdstempel.
export const RETENTION_YEARS = 20;

export function retentionUntil(updatedAt) {
  let last = null;
  for (const ts of updatedAt) {
    const ms = Date.parse(ts);
    if (Number.isFinite(ms) && (last === null || ms > last)) last = ms;
  }
  if (last === null) return null;
  const d = new Date(last);
  const y = d.getUTCFullYear() + RETENTION_YEARS;
  const m = d.getUTCMonth();
  // 29 februari wordt 28 februari als het doeljaar geen schrikkeljaar is.
  const day = Math.min(d.getUTCDate(), new Date(Date.UTC(y, m + 1, 0)).getUTCDate());
  return new Date(Date.UTC(y, m, day)).toISOString().slice(0, 10);
}

// Wat er per soort overzicht van elk gegeven en van de persoonsgegevens op
// het scherm en de afdruk staat (review PR #74, R2; tabel besloten door de
// gebruiker 2026-11-29). Volledig dossier: alle vastgelegde velden (inzage
// en afschrift). Samenvatting: wat een andere zorgverlener nodig heeft.
export const OVERVIEW_ITEM_FIELDS = Object.freeze({
  hyp: Object.freeze({
    full: Object.freeze(['agent', 'reaction', 'severity', 'source', 'start_date', 'end_date', 'attention']),
    summary: Object.freeze(['agent', 'reaction', 'severity', 'start_date', 'attention']),
  }),
  episode: Object.freeze({
    full: Object.freeze(['icpc_code', 'name', 'icpc_title', 'icpc_version', 'icpc_addition', 'start_date', 'onset_date', 'end_date', 'attention']),
    summary: Object.freeze(['icpc_code', 'name', 'start_date', 'end_date', 'attention']),
  }),
});

// Persoonsgegevens: sommige regels tonen meer velden samen.
export const OVERVIEW_PERSONAL_COVERS = Object.freeze({
  number: Object.freeze(['number']),
  family_name: Object.freeze(['family_prefix', 'family_name']),
  partner_name: Object.freeze(['partner_prefix', 'partner_name']),
  name_usage: Object.freeze(['name_usage']),
  pseudonym: Object.freeze(['pseudonym']),
  given_names: Object.freeze(['given_names']),
  initials: Object.freeze(['initials']),
  call_name: Object.freeze(['call_name']),
  birth_date: Object.freeze(['birth_date']),
  sex: Object.freeze(['sex']),
  multiple_birth: Object.freeze(['multiple_birth']),
  relation: Object.freeze(['relation']),
  bsn: Object.freeze(['bsn']),
  address: Object.freeze(['address', 'postcode', 'city']),
  phone: Object.freeze(['phone']),
  email: Object.freeze(['email']),
  gp: Object.freeze(['gp']),
  pharmacy: Object.freeze(['pharmacy']),
  insurer: Object.freeze(['insurer', 'policy_number']),
});

export const OVERVIEW_PERSONAL = Object.freeze({
  full: Object.freeze(Object.keys(OVERVIEW_PERSONAL_COVERS)),
  summary: Object.freeze(['number', 'family_name', 'partner_name', 'given_names', 'initials', 'birth_date', 'sex', 'bsn',
    'address', 'phone', 'gp', 'pharmacy', 'insurer']),
});

// Naam in de kop van de afdruk (review PR #74, R4). De samenvatting laat
// het pseudoniem weg (besluit 10): bij naamgebruik "pseudoniem" geldt daar
// de eigen naam. Het volledig dossier volgt het naamgebruik.
export function overviewNameData(data, mode) {
  if (mode !== 'summary') return data;
  const out = Object.assign({}, data);
  delete out.pseudonym;
  if (out.name_usage === 'P') out.name_usage = 'N';
  return out;
}
