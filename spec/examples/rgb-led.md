# rgb-led

The RGB LED shows red, then green, then blue, then goes off, about a
second each, and starts again: proof that each color of the LED works and
is wired where the board says. A simple first step before `rgb-fade`'s PWM.
(The user's design, 2026-12-09.)

## Applies to

Boards with an `rgb_led` resource and a clock (a `clock` resource, or the
FPGA's internal oscillator), both working as shipped. Other boards get no
`rgb-led`. A WS2812-style addressable LED (one data pin) isn't an
`rgb_led` and doesn't count.

## Choices

- **The clock:** the clock resource with the lowest frequency, then the
  first in the board's order. With none, the FPGA's internal oscillator
  (COMMON.md: Clocks), set to a frequency it documents, which the design
  and `notes` state.
- **The LED:** the first `rgb_led` resource.

## Ports

The clock (unless it's the internal oscillator), the whole RGB LED, and
the drives (COMMON.md). Nothing else.

## Design

- **The timer:** a free-running counter, `counter`, of `N + 2` bits counts
  clock cycles. `N` is a parameter: the smallest width with 2^N at least
  the clock's frequency in Hz, so each step lasts between one and two
  seconds, such as 24 at 12 MHz. The counter starts at 0.
- **The step:** `step`, the counter's top 2 bits: 0 red, 1 green, 2 blue,
  3 off. Each color is lit alone, the others off.
- **The LED:** through the LED driver the board's `ai_hints` name, as in
  `rgb-fade` (on the iCE40 UltraPlus, `SB_RGBA_DRV` with
  `CURRENT_MODE("0b1")`, half current, and the lowest current,
  `"0b000001"`, on each pad: 2 mA), with the pads in the board's order and
  a simulation model (COMMON.md, Code); otherwise straight to the pins,
  following `active`.
- **The brightness:** every board's LED is dimmed by PWM, since fully on
  it's hard on the eyes, to the same per-color tops as `rgb-fade`'s
  (`RED_MAX`, `GREEN_MAX`, `BLUE_MAX`, 12-bit parameters, in steps out of
  4096, with `rgb-fade`'s values for the board), so both examples peak
  alike on every board (the user's decision, 2026-12-10, replacing the
  1/16 dimming of ultra-bright LEDs only, 2026-12-09). A free-running
  12-bit counter `pwm`, starting at 0, apart from the timer; `top` is the
  step's color's top, and each color is lit only while `pwm < top`. The
  header comment says the LED is dimmed, and why.

## Testbench

With `N` set to 2: red alone for the first 4 clock cycles, then green
alone, then blue alone, then all off, then red again. Checks each step's
LED in its middle, then runs to 32 cycles (two rounds); `pwm` stays
below every top in those cycles, so each color is lit all through its
step, which a comment says. Held outputs
(drives) checked once. No `.view` file.

## logix-ide.toml

`summary`: "Shows red, green and blue on the RGB LED, then off, about a
second each." Notes as COMMON.md says, and, on a board whose `rgb_led` has
`user_notes` that change which color shows, that.
