# i-hate-computers

KiCad project for reading metal-string oscillation with nine DRV5055-family Hall-effect sensors, an ADS9324 simultaneous-sampling ADC, and a Teensy 4.0.

## Current schematic

[hardware/power-distribution.kicad_sch](hardware/power-distribution.kicad_sch) contains the first electrical implementation: USB-C 5 V input, nine independently bypassed Hall sensor power connections, Teensy 4.0 power interface, ADS9324 5 V / 1.8 V / 3.3 V rails, local supply bypass capacitors and reference support capacitors.

Sensor outputs, ADC analog inputs, Teensy GPIO, ADC control/data lines and PCB layout are intentionally deferred.

## KiCad Docker CI

CI runs inside the official KiCad 10.0.8 image `kicad/kicad:10.0.8`. It performs full-severity ERC, exports the KiCad XML netlist, checks required power connections, and exports a review PDF.

Local commands (KiCad 10.0.8):

    mkdir -p build/kicad
    kicad-cli sch erc --severity-all --exit-code-violations --format report --output build/kicad/erc.rpt hardware/power-distribution.kicad_sch
    kicad-cli sch export netlist --format kicadxml --output build/kicad/power-netlist.xml hardware/power-distribution.kicad_sch
    python3 scripts/check_power_netlist.py build/kicad/power-netlist.xml
    kicad-cli sch export pdf --black-and-white --output build/kicad/power-distribution.pdf hardware/power-distribution.kicad_sch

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
