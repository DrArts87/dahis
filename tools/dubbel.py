"""Zoekt kopieën en dode code, als meetinstrument bij een refactorstap.

Drie soorten bevindingen:
- dezelfde functienaam in meer dan één module (JavaScript en Python);
- reeksen van minstens ``--regels`` gelijke regels, binnen of tussen
  bestanden (lege regels, commentaar en losse haakjes tellen niet mee);
- exports uit JavaScript die nergens geïmporteerd worden.

Het script geeft een rapport en beslist niets: een gelijke naam of reeks
kan terecht zijn (zie `CLAUDE.md` §2, *Hergebruik*). Het is daarom geen
CI-controle.

Gebruik:
    python3 tools/dubbel.py              # rapport
    python3 tools/dubbel.py --regels 8   # langere reeksen
    python3 tools/dubbel.py --json       # voor een vergelijking vóór en na
"""
import argparse
import json
import os
import re
import sys
from collections import defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SOURCES = ("app/js", "app/sw.js", "tools", "tests/helpers")
# Tests en hulpmiddelen importeren ook exports; tellen mee als gebruik.
USERS = ("app", "tests", "tools")
SKIP_DIRS = {"__pycache__", "node_modules", "fixtures"}

JS_FUNCTION = re.compile(
    r"^(?:export\s+)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)\s*\("
    r"|^(?:export\s+)?const\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>"
)
PY_FUNCTION = re.compile(r"^def\s+([A-Za-z_]\w*)\s*\(")
JS_EXPORT = re.compile(
    r"^export\s+(?:async\s+)?(?:function\s*\*?|const|let|class)\s+([A-Za-z_$][\w$]*)", re.M
)
JS_EXPORT_LIST = re.compile(r"^export\s*\{([^}]*)\}", re.M)
JS_IMPORT = re.compile(r"\bimport\s*(?:([A-Za-z_$][\w$]*)\s*,?\s*)?(?:\{([^}]*)\}|\*\s+as\s+([A-Za-z_$][\w$]*))?\s*from\s*['\"]([^'\"]+)['\"]")
JS_REEXPORT = re.compile(r"\bexport\s*\{([^}]*)\}\s*from\s*['\"]([^'\"]+)['\"]")
DYNAMIC_IMPORT = re.compile(r"\bimport\(\s*['\"]([^'\"]+)['\"]\s*\)")
TRIVIAL_LINE = re.compile(r"^[\s{}()\[\];,]*$")


def source_files(root, parts):
    """Alle .js-, .mjs- en .py-bestanden onder de gegeven paden, gesorteerd."""
    found = []
    for part in parts:
        path = os.path.join(root, part)
        if os.path.isfile(path):
            found.append(path)
            continue
        for base, dirs, files in os.walk(path):
            dirs[:] = sorted(d for d in dirs if d not in SKIP_DIRS)
            for name in sorted(files):
                if name.endswith((".js", ".mjs", ".py")):
                    found.append(os.path.join(base, name))
    return sorted(set(found))


def read(path):
    with open(path, encoding="utf-8") as f:
        return f.read()


def rel(root, path):
    return os.path.relpath(path, root).replace(os.sep, "/")


def is_comment(stripped, python):
    if python:
        return stripped.startswith("#")
    return stripped.startswith(("//", "/*", "*", "*/"))


def functions(root, paths):
    """Naam -> lijst van (bestand, regel) voor functies op het hoogste niveau."""
    names = defaultdict(list)
    for path in paths:
        python = path.endswith(".py")
        pattern = PY_FUNCTION if python else JS_FUNCTION
        for number, line in enumerate(read(path).splitlines(), 1):
            match = pattern.match(line)
            if match:
                name = next(g for g in match.groups() if g)
                names[name].append((rel(root, path), number))
    return names


def same_names(root, paths):
    """Functienamen die in meer dan één bestand voorkomen."""
    result = []
    for name, places in sorted(functions(root, paths).items()):
        files = sorted({f for f, _ in places})
        if len(files) > 1:
            result.append({"naam": name, "plekken": ["%s:%d" % p for p in places]})
    return result


def meaningful_lines(path):
    """(regelnummer, genormaliseerde regel) zonder lege regels, commentaar en losse haakjes."""
    python = path.endswith(".py")
    lines = []
    for number, line in enumerate(read(path).splitlines(), 1):
        stripped = " ".join(line.split())
        if not stripped or TRIVIAL_LINE.match(stripped) or is_comment(stripped, python):
            continue
        lines.append((number, stripped))
    return lines


