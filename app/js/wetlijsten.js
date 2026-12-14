// Wettelijke lijsten voor het recept: Opiumwet lijst I, de tien stoffen van
// lijst II uit art. 8 lid 1 Opiumwetbesluit, de uitzonderingen van art. 8
// lid 2 onder a en de 23 stoffen van Regeling Geneesmiddelenwet art. 6.11.
//
// De lijsten zelf staan in app/naslag/wetlijsten-v2.js (openbare wettekst
// uit de open data van de Wettenbank; jaarlijks nalopen, zie
// docs/overdracht.md). Hier staat hoe een stof uit de naslag ermee vergeleken
// wordt. Geen klinische beslisondersteuning: de kenmerken volgen alleen uit
// de naam van de werkzame stof (MDR-toets).
//
// Een stof uit de naslag hoort bij een lijst als haar naam gelijk is aan een
// naam van de lijst, of ermee begint en alleen de uitgang anders is (zout of
// watergehalte, zoals "oxycodonhydrochloride"). Staat de naam van de lijst
// midden in een andere stofnaam (een voorvoegsel, zoals "esketamine" of
// "lisdexamfetamine"), dan telt dat niet.

import { fold } from './fields.js';
import { table } from './naslag.js';

const LISTS = table('wetlijsten');

export const LISTS_VERSION = LISTS.version;
export const LISTS_SOURCES = LISTS.sources;
// Lijst I: per regel de INN en de andere benamingen zoals in de wet
// (scheiding " · "; namen tussen haakjes en na een komma tellen ook).
export const OPIUM_LIST_I = LISTS.opium_list_i;
// Lijst II: alleen deze tien stoffen vallen onder art. 3 (art. 8 lid 1).
export const OPIUM_LIST_II_ART3 = LISTS.opium_list_ii_art3;
// Art. 8 lid 2 onder a: preparaten van deze stoffen met een of meer andere
// bestanddelen en ten hoogste zoveel mg per doseringseenheid (of procent in
// een onverdeeld preparaat) vallen niet onder art. 3.
export const ART8_2A = LISTS.art8_2a;
export const ART8_2A_MAX_MG = LISTS.art8_2a_max_mg;
export const ART8_2A_MAX_PERCENT = LISTS.art8_2a_max_percent;
// Regeling Gmw art. 6.11 en bijlage: reden van voorschrijven op het recept,
// gespeld zoals in de bijlage ("ribafutine", zie REASON_ALIASES).
export const REASON_REQUIRED = LISTS.reason_required;
// Eigen besluiten, geen wettekst: een stofnaam in de naslag die bij een stof
// van de lijst hoort maar anders heet. [begin van de stofnaam, stof van de
// lijst, lijst, 'plant' bij plantmateriaal]. Een stof van lijst I telt
// altijd, ook onder een andere naam.
export const OPIUM_ALIASES = LISTS.opium_aliases;
// [stofnaam in de naslag, stof van de lijst]: een zout of een tikfout in de bijlage.
export const REASON_ALIASES = LISTS.reason_aliases;

// Gedeeld (fields.js); hier ook te importeren.
export { fold };

// Alle namen van een regel van lijst I: "heroïne, diamorfine" en
// "2-MMC (2-methylmethcathinon)" geven elk twee namen.
export function namesOf(row) {
  const out = [];
  for (const part of String(row).split(' · ')) {
    const inner = /\(([^)]*)\)/.exec(part);
    const outer = part.replace(/\([^)]*\)/g, ' ');
    for (const piece of outer.split(', ').concat(inner ? inner[1].split(', ') : [])) {
      const name = fold(piece);
      if (name.length >= 3 && !out.includes(name)) out.push(name);
    }
  }
  return out;
}

