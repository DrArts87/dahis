// Gedeelde regels Python/JavaScript (plan invoerregels, F): dezelfde
// verzonnen gevallen als tests/test_regels.py, uit tests/fixtures/regels.json.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { passesElevenTest } from '../app/js/patient.js';
import { ICPC_CODE_RE } from '../app/js/dossier.js';

const CASES = JSON.parse(readFileSync(new URL('./fixtures/regels.json', import.meta.url), 'utf8'));

test('11-proef: per voorvoegsel hetzelfde geldige laatste cijfer als privacy_check.py', () => {
  for (const c of CASES.bsn.prefixes) {
    const valid = [];
    for (let d = 0; d <= 9; d++) if (passesElevenTest(c.prefix + d)) valid.push(d);
    assert.deepEqual(valid, c.valid_last, c.prefix);
  }
});

test('11-proef: ongeldige en misvormde nummers', () => {
  for (const n of [...CASES.bsn.invalid, ...CASES.bsn.malformed]) assert.equal(passesElevenTest(n), false, n);
});

test('ICPC-code: zelfde vorm als naslag_icpc.py', () => {
  for (const c of CASES.icpc_code.valid) assert.ok(ICPC_CODE_RE.test(c), c);
  for (const c of CASES.icpc_code.invalid) assert.ok(!ICPC_CODE_RE.test(c), c);
});
