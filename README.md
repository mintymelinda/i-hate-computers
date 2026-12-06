# i-hate-computers

KiCad project for reading metal-string oscillation with nine DRV5055-family Hall-effect sensors, an ADS9324 simultaneous-sampling ADC, and a Teensy 4.0.

## Current schematic

[hardware/power-distribution.kicad_sch](hardware/power-distribution.kicad_sch) contains the first electrical implementation: USB-C 5 V input, nine independently bypassed Hall sensor power connections, Teensy 4.0 power interface, ADS9324 5 V / 1.8 V / 3.3 V rails, local supply bypass capacitors and reference support capacitors.

Sensor outputs, ADC analog inputs, Teensy GPIO, ADC control/data lines and PCB layout are intentionally deferred.

## Schematic CI

Pull requests run the pinned [KiCAD-MCP-Server v2.10.0](https://github.com/mixelpixx/KiCAD-MCP-Server/tree/v2.10.0) against every tracked schematic sheet and project symbol library.

The MCP server starts in its full **write** operating mode with every toolbox enabled:

- `KICAD_MCP_OPERATING_MODE=write`
- `KICAD_MCP_TOOLBOXES=all`

CI verifies that write-capable tools are available, then calls diagnostic, validation and export tools only. It does not invoke schematic-editing, auto-snap or symbol-repair operations. This keeps the server configuration representative of normal use without allowing a CI check to silently rewrite reviewed source files.

The MCP-based checks are the primary schematic gate:

- structural schematic and symbol-library validation, including KiCad CLI load confirmation;
- ERC on each project root sheet;
- off-grid connection geometry;
- text/body overlaps, out-of-frame items and other legibility problems;
- wires crossing symbol bodies and pins lying on wire interiors;
- orphaned wire segments and overlapping elements;
- netlist export through MCP, followed by the project-specific power-pin/net assertions;
- PDF export for visual review.

The review artifact contains the MCP JSON/Markdown reports, exported netlist and schematic PDF. Electrical rule checking and the expected-net assertions are distinct checks: ERC does not prove that each intended power pin is connected to its intended rail, and the netlist does not prove that the drawing is readable.

The upstream MCP release is pinned rather than tracking its moving default branch. Update that pin deliberately when adopting a newer release.

## Power design notes

- USB-C sink uses 5.1 kΩ Rd resistors on CC1 and CC2. The source current limit must be taken from the Type-C source advertisement and verified against the complete board load. No USB-PD controller is present.
- No input fuse/TVS/reverse-current part is selected until the source, cable, transient and load-current budget is complete.
- The TI DRV5055 Rev C supply-current table and Figure 5-13 remain inconsistent; preserve the separate evidence scenarios pending TI clarification.
- The ADS9324 IOVDD load is supplied by Teensy 3.3 V. Check all future loads against PJRC's 250 mA external-load recommendation.
- Confirm 4.75 V minimum at the ADS9324 AVDD_5V pins under worst-case load and source/cable drop.
- Confirm TPS7A2018 thermal and effective-capacitance margins.
- Isolate Teensy VIN/VUSB before powering its VIN externally while connecting its Micro-USB port to a host.

## References

- [ADS9324 datasheet](https://www.ti.com/lit/ds/symlink/ads9324.pdf)
- [DRV5055 Rev C datasheet](https://www.ti.com/lit/ds/symlink/drv5055.pdf)
- [TPS7A20 datasheet](https://www.ti.com/lit/ds/sbvs338h/sbvs338h.pdf)
- [PJRC Teensy external power](https://www.pjrc.com/teensy/external_power.html)

This is not a fabrication release. Footprints, connector choice, input protection, exact DRV5055 orderable suffix/package, current budget and PCB are not released.
