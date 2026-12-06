# Power architecture — first schematic increment

**Status:** preliminary design contract; not yet a KiCad schematic or validated circuit.  
**Scope:** board-level 5 V input and power distribution only. All sensor signal, ADC analog input, ADC digital interface, and firmware signal connections are deferred.

## 1. Functional boundary

The board receives nominal 5 V from a USB-C source. The first schematic page is to distribute that input to:

- Nine DRV5055 Hall sensors.
- Teensy 4.0 VIN.
- ADS9324 5 V analog supply.
- A regulated 1.8 V analog supply for the ADS9324.
- ADS9324 digital I/O supply from the Teensy 4.0 3.3 V output.

No other power rails are implied. Signal wiring is explicitly outside this increment.

## 2. Candidate power tree

```text
USB-C VBUS (nominal 5 V)
       |
       +-- CC1 -- 5.1 kΩ -- GND
       +-- CC2 -- 5.1 kΩ -- GND
       |
  [input protection / current limit: TBD]
       |
     +5V_SYS
       |
       +-------------------------------> Teensy 4.0 VIN
       |
       +-- [branch filter: TBD] ------> +5V_SENSOR
       |                                  |
       |                                  +--> DRV5055 #1 VCC + 100 nF
       |                                  +--> DRV5055 #2 VCC + 100 nF
       |                                  +--> ...
       |                                  +--> DRV5055 #9 VCC + 100 nF
       |
       +-- [branch filter: TBD] ------> +5V_ADC
       |                                  +--> ADS9324 AVDD_5V pins
       |                                  +--> local 100 nF per supply pin
       |                                  +--> local 1 µF bulk
       |
       +-------------------------------> TPS7A2018 candidate LDO
                                          |
                                        +1V8_ADC
                                          +--> ADS9324 AVDD_1V8 pins
                                          +--> local 100 nF per supply pin
                                          +--> local 1 µF bulk

Teensy 4.0 3V3 output -----------------> ADS9324 IOVDD pins
                                          +--> local 100 nF per supply pin
                                          +--> local 1 µF bulk

All grounds and both ADS9324 REFM pins -> GND
ADS9324 exposed thermal pad -----------> GND
```

The branch filters are not selected. Do not add ferrite beads by habit: validate DC drop, transient response, bead impedance under DC bias, and whether the split meaningfully improves sensor/ADC noise before choosing them.

## 3. USB-C sink

- Use a USB-C receptacle wired as a 5 V sink, not as a USB-PD source or negotiated-PD sink.
- Fit one 5.1 kΩ Rd resistor from CC1 to GND and one 5.1 kΩ Rd resistor from CC2 to GND.
- The source-current capability must be established from the actual Type-C source contract. Do not infer a guaranteed 500 mA supply from the connector alone.
- Input fuse/PTC, TVS, reverse-current blocking, inrush and bulk capacitance remain open design choices.
- The power-entry circuit must preserve the ADS9324 AVDD_5V operating range at the device pins under worst-case source tolerance and load.

## 4. DRV5055 power

Each of the nine DRV5055 instances receives the same nominal 5 V rail and an individual local 100 nF ceramic bypass capacitor.

**Current budget is not closed.** The project's DRV5055 Rev C evidence audit records two conflicting statements in TI's June 2026 datasheet:

- Table 5-5: 3 mA typical / 5 mA maximum per device at 5 V, at B = 0 mT.
- Figure 5-13: approximate visual graph reading of about 6.1 mA per device near room temperature, not a guaranteed limit.

