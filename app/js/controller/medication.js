// Methoden van AppController voor medicatie: het overzicht per behandeling,
// starten, wijzigen, stoppen en corrigeren van een afspraak; controller.js
// voegt ze toe aan de klasse.
//
// Wat bij één handeling hoort (een nieuwe episode, de afspraak en geplande
// afspraken die geannuleerd worden), gaat in één transactie: mislukt het schrijven,
// dan blijft er niets half achter.
import * as V from '../vault.js';
import { EPISODE_KIND, DOSSIER_SCHEMA, validateItem, isOpen } from '../dossier.js';
import {
  AGREEMENT_KIND, REQUEST_KIND, MEDICATION_SCHEMA, validateAgreement, validateRequest, effectivePeriods, focusAgreement,
  sameProduct, planSuccessor, plannedStop, sameStop, startAhead, firstRequestFor, hasRequest, endActions, planShift, shiftedData, selectableStep, prescriptionBlockers, MED_ERR,
  lastRequestFor, repeatAgreement, lastUseDay, durationLimit, compareRequests, nextRequestSeq,
  PRESCRIBE_COUNT_KIND, PRESCRIBE_COUNT_SCHEMA, readPrescribeCounts, withPrescribed,
} from '../medication.js';
import { countKeyOf, countOf } from '../medicines.js';
import { readDate } from '../fields.js';
import { noMedForm, readSingle } from './shared.js';

// Starten, wijzigen (nieuwe afspraak met reden), stoppen, of corrigeren (een
// fout herstellen in dezelfde afspraak; logboek detail `correction`).
export const MED_FORM_MODES = Object.freeze(['new', 'change', 'stop', 'correct']);

// Reden van stoppen die een overgevoeligheid kan zijn (NHG-Tabel 54 code 1):
// de app biedt dan het formulier aan, maar legt zelf niets vast.
export const HYPERSENSITIVITY_REASON = '1';

// Velden die corrigeren mag aanpassen; id's, keten en datum van de afspraak
// blijven.
const CORRECTABLE = Object.freeze(['product', 'dose', 'instructions', 'start_date', 'end_date', 'episode_id', 'reason_code', 'reason_text', 'note']);

// De bevestigde id's zijn precies de afspraken die nu geannuleerd worden.
function sameIds(confirmed, entries) {
  if (!Array.isArray(confirmed) || confirmed.length !== entries.length) return false;
  const ids = new Set(confirmed);
  return entries.every((e) => ids.has(e.id));
}

function pick(src, fields) {
  const out = {};
  for (const f of fields) if (Object.prototype.hasOwnProperty.call(src, f)) out[f] = src[f];
  return out;
}

export class MedicationPart {
  // --- Lezen ----------------------------------------------------------------

  // Leest en ontsleutelt; verandert niets aan de toestand.
  async readPrescribeCounts(session) {
    const { id, data } = await readSingle(this.backend.store, session, PRESCRIBE_COUNT_KIND);
    return { id, counts: readPrescribeCounts(data) };
  }

  applyPrescribeCounts({ id, counts }) {
    this.prescribeCountId = id;
    this.set({ prescribeCounts: counts });
  }

  // Tellingen wissen: een nieuwe versie met lege groepen, zodat de logregel
  // laat zien wanneer de voorkeuren verdwenen. Zonder tellingen geen regel.
  async clearPrescribeCounts() {
    if (!this.prescribeCountId || !Object.keys(this.state.prescribeCounts).length) return false;
    const items = [{ id: this.prescribeCountId, kind: PRESCRIBE_COUNT_KIND, data: { groups: {} }, schema: PRESCRIBE_COUNT_SCHEMA, detail: 'cleared' }];
    return this.guard(async (gen) => {
      await this.queue.run(this.session, (store, s, now) => V.putRecordsTx(store, s, { items, now }));
      this.alive(gen);
      this.set({ prescribeCounts: {} });
      this.say('counts.cleared');
    });
  }

  // Hoe vaak de voorschrijver een middel uit deze groep voorschreef (0: nooit).
  prescribedCount(key) {
    return countOf(this.state.prescribeCounts, key);
  }

  // De producten van een generiek middel uit de ingeladen naslag, voor
  // Achtergrondinformatie bij het gekozen middel; leeg zonder naslag.
  productsOfGroup(key) {
    const list = this.medicineTable && typeof key === 'string' ? this.medicineTable.byGroup.get(key) : null;
    return list ? list.map((p) => p.name).sort() : [];
  }

  // Afspraken van de geopende patiënt, zoals effectivePeriods ze leest.
  patientAgreements() {
    const patientId = this.state.openPatientId;
    return this.state.medication
      .filter((it) => it.kind === AGREEMENT_KIND && it.data.patient_id === patientId)
      .map((it) => ({ id: it.id, data: it.data, valid: it.valid }));
  }

  medicationGroups() {
    return effectivePeriods(this.patientAgreements());
  }

