// Methoden van AppController voor de naslag op het toestel (ICPC en
// geneesmiddelen); controller.js voegt ze toe aan de klasse.
import { NaslagStoreError } from '../naslag.js';
import {
  NaslagError, IcpcTable, parseNaslag, ICPC_KEY, icpcDocument, icpcFromDocument, readLegacyIcpc, hasLegacyIcpc,
  removeLegacyIcpc,
} from '../icpc.js';
import {
  MedicineError, MedicineTable, MEDICATION_KEY, buildDocument, refreshDocument, validDocument,
} from '../medicines.js';

// Melding per soort fout bij het inladen van het CBG-bestand (F1), op
// MedicineError.code + 'Error'.
const MEDICINE_ERROR_TEXT = Object.freeze({
  headerError: 'medicines.invalidHeader', rowError: 'medicines.invalidRow', storageError: 'medicines.storageFailed',
});

// Zoektermen voor de meting van de naslag geneesmiddelen (F1): korte en
// lange woorden, ook een woord dat bijna overal in staat.
export const MEASURE_MEDICINE_QUERIES = Object.freeze([
  'a', 'pa', 'para', 'paracetamol', 'oxy', 'metf', 'omepra', 'amox', 'co', 'salbutamol',
  'ibu', 'diclo', 'simva', 'tablet', 'mg', 'lev', 'pred', 'dex', 'mor', 'xyz',
]);

export class NaslagPart {
  // --- Naslag (ICPC, buiten de kluis) -----------------------------------------------

  // Leest de ICPC uit 'dahis-naslag'. Staat hij daar nog niet, maar wel op
  // de oude plek (localStorage), dan eerst overzetten: controleren,
  // wegschrijven en pas daarna de oude plek wissen. Lukt het wegschrijven
  // niet, dan blijft de oude plek in gebruik en volgt bij het volgende
  // opstarten een nieuwe poging.
  async loadIcpc() {
    const store = this.deps.naslagStore;
    const legacy = this.deps.legacyStorage;
    let loaded = null;
    try {
      loaded = icpcFromDocument(await store.load(ICPC_KEY));
    } catch (err) {
      loaded = readLegacyIcpc(legacy);
      this.applyIcpc(loaded, loaded ? 'ready' : 'error');
      return;
    }
    if (loaded) {
      removeLegacyIcpc(legacy);
    } else if (hasLegacyIcpc(legacy)) {
      const old = readLegacyIcpc(legacy);
      if (old) {
        try {
          await store.save(ICPC_KEY, icpcDocument(old.text, old.loadedAt));
          removeLegacyIcpc(legacy);
        } catch (err) {
          // de oude plek blijft werken
        }
        loaded = old;
      }
    }
    this.applyIcpc(loaded, loaded ? 'ready' : 'none');
  }

  applyIcpc(loaded, status) {
    this.icpc = loaded ? loaded.table : null;
    this.set({
      icpcStatus: status,
      naslag: loaded ? {
        version: loaded.table.version, published: loaded.table.published, count: loaded.table.count,
        additions: loaded.table.additionCount, loadedAt: loaded.loadedAt,
      } : null,
    });
  }

  // Een gekozen ICPC-bestand inladen (Meer → Algemeen → Naslag). Een
  // ongeldig bestand of een mislukte opslag verandert niets.
  async importNaslag(textValue) {
    if (this.state.view !== 'ready' || this.state.busy) return false;
    let table;
    try {
      table = new IcpcTable(parseNaslag(textValue));
    } catch (err) {
      this.say(err instanceof NaslagError ? 'naslag.invalid' : 'error.unexpected', { name: err.name || 'Error' });
      return false;
    }
    const loadedAt = this.now();
    this.set({ busy: true, message: null });
    try {
      await this.deps.naslagStore.save(ICPC_KEY, icpcDocument(textValue, loadedAt));
    } catch (err) {
      this.set({ busy: false });
      if (err instanceof NaslagStoreError) this.say('naslag.storage');
      else this.say('error.unexpected', { name: err.name || 'Error' });
      return false;
    }
    removeLegacyIcpc(this.deps.legacyStorage);
    this.set({ busy: false });
    this.applyIcpc({ table, loadedAt }, 'ready');
    this.say('naslag.loaded');
    return true;
  }

