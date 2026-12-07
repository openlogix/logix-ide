// Blinky for the ZXTRES++: blinks LED 0 about once a second.

module main #(
  parameter N = 26  // Counter width: 2^26 cycles at 50 MHz is about 1.3 s.
) (
  input clk,        // 50 MHz clock.
  output [1:0] led  // 2 LEDs, lit when 0.
);

  // Counts clock cycles. Its top bit is 1 half the time.
  reg [N-1:0] counter = 0;
  always @(posedge clk) counter <= counter + 1'b1;

  // LED 0 is lit while the top bit is 1 (it lights at 0, so inverted); the
  // other stays off.
  assign led = {1'b1, ~counter[N-1]};

endmodule