  treatmentGroup(treatmentId) {
    return this.medicationGroups().find((g) => g.treatmentId === treatmentId) || null;
  }

  openTreatment() {
    return this.state.medTreatmentId ? this.treatmentGroup(this.state.medTreatmentId) : null;
  }

  agreementById(id) {
    return this.state.medication.find((it) => it.kind === AGREEMENT_KIND && it.id === id) || null;
  }

  // Corrigeren kan niet meer zodra bij de afspraak een verstrekkingsverzoek
  // is gemaakt: wat de apotheek kreeg, verander je niet stilletjes.
  canCorrect(agreementId) {
    return !this.correctionBlocker(agreementId);
  }

  // Het verstrekkingsverzoek dat corrigeren tegenhoudt, of null.
  correctionBlocker(agreementId) {
    return firstRequestFor(agreementId, this.state.medication);
  }

  // Welke knoppen de afspraak heeft om haar te beëindigen: annuleren,
  // stoppen of schrappen (endActions).
  endActionsFor(agreementId) {
    const agreement = this.agreementById(agreementId);
    if (!agreement) return [];
    const group = this.treatmentGroup(agreement.data.treatment_id);
    const entry = group && !group.problem ? group.chain.find((e) => e.id === agreementId) : null;
    return endActions(entry, this.today(), hasRequest(agreementId, this.state.medication));
  }

  // De afspraak op het scherm Med. afspraak: de stap die in het Verloop is
  // gekozen, anders die waar de knoppen over gaan, en anders de laatste
  // afspraak van de behandeling.
  shownAgreement() {
    const group = this.openTreatment();
    if (!group || group.problem) return null;
    return this.chosenStep(group) || focusAgreement(group, this.today()) || group.chain[group.chain.length - 1] || null;
  }

  chosenStep(group) {
    const step = group && !group.problem ? group.chain.find((e) => e.id === this.state.medStepId) : null;
    return step && selectableStep(step, this.today()) ? step : null;
  }

  // Een stap kiezen in het Verloop; een stap die niet te kiezen is (afgelopen,
  // een staking) of dezelfde nog eens: terug naar de afspraak van vandaag.
  chooseStep(agreementId) {
    const group = this.openTreatment();
    const step = group && !group.problem ? group.chain.find((e) => e.id === agreementId) : null;
    const chosen = step && selectableStep(step, this.today()) && this.state.medStepId !== agreementId ? agreementId : null;
    this.set({ medStepId: chosen, medEnd: null });
    return Boolean(chosen);
  }

  // Het plan in de keten (planShift) met de recepten van de patiënt.
  shiftPlan(group, action) {
    return planShift(group, action, this.today(), { withRequest: (id) => hasRequest(id, this.state.medication) });
  }

  // Kan corrigeren het middel van deze afspraak nog aanpassen? Alleen
  // zolang in de hele behandeling geen recept is gemaakt; dan gaat het
  // middel mee in alle stappen, want een mengsel van middelen in één
  // behandeling klopt nooit. Anders stoppen en opnieuw voorschrijven.
  canCorrectProduct(agreementId) {
    const agreement = this.agreementById(agreementId);
    if (!agreement) return false;
    const treatmentId = agreement.data.treatment_id;
    return !this.patientAgreements().some((a) => a.data.treatment_id === treatmentId && hasRequest(a.id, this.state.medication));
  }

  // Open episodes van de geopende patiënt: de reden van voorschrijven.
  openEpisodes() {
    const patientId = this.state.openPatientId;
    return this.state.dossier.filter((it) => it.kind === EPISODE_KIND && it.data.patient_id === patientId && isOpen(it));
  }

  // --- Schermen -------------------------------------------------------------

  showMedication(patch = null) {
    if (!this.state.openPatientId) return;
    this.showScreen('medication', null, Object.assign(noMedForm(), patch));
  }

  showTreatment(treatmentId) {
    if (!this.state.openPatientId || !this.treatmentGroup(treatmentId)) return;
    this.showScreen('medication', 'med-treatment', Object.assign(noMedForm(), { medTreatmentId: treatmentId }));
  }

  // Formulier: starten zonder behandeling; de andere vormen gaan over de
  // geopende behandeling.
  showMedForm(mode) {
    if (!this.state.openPatientId || !MED_FORM_MODES.includes(mode)) return false;
    if (mode === 'new') {
      this.showScreen('medication', 'med-form', Object.assign(noMedForm(), { medForm: { mode, treatmentId: null, agreementId: null } }));
      return true;
    }
    const group = this.openTreatment();
    const target = mode === 'stop' ? focusAgreement(group, this.today()) : this.shownAgreement();
    if (!target || (mode !== 'stop' && !selectableStep(target, this.today()))) return false;
    if (mode === 'correct' && !this.canCorrect(target.id)) {
      this.say('med.correctBlocked');
      return false;
    }
    this.showScreen('medication', 'med-form', Object.assign(noMedForm(), {
      medTreatmentId: group.treatmentId, medStepId: this.state.medStepId, medForm: { mode, treatmentId: group.treatmentId, agreementId: target.id },
    }));
    return true;
  }

