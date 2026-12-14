"""De meegeleverde tabellen (app/naslag/) zijn ook voor Python te lezen:
na `export default ` staat alleen geldige JSON."""
import json
import unittest
from pathlib import Path

NASLAG = Path(__file__).resolve().parent.parent / "app" / "naslag"
PREFIX = "export default "


def read_table(path):
    text = path.read_text(encoding="utf-8")
    if not text.startswith(PREFIX):
        raise ValueError(path.name + ": geen tabelbestand")
    return json.loads(text[len(PREFIX):])


class TabellenTest(unittest.TestCase):
    def test_elk_bestand_is_json(self):
        files = sorted(NASLAG.glob("*.js"))
        self.assertTrue(files)
        for path in files:
            with self.subTest(path.name):
                data = read_table(path)
                self.assertIsInstance(data, dict)
                self.assertIsInstance(data["version"], int)
                if "table" in data:
                    codes = [e["code"] for e in data["codes"]]
                    self.assertEqual(len(codes), len(set(codes)))


if __name__ == "__main__":
    unittest.main()
