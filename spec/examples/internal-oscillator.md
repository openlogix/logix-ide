# internal-oscillator

Lights blink once a second, one from the FPGA's own oscillator and one from
the board's clock: they start together and drift apart, since the oscillator's
frequency is only approximate. It shows the Internal Oscillator Wizard, and why
a design that needs exact times uses the board's clock. (The user's decision,
2026-12-28, on Claude's proposal.)

## Applies to

Boards whose FPGA has an oscillator the Internal Oscillator Wizard can use
(every family but iCE40 HX and LP, and GW5A), with a `leds`, `rgb_led` or
`led_matrix` resource. The Tang Primer 20K Lite uses the 7-segment display
PMOD its `blinky` uses.

## Choices

- **The clock and the LEDs:** `blinky`'s.
- **Two LEDs or more:** LED 0 is the oscillator's, LED 1 the board's clock's.
  On the display, they're segments A and D.
- **An RGB LED:** green is the oscillator's, red the board's clock's, so the
  LED is yellow while they agree.
- **One LED, or no board clock that works as shipped:** the oscillator's
  alone, on the LED, LED 0 or the RGB LED's green, and the design has no clock
  port.

## Design

- **The oscillator:** `oscillator`, made by the Wizard in `wizards.sv` with its
  default frequency for the board. Its clock is `oscillator_clk`.
- **The blinks:** a counter on each clock, whose light changes every
  `OSCILLATOR_HALF` or `CLOCK_HALF` cycles (parameters): half a second. The two
  clocks share no signals, so nothing needs a synchronizer.
- **The LEDs:** as in `blinky`, its RGB LED driver included.

## Pin file

`blinky`'s, without the clock when the design has none. On Xilinx FPGAs it ends
with a `create_clock` for the net `oscillator_clk`, at the oscillator's
fastest speed (the line the Wizard's module gives in its comment): nextpnr
warns about a clock that has none.

## Testbench

With both parameters 4: each light is off for 4 cycles of its own clock, on
for 4, then off. Checks the LEDs that stay off and the drives once. The checks
count each clock's own cycles, never time. No `.view` file.