  // Annuleren of schrappen van de afspraak waar de knoppen over gaan: eerst
  // een bevestiging op het scherm Med. afspraak, met wat er mee weggaat.
  askCancel(type) {
    const group = this.openTreatment();
    const target = this.shownAgreement();
    const action = type === 'erased' ? 'erase' : 'annul';
    if (!target || !this.endActionsFor(target.id).includes(action)) return false;
    const plan = this.shiftPlan(group, { type: 'cancel', targetId: target.id, later: null });
    if (plan.error) {
      this.say(plan.error);
      return false;
    }
    const at = group.chain.findIndex((e) => e.id === target.id);
    // Een nieuwe vraag begint zonder keuze: geen voorkeuze, ook niet de
    // keuze of reden van een eerdere vraag over een andere stap.
    this.dropWorkFields(['med-cancel_later', 'med-reason_code', 'med-reason_text']);
    this.set({ medEnd: { type, agreementId: target.id, ids: group.chain.slice(at).map((e) => e.id) }, medErrors: {} });
    this.say(null);
    return true;
  }

  closeCancel() {
    if (this.state.medEnd) this.set({ medEnd: null, medErrors: {} });
  }

  // Schrijft de bevestigde annulering in één transactie: de afspraak met
  // `cancel_type`, en wat de keuze voor de stappen hierna vraagt (`later`:
  // annuleren met een stopafspraak, naar voren schuiven of laten staan; bij
  // een stopafspraak ook `reason_code` en `reason_text`). Klopt wat de arts
  // bevestigde niet meer met de keten (een andere dag, een recept intussen),
  // dan gebeurt er niets en verdwijnt de bevestiging.
  async confirmCancel(inputs = {}) {
    if (this.state.view !== 'ready' || !this.state.medEnd || !this.state.openPatientId) return false;
    const src = inputs && typeof inputs === 'object' ? inputs : {};
    const { type, agreementId, ids } = this.state.medEnd;
    const action = type === 'erased' ? 'erase' : 'annul';
    const agreement = this.agreementById(agreementId);
    const group = agreement ? this.treatmentGroup(agreement.data.treatment_id) : null;
    const at = group && !group.problem ? group.chain.findIndex((e) => e.id === agreementId) : -1;
    const plan = at >= 0 ? this.shiftPlan(group, { type: 'cancel', targetId: agreementId, later: src.later || null }) : { error: MED_ERR.previous };
    if (plan.error || !this.endActionsFor(agreementId).includes(action) || !sameIds(ids, group.chain.slice(at))) {
      this.set({ medEnd: null });
      this.say('med.cancelStale');
      return false;
    }
    if (plan.needs) return this.rejectMed({ cancel_later: MED_ERR.chooseLater });
    const today = this.today();
    const items = plan.cancel.map((e) => ({
      id: e.id, kind: AGREEMENT_KIND, schema: MEDICATION_SCHEMA, detail: 'cancelled',
      data: Object.assign({}, e.data, { cancelled: true, cancel_type: e.id === agreementId ? type : 'annulled' }),
    }));
    for (const u of plan.updates) {
      const r = validateAgreement(shiftedData(u.entry.data, u.changes, null));
      if (r.errors) return this.rejectMed({ cancel_later: MED_ERR.chain });
      items.push({ id: u.entry.id, kind: AGREEMENT_KIND, schema: MEDICATION_SCHEMA, detail: 'chain', data: r.data });
    }
    if (plan.stopAt) {
      const prev = plan.stopAfter;
      const stop = validateAgreement(Object.assign({
        patient_id: prev.data.patient_id, treatment_id: prev.data.treatment_id, previous_id: prev.id, episode_id: prev.data.episode_id,
        product: prev.data.product, agreement_date: today, start_date: plan.stopAt, stopped: true,
      }, pick(src, ['reason_code', 'reason_text'])), { today, previous: { id: prev.id, data: prev.data } });
      if (stop.errors) return this.rejectMed(stop.errors);
      items.push({ kind: AGREEMENT_KIND, schema: MEDICATION_SCHEMA, data: stop.data });
    }
    if (!this.chainAfter(group.treatmentId, items)) return this.rejectMed({ cancel_later: MED_ERR.chain });
    return this.guard(async (gen) => {
      const tx = await this.queue.run(this.session, (store, s, now) => V.putRecordsTx(store, s, { items, now }));
      this.alive(gen);
      this.storeMedication(tx.putRecords.map((r, i) => ({ id: r.id, version: r.version, kind: items[i].kind, data: items[i].data })));
      const treatmentId = group.treatmentId;
      const left = this.treatmentGroup(treatmentId);
      if (left && left.chain.length) this.showScreen('medication', 'med-treatment', Object.assign(noMedForm(), { medTreatmentId: treatmentId }));
      else this.showMedication();
      if (type === 'erased') this.say('med.erased');
      else this.say('med.annulled');
    });
  }

