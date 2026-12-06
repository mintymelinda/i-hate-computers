# USB-C and board power schematic

**Status:** first KiCad power-sheet implementation; awaiting full ERC and netlist validation.  
**Schematic:** [power-distribution.kicad_sch](../hardware/power-distribution.kicad_sch)

## Connections

- USB-C VBUS supplies +5V_SYS. CC1 and CC2 each have a 5.1 kΩ Rd resistor to GND.
- +5V_SYS powers nine DRV5055 VCC pins, Teensy 4.0 VIN, ADS9324 AVDD_5V pins and TPS7A2018 input/enable.
- Each DRV5055 has an individual 100 nF bypass capacitor. Its OUT pin is no-connect on this power-only sheet.
- TPS7A2018PDBVR generates +1V8_ADC for ADS9324 AVDD_1V8.
- Teensy 4.0 3V3 output supplies ADS9324 IOVDD (+3V3_IO).
- ADS9324 supply/reference support uses seven 100 nF supply-pin capacitors, one 1 µF bulk capacitor per rail, REFCAPA/REFCAPB 1 µF capacitors, REFIO 4.7 µF, REFM-to-GND, and exposed pad to GND.

## ADS9324 package pin mapping

- AVDD_5V: 26, 27, 56.
- AVDD_1V8: 30, 51.
- IOVDD: 34, 47.
- GND: 25, 33, 48, 55.
- REFM: 28, 53.
- REFCAPA: 52; REFCAPB: 29; REFIO: 54; REFSEL: 31; exposed thermal pad: EP.

## Open engineering checks

- The Type-C source current advertisement must be compatible with the total board consumption. No USB-PD negotiation, input fuse, TVS or reverse-current device is yet selected.
- DRV5055 Rev C operating-current table and typical graph disagree. Do not close the input budget from one figure alone.
- Verify 4.75 V minimum at ADS9324 AVDD_5V at worst-case source, cable and load.
- Check TPS7A2018 load/thermal margin and effective input/output capacitance.
- PJRC requires Teensy VIN/VUSB isolation before board VIN power is used simultaneously with Micro-USB programming.
- Component footprints, connector shield mapping and PCB routing remain deferred.

## Verification

CI runs KiCad 10.0.8 Docker ERC, netlist assertions and PDF export. ERC must pass with no severity suppressed.
