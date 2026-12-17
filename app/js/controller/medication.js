// Methoden van AppController voor medicatie: het overzicht per behandeling,
// starten, wijzigen, stoppen en corrigeren van een afspraak; controller.js
// voegt ze toe aan de klasse.
//
// Wat bij één handeling hoort (een nieuwe episode, de afspraak en geplande
// afspraken die vervallen), gaat in één transactie: mislukt het schrijven,
// dan blijft er niets half achter.
import * as V from '../vault.js';
import { EPISODE_KIND, DOSSIER_SCHEMA, validateItem, isOpen } from '../dossier.js';
import {
  AGREEMENT_KIND, MEDICATION_SCHEMA, validateAgreement, effectivePeriods, focusAgreement, hasSuccessor,
  sameProduct, planSuccessor, plannedStop, startAhead, firstRequestFor, MED_ERR,
} from '../medication.js';
import { readDate } from '../fields.js';
import { noMedForm } from './shared.js';

// Starten, wijzigen (nieuwe afspraak met reden), stoppen, of corrigeren (een
// fout herstellen in dezelfde afspraak; logboek detail `correction`).
export const MED_FORM_MODES = Object.freeze(['new', 'change', 'stop', 'correct']);

// Reden van stoppen die een overgevoeligheid kan zijn (NHG-Tabel 54 code 1):
// de app biedt dan het formulier aan, maar legt zelf niets vast.
export const HYPERSENSITIVITY_REASON = '1';

// Velden die corrigeren mag aanpassen; id's, keten en datum van de afspraak
// blijven.
const CORRECTABLE = Object.freeze(['product', 'dose', 'instructions', 'start_date', 'end_date', 'episode_id', 'reason_code', 'reason_text', 'note']);

// De bevestigde id's zijn precies de afspraken die nu vervallen.
function sameIds(confirmed, entries) {
  if (!Array.isArray(confirmed) || confirmed.length !== entries.length) return false;
  const ids = new Set(confirmed);
  return entries.every((e) => ids.has(e.id));
}

// Dezelfde stopdatum en reden als de geplande staking: opslaan verandert niets.
function sameStop(stop, startDate, src) {
  if (!stop || stop.from !== startDate) return false;
  const text = (v) => (typeof v === 'string' ? v.trim() : '');
  return text(src.reason_code) === text(stop.data.reason_code) && text(src.reason_text) === text(stop.data.reason_text);
}

function pick(src, fields) {
  const out = {};
  for (const f of fields) if (Object.prototype.hasOwnProperty.call(src, f)) out[f] = src[f];
  return out;
}

export class MedicationPart {
  // --- Lezen ----------------------------------------------------------------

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

  // De afspraak op het scherm Med. afspraak: waar de knoppen over gaan, en
  // anders de laatste afspraak van de behandeling.
  shownAgreement() {
    const group = this.openTreatment();
    if (!group || group.problem) return null;
    return focusAgreement(group, this.today()) || group.chain[group.chain.length - 1] || null;
  }