  clearMedErrors() {
    if (Object.keys(this.state.medErrors).length || this.state.medWarning) this.set({ medErrors: {}, medWarning: null });
  }

  rejectMed(errors, message = 'dossier.invalid') {
    this.set({ medErrors: errors });
    this.say(message);
    return false;
  }

  // Na stoppen met de reden overgevoeligheid: het formulier van een
  // medicatie-overgevoeligheid met het middel al ingevuld. Opslaan doet de
  // arts zelf.
  showHypersensitivityFor(treatmentId) {
    const group = this.treatmentGroup(treatmentId);
    const last = focusAgreement(group, this.today());
    if (!last) return false;
    const product = last.data.product;
    this.set({ itemForm: { kind: 'med_hypersensitivity', id: null, mode: 'new', prefill: { agent: product.name.slice(0, 100) } }, itemErrors: {} });
    this.showScreen('dossier', 'item-form');
    return true;
  }

  // --- Opslaan --------------------------------------------------------------

  // `inputs`: product, dose, instructions, start_date, end_date, note,
  // episode_id of icpc_code (alleen bij starten), reason_code en reason_text
  // (wijzigen en stoppen), en de bevestigingen confirm_start (ingangsdatum in
  // de toekomst: de bevestigde datum) en confirm_cancel (geplande afspraken
  // geannuleerd: de id's die het formulier toonde). Een bevestiging geldt alleen
  // voor wat de arts zag; na een andere datum moet ze opnieuw.
  // `prescription`: na opslaan meteen het receptscherm (starten en wijzigen).
  async saveAgreement(inputs, { prescription = false } = {}) {
    if (this.state.view !== 'ready') return false;
    const form = this.state.medForm;
    const patientId = this.state.openPatientId;
    if (!form || !patientId) return false;
    const src = inputs && typeof inputs === 'object' ? inputs : {};
    const today = this.today();
    const draft = this.draftAgreement(form, src, patientId, today);
    if (draft.errors) return this.rejectMed(draft.errors, draft.message);
    if (draft.unchanged) {
      this.showTreatment(form.treatmentId);
      this.say('med.stopUnchanged');
      return true;
    }
    const { data, id, newId, previous, cancel, updates, confirm, episode, detail } = draft;
    const freed = new Set(cancel.map((e) => e.id).concat(updates.filter((u) => 'previous_id' in u.changes).map((u) => u.entry.id)));
    const group = form.treatmentId ? this.treatmentGroup(form.treatmentId) : null;
    const successorOf = (prevId) => Boolean(group) && group.chain.some((e) => e.data.previous_id === prevId && e.id !== id && !freed.has(e.id));
    const result = validateAgreement(data, {
      today, previous: previous ? { id: previous.id, data: previous.data } : undefined, successorOf,
    });
    if (result.errors) return this.rejectMed(result.errors);
    if (form.mode === 'correct' && !sameProduct(result.data.product, this.agreementById(id).data.product) && !this.canCorrectProduct(id)) {
      return this.rejectMed({ product: MED_ERR.productPrescribed });
    }
    const later = [];
    for (const u of updates) {
      const r = validateAgreement(shiftedData(u.entry.data, u.changes, newId));
      if (r.errors) return this.rejectMed({ start_date: MED_ERR.chain });
      later.push({ id: u.entry.id, kind: AGREEMENT_KIND, data: r.data, schema: MEDICATION_SCHEMA, detail: 'chain' });
    }
    if (form.mode === 'correct' && !sameProduct(result.data.product, this.agreementById(id).data.product)) {
      for (const e of group.chain) {
        if (e.id !== id) later.push({ id: e.id, kind: AGREEMENT_KIND, data: Object.assign({}, e.data, { product: result.data.product }), schema: MEDICATION_SCHEMA, detail: 'correction' });
      }
    }
    const items = [];
    if (episode) items.push({ id: episode.id, kind: EPISODE_KIND, data: episode.data, schema: DOSSIER_SCHEMA });
    items.push({ id: id || newId || undefined, kind: AGREEMENT_KIND, data: result.data, schema: MEDICATION_SCHEMA, detail });
    for (const e of cancel) {
      items.push({ id: e.id, kind: AGREEMENT_KIND, data: Object.assign({}, e.data, { cancelled: true, cancel_type: 'annulled' }), schema: MEDICATION_SCHEMA, detail: 'cancelled' });
    }
    items.push(...later);
    if (!this.chainAfter(result.data.treatment_id, items)) return this.rejectMed({ start_date: MED_ERR.chain });
    // Alleen een nieuwe behandeling telt; in dezelfde transactie, zodat een
    // mislukte opslag ook niet telt.
    const counts = form.mode === 'new' ? withPrescribed(this.state.prescribeCounts, countKeyOf(result.data.product), today) : null;
    if (counts) {
      items.push({ id: this.prescribeCountId || undefined, kind: PRESCRIBE_COUNT_KIND, data: { groups: counts }, schema: PRESCRIBE_COUNT_SCHEMA });
    }
    if (confirm.length && !sameIds(src.confirm_cancel, confirm)) {
      this.set({ medCancel: confirm.map((e) => e.id), medErrors: { confirm_cancel: MED_ERR.confirmCancel } });
      this.say('med.confirmCancel');
      return false;
    }
    const ahead = startAhead(result.data.start_date, today);
    if (ahead && src.confirm_start !== ahead.date) {
      this.set({ medWarning: ahead, medErrors: {} });
      if (form.mode === 'stop') {
        if (ahead.days === 1) this.say('med.confirmStopOne');
        else this.say('med.confirmStop', { days: ahead.days });
      } else if (ahead.days === 1) this.say('med.confirmStartOne');
      else this.say('med.confirmStart', { days: ahead.days });
      return false;
    }
    return this.guard(async (gen) => {
      const tx = await this.queue.run(this.session, (store, s, now) => V.putRecordsTx(store, s, { items, now }));
      this.alive(gen);
      const saved = tx.putRecords.map((r, i) => ({ id: r.id, version: r.version, kind: items[i].kind, data: items[i].data }));
      if (episode) this.storeItems(saved.filter((it) => it.kind === EPISODE_KIND));
      this.storeMedication(saved.filter((it) => it.kind === AGREEMENT_KIND));
      if (counts) {
        this.prescribeCountId = saved[saved.length - 1].id;
        this.set({ prescribeCounts: counts });
      }
      const treatmentId = result.data.treatment_id;
      if (prescription && (form.mode === 'new' || form.mode === 'change')) {
        this.say(form.mode === 'change' ? 'med.changed' : 'med.saved');
        this.openPrescription([saved[episode ? 1 : 0].id], { saved: true });
        return;
      }
      if (form.mode === 'correct') {
        this.showScreen('medication', 'med-treatment', Object.assign(noMedForm(), { medTreatmentId: treatmentId }));
        this.say('med.corrected');
        return;
      }
      const stopped = form.mode === 'stop' ? { treatmentId, reasonCode: result.data.reason_code } : null;
      this.showMedication({ medHighlight: treatmentId, medStopped: stopped });
      if (form.mode === 'stop') this.say('med.stopped');
      else if (form.mode === 'change') this.say('med.changed');
      else this.say('med.saved');
    });
  }

