// Methoden van AppController voor patiënten: lezen, controleren, aanmaken,
// wijzigen, openen en laatst geopend; controller.js voegt ze toe aan de klasse.
import * as V from '../vault.js';
import {
  PATIENT_KIND, PATIENT_SCHEMA, PATIENT_COUNTER_KIND, PATIENT_COUNTER_SCHEMA, MAX_PATIENT_NUMBER, MULTIPLE_BIRTH,
  validatePatient, formatNumber, sortKey, displayName, twinKey,
} from '../patient.js';
import { readAllPatients, safeLastNumber, counterId } from '../patientstore.js';
import { RECENT_PATIENTS, patientFormClear, noItem } from './shared.js';

// Hooguit zoveel bladzijden van het logboek lezen voor die volgorde.
export const RECENT_SCAN_PAGES = 40;

// Alle patiëntnummers (tot en met DH999999) zijn uitgegeven.
class PatientLimitError extends Error {
  constructor() { super('Geen patiëntnummer meer vrij'); this.name = 'PatientLimitError'; }
}

// Het volgende patiëntnummer is niet zeker: de teller is ongeldig, verwijderd
// of ontbreekt terwijl er al patiënten zijn, of het nummer bestaat al
// (review PR #56, P2). Er wordt niets geschreven.
class PatientNumberError extends Error {
  constructor() { super('Patiëntnummer niet zeker'); this.name = 'PatientNumberError'; }
}

// Patiënten op naam in Nederlandse volgorde (achternaam zonder voorvoegsels
// vooraan; accenten tellen niet), dan op nummer (review PR #56, P3).
const NAME_ORDER = new Intl.Collator('nl', { sensitivity: 'base', numeric: true });

function sortPatients(list) {
  return list.slice().sort((a, b) => {
    const byName = NAME_ORDER.compare(sortKey(a.data), sortKey(b.data));
    if (byName !== 0) return byName;
    const na = a.data.number || '';
    const nb = b.data.number || '';
    return na < nb ? -1 : na > nb ? 1 : 0;
  });
}

export class PatientsPart {
  // --- Patiënten (fase 2: E1, E2) --------------------------------------------------

  // Patiënt uit de lijst in het geheugen, of null.
  patientById(id) {
    return this.state.patients.find((p) => p.id === id) || null;
  }

  // Leest en ontsleutelt alle patiënten; verandert niets aan de toestand.
  // Geeft ook het hoogste patiëntnummer (vangnet bij de uitgifte, besluit B1).
  async readPatients(session) {
    const { patients, highest } = await readAllPatients(this.backend.store, session);
    return { patients: sortPatients(patients), highest };
  }

  applyPatients({ patients, highest }) {
    this.highestNumber = highest;
    this.set({ patients });
  }

