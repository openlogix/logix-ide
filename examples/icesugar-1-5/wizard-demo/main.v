// Wizard demo for the iCESugar v1.5: a design built from Wizard modules, to
// show what Wizards do. Its three modules are in wizards.sv, each made by its
// Wizard (Project > Add Wizard Module), and main.v only connects them:
//
//   clock_divider        Clock Divider Wizard: a tick every STEP_CLOCKS cycles.
//   counter_256_up_down  Counter Wizard: a value, 0 to 255, counting up or down.
//   pwm                  PWM Wizard: turns a value into on and off pulses.
//
// It shows both kinds of Wizard modules:
//
//   - clock_divider and pwm are generic modules: their values (DIVISOR,
//     DIVIDE) are set below, where they're used, so one module serves every
//     use and main.v decides the timing.
//   - counter_256_up_down is a specific module: its values (256 values, up or
//     down) are in the module itself, and its name says them.
//
// Together they breathe the RGB LED's green: it brightens and dims about
// once every two seconds. Upload it to the board to see it, or simulate
// main_tb.v to see the counter turn around and the pulses widen.
//
// To try the Wizards, open wizards.sv and click Edit on a module. For example,
// make the counter a 64-value one (and its name counter_64_up_down): the
// breath gets faster and coarser. Then change the names below to match.

module main #(
  // How many cycles of the 12 MHz clock the brightness stays at each value.
  // The brightness goes up 255 steps and down 255 steps in a breath, so
  // 47_000 cycles a step make a breath of 510 * 47_000 / 12 MHz, about 2 s.
  parameter STEP_CLOCKS = 47_000,

  // How many cycles of the 12 MHz clock one PWM step takes. A PWM period has
  // 256 steps, so 47 makes 12 MHz / 47 / 256, about 1 kHz: too fast for the
  // eye to see the LED blink, so it sees a steady, dimmer light.
  parameter PWM_DIVIDE = 47
) (
  input clk,             // 12 MHz clock
  output [2:0] rgb_led   // RGB LED: [0] red, [1] green, [2] blue, lit when 0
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
      .enable(step)
  );

  // The brightness, 0 (off) to 255 (full), one step up or down at each tick.
  // down says which way it goes; the counter's wrap output isn't needed here,
  // since the brightness turns around before it would wrap.
  wire [7:0] brightness;
  reg down = 1'b0;
  // A Wizard module, defined in wizards.sv by the Counter Wizard.
  counter_256_up_down brightness_counter (
      .clk   (clk),
      .enable(step),
      .down  (down),
      .count (brightness),
      .wrap  ()
  );

  // Turns the brightness around at its ends: down at 255, up again at 0. It
  // changes down between ticks (step is 1 only one cycle in STEP_CLOCKS), so
  // the next tick already goes the new way, and the brightness never wraps
  // from 255 to 0.
  always @(posedge clk) begin
    if (brightness == 8'd255) down <= 1'b1;
    else if (brightness == 8'd0) down <= 1'b0;
  end

  // The PWM: led_on is 1 for brightness steps out of every 256, so the LED is
  // lit for that share of the time and looks that bright.
  wire led_on;
  // A Wizard module, defined in wizards.sv by the PWM Wizard.
  pwm #(
      .DIVIDE(PWM_DIVIDE)
  ) led_pwm (
      .clk (clk),
      .duty(brightness),
      .pwm (led_on)
  );

  // Green breathes. Red and blue are held off.
  wire green_on = led_on;
  wire red_on = 1'b0;
  wire blue_on = 1'b0;

  // The RGB LED is on the FPGA's RGB LED driver pads, which can only be
  // driven through SB_RGBA_DRV, the iCE40 UltraPlus's LED driver cell. It
  // pulls a pad low (lighting its color) while its PWM input is 1, and leaves
  // it off while it's 0.
`ifdef SYNTHESIZE
  // The driver's pads: green on RGB0, red on RGB1, blue on RGB2.
  SB_RGBA_DRV #(
    .CURRENT_MODE("0b1"),          // Half current mode
    .RGB0_CURRENT("0b000001"),     // The lowest current, bright enough
    .RGB1_CURRENT("0b000001"),
    .RGB2_CURRENT("0b000001")
  ) rgb_driver (
    .CURREN(1'b1),                 // Turn the driver's current source on
    .RGBLEDEN(1'b1),               // Turn the three LED outputs on
    .RGB0PWM(green_on),
    .RGB1PWM(red_on),
    .RGB2PWM(blue_on),
    .RGB0(rgb_led[1]),
    .RGB1(rgb_led[0]),
    .RGB2(rgb_led[2])
  );
`else
  // Simulation only: the simulator has no model of SB_RGBA_DRV, so these
  // lines give the pads the levels the driver gives them: 0 (lit) while a
  // color's input is 1, else 1 (off).
  assign rgb_led[0] = !red_on;
  assign rgb_led[1] = !green_on;
  assign rgb_led[2] = !blue_on;
`endif

endmodule