  // De afspraak zoals ze opgeslagen zou worden, nog niet gecontroleerd, met
  // voorganger, geplande afspraken die geannuleerd worden en een nieuwe episode.
  draftAgreement(form, src, patientId, today) {
    const base = { patient_id: patientId, agreement_date: today };
    if (form.mode === 'new') {
      const data = Object.assign(base, pick(src, ['product', 'dose', 'instructions', 'start_date', 'end_date', 'note']), { treatment_id: V.uuid() });
      const episode = this.episodeFor(src, patientId, today);
      if (episode.errors) return episode;
      data.episode_id = episode.id;
      return { data, id: null, previous: null, cancel: [], updates: [], confirm: [], episode: episode.created || null };
    }
    const group = this.treatmentGroup(form.treatmentId);
    if (!group || group.problem) return { errors: { form: 'med.error.previous' } };
    if (form.mode === 'correct') {
      const target = this.agreementById(form.agreementId);
      if (!target || target.data.patient_id !== patientId) return { errors: { form: 'med.error.previous' } };
      if (!this.canCorrect(target.id)) return { errors: { form: MED_ERR.correctBlocked }, message: 'med.correctBlocked' };
      const data = Object.assign({}, target.data, pick(src, CORRECTABLE));
      const previous = data.previous_id ? this.agreementById(data.previous_id) : null;
      return { data, id: target.id, previous, cancel: [], updates: [], confirm: [], episode: null, detail: 'correction' };
    }
    const start = readDate(src.start_date);
    if (start.error || !start.value) return { errors: { start_date: start.error ? 'med.error.date' : 'dossier.error.required' } };
    if (form.mode === 'change') return this.draftChange(form, group, src, start.value, base);
    const stopping = form.mode === 'stop';
    if (stopping && sameStop(plannedStop(group, today), start.value, src)) return { unchanged: true };
    const plan = planSuccessor(group, start.value, today, { stopping });
    if (plan.error) return { errors: { start_date: plan.error } };
    const prev = plan.previous.data;
    const data = Object.assign(base, {
      treatment_id: group.treatmentId, previous_id: plan.previous.id, episode_id: prev.episode_id, product: prev.product,
      start_date: start.value,
    }, pick(src, ['reason_code', 'reason_text', 'note']));
    if (form.mode === 'stop') data.stopped = true;
    else Object.assign(data, pick(src, ['dose', 'instructions', 'end_date']));
    return { data, id: null, previous: plan.previous, cancel: plan.cancel, updates: [], confirm: plan.cancel, episode: null };
  }

