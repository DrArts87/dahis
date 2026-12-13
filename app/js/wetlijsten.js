// Wettelijke lijsten voor het recept: Opiumwet lijst I, de tien stoffen van
// lijst II uit art. 8 lid 1 Opiumwetbesluit, de uitzonderingen van art. 8
// lid 2 onder a en de 23 stoffen van Regeling Geneesmiddelenwet art. 6.11
// (plan F1, besluiten N2 en O1–O5; toets recepteisen K2 en K4).
//
// Openbare wettekst, overgenomen uit de open data van de Wettenbank. De
// lijsten veranderen zelden: jaarlijks nalopen (zie docs/overdracht.md).
// Geen klinische beslisondersteuning: de kenmerken volgen alleen uit de
// naam van de werkzame stof (MDR-toets).
//
// Een stof uit de naslag hoort bij een lijst als haar naam gelijk is aan een
// naam van de lijst, of ermee begint en alleen de uitgang anders is (zout of
// watergehalte, zoals "oxycodonhydrochloride"). Staat de naam van de lijst
// midden in een andere stofnaam (een voorvoegsel, zoals "esketamine" of
// "lisdexamfetamine"), dan telt dat niet (besluit O2, 2026-12-13).

export const LISTS_VERSION = 2;
export const LISTS_SOURCES = Object.freeze([
  'Opiumwet (BWBR0001941), toestand 2026-11-26, lijst I en II',
  'Opiumwetbesluit (BWBR0014405), toestand 2023-01-01, art. 3 en 8',
  'Regeling Geneesmiddelenwet (BWBR0022160), toestand 2026-01-01, art. 6.11 en bijlage',
]);

