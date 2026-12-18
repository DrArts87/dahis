// Methoden van AppController voor het dossier: gegevens, overzicht, Dossier
// log, eerdere versies en vernietigen; controller.js voegt ze toe aan de klasse.
import * as V from '../vault.js';
import { PATIENT_KIND } from '../patient.js';
import { storedPatientRecordIds, PATIENT_DATA_STATES } from '../patientstore.js';
import {
  DOSSIER_KINDS, HYPERSENSITIVITY_KINDS, DOSSIER_SCHEMA, EPISODE_KIND, OVERVIEW_MODES, validateItem, mergeInput,
  isOpen, retentionUntil,
} from '../dossier.js';
import { noItem, noMedForm } from './shared.js';

// Formulier van een dossiergegeven: nieuw, wijzigen (nieuwe stand) of
// corrigeren (een fout herstellen; logboek detail `correction`).
const ITEM_MODES = Object.freeze(['new', 'edit', 'correct']);

export class DossierPart {
  // --- Dossier ----------------------------------------------------------

  openItem() {
    return this.itemById(this.state.openItemId);
  }

  // Dossiergegeven in het geheugen, of null.
  itemById(id) {
    return this.state.dossier.find((it) => it.id === id) || null;
  }

  // Opslaan of afsluiten geweigerd: fouten bij de velden en één melding.
  rejectItem(errors) {
    this.set({ itemErrors: errors });
    this.say('dossier.invalid');
    return false;
  }

  // Eén gegeven bekijken. Geen extra regel in het logboek: het openen van
  // het dossier is al gelogd (view).
  showItem(id) {
    const it = this.itemById(id);
    if (!it || it.data.patient_id !== this.state.openPatientId) return;
    this.set({ openItemId: id, itemForm: null, itemErrors: {} });
    this.showScreen('dossier', 'item');
  }

  // Formulier: nieuw gegeven van een soort, of wijzigen/corrigeren van het
  // geopende gegeven. Een nieuwe episode kan alleen met een ingeladen
  // ICPC-tabel.
  showItemForm(kind, mode = 'new') {
    if (!this.state.openPatientId || !DOSSIER_KINDS.includes(kind) || !ITEM_MODES.includes(mode)) return;
    const it = mode === 'new' ? null : this.openItem();
    if (mode !== 'new' && (!it || it.kind !== kind)) return;
    this.set({ itemForm: { kind, id: it ? it.id : null, mode }, itemErrors: {} });
    this.showScreen('dossier', 'item-form');
  }

  // Soort van een nieuwe overgevoeligheid wisselen (medicatie of overig).
  setItemKind(kind) {
    const form = this.state.itemForm;
    if (!form || form.mode !== 'new' || !HYPERSENSITIVITY_KINDS.includes(kind) || !HYPERSENSITIVITY_KINDS.includes(form.kind)) return;
    this.set({ itemForm: Object.assign({}, form, { kind }), itemErrors: {} });
  }

  clearItemErrors() {
    if (Object.keys(this.state.itemErrors).length) this.set({ itemErrors: {} });
  }

  // Na opslaan: de lijst bijwerken met de opgeslagen records.
  storeItems(saved) {
    const byId = new Map(this.state.dossier.map((it) => [it.id, it]));
    for (const it of saved) byId.set(it.id, it);
    this.set({ dossier: Array.from(byId.values()), itemErrors: {}, lastFullCheckAt: this.session.lastFullCheckAt });
  }

  async writeItem(kind, id, data, detail) {
    const item = { id: id || undefined, kind, data, schema: DOSSIER_SCHEMA };
    if (detail) item.detail = detail;
    const tx = await this.queue.run(this.session, (store, s, now) => V.putRecordsTx(store, s, { items: [item], now }));
    return { id: tx.putRecords[0].id, version: tx.putRecords[0].version, kind, data };
  }

  // ICPC uit de ingeladen tabel: code, titel, tabelversie en vlag horen bij
  // elkaar. Uitkomst {fields} of {error} (tekstsleutel).
  icpcFields(code) {
    const c = String(code || '').trim().toUpperCase();
    const row = c && this.icpc ? this.icpc.lookup(c) : null;
    if (!row) return { error: c ? 'dossier.error.icpcUnknown' : 'dossier.error.required' };
    return { fields: { icpc_code: row.code, icpc_title: row.title, icpc_version: this.icpc.version, icpc_addition: row.addition } };
  }