  // Wijzigen vanaf de gekozen stap (planShift): een nieuwe afspraak, en wat er
  // met de gekozen stap en de stappen erna gebeurt. Alleen de stappen hierna
  // die geannuleerd worden, vragen een bevestiging; de gekozen stap die
  // vervangen wordt, is de wijziging zelf.
  draftChange(form, group, src, startDate, base) {
    const end = readDate(src.end_date);
    const plan = this.shiftPlan(group, {
      type: 'change', targetId: form.agreementId, startDate, endDate: end.error ? null : end.value, place: src.place || null, later: src.later || null,
    });
    if (plan.error) return { errors: { start_date: plan.error } };
    if (plan.needs === 'place') return { errors: { place: MED_ERR.choosePlace } };
    if (plan.needs === 'later') return { errors: { later: MED_ERR.chooseLater } };
    // Zonder voorganger wordt de nieuwe stap de eerste afspraak: middel en
    // episode van de verplaatste stap, en geen reden van wijzigen.
    const first = !plan.previous;
    const prev = first ? group.chain.find((e) => e.id === form.agreementId).data : plan.previous.data;
    const data = Object.assign(base, {
      treatment_id: group.treatmentId, episode_id: prev.episode_id, product: prev.product, start_date: startDate,
    }, first ? null : { previous_id: plan.previous.id },
    pick(src, (first ? [] : ['reason_code', 'reason_text']).concat(['note', 'dose', 'instructions', 'end_date'])));
    const confirm = plan.cancel.filter((e) => e.id !== form.agreementId || plan.place !== 'replace');
    return { data, id: null, newId: V.uuid(), previous: plan.previous, cancel: plan.cancel, updates: plan.updates, confirm, episode: null };
  }

  // De episode bij een nieuwe afspraak: een open episode van de patiënt, of
  // een nieuwe uit de ICPC-tabel met vandaag als startdatum (een episode kan
  // niet in de toekomst beginnen, de afspraak wel).
  episodeFor(src, patientId, today) {
    const code = String(src.icpc_code || '').trim();
    if (!code) {
      const ep = this.openEpisodes().find((it) => it.id === src.episode_id);
      return ep ? { id: ep.id } : { errors: { episode_id: MED_ERR.episode } };
    }
    const icpc = this.icpcFields(code);
    if (icpc.error) return { errors: { icpc_code: icpc.error } };
    const r = validateItem(EPISODE_KIND, Object.assign({ patient_id: patientId, name: icpc.fields.icpc_title, start_date: today }, icpc.fields), { today });
    if (r.errors) return { errors: { icpc_code: 'dossier.error.icpc' } };
    const id = V.uuid();
    return { id, created: { id, data: r.data } };
  }

  // Blijft de keten van de behandeling te volgen na deze schrijfactie
  // (`items` zoals putRecordsTx ze krijgt; zonder id een nieuwe afspraak)?
  chainAfter(treatmentId, items) {
    const written = new Map(items.filter((it) => it.kind === AGREEMENT_KIND && it.id).map((it) => [it.id, it.data]));
    const list = this.patientAgreements()
      .filter((a) => a.data.treatment_id === treatmentId)
      .map((a) => (written.has(a.id) ? { id: a.id, valid: true, data: written.get(a.id) } : a));
    items.forEach((it, i) => {
      if (it.kind === AGREEMENT_KIND && (!it.id || !list.some((a) => a.id === it.id))) list.push({ id: it.id || 'nieuw-' + i, valid: true, data: it.data });
    });
    const [group] = effectivePeriods(list);
    return Boolean(group) && group.problem === null;
  }

  // --- Recept ---------------------------------------------------------------

  // De verplichte gegevens voor een recept die nog ontbreken (zie
  // prescriptionBlockers), voor de geopende patiënt.
  prescriptionBlockers() {
    const patient = this.patientById(this.state.openPatientId);
    return prescriptionBlockers(patient ? patient.data : null, this.state.prescriber);
  }

  // De laatste gebruiksdag van een afspraak in haar keten (zie lastUseDay).
  lastUseDayOf(agreement) {
    return lastUseDay(this.treatmentGroup(agreement.data.treatment_id), agreement);
  }

  // De verstrekkingsduur van een regel op het receptscherm ligt voorbij de
  // laatste gebruiksdag: de fout meteen tonen, niet pas bij opslaan.
  markDurationPastEnd(index, over) {
    const key = index + '.duration_days';
    const has = this.state.medErrors[key] === MED_ERR.durationPastEnd;
    if (over === has) return;
    const errors = Object.assign({}, this.state.medErrors);
    if (over) errors[key] = MED_ERR.durationPastEnd; else delete errors[key];
    this.set({ medErrors: errors });
  }

