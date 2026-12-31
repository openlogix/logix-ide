# What every standard example shares

The rules every standard example follows, on every board. Each example's
own file (`<example>.md`) adds what it does. When the two disagree, the
example's file wins.

## Who it's for

Beginners opening their first project for a board, as with the Arduino
IDE's examples: the design should be short, plain and explained, and work
on the board as it comes, with no jumpers or add-ons.

## Files

A standard example is a Logix IDE project (the IDE's project model, CLAUDE.md:
Project on disk, `logix-ide.toml`):

| File | What it holds |
| --- | --- |
| `main.v` | The design, top module `main` |
| `pinout.<ext>` | The pin file, `<ext>` from the board's family (`constraint_extension`: `pcf`, `lpf`, `cst` or `xdc`) |
| `main_tb.v` | The testbench |
| `logix-ide.toml` | `# Logix IDE project settings.`, then `board`, `summary` and optional `notes` (see below), a `[serial]` table with `baud` when the example says, and the clock check (below; not in bare-minimum) |

`logix-ide.toml` names the board's default variant by leaving `[variant]`
out. `summary` is one line saying what the example does on this board,
such as "Blinks the green LED of the RGB LED about once a second."
`notes` is a list of lines, only for what someone must know before using
it on this board, such as "No clock works as shipped: the design uses the
FPGA's internal oscillator."; most examples have none.

