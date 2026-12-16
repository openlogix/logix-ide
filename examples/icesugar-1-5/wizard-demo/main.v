// Wizard demo for the iCESugar v1.5: a design built from Wizard modules, to
// show what Wizards do. Its five modules are in wizards.sv, each made by its
// Wizard (Project > Add Wizard Module), and main.v only connects them:
//
//   reset_gen            Reset Generator Wizard: a reset when the FPGA starts,
//                        for the modules below.
//   clock_divider        Clock Divider Wizard: a tick every STEP_CLOCKS cycles.
//   counter_256_up_down  Counter Wizard: a value, 0 to 255, counting up or down.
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
//   - counter_256_up_down, gamma_8bit and rgb_led_driver are specific
//     modules: their values (256 values, up or down; gamma 2.2, 8 bits; the
//     board's LED driver, with a 2 mA current limit) are in the modules
//     themselves.
//
// rgb_led_driver also shows a Wizard that knows the board: it drives the LED
// through the iCE40 UltraPlus's RGB LED driver, the only way to reach its
// pads, with its PWM for each color, and with lines that stand in for the
// driver in simulation.
//
// Together they breathe the RGB LED's green: it brightens and dims about
// once every two seconds, through the gamma table on the way, so the eye sees
// it change evenly, and it never quite goes dark (LOWEST, below). Upload it
// to the board to see it, or simulate main_tb.v to see the counter turn
// around and the LED lit longer and longer.
//
// To try the Wizards, open wizards.sv and click Edit on a module: change its
// values and click Update, with nothing to change here. On this board the RGB
// LED module's current limit changes little: a 470 ohm resistor in series
// with each color keeps its current to a few mA at most, whatever the limit.

module main #(
  // How many cycles of the 12 MHz clock the brightness stays at each value.
  // The brightness goes up 191 steps and down 191 steps in a breath, so
  // 62_000 cycles a step make a breath of 382 * 62_000 / 12 MHz, about 2 s.
  parameter STEP_CLOCKS = 62_000,
  // The lowest brightness on the way down, where it turns around. At the dim
  // end, 8 bits have too few levels for a smooth fade: the gamma table gives
  // 0 for a brightness up to 14, then 1, 2, 3 of 255, each step doubling the
  // light or close to it, which the eye sees as jumps. At 64 the table gives
  // 12 of 255, and each step changes the light by about 8% at most, so the
  // LED dims to a soft glow and brightens again smoothly. Lower it for a
  // darker low point, at the cost of visible steps.
  parameter LOWEST = 64
) (
  input clk,             // 12 MHz clock
  output [2:0] rgb_led   // RGB LED: [0] red, [1] green, [2] blue, lit when 0
);

  // The reset: 1 for the first 16 cycles of clk after the FPGA starts, then 0.
  // Every module here with a clock and registers has a reset input, and gets
  // this one, as does down below, so the whole design starts in step. Every
  // register already starts at its value when the FPGA starts, so the design
  // would run without it; it shows how a design resets its modules, such as
  // to wire reset_in to a button later. reset_in is tied to 0: a reset at
  // power-up only.
  wire reset_in = 1'b0;  // 1 to reset
  wire reset;
  // A Wizard module, defined in wizards.sv by the Reset Generator Wizard.
  reset_gen reset_generator (
      .clk     (clk),
      .reset_in(reset_in),
      .reset   (reset)
  );

  // The tick: step is 1 for one cycle of clk every STEP_CLOCKS cycles. The
  // rest of the design stays on clk and moves the brightness only when step
  // is 1 (a clock enable), rather than running on a slower clock.
  wire step;
  // A Wizard module, defined in wizards.sv by the Clock Divider Wizard.
  clock_divider #(
      .DIVISOR(STEP_CLOCKS)
  ) step_divider (
      .clk   (clk),
      .reset (reset),
      .enable(step)
  );

  // The brightness, 0 (off) to 255 (full), one step up or down at each tick.
  // It starts at 0 and rises; after that it breathes between LOWEST and 255.
  // down says which way it goes; the counter's wrap output isn't needed here,
  // since the brightness turns around before it would wrap.
  wire [7:0] brightness;
  reg down = 1'b0;
  // A Wizard module, defined in wizards.sv by the Counter Wizard.
  counter_256_up_down brightness_counter (
      .clk   (clk),
      .reset (reset),
      .enable(step),
      .down  (down),
      .count (brightness),
      .wrap  ()
  );

  // Turns the brightness around at its ends: down at 255, up again at
  // LOWEST. It changes down between ticks (step is 1 only one cycle in
  // STEP_CLOCKS), so the next tick already goes the new way, and the
  // brightness never wraps from 255 to 0.
  always @(posedge clk) begin
    if (reset) down <= 1'b0;
    else if (brightness == 8'd255) down <= 1'b1;
    else if (brightness == LOWEST) down <= 1'b0;
  end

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
      .clk  (clk),
      .reset(reset),
      .x    (brightness),
      .y    (green)
  );

  // The LED: green at that level, red and blue off. The driver's PWM, at
  // about 47 kHz, is too fast for the eye to see the LED blink, so it sees a
  // steady light as bright as the share of the time it's lit.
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