def repeated_runs(root, paths, size):
    """Reeksen van `size` gelijke betekenisvolle regels op meer dan één plek.

    Overlappende vensters op dezelfde plekken worden samengevoegd tot één
    langere reeks, zodat een kopie van twintig regels één bevinding is.
    """
    windows = defaultdict(list)
    per_file = {}
    for path in paths:
        lines = meaningful_lines(path)
        per_file[path] = lines
        for i in range(len(lines) - size + 1):
            key = tuple(text for _, text in lines[i:i + size])
            windows[key].append((path, i))
    result = []
    for places in windows.values():
        if len(places) < 2:
            continue
        starts = sorted(places)
        # Een venster dat één regel eerder op alle plekken ook gelijk is,
        # hoort bij een reeks die daar al begint.
        before = {per_file[p][i - 1][1] if i > 0 else None for p, i in starts}
        if len(before) == 1 and None not in before:
            continue
        length = size
        while True:
            after = {per_file[p][i + length][1] if i + length < len(per_file[p]) else None for p, i in starts}
            if len(after) != 1 or None in after:
                break
            length += 1
        result.append({
            "regels": length,
            "plekken": ["%s:%d" % (rel(root, p), per_file[p][i][0]) for p, i in starts],
        })
    result.sort(key=lambda r: (-r["regels"], r["plekken"]))
    return result


def exported_names(text):
    names = set(JS_EXPORT.findall(text))
    for group in JS_EXPORT_LIST.findall(text):
        for part in group.split(","):
            part = part.strip()
            if part:
                names.add(part.split(" as ")[-1].strip())
    return names


def resolve(from_path, spec):
    if not spec.startswith("."):
        return None
    return os.path.normpath(os.path.join(os.path.dirname(from_path), spec))


def unused_exports(root, paths):
    """Exports uit JavaScript-bestanden die geen ander bestand importeert."""
    used = defaultdict(set)       # bestand -> gebruikte namen
    whole = set()                 # bestanden die als geheel worden gebruikt
    for path in source_files(root, USERS):
        if path.endswith(".py"):
            continue
        text = read(path)
        for default, group, star, spec in JS_IMPORT.findall(text):
            target = resolve(path, spec)
            if target is None:
                continue
            if default:
                used[target].add("default")
            if star:
                if re.search(r"\b" + re.escape(star) + r"\[", text):
                    whole.add(target)
                for name in re.findall(r"\b" + re.escape(star) + r"\.([A-Za-z_$][\w$]*)", text):
                    used[target].add(name)
            for part in (group or "").split(","):
                part = part.strip()
                if part:
                    used[target].add(part.split(" as ")[0].strip())
        for group, spec in JS_REEXPORT.findall(text):
            target = resolve(path, spec)
            for part in group.split(","):
                part = part.strip()
                if target and part:
                    used[target].add(part.split(" as ")[0].strip())
        for spec in DYNAMIC_IMPORT.findall(text):
            target = resolve(path, spec)
            if target:
                whole.add(target)
    result = []
    for path in paths:
        if path.endswith(".py") or path in whole:
            continue
        for name in sorted(exported_names(read(path)) - used[path]):
            result.append("%s: %s" % (rel(root, path), name))
    return result


def report(root=ROOT, size=6):
    paths = source_files(root, SOURCES)
    return {
        "bestanden": len(paths),
        "zelfde_naam": same_names(root, paths),
        "gelijke_reeksen": repeated_runs(root, paths, size),
        "ongebruikte_exports": unused_exports(root, paths),
    }


def print_report(data, size, out=sys.stdout):
    print("Doorzocht: %d bestanden" % data["bestanden"], file=out)
    print("\nZelfde functienaam in meer dan één module: %d" % len(data["zelfde_naam"]), file=out)
    for item in data["zelfde_naam"]:
        print("  %s  %s" % (item["naam"], ", ".join(item["plekken"])), file=out)
    print("\nReeksen van %d of meer gelijke regels: %d" % (size, len(data["gelijke_reeksen"])), file=out)
    for item in data["gelijke_reeksen"]:
        print("  %d regels  %s" % (item["regels"], ", ".join(item["plekken"])), file=out)
    print("\nExports die nergens geïmporteerd worden: %d" % len(data["ongebruikte_exports"]), file=out)
    for item in data["ongebruikte_exports"]:
        print("  " + item, file=out)


def main(argv=None):
    parser = argparse.ArgumentParser(description="Zoekt kopieën en dode code.")
    parser.add_argument("--regels", type=int, default=6, help="minimale lengte van een gelijke reeks (standaard 6)")
    parser.add_argument("--json", action="store_true", help="uitvoer als JSON")
    args = parser.parse_args(argv)
    if args.regels < 2:
        parser.error("--regels moet minstens 2 zijn")
    data = report(size=args.regels)
    if args.json:
        json.dump(data, sys.stdout, ensure_ascii=False, indent=2)
        print()
    else:
        print_report(data, args.regels)
    return 0


if __name__ == "__main__":
    sys.exit(main())
