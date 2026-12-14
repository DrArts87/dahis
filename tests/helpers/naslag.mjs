// De opslag 'dahis-naslag' in het geheugen: een document per soort, met
// schakelaars om fouten na te bootsen. Dezelfde vorm als NaslagStore.
import { NaslagStoreError } from '../../app/js/naslag.js';
import { MEDICATION_KEY } from '../../app/js/medicines.js';

export class MemoryNaslagStore {
  constructor() {
    this.docs = new Map();
    this.failSave = false; this.failLoad = false; this.failClear = false; this.blockClear = false;
  }

  // Het document van de geneesmiddelen, voor de tests van de CBG-naslag.
  get doc() { return this.docs.has(MEDICATION_KEY) ? this.docs.get(MEDICATION_KEY) : null; }
  set doc(value) { if (value === null) this.docs.delete(MEDICATION_KEY); else this.docs.set(MEDICATION_KEY, value); }

  async load(kind) {
    if (this.failLoad) throw new NaslagStoreError('kapot');
    return this.docs.has(kind) ? structuredClone(this.docs.get(kind)) : null;
  }

  async save(kind, doc) {
    if (this.failSave) throw new NaslagStoreError('vol');
    this.docs.set(kind, structuredClone(doc));
  }

  async clear({ onBlocked = null } = {}) {
    if (this.blockClear && onBlocked) onBlocked();
    if (this.failClear) throw new NaslagStoreError('geblokkeerd');
    this.docs.clear();
  }
}
