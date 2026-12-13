"""Gedeelde regels Python/JavaScript (plan invoerregels, F).

De 11-proef (tools/privacy_check.py en app/js/patient.js) en de vorm van een
ICPC-code (tools/naslag_icpc.py en app/js/dossier.js) staan in beide talen.
Beide kanten lezen dezelfde verzonnen gevallen uit tests/fixtures/regels.json,
zodat een wijziging aan één kant opvalt (tests/regels.test.mjs).

Gebruik:
    python3 -m unittest discover -s tests
"""
import json
import os
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))

import naslag_icpc  # noqa: E402
import privacy_check  # noqa: E402

with open(os.path.join(ROOT, "tests", "fixtures", "regels.json"), encoding="utf-8") as f:
    CASES = json.load(f)


class ElevenTest(unittest.TestCase):
    def test_last_digit_per_prefix(self):
        for case in CASES["bsn"]["prefixes"]:
            valid = [d for d in range(10) if privacy_check.valid_bsn(case["prefix"] + str(d))]
            self.assertEqual(valid, case["valid_last"], case["prefix"])

    def test_invalid(self):
        for number in CASES["bsn"]["invalid"]:
            self.assertFalse(privacy_check.valid_bsn(number), number)

    def test_malformed_is_no_candidate(self):
        # privacy_check toetst alleen precies negen cijfers.
        for text in CASES["bsn"]["malformed"]:
            self.assertFalse(privacy_check.BSN_RE.fullmatch(text), text)


class IcpcCode(unittest.TestCase):
    def test_valid(self):
        for code in CASES["icpc_code"]["valid"]:
            self.assertTrue(naslag_icpc.CODE.match(code), code)

    def test_invalid(self):
        for code in CASES["icpc_code"]["invalid"]:
            self.assertFalse(naslag_icpc.CODE.match(code), code)


if __name__ == "__main__":
    unittest.main()
