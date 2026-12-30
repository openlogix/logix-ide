// Blinky for the Sipeed Tang Primer 20K Dock: blinks LED 0 about once a
// second.

module main #(
  parameter N = 25  // Counter width: 2^25 cycles at 27 MHz is about 1.2 s.
) (
  input clk,         // 27 MHz clock.
  output [5:0] led   // 6 LEDs, lit when 0.
);

  // Counts clock cycles. Its top bit is 1 half the time.
  reg [N-1:0] counter = 0;
  always @(posedge clk) counter <= counter + 1'b1;

  // LED 0 is lit while the top bit is 1. The LEDs light at 0, so the bit is
  // inverted, and the others stay off at 1.
  assign led = {5'b11111, !counter[N-1]};

endmodule
