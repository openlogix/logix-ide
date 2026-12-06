// Blinky for the Icepi Zero: blinks LED 0 about once a second.

module main #(
  parameter N = 26  // Counter width: 2^26 cycles at 50 MHz is about 1.3 s.
) (
  input global_clk,  // 50 MHz clock.
  output [4:0] led   // 5 LEDs, lit when 1.
);

  // Counts clock cycles. Its top bit is 1 half the time.
  reg [N-1:0] counter = 0;
  always @(posedge global_clk) counter <= counter + 1'b1;

  // LED 0 is lit while the top bit is 1; the others stay off.
  assign led = {4'b0000, counter[N-1]};

endmodule