  // Opslaan vanuit het formulier. `inputs`: de velden op het scherm. Bij
  // wijzigen en corrigeren blijven bewaarde velden die niet op het scherm
  // staan (einddatum, ICPC) staan. Corrigeren: logboek `update` met detail
  // `correction`.
  async saveItem(inputs) {
    if (this.state.view !== 'ready') return false;
    const form = this.state.itemForm;
    const patientId = this.state.openPatientId;
    if (!form || !patientId) return false;
    const saved = form.id ? this.itemById(form.id) : null;
    if (form.id && (!saved || saved.data.patient_id !== patientId)) return false;
    if (form.mode === 'new' && form.kind === EPISODE_KIND && !this.icpc) { this.say('dossier.noIcpc'); return false; }
    const merged = mergeInput(form.kind, { inputs, saved: saved ? saved.data : null });
    merged.patient_id = patientId;
    // Een afgesloten gegeven blijft afgesloten: de einddatum is aan te passen,
    // niet leeg te maken. Heropenen gaat alleen met Heropenen.
    if (saved && saved.data.end_date && !String(merged.end_date || '').trim()) {
      return this.rejectItem({ end_date: 'dossier.error.required' });
    }
    // ICPC uit de naslag: code en titel horen bij elkaar.
    if (form.kind === EPISODE_KIND && Object.prototype.hasOwnProperty.call(inputs, 'icpc_code')) {
      const code = String(inputs.icpc_code || '').trim().toUpperCase();
      // Dezelfde code zonder nieuwe keuze: het bewaarde paar blijft. Opnieuw
      // gekozen in de lijst: titel, versie en vlag uit de ingeladen tabel.
      const keepSaved = saved && saved.data.icpc_code === code && inputs.icpc_reselect !== true;
      if (keepSaved) {
        merged.icpc_title = saved.data.icpc_title;
        merged.icpc_version = saved.data.icpc_version;
        merged.icpc_addition = saved.data.icpc_addition === true;
      } else {
        const icpc = this.icpcFields(code);
        if (icpc.error) return this.rejectItem({ icpc_code: icpc.error });
        Object.assign(merged, icpc.fields);
      }
    }
    const result = validateItem(form.kind, merged, { today: this.today() });
    if (result.errors) {
      return this.rejectItem(result.errors);
    }
    return this.guard(async (gen) => {
      const it = await this.writeItem(form.kind, form.id, result.data, form.mode === 'correct' ? 'correction' : undefined);
      this.alive(gen);
      this.storeItems([it]);
      this.set({ openItemId: it.id, itemForm: null });
      this.showScreen('dossier', 'item');
      if (form.mode === 'correct') this.say('dossier.corrected');
      else if (form.mode === 'edit') this.say('dossier.updated');
      else this.say('dossier.saved');
    });
  }

  // Afsluiten met een einddatum; de attentievlag blijft zoals hij is.
  async closeItem(endDate) {
    if (this.state.view !== 'ready') return false;
    const it = this.openItem();
    if (!it || !isOpen(it) || it.data.patient_id !== this.state.openPatientId) return false;
    // Zonder einddatum is er niets af te sluiten.
    if (!String(endDate || '').trim()) {
      return this.rejectItem({ end_date: 'dossier.error.required' });
    }
    const result = validateItem(it.kind, Object.assign({}, it.data, { end_date: endDate }), { today: this.today() });
    if (result.errors) {
      return this.rejectItem({ end_date: result.errors.end_date || 'dossier.error.date' });
    }
    return this.guard(async (gen) => {
      const saved = await this.writeItem(it.kind, it.id, result.data);
      this.alive(gen);
      this.storeItems([saved]);
      this.say('dossier.closedDone');
    });
  }

