// Verzonnen CBG-bestand (metadata.csv) voor de tests van de naslag
// geneesmiddelen (F1). Productnamen, houders en nummers zijn verzonnen; de
// werkzame stoffen zijn namen uit de openbare wetteksten (Opiumwet, Regeling
// Gmw art. 6.11) zodat de kenmerken te toetsen zijn.
import { CBG_COLUMNS, MedicineError } from '../../app/js/medicines.js';

// [nummer, soort, naam, vorm, weg, atc, stoffen, hulpstoffen, afleverstatus, monitoring, datum]
export const TEST_PRODUCTS = Object.freeze([
  ['900001//00001', 'RVG ', 'Proefmiddel Oxy 10 mg, tabletten met verlengde afgifte', 'Tablet met verlengde afgifte', 'Oraal gebruik', 'N02AA05 - Oxycodone', 'OXYCODONHYDROCHLORIDE', 'LACTOSE#MAGNESIUMSTEARAAT', 'Uitsluitend recept', 'N', '07-OCT-26'],
  ['900002', 'RVG ', 'Proefmiddel Codeïne 20 mg, tabletten', 'Tablet', 'Oraal gebruik', 'R05DA04 - Codeine', 'CODEINEDIWATERSTOFFOSFAAT 0,5-WATER', 'LACTOSE', 'Uitsluitend recept', 'N', '2019/02/06'],
  ['900003', 'RVG ', 'Proefparacetamol/codeïne Test 500 mg/30 mg, tabletten', 'Tablet', 'Oraal gebruik', 'N02AJ06 - Codeine and paracetamol', 'CODEINEDIWATERSTOFFOSFAAT 0,5-WATER#PARACETAMOL', 'MAIS ZETMEEL', 'Uitsluitend recept', 'N', '2020/04/20'],
  ['900004', 'RVG ', 'Proefparacetamol/codeïne Groot 500 mg/150 mg, tabletten', 'Tablet', 'Oraal gebruik', 'N02AJ06 - Codeine and paracetamol', 'CODEINEDIWATERSTOFFOSFAAT 0,5-WATER#PARACETAMOL', '', 'Uitsluitend recept', 'N', '2020/04/20'],
  ['900005', 'RVG ', 'Proefstroop codeïne, stroop', 'Stroop', 'Oraal gebruik', 'R05DA04 - Codeine', 'CODEINEDIWATERSTOFFOSFAAT 0,5-WATER', 'SUCROSE', 'Uitsluitend recept', 'N', '2020/04/20'],
  ['900006', 'RVG ', 'Proefketamine 28 mg, neusspray', 'Neusspray, oplossing', 'Nasaal gebruik', 'N06AX27 - Esketamine', 'ESKETAMINEHYDROCHLORIDE', '', 'Uitsluitend recept', 'Y', '2020/04/20'],
  ['900007', 'RVG ', 'Proefamfetamine 30 mg, capsules', 'Capsule, hard', 'Oraal gebruik', 'N06BA12 - Lisdexamfetamine', 'LISDEXAMFETAMINEDIMESILAAT', '', 'Uitsluitend recept', 'N', '2020/04/20'],
  ['900008', 'RVG ', 'Proefspray hennep, spray voor oromucosaal gebruik', 'Spray voor oromucosaal gebruik', 'Oromucosaal gebruik', 'N02BG10 - Cannabinoids', 'CANNABIS SATIVA BLAD EN BLOEM EXTRACT, CHEMOTYPE CANNABIDIOL (CBD)#CANNABIS SATIVA BLAD EN BLOEM EXTRACT, CHEMOTYPE TETRAHYDROCANNABIOL (THC)', 'ETHANOL', 'Uitsluitend recept', 'Y', '2020/04/20'],
  ['900009', 'RVG ', 'Proefvalproaat 500 mg, tabletten met gereguleerde afgifte', 'Tablet met gereguleerde afgifte', 'Oraal gebruik', 'N03AG01 - Valproic acid', 'NATRIUMVALPROAAT#NATRIUMVALPROAAT#VALPROÏNEZUUR', '', 'Uitsluitend recept', 'N', '2020/04/20'],
  ['900010', 'RVG ', 'Proefmetronidazol 10 mg/g, crème', 'Crème', 'Cutaan gebruik', 'D06BX01 - Metronidazole', 'METRONIDAZOL', '', 'Uitsluitend recept', 'N', '2020/04/20'],
  ['900011', 'RVG ', 'Proefquine 200 mg, tabletten', 'Filmomhulde tablet', 'Oraal gebruik', 'P01BA02 - Hydroxychloroquine', 'HYDROXYCHLOROQUINESULFAAT', '', 'Uitsluitend recept', 'N', '2020/04/20'],
  ['900012', 'RVG ', 'Proefperidon 10 mg, tabletten', 'Tablet', 'Oraal gebruik', 'A03FA03 - Domperidone', 'DOMPERIDONMALEAAT', '', 'Uitsluitend apotheek$SEMICOLON$ Uitsluitend apotheek of drogist - UA meer dan 20 eenheden', 'N', '2020/04/20'],
  ['900013', 'RVH ', 'Proefhomeopathicum D6, tabletten', 'Tablet', 'Oraal gebruik', '', 'LITHIUM CARBONICUM', '', 'Uitsluitend apotheek of drogist', 'N', '2020/04/20'],
  ['EU/1/99/999', '', 'Proefpen 75 IE/0,125 ml oplossing voor injectie', 'Oplossing voor injectie', 'Subcutaan gebruik', 'G03GA09 - Follitropin', 'FOLLITROPINE', '', 'Uitsluitend recept', 'N', '08-DEC-26'],
  ['EU/1/99/999', '', 'Proefpen 150 IE/0,25 ml oplossing voor injectie', 'Oplossing voor injectie', 'Subcutaan gebruik', 'G03GA09 - Follitropin', 'FOLLITROPINE', '', 'Uitsluitend recept', 'N', '2020/04/20'],
  ['900014', 'RVG ', 'Proefzalf zonder sterkte, zalf', 'Zalf', 'Cutaan gebruik', '', 'VASELINE', '', 'Algemene verkoop [conform voorwaarden CBG AV-lijst d.d. 1 juli 2007]', 'N', '2020/04/20'],
]);

