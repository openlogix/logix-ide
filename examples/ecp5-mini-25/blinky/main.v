// Blinky for the ECP5-Mini-25: blinks LED 0 about once a second.

module main #(
  parameter N = 24  // Counter width: 2^24 cycles at 16 MHz is about 1.0 s.
) (
  input clk_16mhz,   // 16 MHz clock.
  output [1:0] led   // 2 LEDs, lit when 1.
);

  // Counts clock cycles. Its top bit is 1 half the time.
  reg [N-1:0] counter = 0;
  always @(posedge clk_16mhz) counter <= counter + 1'b1;

  // LED 0 is lit while the top bit is 1; the others stay off.
  assign led = {1'b0, counter[N-1]};

endmodule
