# i-hate-computers

KiCad hardware project for reading a metal string's oscillation with nine DRV5055-family Hall-effect sensors, an ADS9324 simultaneous-sampling ADC, and a Teensy 4.0 controller.

## Current schematic increment

The active schematic is hardware/power-distribution.kicad_sch. It is a power-only first pass:
- USB-C 5 V sink with CC1/CC2 Rd resistors and a candidate resettable fuse.
- Shared 5 V supply for nine DRV5055 sensors, Teensy 4.0 VIN, and ADS9324 AVDD_5V.
- Nine individual 100 nF DRV5055 bypass capacitors.
- TPS7A2018PDBVR 1.8 V LDO for ADS9324 AVDD_1V8.
- Teensy 4.0 3.3 V output for ADS9324 IOVDD.
- ADS9324's seven per-supply-pin 100 nF bypass capacitors, one 1 µF bulk capacitor per rail, and reference capacitors.

ADC analog inputs, DRV5055 OUT signals, Teensy GPIO, ADC controls/data, and PCB layout are intentionally deferred.

## Build and validation

CI uses the official KiCad Docker image kicad/kicad:10.0.8:
1. Run full-severity schematic ERC and fail on violations.
2. Export the KiCad XML netlist and check the intended power connections.
3. Export a black-and-white schematic PDF as a review artifact.

Run the same checks locally with KiCad 10.0.8:

    mkdir -p build/kicad
    kicad-cli sch erc --severity-all --exit-code-violations --format report --output build/kicad/erc.rpt hardware/power-distribution.kicad_sch
    kicad-cli sch export netlist --format kicadxml --output build/kicad/power-netlist.xml hardware/power-distribution.kicad_sch
    python3 scripts/check_power_netlist.py build/kicad/power-netlist.xml
    kicad-cli sch export pdf --black-and-white --output build/kicad/power-distribution.pdf hardware/power-distribution.kicad_sch

## Electrical assumptions still requiring review

- USB-C source must be a 5 V Type-C source advertising adequate current; confirm loaded voltage at J1. The board has no USB-PD negotiation or input-current sensing.
- F1's 0.75 A hold PTC is a candidate, not a final selection.
- The DRV5055 Rev C datasheet contains conflicting supply-current evidence: Table 5-5 gives 5 mA maximum at 5 V, while Figure 5-13 visually reads about 6.1 mA near room temperature and about 6.5 mA at 120°C. Keep both scenarios until TI clarifies.
- ADS9324 maximum-throughput supply currents are 35 mA from AVDD_5V, 38 mA from AVDD_1V8 and 10 mA from IOVDD. The Teensy's recommended external 3.3 V load limit is 250 mA; the ADC IOVDD load is within it, but other future 3.3 V loads must be included.
- Verify the 5 V rail remains at least 4.75 V at ADS9324 AVDD_5V pins after connector, PTC and wiring drops.
- Verify TPS7A2018 thermal margin, effective capacitor values under bias, USB input protections, and the overall worst-case load budget before release.
- Before simultaneously using the board's USB-C power and the Teensy's Micro-USB programming connection, isolate Teensy VIN from VUSB according to PJRC's instructions.

## References

- TI ADS9324 datasheet SBASB22: https://www.ti.com/lit/ds/symlink/ads9324.pdf
- TI DRV5055 Rev C datasheet SBAS640C: https://www.ti.com/lit/ds/symlink/drv5055.pdf
- TI TPS7A20 datasheet SBVS338H: https://www.ti.com/lit/ds/sbvs338h/sbvs338h.pdf
- PJRC Teensy 4.0 external power: https://www.pjrc.com/teensy/external_power.html

This is not a fabrication release. The KiCad power schematic must pass ERC and the netlist assertions in CI, then be reviewed before component footprints or PCB work begin.