export function testCsvRow(p) {
  const [reg, kind, name, form, route, atc, subs, exc, status, mon, date] = p;
  const f = new Array(CBG_COLUMNS.length).fill('');
  const set = (c, v) => { f[CBG_COLUMNS.indexOf(c)] = v; };
  set('REGISTRATIENUMMER', reg); set('SOORT', kind); set('PRODUCTNAAM', name);
  set('INSCHRIJVINGSDATUM', '2019/01/01'); set('HANDELSVERGUNNINGHOUDER', 'Proefhouder B.V.');
  set('AFLEVERSTATUS', status); set('FARMACEUTISCHEVORM', form); set('TOEDIENINGSWEG', route);
  set('AANVULLENDEMONITORING', mon); set('SMPC_WIJZIG_DATUM', date); set('ATC', atc);
  set('WERKZAMESTOFFEN', subs); set('HULPSTOFFEN', exc);
  return f.join('|');
}

export function testCsv({ rows = TEST_PRODUCTS, header = CBG_COLUMNS.join('|'), extra = [] } = {}) {
  return [header, ...rows.map(testCsvRow), ...extra, ''].join('\n');
}

// Grote verzonnen naslag voor de meting (n producten).
export function bigTestCsv(n) {
  const rows = [];
  for (let i = 0; i < n; i++) {
    rows.push([String(100000 + i), 'RVG ', 'Proefmiddel ' + i + ' ' + (i % 50 + 1) + ' mg, tabletten', 'Tablet', 'Oraal gebruik',
      'A00AA0' + (i % 10) + ' - Test', 'PROEFSTOF' + (i % 700), 'LACTOSE', 'Uitsluitend recept', 'N', '2020/04/20']);
  }
  return testCsv({ rows });
}

// Dezelfde vorm als MedicineStore, in het geheugen (structuredClone zoals
// IndexedDB).
export class MemoryMedicineStore {
  constructor() { this.doc = null; this.failSave = false; this.failLoad = false; this.failClear = false; this.blockClear = false; }
  async load() {
    if (this.failLoad) throw new MedicineError('storage', 'kapot');
    return this.doc ? structuredClone(this.doc) : null;
  }
  async save(doc) {
    if (this.failSave) throw new MedicineError('storage', 'vol');
    this.doc = structuredClone(doc);
  }
  async clear({ onBlocked = null } = {}) {
    if (this.blockClear && onBlocked) onBlocked();
    if (this.failClear) throw new MedicineError('storage', 'geblokkeerd');
    this.doc = null;
  }
}