// Uitgangen die alleen het zout, de ester of het watergehalte noemen. Een
// andere uitgang ("dom" + "peridon") is een andere stof.
export const SALT_ENDINGS = Object.freeze([
  'hydrochloride', 'hydrobromide', 'sulfaat', 'waterstofsulfaat', 'fosfaat', 'difosfaat',
  'waterstoffosfaat', 'diwaterstoffosfaat', 'citraat', 'diwaterstofcitraat', 'tartraat',
  'waterstoftartraat', 'bitartraat', 'mesilaat', 'dimesilaat', 'besilaat', 'dibesilaat',
  'maleaat', 'fumaraat', 'acetaat', 'benzoaat', 'natrium', 'dinatrium', 'kalium', 'calcium',
  'hemihydraat', 'base',
]);

const escapeRe = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Omschrijvingen na een komma die een bereiding van dezelfde stof noemen.
// Een andere omschrijving telt niet; de jaarlijkse controle vult aan.
export const COMMA_DESCRIPTIONS = Object.freeze(['tinctuur']);

// De rest na de naam van de lijst: alleen zout- of esteruitgangen (eventueel
// met "x-", los of vast), dan eventueel een watergehalte ("0,5-water",
// "x-water") en eventueel een vaste omschrijving na een komma ("opium,
// tinctuur (...)"). Al het andere is extra tekst en telt niet.
const REST_RE = new RegExp('^(?:[ -]?(?:x-)?(?:' + SALT_ENDINGS.map(escapeRe).join('|') + '))*'
  + '(?:[ -]?(?:\\d+(?:,\\d+)?|x)-water)?'
  + '(?:, (?:' + COMMA_DESCRIPTIONS.map(escapeRe).join('|') + ')(?: \\(.*\\))?)?$');

// Gelijk, of alleen de uitgang anders: de naam van de lijst staat vooraan en
// de rest is een zout, een watergehalte of een vaste omschrijving na een komma.
export function sameSubstance(substance, name) {
  if (substance === name) return true;
  if (!substance.startsWith(name)) return false;
  return REST_RE.test(substance.slice(name.length));
}

// Plantmateriaal (hennep): elk preparaat na een spatie of komma telt mee
// ("cannabis sativa blad en bloem extract").
function samePlant(substance, name) {
  return substance === name || substance.startsWith(name + ' ') || substance.startsWith(name + ',');
}

// Begint wel met de naam, maar met een andere uitgang: voor het rapport aan
// de gebruiker (telt niet mee).
export function otherEnding(substance, name) {
  return substance !== name && substance.startsWith(name) && !sameSubstance(substance, name);
}

function buildIndex(entries) {
  // [[naam, label]] gesorteerd op lengte, langste eerst: de meest precieze naam wint.
  return entries.sort((a, b) => b[0].length - a[0].length || (a[0] < b[0] ? -1 : 1));
}

const OPIUM_INDEX = buildIndex([
  ...OPIUM_LIST_I.flatMap((row) => namesOf(row).map((n) => [n, { list: 'I', name: row }])),
  ...OPIUM_LIST_II_ART3.map((n) => [fold(n), { list: 'II', name: n }]),
  ...OPIUM_ALIASES.map(([from, to, list, kind]) => [fold(from), { list, name: to, alias: true, plant: kind === 'plant' }]),
]);
const REASON_INDEX = buildIndex([
  ...REASON_REQUIRED.map((n) => [fold(n), { name: n }]),
  ...REASON_ALIASES.map(([from, to]) => [fold(from), { name: to, alias: true }]),
]);
const ART8_2A_SET = new Set(ART8_2A.map(fold));

function lookup(index, substance) {
  const s = fold(substance);
  if (!s) return null;
  for (const [name, info] of index) if (info.plant ? samePlant(s, name) : sameSubstance(s, name)) return Object.assign({ substance, matched: name }, info);
  return null;
}

// Treffer op Opiumwet lijst I of de tien van lijst II, of null.
export function opiumMatch(substance) {
  return lookup(OPIUM_INDEX, substance);
}

// Treffer op de 23 stoffen van art. 6.11, of null.
export function reasonMatch(substance) {
  return lookup(REASON_INDEX, substance);
}

export function isArt82a(match) {
  return Boolean(match) && match.list === 'I' && ART8_2A_SET.has(match.matched);
}
