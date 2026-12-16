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
  other: {},                // instellingen waarbij "Anders" open staat (#29); per tabblad
  patientQuery: '',         // zoektekst patiënten: alleen in het geheugen, nooit in de werkstand (E2)
  closedOpen: {},           // afgesloten gegevens uitgeklapt: {hyp, ep} (E3)
  closing: false,           // paneel "afsluiten" open bij het geopende gegeven
  icpcQuery: '',            // zoektekst ICPC in het formulier van een episode
  icpcChoice: null,         // gekozen ICPC-code in het formulier
  icpcPicked: false,        // code in dit formulier opnieuw gekozen in de lijst (review PR #65, R2)
  beforeSearch: null,       // {tab, sub, versions} vóór het loepje (#72; review PR #78, R3)
  overviewMode: 'full',     // dossieroverzicht: full | summary (E4)
  printAsk: false,          // melding "niet versleuteld" vóór het afdrukken staat open (E4)
  medicineQuery: '',        // zoektekst naslag geneesmiddelen (F1); geen patiëntgegeven
  medicineOpen: null,       // uitgeklapt product in de zoekresultaten (sleutel)
};