  // Heropenen van een afgesloten gegeven: een nieuwe versie zonder
  // einddatum (besluit gebruiker; ook voor overgevoeligheden).
  async reopenItem() {
    if (this.state.view !== 'ready') return false;
    const it = this.openItem();
    if (!it || isOpen(it) || it.data.patient_id !== this.state.openPatientId) return false;
    const data = Object.assign({}, it.data);
    delete data.end_date;
    return this.guard(async (gen) => {
      const saved = await this.writeItem(it.kind, it.id, data);
      this.alive(gen);
      this.storeItems([saved]);
      this.say('dossier.reopened');
    });
  }

  showDestroy() {
    if (!this.state.openPatientId) return;
    this.showScreen('dossier', 'destroy');
  }

  // Dossier vernietigen op verzoek van de patiënt: bevestigen met het
  // patiëntnummer, dan in één transactie alle records van de patiënt weg
  // (destroy per record, zonder inhoud). De teller blijft staan, dus het
  // nummer komt niet terug. Daarna de melding over de back-up (formaat §13).
  async destroyDossier(confirmation) {
    if (this.state.view !== 'ready') return false;
    const id = this.state.openPatientId;
    const p = this.patientById(id);
    if (!p) return false;
    const number = p.data.number;
    if (String(confirmation || '').trim().toUpperCase() !== number) {
      this.say('destroy.confirmWrong', { number });
      return false;
    }
    return this.guard(async (gen) => {
      // Alle records met dit patient_id uit de opslag zelf, ongeacht kind, in
      // dezelfde schrijfactie bepaald.
      let ids = [];
      await this.queue.run(this.session, async (store, s, now) => {
        ids = await storedPatientRecordIds(store, s, id);
        return V.destroyRecordsTx(store, s, { ids, patientId: id, now });
      });
      this.alive(gen);
      const gone = new Set(ids);
      this.pendingCheck = null;
      const kept = {};
      for (const key of PATIENT_DATA_STATES) kept[key] = this.state[key].filter((it) => !gone.has(it.id));
      this.showScreen('dossier', 'destroyed', Object.assign({
        patients: this.state.patients.filter((x) => x.id !== id), ...kept,
        openPatientId: null, ...noItem(), ...noMedForm(),
        destroyedNumber: number, lastFullCheckAt: this.session.lastFullCheckAt,
        recentPatients: this.state.recentPatients.filter((x) => x.id !== id),
      }, this.leavePatientScreens()));
    });
  }

  // --- Dossieroverzicht, inzage en bewaartermijn ------------------------------

  // Id's van de geopende patiënt, al zijn dossiergegevens en zijn medicatie
  // (telt mee voor de bewaartermijn en het dossierlog).
  // Het patient-record en alle gegevens van de patiënt in het geheugen, voor
  // elk deel uit het register (PATIENT_DATA_STATES).
  patientRecordIds(id) {
    const mine = (it) => it.data.patient_id === id;
    return [id].concat(...PATIENT_DATA_STATES.map((key) => this.state[key].filter(mine).map((it) => it.id)));
  }

  // Bewaren tot ten minste (JJJJ-MM-DD): twintig jaar na de laatste wijziging
  // van de patiënt of een van zijn gegevens (WGBO 7:454).
  retentionDate(id = this.state.openPatientId) {
    if (!id || !this.backend) return null;
    const ids = new Set(this.patientRecordIds(id));
    return retentionUntil(this.backend.store.records.filter((r) => ids.has(r.id)).map((r) => r.updated_at));
  }

  showOverview() {
    if (!this.state.openPatientId) return;
    this.showScreen('dossier', 'overview');
  }

  // Afdrukken of PDF van het overzicht: de melding over
  // de onversleutelde afdruk staat al op het scherm. Eerst een regel `print`
  // (soort patiënt, record-id, geen inhoud); lukt dat niet, dan geeft dit
  // false en drukt app.js niets af.
  async printOverview(mode) {
    if (this.state.view !== 'ready' || !OVERVIEW_MODES.includes(mode)) return false;
    const id = this.state.openPatientId;
    const p = this.patientById(id);
    if (!p) return false;
    let ok = false;
    const done = await this.guard(async (gen) => {
      await this.queue.run(this.session, (store, s, now) => V.auditTx(store, s, [
        { action: 'print', kind: PATIENT_KIND, record_id: id, version: p.version, patient_id: id },
      ], { now }));
      this.alive(gen);
      if (this.state.openPatientId !== id) return;
      this.set({ lastFullCheckAt: this.session.lastFullCheckAt });
      ok = true;
    });
    return done && ok;
  }

