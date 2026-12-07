// Blinky for the ZedBoard: blinks LED 0 about once a second.

module main #(
  parameter N = 27  // Counter width: 2^27 cycles at 100 MHz is about 1.3 s.
) (
  input gclk,        // 100 MHz clock.
  output [7:0] ld    // 8 LEDs, lit when 1.
);

  // Counts clock cycles. Its top bit is 1 half the time.
  reg [N-1:0] counter = 0;
  always @(posedge gclk) counter <= counter + 1'b1;

  // LED 0 is lit while the top bit is 1; the others stay off.
  assign ld = {7'b0000000, counter[N-1]};

endmodule
