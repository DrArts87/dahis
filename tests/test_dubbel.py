"""Tests van tools/dubbel.py, met verzonnen bronbestanden in een tijdelijke map."""
import io
import os
import sys
import tempfile
import unittest
from contextlib import redirect_stdout

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "tools"))
import dubbel  # noqa: E402

COPY = [
    "const total = items.length;",
    "let sum = 0;",
    "for (const item of items) {",
    "  sum += item.size;",
    "  if (sum > limit) break;",
    "}",
    "const average = sum / total;",
    "return average;",
]


def tree(files):
    root = tempfile.mkdtemp()
    for path, text in files.items():
        full = os.path.join(root, path)
        os.makedirs(os.path.dirname(full), exist_ok=True)
        with open(full, "w", encoding="utf-8") as f:
            f.write(text)
    return root


class DubbelTest(unittest.TestCase):
    def setUp(self):
        self.root = tree({
            "app/js/a.js": "\n".join([
                "import { used } from './b.js';",
                "import * as C from './c.js';",
                "function shared() {}",
                "function measure(items, limit) {",
                *COPY,
                "}",
                "C.helper();",
            ]) + "\n",
            "app/js/b.js": "\n".join([
                "function shared() {}",
                "export const used = 1;",
                "export const unused = 2;",
                "// een kopie met ander commentaar telt toch",
                "function measure2(items, limit) {",
                "",
                *COPY,
                "}",
            ]) + "\n",
            "app/js/c.js": "export function helper() {}\nexport function forgotten() {}\n",
            "tools/x.py": "def main():\n    return 0\n",
            "tools/y.py": "def main():\n    return 1\n",
        })

    def test_zelfde_naam_in_meer_modules(self):
        data = dubbel.report(self.root)
        names = {item["naam"]: item["plekken"] for item in data["zelfde_naam"]}
        self.assertEqual(sorted(names), ["main", "shared"])
        self.assertEqual(names["shared"], ["app/js/a.js:3", "app/js/b.js:1"])

    def test_gelijke_reeks_als_een_bevinding(self):
        data = dubbel.report(self.root, size=6)
        self.assertEqual(len(data["gelijke_reeksen"]), 1)
        run = data["gelijke_reeksen"][0]
        # Een regel met alleen een haakje telt niet mee.
        self.assertEqual(run["regels"], len(COPY) - 1)
        self.assertEqual(run["plekken"], ["app/js/a.js:5", "app/js/b.js:7"])

    def test_korte_reeks_telt_niet(self):
        data = dubbel.report(self.root, size=len(COPY))
        self.assertEqual(data["gelijke_reeksen"], [])

    def test_ongebruikte_exports(self):
        data = dubbel.report(self.root)
        self.assertEqual(data["ongebruikte_exports"], ["app/js/b.js: unused", "app/js/c.js: forgotten"])

    def test_rapport_en_json(self):
        out = io.StringIO()
        dubbel.print_report(dubbel.report(self.root), 6, out)
        text = out.getvalue()
        self.assertIn("Zelfde functienaam in meer dan één module: 2", text)
        self.assertIn("app/js/c.js: forgotten", text)


if __name__ == "__main__":
    unittest.main()
