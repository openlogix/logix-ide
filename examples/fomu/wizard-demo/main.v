// Wizard demo for the Fomu: a design built from Wizard modules, to show what
// Wizards do. Its five modules are in wizards.sv, each made by its Wizard
// (Project > Add Wizard Module), and main.v only connects them, with no logic
// of its own:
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
//     bits; the board's LED driver, dimmed to a quarter, with a 2 mA current
//     limit) are in the modules themselves.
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
// To try the Wizards, open wizards.sv and click Edit on a module: change its
// values and click Update, with nothing to change here. For example, the RGB
// LED module's Dimming sets how bright the LED gets at most: RGB LEDs are very
// bright, so it's dimmed to a quarter.

module main #(
  // How many cycles of the 48 MHz clock the phase stays at each value. The
  // phase goes through 256 values a breath, so 375_000 cycles a step make a
  // breath of 256 * 375_000 / 48 MHz, about 2 s.
  parameter STEP_CLOCKS = 375_000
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
  // rest of the design stays on clki and moves the phase only when step is 1
  // (a clock enable), rather than running on a slower clock.
  wire step;
  // A Wizard module, defined in wizards.sv by the Clock Divider Wizard.
  clock_divider #(
      .DIVISOR(STEP_CLOCKS)
  ) step_divider (
      .clk  (clki),
      .reset(reset),
      .tick (step)
  );

  // The phase, 0 to 255, one step up at each tick, back to 0 after 255: the
  // sine's period is 256 steps, so it goes on around without a jump. down is
  // 0, so it counts up; 1 would run the sine backwards.
  wire [7:0] phase;
  // A Wizard module, defined in wizards.sv by the Counter Wizard.
  counter_256_up_down phase_counter (
      .clk   (clki),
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
      .clk  (clki),
      .reset(reset),
      .x    (phase),
      .y    (green)
  );

  // The LED: green at that level, red and blue off. The driver's PWM, at about
  // 47 kHz, is too fast for the eye to see the LED blink, so it sees a steady
  // light as bright as the share of the time it's lit. Dimmed to a quarter,
  // it's lit at most about a quarter of the time.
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
