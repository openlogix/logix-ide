# macros

Shows a project's macros (Project > Project Settings…, Macros): a blinking
LED whose on and off times are two of them, `ON_MS` and `OFF_MS`, in
milliseconds (the user's request, 2026-12-24). It's an example of its own:
`blinky` stays the simplest first design, with no macros.

## Applies to

Every board with a `blinky`, a hand-written one too.

## Choices, ports and pin file

The board's `blinky`'s, unchanged: its clock, its LED, how the LED is
driven, its held outputs and its pins. So for this example the board's
`blinky` is an input too (an exception to README.md, Inputs), and when
that changes, this one is written again from it.

## Design

One parameter, `CYCLES_PER_MS`, the clock's cycles in a millisecond. In place
of `blinky`'s counter:

- `cycles`, 17 bits (enough for 131 MHz), counts the cycles of a millisecond.
- `ms`, 16 bits, counts the milliseconds of a blink, from 0 to
  `` `OFF_MS + `ON_MS - 1 ``: first the LED's off time, so it's off when the
  registers are 0, then its on time.
- `lit` is 1 while the LED is on, `` ms >= `OFF_MS ``, and takes the place of
  `blinky`'s top counter bit.

The macros have no `` `ifndef `` defaults in the code: the point is that they
come from the project. The first comment says where they're set.

## Testbench

With `CYCLES_PER_MS` set to 2: `blinky`'s checks, the LED off at first, then,
`` `TB_BLINKS `` times, on after `` 2 * `OFF_MS `` clock cycles and off again
after `` 2 * `ON_MS `` more. It uses the macros, never their values, so it
passes whatever the user sets.

It also shows macros that only a testbench uses, one of each kind (the
user's request, 2026-12-24): `TB_BLINKS`, with a value, and `TB_VERBOSE`,
without one: under `` `ifdef TB_VERBOSE ``, each blink ends with
`$display("One blink checked.");`.

## logix-ide.toml

`summary`: what blinks, then "with its on and off times set by macros.", such
as "Blinks LED 0, with its on and off times set by macros." The first note
says "Set the times with ON_MS and OFF_MS, in milliseconds, in Project >
Project Settings….", the second says what TB_BLINKS and TB_VERBOSE do;
`blinky`'s notes follow. The file ends with:

```toml
[macros]
ON_MS = "200"
OFF_MS = "800"
TB_BLINKS = "2"
TB_VERBOSE = ""
```
