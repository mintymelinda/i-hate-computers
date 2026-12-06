# Power distribution schematic

**Status:** initial KiCad schematic candidate; signal/data pins intentionally deferred.  
**Schematic:** [power-distribution.kicad_sch](../hardware/power-distribution.kicad_sch)

## Power tree

- USB-C Type-C sink input, two 5.1 kΩ CC pull-down resistors, input PTC candidate and input decoupling.
- +5V_SYS feeds all nine DRV5055 VCC pins, Teensy 4.0 VIN, ADS9324 AVDD_5V and TPS7A2018 input/enable.
- TPS7A2018PDBVR generates +1V8_ADC for ADS9324 AVDD_1V8.
- Teensy 4.0 3V3 output generates +3V3_IO for ADS9324 IOVDD.
- ADS9324 GND and REFM pins and exposed thermal pad are connected to GND.
- Each DRV5055 has its own 100 nF supply bypass capacitor.
- ADS9324 has one 100 nF capacitor per supply pin (3× AVDD_5V, 2× AVDD_1V8, 2× IOVDD), one 1 µF capacitor per rail, and the TI reference bypass network.

## Pin-level details

The ADS9324 symbol uses the TI RSK VQFN package pin numbers:
- AVDD_5V: 26, 27, 56.
- AVDD_1V8: 30, 51.
- IOVDD: 34, 47.
- GND: 25, 33, 48, 55.
- REFM: 28, 53.
- REFCAPA: 52; REFCAPB: 29; REFIO: 54; REFSEL: 31; exposed thermal pad: EP.

The TPS7A2018 DBV pinout is 1 IN, 2 GND, 3 EN, 4 NC, 5 OUT. EN is tied to +5V_SYS. Input and output capacitors are 1 µF; ensure effective output capacitance remains at least 0.47 µF.

Each DRV5055 symbol uses the SOT-23 pinout 1 VCC, 2 OUT, 3 GND. OUT is intentionally marked no-connect here because data wiring is the next increment.

The Teensy symbol is a power-only interface. VIN, 3V3 and GND are shown; all GPIO and USB signals are absent. The Teensy 3V3 pin is not back-driven.

## Power and safety caveats

- This sheet is not a PCB-ready release. Connector footprint, shield termination, PTC selection, TVS/ESD protection and exact capacitor packages remain open.
- The USB Type-C source must advertise and supply adequate current. No USB-PD negotiation or CC current monitor is present.
- Confirm at least 4.75 V at ADS9324 AVDD_5V pins under load and after all connector/PTC/wiring drops.
- TI's June 2026 DRV5055 Rev C supply-current table/graph disagreement remains open and affects the final 5 V input budget.
- PJRC requires VIN/VUSB isolation before powering Teensy VIN externally while using the Teensy USB connector.

## Reproducible checks

The CI workflow runs KiCad 10.0.8 full-severity ERC, exports the netlist, runs scripts/check_power_netlist.py, and produces the review PDF. The netlist assertions check every sensor supply connection and every ADS9324 supply/reference return.
