// RGB LED colors, on the Cmod A7-35T (Xilinx, Artix7): the RGB LED shows red, then green, then
// blue, then goes off, about 1.4 seconds each, and starts again. It shows that each color of the
// LED works and is wired where the board says.

module main #(
    // The timer's width, without the step's 2 bits: the smallest N with 2^N at least the clock's
    // frequency (12 MHz), so each step lasts 16,777,216 clock cycles, about 1.4 seconds.
    parameter N = 24
) (
    input        sysclk,  // 12 MHz clock
    output [2:0] rgb_led  // RGB LED: [0] red, [1] green, [2] blue, each lit when 0
);

  // The timer: a free-running counter of clock cycles. It wraps around to 0
  // after the last step, and the steps start again.
  reg [N+1:0] counter = 0;

  always @(posedge sysclk) begin
    counter <= counter + 1'b1;
  end

  // The step: the counter's top 2 bits, 0 red, 1 green, 2 blue, 3 off.
  wire [1:0] step = counter[N+1:N];

  // Each color is lit alone in its step.
  wire red_on = (step == 2'd0);
  wire green_on = (step == 2'd1);
  wire blue_on = (step == 2'd2);

  // The LED's pins: each color is lit when its pin is 0, so each pin is
  // the inverse of its color's on signal.
  assign rgb_led = ~{blue_on, green_on, red_on};

endmodule
