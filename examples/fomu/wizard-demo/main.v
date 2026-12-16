// Wizard demo for the Fomu: a design built from Wizard modules, to show what
// Wizards do. Its five modules are in wizards.sv, each made by its Wizard
// (Project > Add Wizard Module), and main.v only connects them, with no logic
// of its own:
//
//   reset_gen            Reset Generator Wizard: a reset when the FPGA
//                        starts, for the modules below.
//   clock_divider        Clock Divider Wizard: a tick every STEP_CLOCKS
//                        cycles.
//   counter_256_bounce_from_64
//                        Counter Wizard: a value that counts up to 255, down
//                        to 64, and up again.
//   gamma_8bit           Lookup Table Wizard: gamma correction, a table that
//                        turns a brightness into what looks even to the eye.
//   rgb_led_driver       RGB LED Wizard: lights the board's RGB LED, each
//                        color at a brightness from 0 to 255.
//
// It shows both kinds of Wizard modules:
//
//   - clock_divider is a generic module: its value (DIVISOR) is set below,
//     where it's used, so one module serves every use and main.v decides the
//     timing.
//   - The others are specific modules: their values (64 to 255 and back;
//     gamma 2.2, 8 bits; the board's LED driver, dimmed to a quarter, with a
//     2 mA current limit) are in the modules themselves.
//
// rgb_led_driver also shows a Wizard that knows the board: it drives the LED
// through the iCE40 UltraPlus's RGB LED driver, the only way to reach its
// pads, with its PWM for each color, and with lines that stand in for the
// driver in simulation.
//
// Together they breathe the RGB LED's green: it brightens and dims about once
// every two seconds, through the gamma table on the way, so the eye sees it
// change evenly, and it never quite goes dark. Upload it to the board to see
// it, or simulate main_tb.v to see the counter turn around and the LED lit
// longer and longer.
//
// To try the Wizards, open wizards.sv and click Edit on a module: change its
// values and click Update, with nothing to change here. For example, the RGB
// LED module's Dimming sets how bright the LED gets at most: RGB LEDs are very
// bright, so it's dimmed to a quarter.

module main #(
  // How many cycles of the 48 MHz clock the brightness stays at each value.
  // The brightness goes up 191 steps and down 191 steps in a breath, so
  // 251_000 cycles a step make a breath of 382 * 251_000 / 48 MHz, about 2 s.
  parameter STEP_CLOCKS = 251_000
) (
  input clki,       // 48 MHz clock.
  output [2:0] rgb, // RGB LED: [0] red, [1] green, [2] blue, lit when 0.
  output usb_dp,    // Held low: disconnects the board from USB.
  output usb_dn,    // Held low: disconnects the board from USB.
  output usb_dp_pu  // Held low: disconnects the board from USB.
);

  // The board's other outputs, held as their comments above say.
  assign usb_dp = 1'b0;
  assign usb_dn = 1'b0;
  assign usb_dp_pu = 1'b0;

  // The reset: 1 for the first 16 cycles of clki after the FPGA starts, then
  // 0. Every module here has a reset input and gets this one, so the whole
  // design starts in step. Every register already starts at its value when the
  // FPGA starts, so the design would run without it; it shows how a design
  // resets its modules. It's a reset at power-up only: turn on its Reset input
  // to add reset_in, such as for a restart button.
  wire reset;
  // A Wizard module, defined in wizards.sv by the Reset Generator Wizard.
  reset_gen reset_generator (
      .clk  (clki),
      .reset(reset)
  );

  // The tick: step is 1 for one cycle of clki every STEP_CLOCKS cycles. The
  // rest of the design stays on clki and moves the brightness only when step
  // is 1 (a clock enable), rather than running on a slower clock.
  wire step;
  // A Wizard module, defined in wizards.sv by the Clock Divider Wizard.
  clock_divider #(
      .DIVISOR(STEP_CLOCKS)
  ) step_divider (
      .clk  (clki),
      .reset(reset),
      .tick (step)
  );

  // The brightness, 0 (off) to 255 (full), one step at each tick. The reset
  // sets it to 64, and it breathes between 64 and 255, turning around at
  // each end by itself; down says which way it goes. Why 64: at the dim end,
  // 8 bits have too few levels for a smooth fade. The gamma table gives 0 for
  // a brightness up to 14, then 1, 2, 3 of 255, each step doubling the light
  // or close to it, which the eye sees as jumps. At 64 the table gives 12 of
  // 255, and each step changes the light by about 8% at most, so the LED dims
  // to a soft glow and brightens again smoothly. For a darker low point, at
  // the cost of visible steps, lower the counter's Lowest value in its Wizard.
  wire [7:0] brightness;
  wire down;
  // A Wizard module, defined in wizards.sv by the Counter Wizard.
  counter_256_bounce_from_64 brightness_counter (
      .clk   (clki),
      .reset (reset),
      .enable(step),
      .count (brightness),
      .down  (down)
  );

  // Gamma correction. The eye sees small changes in a dim light much more
  // than in a bright one: going from 1 to 2 doubles the light, from 200 to
  // 201 changes nothing it can see. So the LED gets the brightness through a
  // gamma table, 255 * (brightness / 255) ^ 2.2: it changes slowly while dim
  // and faster while bright, and the eye sees an even breath. green follows
  // brightness one clock cycle later, which nothing here needs to make up
  // for.
  wire [7:0] green;
  // A Wizard module, defined in wizards.sv by the Lookup Table Wizard.
  gamma_8bit gamma (
      .clk  (clki),
      .reset(reset),
      .x    (brightness),
      .y    (green)
  );

  // The LED: green at that level, red and blue off. The driver's PWM, at
  // about 47 kHz, is too fast for the eye to see the LED blink, so it
  // sees a steady light as bright as the share of the time it's lit. Dimmed
  // to a quarter, it's lit at most about a quarter of the time.
  // A Wizard module, defined in wizards.sv by the RGB LED Wizard.
  rgb_led_driver led_driver (
      .clk  (clki),
      .reset(reset),
      .red  (8'd0),
      .green(green),
      .blue (8'd0),
      .led  (rgb)
  );

endmodule
