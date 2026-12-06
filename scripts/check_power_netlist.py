#!/usr/bin/env python3
"""Assert the power-only schematic's exported electrical netlist."""
from __future__ import annotations
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

def load_nodes(path: Path) -> dict[tuple[str, str], str]:
    root = ET.parse(path).getroot()
    mapping: dict[tuple[str, str], str] = {}
    for net in root.findall("./nets/net"):
        name = net.attrib["name"]
        for node in net.findall("node"):
            mapping[(node.attrib["ref"], node.attrib["pin"])] = name
    return mapping

def require(mapping: dict[tuple[str, str], str], ref: str, pin: str, net: str) -> None:
    actual = mapping.get((ref, pin))
    if actual != net:
        raise AssertionError(f"{ref}.{pin}: expected {net}, got {actual!r}")

def main() -> int:
    if len(sys.argv) != 2:
        print("usage: check_power_netlist.py power-netlist.xml", file=sys.stderr)
        return 2
    nets = load_nodes(Path(sys.argv[1]))
    require(nets, "J1", "A4/A9/B4/B9", "VBUS_IN")
    require(nets, "J1", "A1/A12/B1/B12", "GND")
    require(nets, "J1", "A5", "CC1")
    require(nets, "J1", "B5", "CC2")
    require(nets, "F1", "1", "VBUS_IN")
    require(nets, "F1", "2", "+5V_SYS")
    require(nets, "R1", "1", "CC1")
    require(nets, "R1", "2", "GND")
    require(nets, "R2", "1", "CC2")
    require(nets, "R2", "2", "GND")
    for index in range(1, 10):
        require(nets, f"U{index}", "1", "+5V_SYS")
        require(nets, f"U{index}", "3", "GND")
        require(nets, f"C{index}", "1", "+5V_SYS")
        require(nets, f"C{index}", "2", "GND")
    for pin in ("1", "3"):
        require(nets, "U10", pin, "+5V_SYS")
    require(nets, "U10", "2", "GND")
    require(nets, "U10", "5", "+1V8_ADC")
    require(nets, "U11", "VIN", "+5V_SYS")
    require(nets, "U11", "GND", "GND")
    require(nets, "U11", "3V3", "+3V3_IO")
    for pin in ("26", "27", "56"):
        require(nets, "U12", pin, "+5V_SYS")
    for pin in ("30", "51"):
        require(nets, "U12", pin, "+1V8_ADC")
    for pin in ("34", "47"):
        require(nets, "U12", pin, "+3V3_IO")
    for pin in ("25", "33", "48", "55", "28", "53", "EP"):
        require(nets, "U12", pin, "GND")
    require(nets, "U12", "52", "REFCAPA")
    require(nets, "U12", "29", "REFCAPB")
    require(nets, "U12", "54", "REFIO")
    require(nets, "U12", "31", "REFSEL")
    for ref, top in [
        ("C10", "+5V_SYS"), ("C11", "+5V_SYS"),
        ("C12", "+5V_SYS"), ("C13", "+1V8_ADC"),
        ("C14", "+5V_SYS"), ("C15", "+5V_SYS"), ("C16", "+5V_SYS"),
        ("C17", "+1V8_ADC"), ("C18", "+1V8_ADC"),
        ("C19", "+3V3_IO"), ("C20", "+3V3_IO"),
        ("C21", "+5V_SYS"), ("C22", "+1V8_ADC"), ("C23", "+3V3_IO"),
        ("C24", "REFCAPA"), ("C25", "REFCAPB"), ("C26", "REFIO"),
    ]:
        require(nets, ref, "1", top)
        require(nets, ref, "2", "GND")
    require(nets, "R3", "1", "+3V3_IO")
    require(nets, "R3", "2", "REFSEL")
    print("Power-netlist checks passed: 9 Hall rails, USB-C input, Teensy, ADS9324 rails and reference support.")
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
