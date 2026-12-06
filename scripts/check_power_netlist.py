#!/usr/bin/env python3
"""Assert that every power-only connection is present in KiCad's exported netlist."""
from __future__ import annotations
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

def load_nodes(path: Path) -> dict[tuple[str, str], str]:
    root = ET.parse(path).getroot()
    result: dict[tuple[str, str], str] = {}
    for net in root.findall("./nets/net"):
        for node in net.findall("node"):
            result[(node.attrib["ref"], node.attrib["pin"])] = net.attrib["name"].lstrip("/")
    return result

def require(nodes: dict[tuple[str, str], str], ref: str, pin: str, expected: str) -> None:
    actual = nodes.get((ref, pin))
    if actual != expected:
        raise AssertionError(f"{ref}.{pin}: expected net {expected!r}, got {actual!r}")

def main() -> int:
    if len(sys.argv) != 2:
        print("usage: check_power_netlist.py <netlist.xml>", file=sys.stderr)
        return 2
    nodes = load_nodes(Path(sys.argv[1]))
    for pin in ("VBUS",):
        require(nodes, "J1", pin, "+5V_SYS")
    require(nodes, "J1", "CC1", "CC1")
    require(nodes, "J1", "CC2", "CC2")
    require(nodes, "J1", "GND", "GND")
    require(nodes, "R1", "1", "CC1")
    require(nodes, "R1", "2", "GND")
    require(nodes, "R2", "1", "CC2")
    require(nodes, "R2", "2", "GND")
    for i in range(1, 10):
        require(nodes, f"U{i}", "1", "+5V_SYS")
        require(nodes, f"U{i}", "3", "GND")
        require(nodes, f"C{i}", "1", "+5V_SYS")
        require(nodes, f"C{i}", "2", "GND")
    require(nodes, "U10", "1", "+5V_SYS")
    require(nodes, "U10", "2", "GND")
    require(nodes, "U10", "3", "+5V_SYS")
    require(nodes, "U10", "5", "+1V8_ADC")
    require(nodes, "U11", "VIN", "+5V_SYS")
    require(nodes, "U11", "GND", "GND")
    require(nodes, "U11", "3V3", "+3V3_IO")
    for p in ("26", "27", "56"):
        require(nodes, "U12", p, "+5V_SYS")
    for p in ("30", "51"):
        require(nodes, "U12", p, "+1V8_ADC")
    for p in ("34", "47"):
        require(nodes, "U12", p, "+3V3_IO")
    for p in ("25", "33", "48", "55", "28", "53", "EP"):
        require(nodes, "U12", p, "GND")
    require(nodes, "U12", "52", "REFCAPA")
    require(nodes, "U12", "29", "REFCAPB")
    require(nodes, "U12", "54", "REFIO")
    require(nodes, "U12", "31", "REFSEL")
    caps = {
      "C10":"+5V_SYS","C11":"+5V_SYS",
      "C12":"+5V_SYS","C13":"+1V8_ADC",
      "C14":"+5V_SYS","C15":"+5V_SYS","C16":"+5V_SYS",
      "C17":"+1V8_ADC","C18":"+1V8_ADC",
      "C19":"+3V3_IO","C20":"+3V3_IO",
      "C21":"+5V_SYS","C22":"+1V8_ADC","C23":"+3V3_IO",
      "C24":"REFCAPA","C25":"REFCAPB","C26":"REFIO"
    }
    for ref, net in caps.items():
        require(nodes, ref, "1", net)
        require(nodes, ref, "2", "GND")
    require(nodes, "R3", "1", "+3V3_IO")
    require(nodes, "R3", "2", "REFSEL")
    print("KiCad power netlist assertions passed: USB-C sink, 9 DRV5055 rails, Teensy, ADS9324 rails and reference support.")
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
