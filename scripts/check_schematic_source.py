#!/usr/bin/env python3
"""Validate basic KiCad schematic S-expression structure before invoking KiCad."""
from __future__ import annotations

import re
import sys
from pathlib import Path


def main() -> int:
    if len(sys.argv) != 2:
        print("usage: check_schematic_source.py <schematic.kicad_sch>", file=sys.stderr)
        return 2

    path = Path(sys.argv[1])
    source = path.read_text(encoding="utf-8")

    if not source.startswith("(kicad_sch"):
        raise SystemExit("schematic root must be (kicad_sch ...)")
    if not re.search(r"\(version\s+\d+\)", source):
        raise SystemExit("missing KiCad schematic version declaration")
    if "(sheet_instances" not in source:
        raise SystemExit("missing sheet_instances section")
    if re.search(r"\b(?:NaN|Infinity)\b", source):
        raise SystemExit("schematic contains non-finite numeric coordinates")

    depth = 0
    in_string = False
    escaped = False
    for offset, char in enumerate(source):
        if in_string:
            if escaped:
                escaped = False
            elif char == "\\":
                escaped = True
            elif char == '"':
                in_string = False
            continue

        if char == '"':
            in_string = True
        elif char == "(":
            depth += 1
        elif char == ")":
            depth -= 1
            if depth < 0:
                raise SystemExit(f"unexpected closing parenthesis at byte {offset}")

    if in_string:
        raise SystemExit("unterminated quoted string")
    if depth != 0:
        raise SystemExit(f"unbalanced schematic parentheses: final depth {depth}")

    print(f"Schematic source structure passed: {path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
