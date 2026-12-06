// Blinky for the Arty A7-100T: blinks LED 0 about once a second.

module main #(
  parameter N = 27  // Counter width: 2^27 cycles at 100 MHz is about 1.3 s.
) (
  input clk100mhz,   // 100 MHz clock.
  output [3:0] ld    // 4 LEDs, lit when 1.
);

  // Counts clock cycles. Its top bit is 1 half the time.
  reg [N-1:0] counter = 0;
  always @(posedge clk100mhz) counter <= counter + 1'b1;

  // LED 0 is lit while the top bit is 1; the others stay off.
  assign ld = {3'b000, counter[N-1]};

endmodule
