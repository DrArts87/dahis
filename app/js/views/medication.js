// Het lintblad Medicatie: zoeken in de naslag geneesmiddelen.
import { el, symbol } from '../dom.js';
import { t } from '../i18n.js';
import { app, k, render, ui } from './context.js';
import { count, kv, openPatient, page, rowButton } from './common.js';
import { closePatientBack, patientHeader } from './dossier.js';
import { standText } from './naslag.js';
import { searchScreen } from './patients.js';

// Kenmerken van een product uit de naslag (afgeleid; de arts controleert).
function medicineFlags(p) {
  return [
    p.opium ? el('span', { class: 'pill warn' }, t('medicines.flag.opium')) : null,
    p.reason ? el('span', { class: 'pill warn' }, t('medicines.flag.reason')) : null,
    p.opiumExempt ? el('span', { class: 'pill' }, t('medicines.flag.exempt')) : null,
    p.monitoring ? el('span', { class: 'pill' }, t('medicines.flag.monitoring')) : null,
    p.statusCodes && p.statusCodes.length ? el('span', { class: 'pill muted-pill' }, p.statusCodes.join(' / ')) : null,
  ];
}

function medicineRow(p) {
  const open = ui.medicineOpen === p.key;
  return el('li', { class: open ? 'open' : null },
    rowButton(() => { ui.medicineOpen = open ? null : p.key; render(); },
      el('span', { class: 'label stack' },
        el('span', { class: 'name' }, p.name),
        el('span', { class: 'value' }, p.substances.join(' + ').toLowerCase()),
        el('span', { class: 'value' }, [p.form, p.strength ? t('medicines.strength', { strength: p.strength }) : null].filter(Boolean).join(' · ')),
        el('span', { class: 'flags' }, medicineFlags(p))), open),
    open ? el('dl', { class: 'kv-list medicine-detail' },
      kv(t('medicines.field.reg'), p.reg + (p.kind ? ' (' + p.kind + ')' : '')),
      kv(t('medicines.field.route'), p.route || '–'),
      kv(t('medicines.field.atc'), p.atc ? p.atc + (p.atcName ? ' – ' + p.atcName : '') : '–'),
      kv(t('medicines.field.status'), p.status || '–'),
      kv(t('medicines.field.holder'), p.holder || '–'),
      kv(t('medicines.field.excipients'), p.excipients.length ? p.excipients.join(', ').toLowerCase() : '–')) : null);
}

function medicineResults() {
  const q = ui.medicineQuery;
  if (!q.trim()) return el('p', { class: 'muted' }, t('medicines.searchHint'));
  const r = app.searchMedicines(q, MEDICINE_LIMIT);
  return [
    el('p', { class: 'muted count', role: 'status' }, r.total > r.items.length
      ? t('medicines.foundMore', { n: count(r.total), shown: r.items.length })
      : t(r.total === 1 ? k('medicines.foundOne') : k('medicines.found'), { n: count(r.total) })),
    r.items.length ? el('section', { class: 'card' }, el('ul', { class: 'list medicines', 'aria-label': t('medicines.results') }, r.items.map(medicineRow))) : null,
  ];
}

const MEDICINE_LIMIT = 30;

// Tabblad Medicatie (F1): voorlopig alleen zoeken in de naslag; het
// medicatieoverzicht komt in F3.
export function medicationScreen() {
  const p = openPatient();
  if (!p) return searchScreen();
  const status = app.state.medicinesStatus;
  let search;
  if (app.state.medicines) {
    search = [
      el('div', { class: 'search' }, symbol('i-search'),
        el('input', {
          id: 'medicine-search', type: 'search', value: ui.medicineQuery, placeholder: t('medicines.search'),
          'aria-label': t('medicines.searchLabel'), autocomplete: 'off', spellcheck: 'false',
          oninput: (event) => { ui.medicineQuery = event.target.value; ui.medicineOpen = null; render(); },
        })),
      medicineResults(),
      el('p', { class: 'hint' }, t('medicines.derived', { stand: standText(app.state.medicines.stand) })),
    ];
  } else if (status === 'loading') {
    search = el('p', { role: 'status' }, t('common.busy'));
  } else {
    search = el('p', { class: 'note' }, t('medicines.noneHere'));
  }
  return page({
    head: patientHeader(t('nav.medication'), closePatientBack()),
    body: [
      el('h3', {}, t('medicines.searchTitle')),
      search,
      el('h3', {}, t('medication.overviewTitle')),
      el('p', { class: 'muted' }, t('medication.overviewLater')),
    ],
    navbar: true,
  });
}

// --- Instellingen: naslag (ICPC) -----------------------------------------------------------
