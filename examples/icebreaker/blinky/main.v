// Blinky for the iCEBreaker: blinks LED 0, the red one, about once a second.

module main #(
  parameter N = 24  // Counter width: 2^24 cycles at 12 MHz is about 1.4 s.
) (
  input clk,         // 12 MHz clock.
  output [1:0] led   // 2 LEDs: [0] red, [1] green, lit when 0.
);

  // Counts clock cycles. Its top bit is 1 half the time.
  reg [N-1:0] counter = 0;
  always @(posedge clk) counter <= counter + 1'b1;

  // LED 0 is lit while the top bit is 1; the others stay off.
  assign led = {1'b1, ~counter[N-1]};

endmodule
