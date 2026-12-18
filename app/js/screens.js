// Register van de subschermen van de werkstand. Wat bij een scherm hoort,
// staat hier één keer; de controller en app.js lezen het register.
//
// Een onbekende naam uit de opgeslagen werkstand (formaat §5.4) valt terug op
// het hoofdscherm; daarom bepaalt dit register welke namen bestaan.
//
// Velden per scherm:
// - patient: hoort bij een geopende patiënt (tabblad dossier).
// - restore: komt na ontgrendelen niet zelf terug (formulier, invoer van een
//   geheim); dit scherm komt ervoor in de plaats (null: het hoofdscherm).
// - secret: invoer van een geheim; wisselen van app vergrendelt meteen.
// Schermen die hun inhoud zelf inlezen, staan daarnaast in LOADED_SCREENS.

export const SCREENS = Object.freeze({
  password: Object.freeze({ restore: 'general', secret: true }),
  about: Object.freeze({}),
  measure: Object.freeze({}),
  erase: Object.freeze({ restore: 'data' }),
  audit: Object.freeze({}),
  backup: Object.freeze({ restore: 'data' }),
  prescriber: Object.freeze({ restore: 'general' }),
  search: Object.freeze({}),
  patients: Object.freeze({}),
  general: Object.freeze({}),
  data: Object.freeze({}),
  'file-check': Object.freeze({ restore: 'data', secret: true }),
  'patient-data': Object.freeze({ patient: true }),
  'patient-new': Object.freeze({ restore: 'patients' }),
  'patient-edit': Object.freeze({ restore: 'patient-data' }),
  item: Object.freeze({ patient: true }),
  'item-form': Object.freeze({ restore: 'item' }),
  destroy: Object.freeze({ restore: null }),
  destroyed: Object.freeze({ restore: 'search' }),
  overview: Object.freeze({ patient: true }),
  'dossier-log': Object.freeze({ patient: true }),
  versions: Object.freeze({ patient: true }),
  'med-treatment': Object.freeze({ patient: true }),
  'med-form': Object.freeze({ restore: null }),
  'med-prescription': Object.freeze({ restore: null }),
  'med-repeat': Object.freeze({ restore: null }),
});

function namesWhere(test) {
  return Object.freeze(Object.keys(SCREENS).filter((name) => test(SCREENS[name])));
}

export const WORK_SUBS = Object.freeze(Object.keys(SCREENS));
export const SECRET_SUBS = new Set(namesWhere((s) => s.secret));
export const PATIENT_SUBS = new Set(namesWhere((s) => s.patient));
export const RESTORE_PARENT = Object.freeze(Object.fromEntries(
  namesWhere((s) => Object.prototype.hasOwnProperty.call(s, 'restore')).map((name) => [name, SCREENS[name].restore])));

// Schermen die hun inhoud zelf inlezen. Vaste regel: staat het scherm open,
// dan is het veld `state` in de toestand gezet (bij `initial` null mag het
// leeg zijn zolang het laden loopt); staat het niet open, dan is het null en
// telt een leesuitkomst niet meer. De enige ingang is openLoaded() in de
// controller; elk ander scherm, vergrendelen en vernietigen zijn de uitgang.
//
// Velden, met `c` de controller en `target` het doel bij het openen:
// - tab, state: tabblad en veld in de toestand.
// - initial(c, target): beginwaarde van `state`, of undefined als het scherm
//   niet kan openen.
// - read(c, token, target): leest de inhoud; geeft true als het lukte.
// - parent(c, target): {tab, sub} bij een leesfout of als terugkeren niet kan.
// - target(state): het doel van het open scherm, om ernaar terug te keren.
// - item(state): of het scherm over het geopende gegeven gaat (werkstand).
// - reopen: na ontgrendelen opnieuw inlezen; anders komt `parentAfterUnlock`
//   ervoor in de plaats.
export const LOADED_SCREENS = Object.freeze({
  'dossier-log': Object.freeze({
    tab: 'dossier',
    state: 'dossierLog',
    initial: () => null,
    read: (c, token) => c.loadDossierLog(token, null),
    parent: () => ({ tab: 'dossier', sub: null }),
    target: () => null,
    item: () => false,
    reopen: true,
  }),
  versions: Object.freeze({
    tab: 'dossier',
    // Versies van een medicatieafspraak horen bij het tabblad Medicatie.
    tabFor: (target) => (target === 'agreement' ? 'medication' : 'dossier'),
    state: 'versions',
    initial: (c, target) => {
      if (target === 'agreement') {
        const agreement = c.shownAgreement();
        return agreement ? { id: agreement.id, target, kind: null, list: null } : undefined;
      }
      if (target !== 'item' && target !== 'patient') return undefined;
      const item = target === 'item' ? c.openItem() : null;
      if (target === 'item' && (!item || item.data.patient_id !== c.state.openPatientId)) return undefined;
      return { id: item ? item.id : c.state.openPatientId, target, kind: null, list: null };
    },
    read: (c, token, target) => c.readVersions(token, target),
    parent: (c, target) => {
      if (target === 'agreement') return { tab: 'medication', sub: c.openTreatment() ? 'med-treatment' : null };
      return { tab: 'dossier', sub: target === 'item' && c.openItem() ? 'item' : 'patient-data' };
    },
    target: (state) => (state.versions ? state.versions.target : null),
    item: (state) => Boolean(state.versions && state.versions.target === 'item'),
    reopen: false,
    parentAfterUnlock: ({ item }) => (item ? 'item' : 'patient-data'),
  }),
  audit: Object.freeze({
    tab: 'more',
    state: 'audit',
    initial: () => null,
    read: (c, token) => c.loadAuditPage(token, null),
    parent: () => ({ tab: 'more', sub: 'data' }),
    target: () => null,
    item: () => false,
    reopen: true,
  }),
});

// Tabblad van een laadscherm voor een doel.
export function loadedTab(screen, target) {
  return typeof screen.tabFor === 'function' ? screen.tabFor(target) : screen.tab;
}

export function loadedScreen(sub) {
  return Object.prototype.hasOwnProperty.call(LOADED_SCREENS, sub) ? LOADED_SCREENS[sub] : null;
}

// Alle velden in de toestand van laadschermen, leeg.
export function emptyLoaded() {
  const out = {};
  for (const s of Object.values(LOADED_SCREENS)) out[s.state] = null;
  return out;
}
