// Wizard demo for the iCESugar v1.5: a design built from Wizard modules, to
// show what Wizards do. Its five modules are in wizards.sv, each made by its
// Wizard (Project > Add Wizard Module), and main.v only connects them, with no
// logic of its own:
//
//   reset_gen            Reset Generator Wizard: a reset when the FPGA
//                        starts, for the modules below.
//   clock_divider        Clock Divider Wizard: a tick every STEP_CLOCKS
//                        cycles.
//   counter_256_up_down  Counter Wizard: a value, 0 to 255, counting up or
//                        down.
//   sine_8bit            Lookup Table Wizard: one period of a sine, raised so
//                        it never goes below 0: (sin + 1) / 2, as 1 to 255.
//   rgb_led_driver       RGB LED Wizard: lights the board's RGB LED, each
//                        color at a brightness from 0 to 255.
//
// It shows both kinds of Wizard modules:
//
//   - clock_divider is a generic module: its value (DIVISOR) is set below,
//     where it's used, so one module serves every use and main.v decides the
//     timing.
//   - The others are specific modules: their values (256 values; a sine, 8
//     bits; the board's LED driver, dimmed to 1/32, with a 2 mA current limit)
//     are in the modules themselves.
//
// rgb_led_driver also shows a Wizard that knows the board: it drives the LED
// through the iCE40 UltraPlus's RGB LED driver, the only way to reach its
// pads, with its PWM for each color, and with lines that stand in for the
// driver in simulation.
//
// Together they breathe the RGB LED's green along a sine: the counter goes
// once around the sine's period about every two seconds, and the LED follows
// the sine, from almost dark to its brightest and back. Upload it to the board
// to see it, or simulate main_tb.v to see the sine in the LED's brightness.
//
// Debug it on the board with Project > Debug (the bug button): it watches the
// phase and the LED's level, and you can drive the level to hold the LED at a
// brightness of your choice.
//
// To try the Wizards, open wizards.sv and click Edit on a module: change its
// values and click Update, with nothing to change here. For example, the RGB
// LED module's Dimming sets how bright the LED gets at most: the iCESugar's
// LED is very bright, so it's dimmed to 1/32. Its current limit changes little
// on this board: a 470 ohm resistor in series with each color keeps its
// current to a few mA at most, whatever the limit.

module main #(
  // How many cycles of the 12 MHz clock the phase stays at each value. The
  // phase goes through 256 values a breath, so 94_000 cycles a step make a
  // breath of 256 * 94_000 / 12 MHz, about 2 s.
  parameter STEP_CLOCKS = 94_000
) (
  input clk,           // 12 MHz clock.
  output [2:0] rgb_led // RGB LED: [0] red, [1] green, [2] blue, lit when 0.
);

  // The reset: 1 for the first 16 cycles of clk after the FPGA starts, then 0.
  // Every module here has a reset input and gets this one, so the whole design
  // starts in step. Every register already starts at its value when the FPGA
  // starts, so the design would run without it; it shows how a design resets
  // its modules. It's a reset at power-up only: turn on its Reset input to add
  // reset_in, such as for a restart button.
  wire reset;
  // A Wizard module, defined in wizards.sv by the Reset Generator Wizard.
  reset_gen reset_generator (
      .clk  (clk),
      .reset(reset)
  );

  // The tick: step is 1 for one cycle of clk every STEP_CLOCKS cycles. The
  // rest of the design stays on clk and moves the phase only when step is 1 (a
  // clock enable), rather than running on a slower clock.
  wire step;
  // A Wizard module, defined in wizards.sv by the Clock Divider Wizard.
  clock_divider #(
      .DIVISOR(STEP_CLOCKS)
  ) step_divider (
      .clk  (clk),
      .reset(reset),
      .tick (step)
  );

  // The phase, 0 to 255, one step up at each tick, back to 0 after 255: the
  // sine's period is 256 steps, so it goes on around without a jump. down is
  // 0, so it counts up; 1 would run the sine backwards.
  wire [7:0] phase;
  // A Wizard module, defined in wizards.sv by the Counter Wizard.
  counter_256_up_down phase_counter (
      .clk   (clk),
      .reset (reset),
      .enable(step),
      .down  (1'b0),
      .count (phase),
      .wrap  ()
  );

  // The sine: green = 128 + 127 * sin(2 pi * phase / 256), which is
  // (sin + 1) / 2 on the LED's scale, 1 to 255, so the LED never quite goes
  // dark. green follows phase one clock cycle later, which nothing here needs
  // to make up for.
  wire [7:0] green;
  // A Wizard module, defined in wizards.sv by the Lookup Table Wizard.
  sine_8bit sine (
      .clk  (clk),
      .reset(reset),
      .x    (phase),
      .y    (green)
  );

  // The LED: green at that level, red and blue off. The driver's PWM, at about
  // 1.5 kHz, is too fast for the eye to see the LED blink, so it sees a steady
  // light as bright as the share of the time it's lit. Dimmed to 1/32, it's
  // lit at most about 1/32 of the time.
  // A Wizard module, defined in wizards.sv by the RGB LED Wizard.
  rgb_led_driver led_driver (
      .clk  (clk),
      .reset(reset),
      .red  (8'd0),
      .green(green),
      .blue (8'd0),
      .led  (rgb_led)
  );

endmodule
