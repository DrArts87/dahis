// Wat alle schermen delen: de controller, de toestand van het scherm die
// niet in de controller hoort, en render(). app.js vult de controller en
// render() bij het opstarten in. Zo hoeft geen scherm app.js te importeren,
// en dat zou een kringverwijzing geven.
export let app = null;
export let render = () => {};

export function bindViews(controller, renderFn) {
  app = controller;
  render = renderFn;
}

// Tekstsleutel die elders wordt gebruikt (voor de test op ontbrekende teksten).
export const k = (key) => key;

export const root = document.getElementById('app');

// Scherm (tab, sub) staat in de werkstand van de controller (app.state.work).
export const ui = {
  unlockMode: 'password',   // password | recovery
  lockedMode: 'unlock',     // unlock | file (back-up controleren op het vergrendelscherm)
  file: null,               // gekozen back-upbestand (File); overleeft opnieuw tekenen
  clearInputs: false,
  other: {},                // instellingen waarbij "Anders" open staat; per tabblad
  patientQuery: '',         // zoektekst patiënten: alleen in het geheugen, nooit in de werkstand
  closedOpen: {},           // afgesloten gegevens uitgeklapt: {hyp, ep}
  closing: false,           // paneel "afsluiten" open bij het geopende gegeven
  icpcQuery: '',            // zoektekst ICPC in het formulier van een episode
  icpcChoice: null,         // gekozen ICPC-code in het formulier
  icpcPicked: false,        // code in dit formulier opnieuw gekozen in de lijst
  beforeSearch: null,       // {tab, sub, versions} vóór het loepje
  overviewMode: 'full',     // dossieroverzicht: full | summary
  printAsk: false,          // melding "niet versleuteld" vóór het afdrukken staat open
  medicineQuery: '',        // zoektekst naslag geneesmiddelen in het formulier; geen patiëntgegeven
  medicineOpen: null,       // uitgeklapt product in de zoekresultaten (sleutel)
  medicineMode: 'generic',  // zoekresultaten: generic | product; blijft tot vergrendelen, niet bewaard
  medHypOpen: false,        // overgevoeligheden op het medicatieoverzicht uitgeklapt
  medClosedOpen: false,     // gestopte en afgelopen behandelingen uitgeklapt
  medProduct: null,         // gekozen product (momentopname) in het formulier
  medFree: false,           // middel als vrije tekst in het formulier
  medChange: false,         // zoeken naar een ander middel na het kiezen (Wijzigen)
  medOther: {},             // dosering: n gekozen bij aantal keer (times) of per keer (amount)
  medPerOther: false,       // dosering: anders gekozen bij de periode
  countsConfirm: false,     // Instellingen: bevestigen van Tellingen wissen
  medUnitTouched: false,    // eenheid zelf gekozen; dan niet meer voorvullen bij een ander middel
  medOverviewTab: 'medication',  // medicatieoverzicht: medication | requests
  medTreatmentTab: 'agreements', // behandeling: agreements | requests
  rxPick: null,             // gekozen recept (verzoek-id) om opnieuw af te drukken
  rxAll: false,             // tab Recepten: alle recepten in plaats van de laatste
};