// Opiumwet, lijst I: per regel de INN en de andere benamingen zoals in de
// wet (scheiding " · "; namen tussen haakjes en na een komma tellen ook).
export const OPIUM_LIST_I = Object.freeze([
  '25B-NBOMe', '25C-NBOMe', '25I- NBOMe', '2-fluordeschloorketamine', '2-methyl-AP-237',
  '2-MMC (2-methylmethcathinon)', '3-CMC (3-chloormethcathinon, clofedron)',
  '3-MMC (3-methylmethcathinon)', '4,4’-DMAR', '4-BMC (4-broommethcathinon)',
  '4-CMC (clefedron, 4-chloormethcathinon)', '4-FA', '4F-MDMB-BICA, 4F-MDMB-BUTICA',
  '4F-MDMB-BINACA', '4-MEC', '5F-AMB-PINACA (5F-AMB, 5F-MMB-PINACA)', '5F-APINACA',
  '5F-MDMB-PICA (5F-MDMB-2201)', '5F-MDMB-PINACA', '5F-PB-22', '5-IT', 'AB-CHMINACA',
  'AB-FUBINACA', 'AB-PINACA', 'acetorfine', 'acetyl-alfa-methylfentanyl', 'acetyldihydrocodeïne',
  'acetylfentanyl', 'acetylmethadol', 'acryloylfentanil', 'ADB-BUTINACA',
  'ADB-CHMINACA, MAB-CHMINACA', 'ADB-FUBINACA', 'AH-7921', 'alfacetylmethadol', 'alfameprodine',
  'alfamethadol', 'alfa-methylfentanyl', 'alfa-methylthiofentanyl', 'alfa-PHP', 'Alfa-PiHP',
  'α-PVP', 'alfaprodine', 'alfentanil', 'allylprodine', 'AM-2201', 'amfetamine', 'amineptine',
  'anileridine', 'benzethidine', 'benzylmorfine', 'betacetylmethadol',
  'beta-hydroxy-3-methylfentanyl', 'beta-hydroxyfentanyl', 'betameprodine', 'betamethadol',
  'betaprodine', 'bezitramide', 'bolkaf', 'brolamfetamine · DOB', 'brorfine', 'butonitazeen',
  'butyrfentanyl', 'cathinon', 'carfentanil', '2C-B', '2C-I', '2C-T-2', '2C-T-7', 'clonitazeen',
  'cocablad', 'cocaïne', 'codeïne', 'codoxim', 'concentraat van bolkaf', 'crotonylfentanyl',
  'CUMYL-4CN-BINACA', 'CUMYL-PEGACLONE', 'cyclopropylfentanyl', 'desomorfine', 'dexamfetamine',
  'dextromoramide', 'dextropropoxyfeen', 'diampromide', 'diëthylthiambuteen',
  'N,N-diëthyltryptamine, DET', 'difenidine', 'difenoxine', 'difenoxylaat', 'dihydrocodeïne',
  'dihydroethorfine', 'dihydromorfine', 'dimefeptanol', 'dimenoxadol',
  '2,5-dimethoxyamfetamine, DMA', '2,5-dimethoxy-4-ethylamfetamine, DOET',
  '2,5-dimethoxy-4-methamfetamine, STP, DOM', 'dimethylthiambuteen', 'N,N-dimethyltryptamine, DMT',
  'dioxafetylbutiraat', 'dipentylon (N,N-dimethylpentylon)', 'dipipanon', 'DMHP',
  'DOC (4-chloor-2,5-dimethoxyamfetamine)', 'drotebanol', 'ecgonine', 'etazeen (etodesnitazeen)',
  'N-ethyl-3,4-methyleendioxy-amfetamine, N-ethyl-MDA', 'N-ethylbutylon (eutylon)',
  'N-ethylhexedron', 'ethylmethylthiambuteen', 'ethylmorfine',
  'N-Ethylnorpentylon, N-ethylpentylon (efylon)', 'ethylon', 'ethylfenidaat', 'eticyclidine',
  'etonitazeen', 'etonitazepipne (N-piperidino- etonitazeen)',
  'etonitazepyn (N-pyrrolidino etonitazeen)', 'etorfine', 'etoxeridine', 'etryptamine',
  'fenadoxon', 'fenampromide', 'fenazocine', 'fencyclidine', 'fenetylline', 'fenmetrazine',
  'fenomorfan', 'fenoperidine', 'fentanyl',
  'N-(4-fluorofenyl)-N-(1-fenethylpiperidine-4-yl)isobutyramide · 4-fluoroisobutyrfentanyl',
  'folcodine', 'FUB-AMB (MMB-FUBINACA, AMB-FUBINACA)', 'furanylfentanyl', 'furethidine', 'GHB',
  'hennepolie', 'heroïne, diamorfine', 'HHC (hexahydrocannabinol)', 'hydrocodon', 'hydromorfinol',
  'hydromorfon', 'N-hydroxymethyleen-dioxy-amfetamine, N-hydroxyMDA', 'hydroxypethidine',
  'isomethadon', 'isotonitazeen', 'isotonitazepyne · N-pyrrolidino isotonitazeen', 'JWH-018',
  'ketobemidon', 'levamfetamine', 'levofenacylmorfan', 'levomethamfetamine', 'levomethorfan',
  'levomoramide', 'levorfanol', 'lysergide · LSD', 'MDMB-4en-PINACA', 'MDMB-CHMICA',
  'MDMB-FUBINACA, MDMB-Bz-F', 'MDPV', 'mecloqualon', 'mefedron (4-MMC, 4-methylmethcathinon)',
  'mescaline', 'metamfetamine', 'metamfetamine racemaat', 'metazocine', 'methadon',
  'methadon-tussenproduct', 'methaqualon', 'methcathinon',
  '2-methoxy-4,5-methyleendioxyamfetamine, MMDA', '3-methoxyfencyclidine',
  '4-methylamfetamine, 4-MA', '4-methylaminorex', 'methoxetamine', 'methoxyacetylfentanyl',
  'methyldesorfine', 'methyldihydromorfine', '3,4-methyleendioxymethamfetamine, MDMA',
  'methylfenidaat', '3-methylfentanyl', 'MPPP', '4-methylthioamfetamine, 4-MTA',
  '3-methylthiofentanyl', 'methylon', 'metonitazeen',
  'metonitazepyne (N-pyrrolidino-metonitazeen)', 'metopon', 'moramide-tussenproduct',
  'morferidine', 'morfine', 'morfine-methobromide', 'morfine-N-oxide', 'methiopropamine', 'MT-45',
  'myrofine', 'NEP (N-ethylnorpentedron)', 'nicocodine', 'nicodicodine', 'nicomorfine',
  'noracymethadol', 'norcodeïne', 'noretonitazeen (N-desethyl etonitazeen)',
  'norisotonitazeen (N-desethyl isotonitazeen)', 'norlevorfanol', 'normethadon', 'normorfine',
  'norpipanon', 'ocfentanil', 'opium', 'oripavine · 3-O-demethylthebaine',
  'orthofluorfentanyl · 2-fluorfentanyl', 'oxycodon', 'oxymorfon', 'parafluorbutyrylfentanyl',
  'para-fluorfentanyl', 'parahexyl', 'para-methoxyamfetamine, PMA',
  'para-methoxymethamfetamine, PMMA', 'pentedron', 'PEPAP', 'pethidine',
  'pethidine-tussenproduct A', 'pethidine-tussenproduct B', 'pethidine-tussenproduct C',
  'piminodine', 'piritramide', 'proheptazine', 'properidine', 'propiram', 'protonitazeen',
  'protonitazepyne (N-pyrrolidino-protonitazeen)', 'psilocine', 'psilocybine', 'racemethorfan',
  'racemoramide', 'racemorfan', 'remifentanil', 'rolicyclidine', 'secobarbital', 'sufentanil',
  'tapentadol', 'tenamfetamine', 'tenocyclidine', 'tetrahydrocannabinol',
  'tetrahydrofuranylfentanyl', 'thebacon', 'thebaïne', 'thiofentanyl', 'tilidine', 'TMA-2',
  'trimeperidine', '3,4,5-trimethoxyamfetamine, TMA', 'U-47700', 'UR-144', 'valerylfentanyl',
  'XLR-11', 'zipeprol',
]);

