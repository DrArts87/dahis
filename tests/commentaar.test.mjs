// Commentaar legt het waarom uit; PR-nummers, issues, review-ID's en
// taakcodes horen in het plan, de PR of het commitbericht (CLAUDE.md §2).
// Dat geldt voor de app en voor de tests, ook voor de namen van tests.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

// Een ID is een hoofdletter met een getal: zo blijven `e3` in een planpad en
// `d1` in de formule van de 11-proef gewone tekst.
const ID = /#\d+|\b[Rr]eview\b|\bPR\b|\b[RPWIEDB]\d+\b/;
const JS_COMMENT = new RegExp('(//|^\\s*/?\\*).*?(' + ID.source + ')');
// `# noqa: E402` is een code van flake8, geen verwijzing.
const PY_COMMENT = new RegExp('(^|\\s)#\\s(?!noqa\\b).*?(' + ID.source + ')');
const TEST_NAME = /^test\('((?:[^'\\]|\\.)*)'/;

// Dit bestand bevat de voorbeelden waarop de controle moet afgaan.
const SELF = 'tests/commentaar.test.mjs';

function files(dir, filter) {
  const base = new URL('../' + dir + '/', import.meta.url);
  return readdirSync(base, { recursive: true }).filter(filter).sort()
    .map((f) => [dir + '/' + f, readFileSync(new URL(f, base), 'utf8')]);
}

function sources() {
  return files('app/js', (f) => f.endsWith('.js') && !f.startsWith('i18n/'))
    .concat([['app/sw.js', readFileSync(new URL('../app/sw.js', import.meta.url), 'utf8')]])
    .concat(files('tests', (f) => /\.(mjs|py)$/.test(f)))
    .filter(([name]) => name !== SELF);
}

function findings(name, text) {
  const comment = name.endsWith('.py') ? PY_COMMENT : JS_COMMENT;
  const out = [];
  text.split('\n').forEach((line, i) => {
    const m = TEST_NAME.exec(line);
    if (comment.test(line) || (m && ID.test(m[1]))) out.push(name + ':' + (i + 1) + ': ' + line.trim());
  });
  return out;
}

test('geen verwijzingen naar PR, issue, review of taak in commentaar en testnamen', () => {
  const found = sources().flatMap(([name, text]) => findings(name, text));
  assert.deepEqual(found, []);
});

test('de controle herkent verwijzingen en laat gewone tekst staan', () => {
  for (const line of ['// zie #12', '  // (review PR #74, R3)', ' * besluit B1', 'x(); // W4']) assert.ok(JS_COMMENT.test(line), line);
  for (const line of ['const R2 = 1;', "// regel 'view' bij een patiënt", 'el.id = "#main";', '// RGB-kleur',
    '// Dossier (docs/plans/2026-11-28-e3-dossier.md).', '// 9×d1 + 8×d2 + … − 1×d9']) assert.ok(!JS_COMMENT.test(line), line);
  assert.ok(PY_COMMENT.test('x = 1  # review PR #12'));
  assert.ok(!PY_COMMENT.test("s = '#12'"));
  assert.ok(!PY_COMMENT.test('import release  # noqa: E402'));
  assert.deepEqual(findings('t.mjs', "test('review PR #9, R1: iets', () => {});"), ["t.mjs:1: test('review PR #9, R1: iets', () => {});"]);
  assert.deepEqual(findings('t.mjs', "test('gewone naam', () => {});"), []);
});
