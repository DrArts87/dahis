"""Tests voor tools/naslag_icpc.py met verzonnen invoer (geen inhoud van
NHG-Tabel 24; CLAUDE.md §4).

Gebruik:
    python3 -m unittest discover -s tests
"""
import json
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "tools"))

import naslag_icpc  # noqa: E402

CHAPTERS = "ABDFHKLNPRSTUWXYZ"


def fake_text():
    """Verzonnen tekst zoals pdftotext -layout die geeft: kop, componenten, codes."""
    rows = []
    for ch in CHAPTERS:
        rows.append("{}01       Proefklacht {}".format(ch, ch))
        rows.append(" {}01.01   Proefklacht {}  nader   ".format(ch, ch))
    rows.append("A45       Proefcode die al bestaat")
    rows.sort(key=lambda r: r.split()[0])
    head = ["Kop van de pagina", "ICPC Code ICPC Titel", "-30       Proefcomponent een", "-31       vervallen",
            "-45       Proefcomponent dubbel"]
    return "\n".join(head + rows)


class NaslagIcpcTest(unittest.TestCase):
    def test_build(self):
        doc, skipped = naslag_icpc.build(fake_text(), 99, "2026-01")
        self.assertEqual(doc["format"], "dahis-naslag")
        self.assertEqual(doc["version"], 99)
        self.assertEqual(len(doc["entries"]), 2 * len(CHAPTERS) + 1)
        self.assertIn(["A01.01", "Proefklacht A nader"], doc["entries"])
        self.assertEqual(doc["additions"], [["A30", "Proefcomponent een"]])
        self.assertEqual(sorted(skipped), ["A31", "A45"])

    def test_refuses(self):
        with self.assertRaises(naslag_icpc.NaslagError):
            naslag_icpc.build("geen tabel", 1)
        with self.assertRaises(naslag_icpc.NaslagError):
            naslag_icpc.build("A01       een\nA01       twee", 1)
        with self.assertRaises(naslag_icpc.NaslagError):
            naslag_icpc.build("B01       een\nA01       twee", 1)
        with self.assertRaises(naslag_icpc.NaslagError):
            naslag_icpc.build("A01       alleen hoofdstuk A", 1)
        with self.assertRaises(naslag_icpc.NaslagError):
            naslag_icpc.build(fake_text(), 1, "april")

    def test_main_writes_file(self):
        with tempfile.TemporaryDirectory() as d:
            src = os.path.join(d, "in.txt")
            out = os.path.join(d, "uit.json")
            with open(src, "w", encoding="utf-8") as f:
                f.write(fake_text())
            with open(os.devnull, "w") as null:
                old = sys.stdout
                sys.stdout = null
                try:
                    code = naslag_icpc.main([src, out, "--version", "99"])
                finally:
                    sys.stdout = old
            self.assertEqual(code, 0)
            with open(out, encoding="utf-8") as f:
                self.assertEqual(json.load(f)["table_number"], 24)


if __name__ == "__main__":
    unittest.main()
