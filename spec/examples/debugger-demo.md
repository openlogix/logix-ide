# debugger-demo

The debugger's own example: an LED breathes (fades up and down), and
Project > Debug (the bug button) shows the fade as it runs on the board and
drives some of its nets, with a Debug setup (`debug.toml`) that comes with
the example. It's the example the docs send people to for a first try of
the debugger.

## Applies to

Boards that can run the debugger as shipped: a `uart` resource (the
debugger's link to the computer, COMMON.md: only what works as shipped), a
clock (a `clock` resource) and an LED (a `leds` or `rgb_led` resource),
whose serial port stays available after an upload on every platform
(COMMON.md, Boards that lose their serial port).
Other boards get no `debugger-demo`. The other standard examples have no
`debug.toml`.

## Choices

- **The clock:** the clock resource with the lowest frequency, then the
  first in the board's order.
- **The UART:** the first `uart` resource, whatever its name,
  written by name in `debug.toml`.
  The design doesn't use it: the debugger adds its ports in a debug build.
- **The LED resource:** the first `leds` resource; with none, the
  first `rgb_led`.
- **What breathes:** bit 0 of a `leds` resource; the green color of an RGB
  LED. The resource's other LEDs and colors are held off.

## Files

Besides COMMON.md's files, `debug.toml`, the Debug setup. No `.view` file.

`main.v`, `main_tb.v` and `debug.toml` follow the reference in
[`debugger-demo/reference/`](debugger-demo/reference/), the Alhambra II's: the
same text, names, sections and comments on every board, changed only where
Per board, below, says. So every board's example reads the same, and a
change to the example is made in the reference first. The reference is the
spec's, not an example: when the Alhambra II's own example is written, it
comes out the same.

## Ports

The clock and the whole LED resource, nothing else (no `uart` ports: the
debugger adds them).

## Design

Each part in a block with a comment, as in the reference:

- **Speed:** `speed`, a wire set from the parameter `SPEED` (22), which the
  debugger drives. A timer of `TIMER_BITS` bits adds `speed` every clock
  cycle; its overflow, `step`, steps the fade.
- **The fade:** `level` (8 bits) goes from 0 up to 255 and back, one step
  at a time; `direction` says which way. `reverse`, a wire at 0 that the
  debugger pulses, turns it around at once.
- **Brightness:** `intensity`, a constant wire, the LED's top brightness
  (255, full; a quarter on an RGB LED, Per board); `brightness` is `level`
  squared, scaled by `intensity` (each divided by 256), so the fade looks
  even to the eye. Each multiplication has a clock cycle of its own
  (`squared` and `brightness` are registers), since both in one cycle are
  too slow at 100 MHz on the ECP5 Versa; `brightness` follows `level` two
  clock cycles later. The debugger doesn't drive `intensity`: driving a
  constant turns the scaling into a real multiplier, which slows the debug
  build's clock by about half.
- **PWM:** `pwm_count` counts clock cycles; `pwm` is 1 while `pwm_count` is
  below `brightness`, and lights the LED.

`speed` and `reverse` are wires at constant values, there for the
debugger to drive; its drives on `pwm` and `brightness` override
what the design gives them.

## Testbench

As the reference: `SPEED` 128 and `TIMER_BITS` 8, so the fade steps every 2
clock cycles, and a second instance, `fast`, at `SPEED` 255 (its LED port
left unconnected). No `force` or `release`: Verible, the editor's parser,
rejects them on a hierarchical name ending in an array method's name, such
as `dut.reverse`
([chipsalliance/verible#2664](https://github.com/chipsalliance/verible/issues/2664)), so the nets the Debugger drives keep the design's values.
It checks:

- at first the fade is at 0, going up, and the LED (and every other LED or
  color) is off;
- `fast` takes 10 steps in 10 clock cycles;
- it turns at 255 and again at 0;
- two clock cycles after level reaches 254, `brightness` is 251 (full intensity; 63 at a quarter);
- over 256 clock cycles from level 200, the LED is lit as many clock cycles
  as `pwm_count` was below `brightness`;
- the other LEDs or colors are held off.

`reverse` isn't checked: only the Debugger drives it.

## debug.toml

The reference's, the same on every board but for the uplink (Per board):
`clock` names the clock port, and `uplink` the UART resource. Its drives
are `main.pwm`, `main.brightness`, `main.speed` and `main.reverse`; its
watches `main.speed`, `main.level`, `main.brightness` and
`main.direction`; then its `[panel]`.

## Per board

What changes from the reference, and nothing else (the reference's values
in parentheses):

- **Board name** in the first line of `main.v` ("Alhambra II"): the
  board's `name`, without a leading "The" ("for the Go Board"; the pin
  file keeps the name whole).
- **Clock:** the port's name is the clock resource's (`clk`, in all
  three files), its comment gives its frequency ("12 MHz clock"), and:
  - `TIMER_BITS` (21): the width that brings the breath at speed 1,
    512 × 2^`TIMER_BITS` / the clock's frequency in Hz, nearest to 88
    seconds (22 at 25 and 27 MHz, 24 at 100 MHz);
  - the breath in `SPEED`'s comment ("about 89 / speed seconds"): that
    number of seconds, rounded (86 at 25 and 100 MHz, 80 at 27 MHz);
  - the PWM's rate ("about 47,000 times a second"): the frequency / 256,
    rounded to the thousand;
  - the testbench's clock: its comment ("The board's 12 MHz clock: a
    period of 83.333 ns.") and the half period (`#41.667`: 500 / MHz ns,
    three decimals).
- **LED,** by the LED resource. The texts, exactly (each in the
  reference's place):

  | | `leds`, `<n>` LEDs, active high (the reference) | One LED, active low | One LED, active high | `rgb_led`, active low |
  | --- | --- | --- | --- | --- |
  | Top comment, second line | "LED 0 breathes; click Debug (the bug button) to watch the fade as it" | "The LED breathes; click Debug ..." | "The LED breathes; click Debug ..." | "The RGB LED breathes in green; click Debug (the bug button) to watch the" / "fade as it runs on the board and drive some of its nets." |
  | Port | `output [7:0] led    // LEDs 0 to 7, lit when 1` | `output led          // LED, lit when 0` | `output led          // LED, lit when 1` | `output [2:0] rgb_led   // RGB LED: [0] red, [1] green, [2] blue, lit when 0` |
  | End of `main.v` | "pwm lights LED 0." `assign led[0] = pwm;`, then "The other LEDs are held off." `assign led[<n-1>:1] = <n-1>'b0...0;` | "pwm lights the LED. The LED lights at 0, so pwm is inverted." `assign led = !pwm;` | "pwm lights the LED." `assign led = pwm;` | `green_on`, `red_on`, `blue_on` (pwm, 0, 0), then the LED driver the resource's `ai_hints` name, as rgb-fade.md says (on the iCE40 UltraPlus, `SB_RGBA_DRV` with `CURRENT_MODE("0b1")` and `"0b000001"` on each pad, the pads in the board's order), and its simulation model |
  | Testbench wire | `wire [7:0] led;` | `wire led;` | `wire led;` | `wire [2:0] rgb_led;` |
  | Testbench, `lit`'s comment | "Clock cycles LED 0 was lit, out of 256." | "Clock cycles the LED was lit, out of 256." | "Clock cycles the LED was lit, out of 256." | "Clock cycles the LED's green was lit, out of 256." |
  | Testbench, the PWM check's comment | "LED 0 is lit as many clock cycles as" | "the LED is lit as many ..." | "the LED is lit as many ..." | "the LED's green is lit as many ..." |
  | Testbench, first check | `` `EXPECT_EQ(led, 8'b00000000) `` | `` `EXPECT_EQ(led, 1'b1) `` | `` `EXPECT_EQ(led, 1'b0) `` | `` `EXPECT_EQ(rgb_led, 3'b111) `` |
  | Testbench, counting | `if (led[0] == 1'b1)` | `if (led == 1'b0)` | `if (led == 1'b1)` | `if (rgb_led[1] == 1'b0)` |
  | `intensity` | `8'd255`, "255 is full." | the same | the same | `8'd64`, "64 is a quarter." |
  | Testbench, brightness check | "At the top, at full intensity: 254 * 254 / 256 is 252, and" / "252 * 255 / 256 is 251." `8'd251` | the same | the same | "At the top, a quarter of the intensity gives a quarter of the" / "brightness: 254 * 254 / 256 is 252, and a quarter of it 63." `8'd63` |
  | Testbench, held off | "The other LEDs are held off." `` `EXPECT_EQ(led[<n-1>:1], <n-1>'b0...0) `` | none | none | "Red and blue are held off." `` `EXPECT_EQ(rgb_led[0], 1'b1) `` and `` `EXPECT_EQ(rgb_led[2], 1'b1) `` |

  The port's name is the resource's. For a `leds` resource, its `<n>` sets
  the vector's width and "LEDs 0 to <n-1>". The LED port's comment starts
  at the column the clock's does, or one space after a longer port
  (`output [15:0] leds  //`). A `leds` resource without `active` is taken
  as active high, with COMMON.md's note in `logix-ide.toml`. An LED level
  the table doesn't cover (several `leds` active low, an `rgb_led` without
  a driver) isn't in this spec yet: say so, and fix the spec first.
- **Baud,** when the UART's `ai_hints` set it: `debug.toml`'s `uplink`
  gets `baud = <speed>`, with a comment line above it giving the hints'
  reason in short ("# <reason>."). No board's hints set one today.
- **Pin file:** COMMON.md's rules: the clock (`<clock>: <MHz> MHz clock.`,
  with COMMON.md's frequency line for ECP5 and Xilinx), then the LED
  resource (`<name>: LEDs 0 to <n-1> (active <level>).`, `<name>: LED
  (active <level>).`, or `<name>: RGB LED (active <level>; on the RGB LED
  driver pads).` when its `ai_hints` say so), in serial.md's per-family
  formats. No `uart` pins: the debugger takes them from the board.

## Adding a board

A board with a `uart` resource (serial.md, Adding a board), a clock and an
LED gets it with the other examples: run the prompt (README.md) for
`debugger-demo` and the board, then the checks, and try Debug on the board.
If the board doesn't fit Per board, say what's missing and fix this spec
first.

## logix-ide.toml

`summary`: "Demonstrates the use of the debugger." Notes only as COMMON.md
says, such as an `rgb_led`'s `user_notes` on swapped colors, or the note
on an unknown LED level.
