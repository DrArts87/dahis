"""Maakt het ICPC-naslagbestand voor Dahis (plan E3, formaat 1).

De ICPC-tabel (NHG-Tabel 24) staat nooit in de repository, op de Pages-site,
in issues of in tests (CLAUDE.md §4, inzage alleen onder fair use). Dit script
bevat geen inhoud van de tabel: het zet de tekst van het openbare
inkijkexemplaar om naar het bestand dat de gebruiker zelf in de app inlaadt
(Instellingen → Naslag). Bewaar het resultaat buiten de repository.

Stap 1, buiten de repository (pdftotext van poppler):
    pdftotext -layout "NHG-Tabel 24-ICPC-versie 12-Inkijkexemplaar.pdf" tabel.txt
Stap 2:
    python3 tools/naslag_icpc.py tabel.txt dahis-icpc-24-v12.json --version 12 --published 2025-04

Regels met een code (A01, A01.01) en een titel worden overgenomen; de
procescomponenten -30 tot en met -69 komen als eigen toevoeging met hoofdstuk
A erbij (besluit 2026-11-28, buiten het referentiemodel), behalve een
vervallen component of een code die al in de tabel staat. Het script stopt
als de codes dubbel, ongesorteerd of onvolledig (minder dan 17 hoofdstukken)
zijn. Alleen de Python-standaardbibliotheek.
"""
import argparse
import hashlib
import json
import re
import sys

CHAPTERS = "ABDFHKLNPRSTUWXYZ"
LINE = re.compile(r"^\s*([A-Z]\d{2}(?:\.\d{2})?|-\d{2})\s{2,}(\S.*?)\s*$")
CODE = re.compile(r"^[ABDFHKLNPRSTUWXYZ]\d{2}(?:\.\d{2})?$")


class NaslagError(Exception):
    pass


def parse(text):
    """Geeft (entries, components) uit de tekst van pdftotext -layout."""
    entries, components = [], []
    for line in text.splitlines():
        m = LINE.match(line)
        if not m:
            continue
        code, title = m.group(1), re.sub(r"\s+", " ", m.group(2))
        (components if code.startswith("-") else entries).append([code, title])
    return entries, components


def build(text, version, published=None, source=None):
    entries, components = parse(text)
    codes = [c for c, _ in entries]
    if not entries:
        raise NaslagError("geen codes gevonden")
    bad = [c for c in codes if not CODE.match(c)]
    if bad:
        raise NaslagError("onbekend hoofdstuk: " + ", ".join(bad[:5]))
    if len(set(codes)) != len(codes):
        raise NaslagError("dubbele codes")
    if codes != sorted(codes):
        raise NaslagError("codes niet gesorteerd")
    chapters = {c[0] for c in codes}
    if chapters != set(CHAPTERS):
        raise NaslagError("hoofdstukken ontbreken: " + "".join(sorted(set(CHAPTERS) - chapters)))
    known = set(codes)
    additions, skipped = [], []
    for comp, title in components:
        code = "A" + comp[1:]
        if title.lower() == "vervallen" or code in known:
            skipped.append(code)
            continue
        additions.append([code, title])
    doc = {
        "format": "dahis-naslag", "format_version": 1, "kind": "icpc",
        "table": "NHG-Tabel 24 ICPC", "table_number": 24, "version": version,
    }
    if published:
        if not re.match(r"^\d{4}-\d{2}$", published):
            raise NaslagError("--published als jjjj-mm")
        doc["published"] = published
    doc["source"] = source or "Inkijkexemplaar NHG-Tabel 24-ICPC versie {}, © NHG; fair use voor eigen gebruik".format(version)
    doc["entries"] = entries
    doc["additions_note"] = "Eigen toevoeging buiten het referentiemodel: procescomponenten -30 t/m -69 met hoofdstuk A"
    doc["additions"] = additions
    return doc, skipped


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("input", help="tekst van pdftotext -layout")
    ap.add_argument("output", help="naslagbestand (.json), buiten de repository")
    ap.add_argument("--version", type=int, required=True, help="tabelversie, bijvoorbeeld 12")
    ap.add_argument("--published", help="jjjj-mm")
    args = ap.parse_args(argv)
    if not 1 <= args.version <= 999:
        print("Fout: --version tussen 1 en 999", file=sys.stderr)
        return 2
    with open(args.input, encoding="utf-8") as f:
        text = f.read()
    try:
        doc, skipped = build(text, args.version, args.published)
    except NaslagError as err:
        print("Fout: " + str(err), file=sys.stderr)
        return 1
    data = json.dumps(doc, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    with open(args.output, "wb") as f:
        f.write(data)
    print("{} codes, {} eigen toevoegingen; overgeslagen: {}".format(
        len(doc["entries"]), len(doc["additions"]), ", ".join(skipped) or "geen"))
    print("sha256 " + hashlib.sha256(data).hexdigest())
    return 0


if __name__ == "__main__":
    sys.exit(main())
