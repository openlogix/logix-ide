// RGB LED colors, on the Cmod A7-35T (Xilinx, Artix7): the RGB LED shows red,
// then green, then blue, then goes off, about 1.4 seconds each, and starts
// again. It shows that each color of the LED works and is wired where the
// board says. Each color is dimmed by pulse width modulation (PWM), since
// fully on it's hard on the eyes.

module main #(
    // The timer's width, without the step's 2 bits: the smallest N with 2^N
    // at least the clock's frequency (12 MHz), so each step lasts 16,777,216
    // clock cycles, about 1.4 seconds.
    parameter N = 24,
    // Each color's brightness: the share of the time it's lit, in steps out
    // of 4096, by pulse width modulation (PWM), too fast to see. The same
    // tops as rgb-fade's, so both examples peak alike, and the three colors
    // look alike. Fully on, 4096, is hard on the eyes.
    parameter [11:0] RED_MAX = 484,
    parameter [11:0] GREEN_MAX = 304,
    parameter [11:0] BLUE_MAX = 972
) (
    input        sysclk,  // 12 MHz clock
    output [2:0] rgb_led  // RGB LED: [0] red, [1] green, [2] blue, lit when 0
);

  // The timer: a free-running counter of clock cycles. It wraps around to 0
  // after the last step, and the steps start again.
  reg [N+1:0] counter = 0;

  always @(posedge sysclk) begin
    counter <= counter + 1'b1;
  end

  // The step: the counter's top 2 bits, 0 red, 1 green, 2 blue, 3 off.
  wire [1:0] step = counter[N+1:N];

  // The dimming: pulse width modulation (PWM). A 12-bit counter runs
  // from 0 to 4095 again and again, and the step's color is lit while
  // it's below the color's top (RED_MAX, GREEN_MAX or BLUE_MAX).
  reg [11:0] pwm = 0;

  always @(posedge sysclk) begin
    pwm <= pwm + 1'b1;
  end

  wire [11:0] top = (step == 2'd0) ? RED_MAX
                  : (step == 2'd1) ? GREEN_MAX
                  : BLUE_MAX;
  wire lit = (pwm < top);

  // Each color is lit alone in its step, dimmed.
  wire red_on = lit && (step == 2'd0);
  wire green_on = lit && (step == 2'd1);
  wire blue_on = lit && (step == 2'd2);

  // The LED's pins: each color is lit when its pin is 0, so each pin is
  // the inverse of its color's on signal.
  assign rgb_led = ~{blue_on, green_on, red_on};

endmodule
