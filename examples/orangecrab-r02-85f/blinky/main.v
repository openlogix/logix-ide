// Blinky for the OrangeCrab r0.2 85K: blinks its LED about once a second.

module main #(
  parameter N = 26  // Counter width: 2^26 cycles at 48 MHz is about 1.4 s.
) (
  input ref_clk, // 48 MHz clock.
  output led_r   // LED, lit when 0.
);

  // Counts clock cycles. Its top bit is 1 half the time.
  reg [N-1:0] counter = 0;
  always @(posedge ref_clk) counter <= counter + 1'b1;

  // The LED is lit while the top bit is 1 (it lights at 0, so inverted).
  assign led_r = ~counter[N-1];

endmodule
