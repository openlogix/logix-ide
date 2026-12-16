// Wizard demo for the ULX3S 12K: a design built from Wizard modules, to show
// what Wizards do. Its five modules are in wizards.sv, each made by its Wizard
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
//   pwm_8bit             PWM Wizard: lights an LED at a brightness from 0
//                        to 255.
//
// It shows both kinds of Wizard modules:
//
//   - clock_divider is a generic module: its value (DIVISOR) is set below,
//     where it's used, so one module serves every use and main.v decides the
//     timing.
//   - The others are specific modules: their values (256 values; a sine, 8
//     bits; 8 bits at 97.6562 kHz) are in the modules themselves.
//
// Together they breathe LED 0 (led[0]) along a sine: the counter goes once
// around the sine's period about every two seconds, and the LED follows the
// sine, from almost dark to its brightest and back. Upload it to the board to
// see it, or simulate main_tb.v to see the sine in the LED's brightness.
//
// Debug it on the board with Project > Debug (the bug button): it watches the
// phase and the LED's level, and you can drive the level to hold the LED at a
// brightness of your choice.
//
// To try the Wizards, open wizards.sv and click Edit on a module: change its
// values and click Update, with nothing to change here. For example, the PWM
// module's Dimming sets how bright the LED gets at most: dimmed to a half,
// it's lit at most half the time.

module main #(
  // How many cycles of the 25 MHz clock the phase stays at each value. The
  // phase goes through 256 values a breath, so 195_000 cycles a step make a
  // breath of 256 * 195_000 / 25 MHz, about 2 s.
  parameter STEP_CLOCKS = 195_000
) (
  input clk_25mhz,  // 25 MHz clock.
  output [7:0] led, // 8 LEDs, lit when 1.
  output wifi_gpio0 // Held high: GPIO0 of the board's ESP32 WiFi module.
);

  // The board's other outputs, held as their comments above say.
  assign wifi_gpio0 = 1'b1;

  // The reset: 1 for the first 16 cycles of clk_25mhz after the FPGA starts,
  // then 0. Every module here has a reset input and gets this one, so the
  // whole design starts in step. Every register already starts at its value
  // when the FPGA starts, so the design would run without it; it shows how a
  // design resets its modules. It's a reset at power-up only: turn on its
  // Reset input to add reset_in, such as for a restart button.
  wire reset;
  // A Wizard module, defined in wizards.sv by the Reset Generator Wizard.
  reset_gen reset_generator (
      .clk  (clk_25mhz),
      .reset(reset)
  );

  // The tick: step is 1 for one cycle of clk_25mhz every STEP_CLOCKS cycles.
  // The rest of the design stays on clk_25mhz and moves the phase only when
  // step is 1 (a clock enable), rather than running on a slower clock.
  wire step;
  // A Wizard module, defined in wizards.sv by the Clock Divider Wizard.
  clock_divider #(
      .DIVISOR(STEP_CLOCKS)
  ) step_divider (
      .clk  (clk_25mhz),
      .reset(reset),
      .tick (step)
  );

  // The phase, 0 to 255, one step up at each tick, back to 0 after 255: the
  // sine's period is 256 steps, so it goes on around without a jump. down is
  // 0, so it counts up; 1 would run the sine backwards.
  wire [7:0] phase;
  // A Wizard module, defined in wizards.sv by the Counter Wizard.
  counter_256_up_down phase_counter (
      .clk   (clk_25mhz),
      .reset (reset),
      .enable(step),
      .down  (1'b0),
      .count (phase),
      .wrap  ()
  );

  // The sine: level = 128 + 127 * sin(2 pi * phase / 256), which is
  // (sin + 1) / 2 on the LED's scale, 1 to 255, so the LED never quite goes
  // dark. level follows phase one clock cycle later, which nothing here needs
  // to make up for.
  wire [7:0] level;
  // A Wizard module, defined in wizards.sv by the Lookup Table Wizard.
  sine_8bit sine (
      .clk  (clk_25mhz),
      .reset(reset),
      .x    (phase),
      .y    (level)
  );

  // The LED at that level. The PWM, at 97.6562 kHz, is too fast for the eye to
  // see the LED blink, so it sees a steady light as bright as the share of the
  // time it's lit. It lights LED 0; led's other LEDs stay off (0, since an LED
  // is lit when 1).
  wire led_pwm;
  // A Wizard module, defined in wizards.sv by the PWM Wizard.
  pwm_8bit led_pwm_out (
      .clk  (clk_25mhz),
      .reset(reset),
      .duty (level),
      .out  (led_pwm)
  );
  // {a, b} joins bits, b lowest.
  assign led = {7'b0000000, led_pwm};

endmodule
