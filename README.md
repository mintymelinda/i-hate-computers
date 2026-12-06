# i-hate-computers

KiCad hardware project for reading the oscillation of a metal string with nine DRV5055-family Hall-effect sensors, an ADS9324 simultaneous-sampling ADC, and a Teensy 4.0 controller.

## Current state

This repository is being initialized from scratch. This branch records the **power architecture, interface constraints, and preliminary candidate BOM**. It does not yet contain a KiCad schematic or PCB.

The first schematic increment is limited to power distribution:

1. 5 V USB-C sink input and its protection / input-current budget.
2. Nine individually bypassed DRV5055 sensor supply connections.
3. Teensy 4.0 VIN and 3.3 V supply interface.
4. ADS9324 AVDD_5V, AVDD_1V8, and IOVDD supply connections.
5. ADS9324 supply decoupling and reference bypass components.

Sensor analog outputs, ADC analog inputs, Teensy-to-ADC control/data signals, firmware assignments, and PCB layout are intentionally deferred.

## Candidate power domains

| Net | Candidate source | Loads | Current status |
|---|---|---|---|
| `+5V_SYS` | USB-C VBUS after input protection | Teensy VIN and downstream branches | Architecture candidate |
| `+5V_SENSOR` | Filtered branch from `+5V_SYS` | Nine DRV5055 devices | Architecture candidate |
| `+5V_ADC` | Filtered branch from `+5V_SYS` | ADS9324 AVDD_5V pins 26, 27, 56 | Architecture candidate |
| `+1V8_ADC` | TPS7A2018 candidate LDO from `+5V_SYS` | ADS9324 AVDD_1V8 pins 30, 51 | Candidate part, not approved |
| `+3V3_Teensy` | Teensy 4.0 regulator output | ADS9324 IOVDD pins 34, 47 | Load budget and noise validation open |
| `GND` | USB-C ground | All power and return domains | Common electrical reference; physical return layout deferred |

The ADS9324 accepts 1.8 V to 3.3 V on IOVDD. The Teensy 4.0 provides a 3.3 V output and PJRC specifies up to 250 mA for external use. Using that output is the current interface candidate; the combined Teensy and ADC 3.3 V load still needs a documented budget.

## Important unresolved decisions

- **USB source and input-current budget:** do not assume a 500 mA source limit or select a 500 mA resettable fuse until the complete worst-case current budget and USB-C source contract are established.
- **DRV5055 current:** TI's June 2026 Rev C datasheet contains conflicting supply-current evidence: Table 5-5 lists 3 mA typical / 5 mA maximum at 5 V, while Figure 5-13 visually reads about 6.1 mA near room temperature. Keep these as separate scenarios; do not average them or size the source from one without resolving the discrepancy.
- **Hall variant/package:** the A2/A3 sensitivity choice and orderable package are not locked. The sensor symbols/BOM must not silently assign a package.
- **Input protection:** fuse/PTC, TVS, reverse-current protection, connector and cable assumptions are not selected.
- **5 V branch filtering:** ferrite-bead values/topology are candidates only; verify voltage drop, load transient behaviour, and noise impact before selection.
- **Teensy 3.3 V margin:** verify the ADC IOVDD load and all other external 3.3 V loads against PJRC's 250 mA recommendation.
- **LDO thermal/current margin:** verify the TPS7A2018 load, input range, dissipation, capacitor requirements, and startup behaviour.
- **Footprints and mechanical details:** no package or footprint is released in this documentation-only increment.

## Teensy external-USB warning

The Teensy 4.0 normally connects VIN and VUSB. When this design powers Teensy VIN from the board's USB-C input while the Teensy's Micro-USB port is connected to a host, isolate VIN from VUSB using the Teensy's documented cuttable link. Do not connect both 5 V sources without that isolation. See [PJRC external power instructions](https://www.pjrc.com/teensy/external_power.html).

## Files

- [docs/power-architecture.md](docs/power-architecture.md) — power-tree candidate, pin-level ADS9324 support connections, and validation gates.
- [bom.csv](bom.csv) — preliminary candidate BOM with unresolved selections explicitly marked.

**This branch is not a fabrication release.** A KiCad schematic must be created and ERC-reviewed before the power design can be treated as an electrical implementation.