  async moreDossierLog() {
    const cur = this.state.dossierLog;
    if (this.state.view !== 'ready' || this.state.work.sub !== 'dossier-log' || !cur || cur.next === null) return false;
    return this.loadDossierLog(this.loadToken, cur.next);
  }

  // Inzage en wijzigingen: regels uit het logboek over deze patiënt en
  // zijn gegevens, nieuwste eerst, per AUDIT_PAGE_SIZE. Alleen lezen; het
  // bekijken komt zelf niet in het logboek.
  async loadDossierLog(token, before) {
    const id = this.state.openPatientId;
    const ids = new Set(this.patientRecordIds(id));
    return this.guard(async (gen) => {
      // Precies AUDIT_PAGE_SIZE treffers per keer: bij de laatste treffer
      // stoppen en vanaf die regel verder, zodat geen regel dubbel of overgeslagen wordt.
      const found = [];
      let next = before;
      do {
        const page = await V.readAuditPage(this.backend.store, this.session, next === null ? {} : { before: next });
        this.alive(gen);
        next = page.next;
        for (const e of page.entries) {
          if (e.patient_id !== id && (!e.record_id || !ids.has(e.record_id))) continue;
          found.push(e);
          if (found.length === V.AUDIT_PAGE_SIZE) { next = e.seq > 1 ? e.seq : null; break; }
        }
      } while (next !== null && found.length < V.AUDIT_PAGE_SIZE);
      if (!this.loadCurrent(token, 'dossier-log') || this.state.openPatientId !== id) return;
      const earlier = before === null || !this.state.dossierLog ? [] : this.state.dossierLog.entries;
      this.set({ dossierLog: { entries: earlier.concat(found), next } });
    });
  }

  // --- Eerdere versies -----------------------------------------------------------------

  // Aantal bewaarde versies van een record (zonder te ontsleutelen).
  versionCount(id) {
    if (!id || !this.backend) return 0;
    return this.backend.store.records.filter((r) => r.id === id).length;
  }

  // Eerdere versies van het geopende gegeven of van de persoonsgegevens.
  // Alleen lezen: het bekijken komt niet in het logboek. De soort
  // wijziging: aangemaakt (versie 1), gecorrigeerd (detail correction in het
  // logboek), afgesloten of heropend (einddatum erbij of eraf), anders
  // gewijzigd.
  readVersions(token, target) {
    if (!this.loadCurrent(token, 'versions')) return false;
    const id = this.state.versions.id;
    return this.guard(async (gen) => {
      const store = this.backend.store;
      const rows = await V.readRecordVersions(store, this.session, id);
      this.alive(gen);
      // Regels create en update van dit record, om een correctie te herkennen.
      const want = new Set(rows.map((r) => r.row.version).filter((v) => v > 1));
      const details = new Map();
      let before = null;
      while (want.size) {
        const page = await V.readAuditPage(store, this.session, before === null ? {} : { before });
        this.alive(gen);
        for (const e of page.entries) {
          if (e.record_id === id && e.action === 'update' && want.has(e.version)) {
            details.set(e.version, e.detail);
            want.delete(e.version);
          }
        }
        if (page.next === null) break;
        before = page.next;
      }
      const list = [];
      let prev = null;
      for (const { row, content } of rows) {
        const data = content.deleted ? null : content.data;
        let type = 'updated';
        if (row.version === 1) type = 'created';
        else if (!data) type = 'deleted';
        else if (details.get(row.version) === 'correction') type = 'corrected';
        else if (details.get(row.version) === 'cancelled') type = 'cancelled';
        else if (details.get(row.version) === 'chain') type = 'chain';
        else if (prev && prev.end_date && !data.end_date) type = 'reopened';
        else if (prev && !prev.end_date && data.end_date) type = 'closed';
        list.push({ version: row.version, at: row.updated_at, type, data });
        prev = data;
      }
      if (!this.loadCurrent(token, 'versions')) return;
      this.set({ versions: { id, target, kind: rows.length ? rows[0].row.kind : null, list: list.reverse() } });
    });
  }
}
