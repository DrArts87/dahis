// Methoden van AppController voor de voorschrijver en de handtekening;
// controller.js voegt ze toe aan de klasse.
import * as V from '../vault.js';
import { PRESCRIBER_KIND, PRESCRIBER_SCHEMA, readPrescriber, validatePrescriber, isComplete } from '../prescriber.js';
import { SIGNATURE_KIND, SIGNATURE_SCHEMA, readSignature, isValidSignature } from '../signature.js';
import { readSingle } from './shared.js';

export class PrescriberPart {
  // --- Voorschrijver (stap D2) ----------------------------------------------------------

  // Na ontgrendelen: eerst de gegevens van de voorschrijver als die nog niet
  // compleet zijn (vaste stap, besluit gebruiker 2026-11-26).
  // Compleet = alle velden én een geldige handtekening (0.5.2, verplicht).
  readyView() {
    return isComplete(this.state.prescriber) && isValidSignature(this.state.signature) ? 'ready' : 'prescriber';
  }

  // Leest en ontsleutelt; verandert niets aan de toestand.
  async readPrescriber(session) {
    const { id, data } = await readSingle(this.backend.store, session, PRESCRIBER_KIND);
    return { id, prescriber: readPrescriber(data) };
  }

  applyPrescriber({ id, prescriber }) {
    this.prescriberId = id;
    this.set({ prescriber, prescriberErrors: {} });
  }

  // Leest en ontsleutelt de handtekening; een ongeldige geldt als ontbrekend.
  async readSignature(session) {
    const { id, data } = await readSingle(this.backend.store, session, SIGNATURE_KIND);
    return { id, signature: readSignature(data) };
  }

  applySignature({ id, signature }) {
    this.signatureId = id;
    this.set({ signature });
  }

  // Opslaan vanuit de vaste stap of vanuit Instellingen. Een ongeldig veld:
  // een melding per veld en niets geschreven.
  // `signature`: een nieuwe handtekening ({type, width, height, png}), of
  // null/undefined om de opgeslagen te houden. Velden en handtekening gaan in
  // één transactie (alles of niets); de handtekening is verplicht (0.5.2).
  async savePrescriber(input, signature) {
    const view = this.state.view;
    if (view !== 'ready' && view !== 'prescriber') return false;
    const result = validatePrescriber(input);
    const errors = result.errors ? Object.assign({}, result.errors) : {};
    const newSignature = signature === null || signature === undefined ? null : signature;
    if (newSignature && !isValidSignature(newSignature)) errors.signature = 'signature.error.invalid';
    else if (!newSignature && !isValidSignature(this.state.signature)) errors.signature = 'signature.error.required';
    if (Object.keys(errors).length) {
      this.set({ prescriberErrors: errors });
      this.say('prescriber.invalid');
      return false;
    }
    return this.guard(async (gen) => {
      const items = [{ id: this.prescriberId || undefined, kind: PRESCRIBER_KIND, data: result.data, schema: PRESCRIBER_SCHEMA }];
      if (newSignature) {
        items.push({ id: this.signatureId || undefined, kind: SIGNATURE_KIND, data: newSignature, schema: SIGNATURE_SCHEMA });
      }
      const tx = await this.queue.run(this.session, (store, s, now) => V.putRecordsTx(store, s, { items, now }));
      this.alive(gen);
      this.prescriberId = tx.putRecords[0].id;
      if (newSignature) this.signatureId = tx.putRecords[1].id;
      this.set({
        prescriber: result.data, prescriberErrors: {}, lastFullCheckAt: this.session.lastFullCheckAt,
        signature: newSignature ? readSignature(newSignature) : this.state.signature,
        view: this.state.view === 'prescriber' ? 'ready' : this.state.view,
      });
      this.say('prescriber.saved');
    });
  }

  clearSignatureError() {
    const e = this.state.prescriberErrors;
    if (e.signature) {
      const rest = Object.assign({}, e);
      delete rest.signature;
      this.set({ prescriberErrors: rest });
    }
  }

  clearPrescriberErrors() {
    if (Object.keys(this.state.prescriberErrors).length) this.set({ prescriberErrors: {} });
  }
}