  // --- Naslag geneesmiddelen (F1, buiten de kluis) --------------------------------------

  async loadMedicines() {
    let doc = null;
    try {
      doc = await this.deps.naslagStore.load(MEDICATION_KEY);
      if (!validDocument(doc)) doc = null;
      if (doc) {
        const fresh = refreshDocument(doc);
        if (fresh !== doc) {
          // Nieuwere wetlijsten: kenmerken opnieuw afgeleid en bewaard.
          try { await this.deps.naslagStore.save(MEDICATION_KEY, fresh); } catch (err) { /* volgende keer opnieuw */ }
        }
        doc = fresh;
      }
    } catch (err) {
      this.applyMedicines(null, 'error');
      return;
    }
    this.applyMedicines(doc, doc ? 'ready' : 'none');
  }

  applyMedicines(doc, status) {
    this.medicineTable = doc ? new MedicineTable(doc) : null;
    this.set({
      medicinesStatus: status,
      medicines: doc ? {
        stand: doc.stand, count: doc.products.length, skipped: doc.skipped, loadedAt: doc.loaded_at, sha256: doc.sha256,
      } : null,
    });
  }

  // Het gekozen CBG-bestand (metadata.csv) inladen (Meer → Algemeen →
  // Naslag). Een ongeldig bestand of een mislukte opslag verandert niets.
  async importMedicines(textValue) {
    if (this.state.view !== 'ready' || this.state.busy) return false;
    this.set({ busy: true, message: null });
    let doc;
    try {
      const sha256 = await this.deps.sha256(textValue);
      doc = buildDocument(textValue, { loadedAt: this.now(), sha256 });
      await this.deps.naslagStore.save(MEDICATION_KEY, doc);
    } catch (err) {
      this.set({ busy: false });
      if (err instanceof MedicineError || err instanceof NaslagStoreError) {
        this.say(MEDICINE_ERROR_TEXT[err.code + 'Error'] || 'medicines.invalid', { detail: err.detail });
      } else {
        this.say('error.unexpected', { name: err.name || 'Error' });
      }
      return false;
    }
    this.set({ busy: false });
    this.applyMedicines(doc, 'ready');
    this.say('medicines.loaded', { count: doc.products.length });
    return true;
  }

  searchMedicines(query, limit) {
    return this.medicineTable ? this.medicineTable.search(query, limit) : { total: 0, items: [] };
  }

  // Meting op de ingeladen naslag: openen (lezen en opbouwen) en zoeken.
  async measureMedicines() {
    if (this.state.view !== 'ready' || this.state.busy || !this.medicineTable) return false;
    this.set({ busy: true });
    try {
      const timer = this.deps.timer;
      const t0 = timer();
      const doc = refreshDocument(await this.deps.naslagStore.load(MEDICATION_KEY));
      const table = new MedicineTable(doc);
      const t1 = timer();
      for (const q of MEASURE_MEDICINE_QUERIES) table.search(q);
      const t2 = timer();
      this.set({
        busy: false,
        medicineMeasurement: {
          count: table.count, openMs: Math.round(t1 - t0), searchMs: (t2 - t1) / MEASURE_MEDICINE_QUERIES.length,
        },
      });
      return true;
    } catch (err) {
      this.set({ busy: false });
      this.say('error.unexpected', { name: err.name || 'Error' });
      return false;
    }
  }

  searchIcpc(query) {
    return this.icpc ? this.icpc.search(query) : [];
  }

  lookupIcpc(code) {
    return this.icpc ? this.icpc.lookup(code) : null;
  }
}