  // Kan corrigeren het middel van deze afspraak nog aanpassen? Niet als er
  // al een opvolger is: die nam het middel over, en een mengsel van middelen
  // in één behandeling klopt nooit. Dan stoppen en opnieuw voorschrijven.
  canCorrectProduct(agreementId) {
    const agreement = this.agreementById(agreementId);
    return Boolean(agreement) && !hasSuccessor(this.treatmentGroup(agreement.data.treatment_id), agreementId);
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
    const target = focusAgreement(group, this.today());
    if (!target) return false;
    if (mode === 'correct' && !this.canCorrect(target.id)) {
      this.say('med.correctBlocked');
      return false;
    }
    this.showScreen('medication', 'med-form', Object.assign(noMedForm(), {
      medTreatmentId: group.treatmentId, medForm: { mode, treatmentId: group.treatmentId, agreementId: target.id },
    }));
    return true;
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
  // vervallen: de id's die het formulier toonde). Een bevestiging geldt alleen
  // voor wat de arts zag; na een andere datum moet ze opnieuw.
  async saveAgreement(inputs) {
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
    const { data, id, previous, cancel, episode, detail } = draft;
    const cancelIds = new Set(cancel.map((e) => e.id));
    const group = form.treatmentId ? this.treatmentGroup(form.treatmentId) : null;
    const successorOf = (prevId) => Boolean(group) && group.chain.some((e) => e.data.previous_id === prevId && e.id !== id && !cancelIds.has(e.id));
    const result = validateAgreement(data, {
      today, previous: previous ? { id: previous.id, data: previous.data } : undefined, successorOf,
    });
    if (result.errors) return this.rejectMed(result.errors);
    if (form.mode === 'correct' && !sameProduct(result.data.product, this.agreementById(id).data.product) && !this.canCorrectProduct(id)) {
      return this.rejectMed({ product: MED_ERR.productSuccessor });
    }
    if (!this.chainHolds(id, result.data, cancel)) return this.rejectMed({ start_date: MED_ERR.chain });
    if (cancel.length && !sameIds(src.confirm_cancel, cancel)) {
      this.set({ medCancel: cancel.map((e) => e.id), medErrors: { confirm_cancel: MED_ERR.confirmCancel } });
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
    const items = [];
    if (episode) items.push({ id: episode.id, kind: EPISODE_KIND, data: episode.data, schema: DOSSIER_SCHEMA });
    items.push({ id: id || undefined, kind: AGREEMENT_KIND, data: result.data, schema: MEDICATION_SCHEMA, detail });
    for (const e of cancel) {
      items.push({ id: e.id, kind: AGREEMENT_KIND, data: Object.assign({}, e.data, { cancelled: true }), schema: MEDICATION_SCHEMA, detail: 'cancelled' });
    }
    return this.guard(async (gen) => {
      const tx = await this.queue.run(this.session, (store, s, now) => V.putRecordsTx(store, s, { items, now }));
      this.alive(gen);
      const saved = tx.putRecords.map((r, i) => ({ id: r.id, version: r.version, kind: items[i].kind, data: items[i].data }));
      if (episode) this.storeItems(saved.filter((it) => it.kind === EPISODE_KIND));
      this.storeMedication(saved.filter((it) => it.kind === AGREEMENT_KIND));
      const treatmentId = result.data.treatment_id;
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
  // voorganger, geplande afspraken die vervallen en een nieuwe episode.
  draftAgreement(form, src, patientId, today) {
    const base = { patient_id: patientId, agreement_date: today };
    if (form.mode === 'new') {
      const data = Object.assign(base, pick(src, ['product', 'dose', 'instructions', 'start_date', 'end_date', 'note']), { treatment_id: V.uuid() });
      const episode = this.episodeFor(src, patientId, today);
      if (episode.errors) return episode;
      data.episode_id = episode.id;
      return { data, id: null, previous: null, cancel: [], episode: episode.created || null };
    }
    const group = this.treatmentGroup(form.treatmentId);
    if (!group || group.problem) return { errors: { form: 'med.error.previous' } };
    if (form.mode === 'correct') {
      const target = this.agreementById(form.agreementId);
      if (!target || target.data.patient_id !== patientId) return { errors: { form: 'med.error.previous' } };
      if (!this.canCorrect(target.id)) return { errors: { form: MED_ERR.correctBlocked }, message: 'med.correctBlocked' };
      const data = Object.assign({}, target.data, pick(src, CORRECTABLE));
      const previous = data.previous_id ? this.agreementById(data.previous_id) : null;
      return { data, id: target.id, previous, cancel: [], episode: null, detail: 'correction' };
    }
    const start = readDate(src.start_date);
    if (start.error || !start.value) return { errors: { start_date: start.error ? 'med.error.date' : 'dossier.error.required' } };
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
    return { data, id: null, previous: plan.previous, cancel: plan.cancel, episode: null };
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

  // Blijft de keten van de behandeling te volgen met deze afspraak en de
  // afspraken die vervallen?
  chainHolds(id, data, cancel) {
    const cancelIds = new Set(cancel.map((e) => e.id));
    const list = this.patientAgreements()
      .filter((a) => a.data.treatment_id === data.treatment_id && a.id !== id)
      .map((a) => (cancelIds.has(a.id) ? { id: a.id, valid: a.valid, data: Object.assign({}, a.data, { cancelled: true }) } : a));
    list.push({ id: id || 'nieuw', valid: true, data });
    const [group] = effectivePeriods(list);
    return Boolean(group) && group.problem === null;
  }

  // Na opslaan: de lijst bijwerken met de opgeslagen afspraken.
  storeMedication(saved) {
    const byId = new Map(this.state.medication.map((it) => [it.id, it]));
    for (const it of saved) byId.set(it.id, Object.assign({}, it, { valid: true }));
    this.set({ medication: Array.from(byId.values()), medErrors: {}, lastFullCheckAt: this.session.lastFullCheckAt });
  }
}