  // De datum van vandaag (jjjj-mm-dd, lokale tijd): grens voor de geboortedatum.
  today() {
    const d = this.deps.clock();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  // Mogelijke meerlingen (R3): andere patiënten met dezelfde geslachtsnaam en
  // geboortedatum, behalve als beide al als meerling zijn gemarkeerd.
  possibleTwins(data, selfId = null) {
    const key = twinKey(data);
    if (!key) return [];
    return this.state.patients.filter((p) => p.id !== selfId && twinKey(p.data) === key
      && !(data[MULTIPLE_BIRTH] && p.data[MULTIPLE_BIRTH]));
  }

  // Controle vóór opslaan. Fouten: niets geschreven. Waarschuwingen (een BSN
  // dat de 11-proef niet haalt, een mogelijke meerling): alleen opslaan met
  // acceptWarnings. `multipleBirth`: de gebruiker koos "Meerling": de nieuwe
  // en de gevonden patiënten krijgen de vlag.
  checkPatient(input, { acceptWarnings = false, multipleBirth = false, selfId = null } = {}) {
    const result = validatePatient(input, { today: this.today() });
    if (result.errors) {
      this.set({ patientErrors: result.errors, patientWarnings: result.warnings, patientTwins: [] });
      this.say('patient.invalid');
      return null;
    }
    // Waarschuwingen en kandidaten voor de getoonde invoer (zonder de keuze
    // "Meerling"), zodat een bevestiging precies daarbij hoort.
    const shownTwins = this.possibleTwins(result.data, selfId);
    const warnings = Object.assign({}, result.warnings);
    if (shownTwins.length) warnings.twin = 'patient.warn.twin';
    const shown = Object.keys(warnings).length > 0;
    // Een bevestiging geldt alleen voor wat er getoond werd: dezelfde invoer,
    // dezelfde waarschuwingen en dezelfde mogelijke meerlingen (review PR #59,
    // R2). Anders eerst een nieuwe waarschuwing; er wordt niets opgeslagen.
    const fingerprint = JSON.stringify({ selfId, data: result.data, warnings, twins: shownTwins.map((p) => p.id).sort() });
    // Alleen een actieve waarschuwing met dezelfde vingerafdruk kan worden
    // bevestigd (herreview PR #59, R2). Een bevestiging zonder passende
    // waarschuwing schrijft niets: opnieuw waarschuwen, of als er niets meer
    // te waarschuwen is, de melding dat de invoer is veranderd.
    const confirming = acceptWarnings || multipleBirth;
    const confirmed = confirming && this.pendingCheck !== null && this.pendingCheck === fingerprint;
    if (confirming && !confirmed && !shown) {
      this.pendingCheck = null;
      this.set(patientFormClear());
      this.say('patient.changed');
      return null;
    }
    if (shown && !confirmed) {
      this.pendingCheck = fingerprint;
      this.set({ patientErrors: {}, patientWarnings: warnings, patientTwins: shownTwins.map((p) => ({ id: p.id, number: p.data.number, name: displayName(p.data) })) });
      this.say('patient.check');
      return null;
    }
    this.pendingCheck = null;
    const twin = multipleBirth && shownTwins.length > 0;
    const data = twin ? Object.assign({}, result.data, { [MULTIPLE_BIRTH]: true }) : result.data;
    const marks = twin
      ? shownTwins.filter((p) => !p.data[MULTIPLE_BIRTH]).map((p) => ({ id: p.id, data: Object.assign({}, p.data, { [MULTIPLE_BIRTH]: true }) }))
      : [];
    return { data, marks };
  }

  // Na opslaan: de lijst bijwerken met de opgeslagen records.
  storePatients(saved) {
    const byId = new Map(this.state.patients.map((p) => [p.id, p]));
    for (const p of saved) byId.set(p.id, p);
    this.set({
      patients: sortPatients(Array.from(byId.values())), lastFullCheckAt: this.session.lastFullCheckAt, ...patientFormClear(),
    });
  }

  // Nieuwe patiënt. Het nummer komt uit de teller; patiënt, teller en zo nodig
  // de vlag bij een meerling gaan in één transactie. De teller wordt binnen de
  // schrijfwachtrij gelezen (safeLastNumber), dus een nummer wordt nooit
  // opnieuw uitgegeven.
  async createPatient(input, options = {}) {
    if (this.state.view !== 'ready') return false;
    const checked = this.checkPatient(input, options);
    if (!checked) return false;
    return this.guard(async (gen) => {
      let saved = null;
      let issued = 0;
      const tx = await this.queue.run(this.session, async (store, s, now) => {
        const last = await safeLastNumber(store, s, this.highestNumber);
        if (last === null) throw new PatientNumberError();
        if (last >= MAX_PATIENT_NUMBER) throw new PatientLimitError();
        issued = last + 1;
        const record = Object.assign({ number: formatNumber(issued) }, checked.data);
        saved = [{ data: record }].concat(checked.marks);
        return V.putRecordsTx(store, s, {
          items: [
            { kind: PATIENT_KIND, data: record, schema: PATIENT_SCHEMA },
            { id: counterId(store), kind: PATIENT_COUNTER_KIND, data: { last: issued }, schema: PATIENT_COUNTER_SCHEMA },
          ].concat(checked.marks.map((m) => ({ id: m.id, kind: PATIENT_KIND, data: m.data, schema: PATIENT_SCHEMA }))),
          now,
        });
      });
      this.alive(gen);
      this.highestNumber = Math.max(this.highestNumber, issued);
      const rows = [tx.putRecords[0]].concat(tx.putRecords.slice(2));
      this.storePatients(saved.map((p, i) => ({ id: rows[i].id, version: rows[i].version, data: p.data })));
      this.say('patient.saved', { number: saved[0].data.number });
    }, { messages: { PatientLimitError: 'patient.full', PatientNumberError: 'patient.numberUnsafe' } });
  }

  // Persoonsgegevens wijzigen; het nummer blijft.
  async updatePatient(id, input, options = {}) {
    if (this.state.view !== 'ready') return false;
    const current = this.patientById(id);
    if (!current) return false;
    const checked = this.checkPatient(input, Object.assign({}, options, { selfId: id }));
    if (!checked) return false;
    const record = Object.assign({ number: current.data.number }, checked.data);
    const items = [{ id, data: record }].concat(checked.marks);
    return this.guard(async (gen) => {
      const tx = await this.queue.run(this.session, (store, s, now) => V.putRecordsTx(store, s, {
        items: items.map((p) => ({ id: p.id, kind: PATIENT_KIND, data: p.data, schema: PATIENT_SCHEMA })), now,
      }));
      this.alive(gen);
      this.storePatients(items.map((p, i) => ({ id: p.id, version: tx.putRecords[i].version, data: p.data })));
      this.say('patient.updated', { number: record.number });
    });
  }

  // Een patiënt openen (E2): eerst een regel `view` in het logboek, dan pas
  // de gegevens op het scherm; mislukt het loggen, dan opent het dossier niet.
  // Eén regel per keer dat de gebruiker het dossier opent (besluit 5 plan
  // fase 2); opnieuw tekenen of terugkomen geeft geen nieuwe regel.
  async openPatient(id) {
    if (this.state.view !== 'ready') return false;
    const p = this.patientById(id);
    if (!p) return false;
    return this.guard(async (gen) => {
      await this.queue.run(this.session, (store, s, now) => V.auditTx(store, s, [
        { action: 'view', kind: PATIENT_KIND, record_id: id, version: p.version, patient_id: id },
      ], { now }));
      this.alive(gen);
      this.showScreen('dossier', null, Object.assign({
        openPatientId: id, lastFullCheckAt: this.session.lastFullCheckAt, ...patientFormClear(), ...noItem(),
        recentPatients: [{ id, ts: this.deps.clock().toISOString() }].concat(this.state.recentPatients.filter((x) => x.id !== id)).slice(0, RECENT_PATIENTS),
      }, this.leavePatientScreens()));
    });
  }

  closePatient() {
    this.pendingCheck = null;
    this.showScreen('dossier', 'search', Object.assign({
      openPatientId: null, ...patientFormClear(), ...noItem(),
    }, this.leavePatientScreens()));
  }

  // Formulier van een nieuwe patiënt, of wijzigen van de geopende patiënt.
  showPatientForm(mode) {
    if (mode === 'edit' && !this.state.openPatientId) return;
    this.pendingCheck = null;
    this.set(patientFormClear());
    if (mode === 'edit') this.showScreen('dossier', 'patient-edit');
    else this.showScreen('more', 'patient-new');
  }

  // Alle persoonsgegevens van de geopende patiënt (vanuit het dossier, E3).
  showPatientData() {
    if (!this.state.openPatientId) return;
    this.showScreen('dossier', 'patient-data');
  }

  // Terug naar het dossier van de geopende patiënt.
  showDossier() {
    if (!this.state.openPatientId) return;
    this.showScreen('dossier', null, Object.assign(noItem(),
      this.leavePatientScreens()));
  }

  clearPatientMessages() {
    this.pendingCheck = null;
    if (Object.keys(this.state.patientErrors).length || Object.keys(this.state.patientWarnings).length) {
      this.set(patientFormClear());
    }
  }

  // --- Zoeken: laatst geopende patiënten (#72) ----------------------------------------

  // Volgorde van de laatste regels `view` in het logboek, nieuwste eerst,
  // hooguit RECENT_PATIENTS bestaande patiënten. Alleen lezen; de volgorde
  // blijft in het geheugen (analyse 8 deelplan navigatie).
  async readRecentPatients(session, patients) {
    const known = new Set(patients.map((p) => p.id));
    const out = [];
    let before = null;
    for (let i = 0; i < RECENT_SCAN_PAGES && out.length < RECENT_PATIENTS; i++) {
      const page = await V.readAuditPage(this.backend.store, session, before === null ? {} : { before });
      for (const e of page.entries) {
        if (e.action === 'view' && e.kind === PATIENT_KIND && e.result === 'ok' && known.has(e.record_id) && !out.some((x) => x.id === e.record_id)) {
          out.push({ id: e.record_id, ts: e.ts });
          if (out.length >= RECENT_PATIENTS) break;
        }
      }
      if (page.next === null) break;
      before = page.next;
    }
    return out;
  }
}