  // Afspraken waar een recept bij kan: geldig, van de geopende patiënt, met
  // een dosering (niet gestopt of geannuleerd).
  prescribable(agreementIds) {
    const patientId = this.state.openPatientId;
    const list = (Array.isArray(agreementIds) ? agreementIds : []).map((id) => this.agreementById(id));
    const ok = list.length > 0 && new Set(agreementIds).size === list.length && list.every((a) => a && a.valid !== false
      && a.data.patient_id === patientId && a.data.dose && a.data.stopped !== true && a.data.cancelled !== true);
    return ok ? list : null;
  }

  // Het receptscherm, of de blokkade: ontbreekt een verplicht gegeven, dan
  // gaat het scherm niet open en toont het medicatieoverzicht wat er
  // ontbreekt (`saved`: de afspraak is net opgeslagen).
  // `previous`: bij herhalen per afspraak-id het id van het vorige verzoek,
  // waarvan het scherm de waarden overneemt.
  openPrescription(agreementIds, { saved = false, repeat = false, previous = {} } = {}) {
    if (!this.state.openPatientId || !this.prescribable(agreementIds)) return false;
    if (!this.prescriptionAllowed(saved)) return false;
    this.showScreen('medication', 'med-prescription', Object.assign(noMedForm(), {
      medRx: { agreementIds: agreementIds.slice(), printed: null, repeat, previous: Object.assign({}, previous) },
    }));
    return true;
  }

  // Ontbreekt een verplicht gegeven, dan de blokkade op het
  // medicatieoverzicht in plaats van een receptscherm.
  prescriptionAllowed(saved = false) {
    const blockers = this.prescriptionBlockers();
    if (!blockers.patient.length && !blockers.prescriber.length) return true;
    this.showMedication({ medBlocked: Object.assign({ saved }, blockers) });
    return false;
  }

  // De afspraken die je kunt herhalen: per actuele of geplande behandeling
  // één, met het vorige verzoek (of null).
  repeatChoices() {
    const today = this.today();
    const out = [];
    for (const group of this.medicationGroups()) {
      const entry = repeatAgreement(group, today);
      if (entry) out.push({ group, entry, previous: lastRequestFor(group.treatmentId, this.state.medication) });
    }
    return out;
  }

  // De lijst Herhaalrecept (eerst de blokkade als er iets ontbreekt).
  showRepeat() {
    if (this.state.view !== 'ready' || !this.state.openPatientId) return false;
    if (!this.prescriptionAllowed()) return false;
    this.showScreen('medication', 'med-repeat', noMedForm());
    return true;
  }

  // Herhalen van de gekozen afspraken, met de waarden van het laatste recept
  // van elke behandeling.
  repeatPrescription(agreementIds) {
    const ids = Array.isArray(agreementIds) ? agreementIds : [];
    const choices = new Map(this.repeatChoices().map((c) => [c.entry.id, c]));
    if (!ids.length || !ids.every((id) => choices.has(id))) return false;
    const previous = {};
    for (const id of ids) if (choices.get(id).previous) previous[id] = choices.get(id).previous.id;
    return this.openPrescription(ids, { repeat: true, previous });
  }

  // Herhalen vanuit de lijst met recepten: per gekozen verzoek de afspraak
  // die nu bij die behandeling geldt (of gepland is), met de waarden van dat
  // verzoek. Een gestopt middel is niet te herhalen; twee verzoeken van
  // dezelfde behandeling ook niet.
  repeatRequests(requestIds) {
    const ids = Array.isArray(requestIds) ? requestIds : [];
    const choices = new Map(this.repeatChoices().map((c) => [c.group.treatmentId, c]));
    const agreementIds = [];
    const previous = {};
    for (const id of ids) {
      const request = this.state.medication.find((it) => it.id === id && it.kind === REQUEST_KIND && it.valid !== false);
      const choice = request ? choices.get(request.data.treatment_id) : null;
      if (!choice || previous[choice.entry.id]) return false;
      agreementIds.push(choice.entry.id);
      previous[choice.entry.id] = request.id;
    }
    if (!agreementIds.length) return false;
    return this.openPrescription(agreementIds, { repeat: true, previous });
  }

