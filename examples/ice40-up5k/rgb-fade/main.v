// RGB LED fade, on the iCE40 UltraPlus Breakout: the RGB LED fades in and
// out, one color at a time, red, then green, then blue, about 4 seconds each,
// and looks even to the eye from off to the top.
//
// The LED's brightness is set by PWM: it's switched on and off thousands of
// times a second, and the share of time it's on, the duty, sets how bright it
// looks. The fade moves in equal steps, and the gamma table (gamma.v) turns
// each step into a duty that looks evenly brighter to the eye.
//
// RED_MAX, GREEN_MAX and BLUE_MAX are each color's top duty, in PWM steps out
// of 4096, so the three look alike and not too bright: 4 times those tuned by
// eye on an iCESugar v1.5, whose LED is brighter. To tune them, raise or
// lower one and compare the colors. To make all three look X times as bright,
// multiply each by X^2.5: they then take X^2.5 times the power (twice as
// bright, about 5.7 times as much).

module main #(
    // Clock cycles per fade step: a color rises and falls in 4,094 steps, so
    // 11724 at 12 MHz makes a fade about 4 seconds long.
    parameter STEP = 11724,
    // Each color's top duty, out of 4096 (see above): 4 times the iCESugar
    // v1.5's, whose LED is much brighter.
    parameter RED_MAX = 484,
    parameter GREEN_MAX = 304,
    parameter BLUE_MAX = 972
) (
    input        clk,     // 12 MHz clock
    output [2:0] rgb_led  // RGB LED: [0] red, [1] green, [2] blue, lit when 0
);

  // PWM: a free-running 12-bit counter. The LED is on while it's below the
  // duty, so the duty, out of 4096, is the share of time the LED is on.
  reg [11:0] pwm = 0;

  always @(posedge clk) begin
    pwm <= pwm + 1'b1;
  end

  // The fade: every STEP clock cycles, fade moves one step up while rising,
  // or down while falling. It turns at the top, 2047, and when it's back
  // at 0 it rises again in the next color: 0 red, 1 green, 2 blue.
  //
  // Registers start at 0 (some FPGAs, such as the iCE40, can only start them
  // at 0), so the design stores "falling" and rising is its inverse: the
  // fade starts rising.
  reg [$clog2(STEP)-1:0] timer = 0;
  reg [10:0] fade = 0;
  reg falling = 0;
  reg [1:0] color = 0;
  wire rising = !falling;

  always @(posedge clk) begin
    if (timer == STEP - 1) begin
      timer <= 0;
      if (rising) begin
        fade <= fade + 1'b1;
        if (fade == 11'd2046) falling <= 1;  // the top, 2047, is next: turn
      end else begin
        fade <= fade - 1'b1;
        if (fade == 11'd1) begin  // back at 0 next: rise in the next color
          falling <= 0;
          color <= (color == 2'd2) ? 2'd0 : color + 1'b1;
        end
      end
    end else begin
      timer <= timer + 1'b1;
    end
  end

  // The gamma function: its input is the fade's top 8 bits, and its output,
  // 0 to 65535, comes one clock later from a table in block RAM.
  wire [7:0] gamma_in = fade[10:3];
  wire [15:0] gamma_out;

  gamma gamma_table (
      .clk  (clk),
      .index(gamma_in),
      .value(gamma_out)
  );

  // The duty: the gamma function's output scaled to the color's top,
  // gamma_out * color_max / 65536.
  wire [11:0] color_max = (color == 2'd0) ? RED_MAX
                        : (color == 2'd1) ? GREEN_MAX
                        : BLUE_MAX;
  wire [27:0] scaled = gamma_out * color_max;
  wire [11:0] duty = scaled[27:16];

  // The LED: the current color is on while the PWM counter is below the
  // duty; the other colors stay off.
  wire led_on = (pwm < duty);
  wire red_pwm = led_on && (color == 2'd0);
  wire green_pwm = led_on && (color == 2'd1);
  wire blue_pwm = led_on && (color == 2'd2);

  // The LED is wired to the FPGA's RGB LED driver (SB_RGBA_DRV), which
  // sinks a set current through each color while its PWM input is 1, so
  // the LED needs no resistors. Half current mode and the lowest current,
  // 2 mA per color: bright enough, and easy on the eyes.
`ifdef SYNTHESIZE
  SB_RGBA_DRV #(
      .CURRENT_MODE("0b1"),       // half current mode
      .RGB0_CURRENT("0b000001"),  // 2 mA
      .RGB1_CURRENT("0b000001"),  // 2 mA
      .RGB2_CURRENT("0b000001")   // 2 mA
  ) led_driver (
      .CURREN  (1'b1),  // turn the driver's current source on
      .RGBLEDEN(1'b1),  // and its outputs
      .RGB0PWM (blue_pwm),
      .RGB1PWM (green_pwm),
      .RGB2PWM (red_pwm),
      .RGB0    (rgb_led[2]),  // pad RGB0: blue
      .RGB1    (rgb_led[1]),  // pad RGB1: green
      .RGB2    (rgb_led[0])   // pad RGB2: red
  );
`else
  // Simulation only: the simulator has no model of the driver. It pulls a
  // color's pin to 0, lighting it, while that color's PWM input is 1.
  assign rgb_led = ~{blue_pwm, green_pwm, red_pwm};
`endif

endmodule