**The clock check** (the user's rule, 2026-12-24) is on in every example but
bare-minimum: the file ends with `[clocks]` and `check = true`. Clocks go by
their targets as Logix Engine knows them, with its 20% margin; only when the
design has less to spare, `[clocks.targets]` gives the clock a smaller one,
the largest of 10, 5 or 0 it passes with some room (`clk = { margin = 10 }`).

## The board's data

Everything about the board comes from its `board-info.sh` entry (README.md,
Inputs):

- **Resources** (Logix Catalog's `docs/model.md`) give the ports: a
  resource's name is the port's name, one pin a plain port, several a
  vector, bit 0 first. An `rgb_led` is a 3-bit vector in its fields'
  order: `[0]` red, `[1]` green, `[2]` blue. An `led_matrix` is two
  ports: `<name>` with a bit per LED (its `leds`), and `<name>_colors`,
  `[0]` red, `[1]` green, `[2]` blue. A `uart` is a port per signal,
  `<name>_<field>`: `uart_tx` and `uart_rx` (and `uart_rts`,
  `uart_cts`).
- **Choosing resources** (the user's rule, 2026-12-06, for the debugger's
  `uart`; extended by Claude to every resource, kept): resources are
  selected by type (and fields, such as a clock's `mhz`), never by name,
  and the first that matches, in the board's order (`get_catalog`'s, its
  board file's within a type), is used: the first `uart` whatever its
  name, as Logix Engine's debugger does by default. Once chosen, a
  resource is referred to by its name (ports, `debug.toml`). Each
  example's file gives its own rules.
- **Only what works as shipped:** a resource with a `setup` requirement
  (such as a jumper) is never used.
- **Drives:** the board's `drive` requirements are in every example, and
  so are those of the resources it uses: each is an output port named by
  the drive's `name`, held at its `level`, with a comment giving its `why`.
- **`active`** says which level turns an LED on, or which level a pressed
  button gives. When it's missing, assume high, and add a note: "The
  LEDs' on level isn't known: if they're lit when they should be off,
  invert them."
- **`ai_hints`** on the board and on each resource used: follow them. They
  say what the other fields can't, such as an LED that must be driven
  through an FPGA primitive.
- **`user_notes`** on a resource the example uses: when it changes what
  the user sees, say so in `notes` (such as a board revision with another
  clock frequency, so the LED blinks at another rate).
- **Clocks:** a clock resource's `mhz` is its frequency. With no clock
  that works as shipped, use the FPGA's internal oscillator, if it has one
  the toolchain supports, and say so in `notes`.

## Boards that lose their serial port

An example that needs the board's serial port (`serial`, `serial-plot`,
`random-dice`, `mandelbrot`, `sd-card`, `debugger-demo`, `forth-engine`) is
only for boards where it works smoothly on macOS, Windows and Linux. Boards that use one single-channel FTDI chip (FT232H or
FT231X) for both programming and the serial port get none of them: on
Windows the port is gone while the WinUSB driver, which uploading needs, is
installed, and with iceprog on Linux it's gone after each upload until the
board is plugged in again. Today: the ULX3S boards, Icepi Zero, UPduino
v3.0 and v3.1, and VSDSquadron FPGA Mini. Their `uart` resource stays, for
users' own designs.

`serial` and `serial-plot` need the same from a board, so a board has both
or neither (the user's rule, 2026-12-27; a test in `examples.rs` checks it).
`random-dice` is on every one of them too (the user's request, 2026-12-28),
and so is `mandelbrot`, the Multiplier Wizard's example (2026-12-30), but on
two boards whose FPGAs have no DSP blocks: a multiplier in logic is too slow
for the Alchitry Cu's 100 MHz clock, and too large for the Tang Nano.
The ECP5 Evaluation Board has neither: its clock and its serial port reach
the FPGA only after a jumper is moved and two resistors are soldered.

## Pin file

- Every port of `main` is in it, and nothing else.
- Grouped by resource, in the order the ports are declared, each group
  under a comment naming the resource and what it is, such as
  `# rgb_led: RGB LED (active low).`
- A resource's `io_standard`, where the family's format has one (not
  iCE40).
- The clock's frequency where the toolchain reads it: ECP5 `FREQUENCY
  PORT`, and Xilinx `create_clock -period <ns> [get_ports {<clock>}]`
  right after the clock's pin line, with the period in ns to three
  decimals and no `-name` (CLAUDE.md: Clock constraint in Xilinx examples).
- The oscillator of `internal-oscillator` on Xilinx, a net and not a port, is
  the one exception to the first rule: its `create_clock` is in the file too.
- No pull or drive strength settings: the family's defaults.
- The first line says what the file is: `<comment> Pins of <board name>
  used by main.v.`

## Code

Examples are for people, often FPGA beginners, who learn from them (the
IDE's `CLAUDE.md`, Examples are for people): straightforward, very readable
code with useful comments. Plain, simple code over clever or compact code;
clear names; comments that say what each part does and why, in plain words,
without repeating the code. When readability and brevity conflict,
readability wins.

- Verilog-2005, two-space indents, lines of at most 80 characters (the user's
  rule, 2026-12-24: the editor's vertical line and Auto Format's default),
  comments included, broken where they read well. `usb_serial.v` is the one
  exception: most of it is somebody else's code, unchanged. A test in
  `examples.rs` checks every file.
- `main.v` starts with a comment: what the design does, on which board, in
  plain words. Each block has a short comment saying what it does and why.
- Ports are declared in the module header, one per line, each with a
  comment saying what's wired to it, such as `output led, // LED, lit
  when 0`.
- Time constants, such as a counter's width, are parameters, so the
  testbench can make them small.
- Outputs the design doesn't use, such as other LEDs, are held off.
- **Every register starts at 0** (Open Logix's rule for generated HDL code,
  in the website repo's `CLAUDE.md`, Generated HDL code), in its
  declaration (`reg [7:0] count = 8'd0;`), and the design is written so
  that 0 is its resting state: some FPGAs, such as the iCE40, can only
  start a register at 0 (the build fakes other values with hidden
  inverters). A value that must rest at 1, such as a serial line that
  idles high, is made by logic from registers at 0 (`assign tx = ready ?
  1'b1 : bits[0];`), or stored the other way round (a button's "pressed",
  not its pin level). The first file that does this says why, once, in a
  comment. No reset: the FPGA loads these values when it starts. This is
  for the design only, not testbenches.
- **No reads past the end** of a constant or a memory, even when the value
  isn't used then: an index that runs past the end (such as a character
  counter after the last character) goes back to the start instead, so no
  signal of the design is ever x in a simulation, where beginners take red
  x for errors.
- **The design meets its clock:** the build's max clock (Fmax, in the
  build report) is at or above the frequency each clock really runs at,
  the board's clock or a PLL's output, in the plain build and in a debug
  build. nextpnr's own pass mark can't be trusted for this: on iCE40 and
  Gowin it checks against 12 MHz whatever the clock. Logix Engine's clock
  check does it for the plain build; a debug build isn't checked.
- FPGA primitives only where needed (an internal oscillator, or what an
  `ai_hints` line asks for), each in a module of its own file only when
  that makes `main.v` clearer.
- A primitive the simulator has no behavior for (the toolchain's
  simulation models make it a black box, such as iCE40's `SB_HFOSC` and
  `SB_RGBA_DRV`) is used under `` `ifdef SYNTHESIZE `` (defined in builds,
  not in tests and simulations), with a few lines of equivalent behavior
  under `` `else ``, commented as simulation only, so the testbench sees
  what the board does: an internal oscillator's clock at its frequency,
  an LED driver's pads at the levels that light or darken the LEDs.

## Testbench

`main_tb.v` follows Logix Engine's guidelines (its docs/tool-api.md,
Writing testbenches) and the IDE's convention: failures are reported with
an `EXPECT_EQ(value, wanted)` macro that calls `$error` with both values. Its
`$error` must stay on the macro's first line: the simulator counts a macro's
lines, so further down it would report a failed check on the wrong line. Its
parameters' names must not be words of its message, where the simulator would
replace them too.

- `` `timescale 1ns / 1ps ``, module `main_tb`, the design instantiated as
  `dut`, with small parameters so the run is short.
- A clock, when the design has a clock input, at the board's frequency
  (half period in ns, rounded to the picosecond).
- `$dumpvars(0, main_tb)` first, and `$finish` last, after
  `$display("End of simulation")`.
- Every variable declared in the module (not inside a task) starts with
  a value that makes sense for it, any value (only the design's registers
  must start at 0), so none shows as x at the start of the waveform.
- Checks for what the example promises, each with a comment.
- A comment showing where the user adds their own checks.

## Waveform view

Most examples have no `.view` file (the user's decision, 2026-11-10):
Simulate opens the waveform viewer's
default view for the testbench, its own signals in the order it declares
them, which the engine may improve over time. So declare the signals worth
seeing first in the testbench, in a useful order. A view the user changes
in the Waveforms window is the user's, and stays.

`serial` has a view for its testbench (the user's
decision, 2026-11-22: its signals are many, and a beginner learns more
from them grouped by what the design does): `<testbench>.view`, the
viewer's JSON, `{"version": 1, "rows": [...]}` with only rows (signals by
full path, with `show_as` and `color`, and groups), so it opens on the
whole run. Characters show as `ascii`, counts as `dec`. Its example files
say how each is made. Colors cycle 1 to 6 down the signal rows, groups
skipped, as the viewer's own default view colors them, so neighboring
signals always differ (the user's request, 2026-11-22: one color per group
made a group's many signals hard to tell apart).

`rgb-fade` has a view for each testbench too (the user's request,
2026-11-24): the same format, so Simulate opens on the gamma curve, its
input and output drawn as analog lines (`"analog": true` with `show_as`
`dec`). Its example file says how each is made.