For nine sensors those scenarios are 27 mA typical / 45 mA maximum from the table and approximately 54.9 mA from the room-temperature graph reading. Preserve these as separate source interpretations. They are not a complete board current budget and cannot size the USB input, fuse, or regulator. See [the project's DRV5055 supply-current evidence audit](https://github.com/mintymelinda/midi-pickup/blob/main/docs/stage3-drv5055-supply-current.md).

DRV5055 sensitivity suffix and package remain open. A2 versus A3 is not resolved; package/footprint assignment is intentionally omitted.

## 5. Teensy 4.0 supply interface

- `+5V_SYS` supplies the Teensy VIN pin.
- The Teensy's 3.3 V regulator output is a candidate source for ADS9324 IOVDD.
- PJRC recommends no more than 250 mA external load from the Teensy 3.3 V output. Confirm the full load budget before relying on this source.
- The Teensy 4.0 normally connects VIN to VUSB. If the Teensy Micro-USB port is connected to a PC while VIN is supplied by the board's USB-C source, isolate the VIN/VUSB link using the documented cuttable pads first. Otherwise the board's 5 V may back-feed the host USB connection.

References: [PJRC Teensy 4.0](https://www.pjrc.com/store/teensy40.html) and [PJRC external power instructions](https://www.pjrc.com/teensy/external_power.html).

## 6. ADS9324 supply and reference pins

Package: TI ADS9324, 64-pin RSK VQFN, 8 mm × 8 mm. Pin numbers below are from TI datasheet SBASB22, December 2025.

| Pin(s) | Pin name | Candidate connection |
|---:|---|---|
| 26, 27, 56 | AVDD_5V | `+5V_ADC` |
| 30, 51 | AVDD_1V8 | `+1V8_ADC` |
| 34, 47 | IOVDD | Teensy `+3V3_Teensy` |
| 25, 33, 48, 55 | GND | GND |
| 28, 53 | REFM | GND; connect close to ADC |
| 52 | REFCAPA | 1 µF low-ESR X7R capacitor to REFM pin 53 |
| 29 | REFCAPB | 1 µF low-ESR X7R capacitor to REFM pin 28 |
| 54 | REFIO | 4.7 µF ceramic capacitor to REFM pin 53 for internal reference mode |
| — | Exposed thermal pad | GND |

TI specifies 0.1 µF local bypassing for each supply pin, together with a 1 µF capacitor per supply rail. Place each 0.1 µF capacitor at its associated supply pin in the eventual PCB layout. Reference capacitors are separate from supply-decoupling capacitors.

For internal 4.096 V reference operation, REFSEL pin 31 is high; REFIO is the internal reference output and receives 4.7 µF to REFM. The final schematic should make the selected mode unambiguous. No external reference IC is included in this scope.

TI states there is no required power-up sequence among AVDD_5V, AVDD_1V8 and IOVDD. The recommended operating ranges must still be met independently:
- AVDD_5V: nominal 5 V.
- AVDD_1V8: nominal 1.8 V.
- IOVDD: 1.8 V to 3.3 V.

See [TI ADS9324 datasheet SBASB22](https://www.ti.com/lit/ds/symlink/ads9324.pdf), particularly the pin-function table and Sections 7.3.6 and 9.3.

## 7. Candidate 1.8 V LDO

TPS7A2018PDBVR is retained as a candidate, not an approved regulator selection.

TI specifies the TPS7A20 family for 300 mA output, 1.6 V to 6.0 V input, 7 µVrms output noise, and a minimum 1 µF ceramic output capacitor. The 1.8 V fixed-output variant is a plausible way to derive `+1V8_ADC` from `+5V_SYS`.

Before schematic release, confirm:
- ADS9324 AVDD_1V8 current under all operating modes and startup.
- LDO junction-temperature rise at worst-case ambient and board conditions.
- Input and output capacitor effective capacitance under DC bias and temperature.
- EN pin state and power-up behaviour.
- Input tolerance and transient headroom.

References: [TPS7A2018PDBVR product page](https://www.ti.com/product/TPS7A20/part-details/TPS7A2018PDBVR) and [TPS7A20 datasheet](https://www.ti.com/lit/ds/symlink/tps7a20.pdf).

## 8. Validation gates before schematic is called complete

- [ ] Confirm the exact USB-C receptacle and pin numbering.
- [ ] Establish source capability and full-board input-current budget; resolve or explicitly bound the DRV5055 current discrepancy.
- [ ] Select input overcurrent and transient protection from that budget and the source/cable threat model.
- [ ] Decide whether the two 5 V branch filters are needed and model their DC/transient behaviour.
- [ ] Confirm Teensy 3.3 V load margin with ADS9324 IOVDD.
- [ ] Verify TPS7A2018 load, dissipation, output tolerance and capacitors.
- [ ] Draw every power connection and local bypass capacitor as an actual electrical connection, not just text labels.
- [ ] Assign explicit power pins for all ICs and check all unused pins.
- [ ] Run KiCad ERC and review all power flags/no-connects.
- [ ] Open the project in KiCad and confirm there are no automatic repair prompts.
- [ ] Keep the signal/data interface and PCB out of this increment.
