// Tests van de invoerhulpen in app/js/dom.js: geheime
// velden wissen bij verbergen, en waarden alleen terugzetten in een veld van
// hetzelfde type en dezelfde geheimmarkering. Nagebootste invoervelden met
// {id, type, value, dataset}, zoals in de browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  isSecretInput, collectInputs, restoreInputs, clearSecretInputs, collectScroll, restoreScroll,
  collectCaret, restoreCaret, replace,
} from '../app/js/dom.js';

function input(id, type, value = '', secret = false) {
  return { id, type, value, dataset: secret ? { secret: '' } : {} };
}

test('geheim: wachtwoordveld of data-secret', () => {
  assert.equal(isSecretInput(input('a', 'password')), true);
  assert.equal(isSecretInput(input('b', 'text', '', true)), true);
  assert.equal(isSecretInput(input('c', 'text')), false);
});

test('wisselen van wachtwoord naar herstelsleutel: het wachtwoord komt niet in het tekstveld', () => {
  const saved = collectInputs([input('secret', 'password', 'verzonnen wachtwoord')]);
  const recoveryField = input('secret', 'text', '', true);
  restoreInputs(saved, [recoveryField]);
  assert.equal(recoveryField.value, '');
  // En terug: een herstelsleutel komt niet in het wachtwoordveld.
  const saved2 = collectInputs([input('secret', 'text', 'ABCD-EFGH', true)]);
  const pwField = input('secret', 'password');
  restoreInputs(saved2, [pwField]);
  assert.equal(pwField.value, '');
});

test('opnieuw tekenen: een vinkje of verborgen veld houdt de waarde die het scherm eraan hangt', () => {
  const saved = collectInputs([input('bevestig', 'checkbox', '2027-03-20'), input('keuze', 'radio', 'a'), input('med-times', 'hidden', '2')]);
  const fields = [input('bevestig', 'checkbox', '2027-03-05'), input('keuze', 'radio', 'b'), input('med-times', 'hidden', '3')];
  restoreInputs(saved, fields);
  assert.deepEqual(fields.map((f) => f.value), ['2027-03-05', 'b', '3']);
});

test('opnieuw tekenen van hetzelfde formulier: waarden blijven', () => {
  const saved = collectInputs([input('pw1', 'password', 'een'), input('erase', 'text', 'WIS'), input('f', 'file', 'x')]);
  const fields = [input('pw1', 'password'), input('erase', 'text'), input('f', 'file')];
  restoreInputs(saved, fields);
  assert.deepEqual(fields.map((f) => f.value), ['een', 'WIS', '']);
});

test('verbergen: alleen geheime velden gewist', () => {
  const fields = [input('pw1', 'password', 'geheim'), input('g1', 'text', 'ABCD', true), input('erase', 'text', 'WIS')];
  assert.equal(clearSecretInputs(fields), 2);
  assert.deepEqual(fields.map((f) => f.value), ['', '', 'WIS']);
});

test('ander formulier met hetzelfde veld-id: niets terugzetten (Ontgrendelen → Back-up controleren)', () => {
  const saved = collectInputs([input('secret', 'password', 'verzonnen wachtwoord')], 'locked|unlock|password');
  const fileCheckField = input('secret', 'password');
  restoreInputs(saved, [fileCheckField], 'locked|file|password');
  assert.equal(fileCheckField.value, '');
  // Zelfde formulier opnieuw getekend: wel terug.
  const sameField = input('secret', 'password');
  restoreInputs(saved, [sameField], 'locked|unlock|password');
  assert.equal(sameField.value, 'verzonnen wachtwoord');
});

// Scrollpositie: terug op hetzelfde scherm, bovenaan op een ander scherm.
test('scrollpositie: zelfde scherm houdt de positie', () => {
  const saved = collectScroll({ scrollTop: 240 }, 'ready||settings|');
  const next = { scrollTop: 0 };
  restoreScroll(saved, next, 'ready||settings|');
  assert.equal(next.scrollTop, 240);
});

test('scrollpositie: ander scherm begint bovenaan', () => {
  const saved = collectScroll({ scrollTop: 240 }, 'ready||settings|');
  const next = { scrollTop: 120 };
  restoreScroll(saved, next, 'ready||more|');
  assert.equal(next.scrollTop, 0);
});

test('scrollpositie: zonder scrollgebied gebeurt er niets', () => {
  const saved = collectScroll(null, 'a');
  assert.equal(saved.top, 0);
  assert.doesNotThrow(() => restoreScroll(saved, null, 'a'));
});

// --- Cursor ----------------------------------------------------------------------------

function caretInput(id, value, start, end = start) {
  const node = { id, value, selectionStart: start, selectionEnd: end, selectionDirection: 'none', set: null };
  node.setSelectionRange = (a, b, dir) => { node.set = [a, b, dir]; node.selectionStart = a; node.selectionEnd = b; };
  return node;
}

test('de cursor blijft na opnieuw tekenen op zijn plek (geen omgekeerde letters)', () => {
  const before = caretInput('patient-search', 'er', 2);
  const caret = collectCaret(before);
  assert.deepEqual(caret, { id: 'patient-search', start: 2, end: 2, direction: 'none' });
  const after = caretInput('patient-search', 'er', 0);   // nieuw veld: cursor aan het begin
  restoreCaret(caret, after);
  assert.deepEqual(after.set, [2, 2, 'none']);
  // Een selectie blijft ook staan; nooit voorbij het einde van de nieuwe waarde.
  const sel = collectCaret(caretInput('pt-family_name', 'Testpersoon', 2, 6));
  const shorter = caretInput('pt-family_name', 'Test', 0);
  restoreCaret(sel, shorter);
  assert.deepEqual(shorter.set, [2, 4, 'none']);
});

test('ander veld of veld zonder cursor: niets terugzetten, geen fout', () => {
  const caret = collectCaret(caretInput('a', 'x', 1));
  const other = caretInput('b', 'x', 0);
  restoreCaret(caret, other);
  assert.equal(other.set, null);
  const noCaret = { id: 'datum', value: '2026-11-28', get selectionStart() { throw new Error('geen cursor'); } };
  assert.equal(collectCaret(noCaret), null);
  assert.equal(collectCaret({ id: 'mail', value: 'x', selectionStart: null, selectionEnd: null }), null);
  assert.equal(collectCaret(null), null);
  const throwing = caretInput('a', 'x', 0);
  throwing.setSelectionRange = () => { throw new Error('geen cursor'); };
  assert.doesNotThrow(() => restoreCaret(caret, throwing));
});

test('vervangen: geneste lijsten worden net als in el helemaal uitgepakt, lege plekken vallen weg', () => {
  const node = { replaceChildren(...children) { this.children = children; } };
  const a = { id: 'a' };
  const b = { id: 'b' };
  const c = { id: 'c' };
  replace(node, [a, [b, null, [c, false]]], undefined);
  assert.deepEqual(node.children, [a, b, c]);
});