  // Afdrukken op het receptscherm: per afspraak een verstrekkingsverzoek van
  // vandaag, met in dezelfde transactie een regel `print` per verzoek (geen
  // inhoud). `inputs`: lines (per afspraak quantity, duration_days en
  // reason_on_prescription, in de volgorde van het scherm) en pharmacy.
  // Fouten staan onder ‹volgnummer›.‹veld›. Daarna drukt het scherm af.
  async savePrescription(inputs) {
    if (this.state.view !== 'ready') return false;
    const rx = this.state.medRx;
    const patientId = this.state.openPatientId;
    if (!rx || rx.printed || !patientId) return false;
    const agreements = this.prescribable(rx.agreementIds);
    if (!agreements) return this.rejectMed({ form: 'med.error.previous' });
    const blockers = this.prescriptionBlockers();
    if (blockers.patient.length || blockers.prescriber.length) {
      this.showMedication({ medBlocked: Object.assign({ saved: false }, blockers) });
      return false;
    }
    const src = inputs && typeof inputs === 'object' ? inputs : {};
    const lines = Array.isArray(src.lines) ? src.lines : [];
    const today = this.today();
    const errors = {};
    const items = [];
    const seq = nextRequestSeq(patientId, this.state.medication);
    agreements.forEach((a, i) => {
      const line = lines[i] && typeof lines[i] === 'object' ? lines[i] : {};
      const data = {
        patient_id: patientId, treatment_id: a.data.treatment_id, agreement_id: a.id, request_date: today, request_seq: seq + i,
        quantity: line.quantity, unit: a.data.dose.unit, unit_version: a.data.dose.unit_version, duration_days: line.duration_days,
        pharmacy: src.pharmacy, reason_on_prescription: line.reason_on_prescription === true,
      };
      const maxDays = durationLimit(a.data, today, this.lastUseDayOf(a));
      const r = validateRequest(data, { today, maxDays, agreement: { id: a.id, data: a.data, valid: a.valid } });
      if (r.errors) for (const [key, error] of Object.entries(r.errors)) errors[i + '.' + key] = error;
      else items.push({ id: V.uuid(), kind: REQUEST_KIND, data: r.data, schema: MEDICATION_SCHEMA });
    });
    if (Object.keys(errors).length) return this.rejectMed(errors);
    const audit = items.map((it) => ({ action: 'print', kind: REQUEST_KIND, record_id: it.id, version: 1, patient_id: patientId }));
    let ok = false;
    const done = await this.guard(async (gen) => {
      const tx = await this.queue.run(this.session, (store, s, now) => V.putRecordsTx(store, s, { items, now, audit }));
      this.alive(gen);
      const saved = tx.putRecords.map((r, i) => ({ id: r.id, version: r.version, kind: REQUEST_KIND, data: items[i].data }));
      this.storeMedication(saved);
      if (this.state.medRx !== rx) return;
      this.set({ medRx: Object.assign({}, rx, { printed: saved.map((r) => r.id) }) });
      ok = true;
    });
    return done && ok;
  }

  // Verstrekkingsverzoeken van de geopende patiënt (van één behandeling als
  // `treatmentId` gegeven is), nieuwste eerst (compareRequests).
  patientRequests(treatmentId = null) {
    const patientId = this.state.openPatientId;
    const list = this.state.medication.filter((it) => it.kind === REQUEST_KIND && it.valid !== false
      && it.data.patient_id === patientId && (treatmentId === null || it.data.treatment_id === treatmentId));
    return list.slice().sort((a, b) => compareRequests(b, a));
  }

  // Opnieuw afdrukken: geen nieuw verzoek, alleen de regel `print` bij elk
  // verzoek met de versie die herdrukt wordt. Daarna staat het blad klaar
  // (medReprint) met vandaag als herdrukdatum.
  async reprintPrescription(requestIds) {
    if (this.state.view !== 'ready') return false;
    const patientId = this.state.openPatientId;
    const ids = Array.isArray(requestIds) ? requestIds : [];
    const requests = ids.map((id) => this.state.medication.find((it) => it.id === id && it.kind === REQUEST_KIND));
    if (!patientId || !requests.length || requests.some((r) => !r || r.valid === false || r.data.patient_id !== patientId)) return false;
    if (!this.prescriptionAllowed()) return false;
    const audit = requests.map((r) => ({ action: 'print', kind: REQUEST_KIND, record_id: r.id, version: r.version, patient_id: patientId }));
    const sub = this.state.work.sub;
    let ok = false;
    const done = await this.guard(async (gen) => {
      await this.queue.run(this.session, (store, s, now) => V.auditTx(store, s, audit, { now }));
      this.alive(gen);
      if (this.state.openPatientId !== patientId || this.state.work.sub !== sub) return;
      this.set({ lastFullCheckAt: this.session.lastFullCheckAt, medReprint: { requestIds: ids.slice(), date: this.today() } });
      ok = true;
    });
    return done && ok;
  }

  // Na het opnieuw afdrukken: het blad weg, een melding.
  // Het blad van een herdruk weghalen zonder af te drukken (de logregel
  // `print` staat er al).
  cancelReprint() {
    if (this.state.medReprint) this.set({ medReprint: null });
  }

  finishReprint() {
    if (!this.state.medReprint) return;
    this.set({ medReprint: null });
    this.say('rx.reprinted');
  }

  // Na het afdrukken: terug naar het medicatieoverzicht.
  finishPrescription() {
    const rx = this.state.medRx;
    if (!rx || !rx.printed) return;
    this.showMedication();
    this.say('rx.printed');
  }

  // Na opslaan: de lijst bijwerken met de opgeslagen afspraken.
  storeMedication(saved) {
    const byId = new Map(this.state.medication.map((it) => [it.id, it]));
    for (const it of saved) byId.set(it.id, Object.assign({}, it, { valid: true }));
    this.set({ medication: Array.from(byId.values()), medErrors: {}, lastFullCheckAt: this.session.lastFullCheckAt });
  }
}
