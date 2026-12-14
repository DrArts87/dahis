// Zonder Node-modules: ook te laden in de browsertests.

// Een verzonnen ICPC-naslagbestand in formaat 1: geldige codes, maar titels
// die niets met NHG-Tabel 24 te maken hebben. De echte tabel komt nooit in
// de repository of in tests (CLAUDE.md §4, inzage alleen onder fair use).
export const TEST_NASLAG = Object.freeze({
  format: 'dahis-naslag',
  format_version: 1,
  kind: 'icpc',
  table_number: 24,
  version: 99,
  published: '2026-01',
  entries: [
    ['A01', 'Proefklacht algemeen'],
    ['A01.01', 'Proefklacht algemeen, langdurig'],
    ['K77.01', 'Andere proefaandoening/proefklacht hart'],
    ['R96', 'Proefklacht luchtweg'],
    ['R96.02', 'Verzonnen proefklacht luchtweg'],
  ],
  additions: [['A45', 'Proefverrichting advies']],
});

export function testNaslagText(changes = {}) {
  return JSON.stringify(Object.assign({}, TEST_NASLAG, changes));
}
