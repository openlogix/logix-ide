// Blinky for the BrisbaneSilicon 9k: blinks LED 0 about once a second.

module main #(
  parameter N = 25  // Counter width: 2^25 cycles at 27 MHz is about 1.2 s.
) (
  input clk_27mhz,   // 27 MHz clock.
  output [5:0] led   // 6 LEDs, lit when 0.
);

  // Counts clock cycles. Its top bit is 1 half the time.
  reg [N-1:0] counter = 0;
  always @(posedge clk_27mhz) counter <= counter + 1'b1;

  // LED 0 is lit while the top bit is 1; the others stay off.
  assign led = {5'b11111, ~counter[N-1]};

endmodule