// Lijst II: alleen deze tien stoffen vallen onder art. 3 (art. 8 lid 1),
// gespeld zoals in het Opiumwetbesluit.
export const OPIUM_LIST_II_ART3 = Object.freeze([
  'amobarbital', 'buprenorfine', 'butalbital', 'cathine', 'cyclobarbital', 'flunitrazepam',
  'gluthethimide', 'hennep', 'pentazocine', 'pentobarbital',
]);

// Art. 8 lid 2 onder a: preparaten van deze stoffen met een of meer andere
// bestanddelen en ten hoogste 100 mg per doseringseenheid (of ten hoogste
// 2,5 % in een onverdeeld preparaat) vallen niet onder art. 3 (besluit O1).
export const ART8_2A = Object.freeze([
  'acetyldihydrocodeïne', 'codeïne', 'dihydrocodeïne', 'ethylmorfine', 'folcodine',
  'nicocodine', 'nicodicodine', 'norcodeïne',
]);
export const ART8_2A_MAX_MG = 100;
export const ART8_2A_MAX_PERCENT = 2.5;

// Regeling Gmw art. 6.11 en bijlage: reden van voorschrijven op het recept.
// Gespeld zoals in de bijlage ("ribafutine", zie REASON_ALIASES).
export const REASON_REQUIRED = Object.freeze([
  'azathioprine', 'carbamazepine', 'chloroquine', 'ciclosporine', 'colchicine', 'danazol',
  'dapson', 'fenytoïne', 'fluconazol', 'flucytosine', 'ketoconazol', 'lithiumcarbonaat',
  'methotrexaat', 'metronidazol', 'minocycline', 'paromomycine', 'ribafutine', 'rifampicine',
  'sulfasalazine', 'tacrolimus', 'trimethoprim', 'valaciclovir', 'valproïnezuur',
]);

// Besluiten van de gebruiker: een stofnaam in de naslag die bij een stof van
// de lijst hoort maar anders heet. Een stof van lijst I telt altijd, ook onder
// een andere naam (besluit O6, 2026-12-13).
// [begin van de stofnaam, stof van de lijst, lijst]
export const OPIUM_ALIASES = Object.freeze([
  ['cannabis sativa', 'hennep', 'II', 'plant'], // Sativex (besluit 2026-12-13)
  ['natriumhydroxybutyraat', 'GHB', 'I'],     // natriumoxybaat (besluit O6)
]);
export const REASON_ALIASES = Object.freeze([
  ['natriumvalproaat', 'valproïnezuur'],      // zout (besluit O3)
  ['rifabutine', 'ribafutine'],               // tikfout in de bijlage (besluit O5)
]);

export function fold(value) {
  return String(value || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/\s+/g, ' ').trim();
}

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
// tinctuur (...)"). Al het andere is extra tekst en telt niet (review PR #98,
// R2).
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
// ("cannabis sativa blad en bloem extract", besluit 2026-12-13).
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
