// Blinky for the Sipeed Tang Nano 9k: blinks LED 0 about once a second.
//
// Upload it to the board and LED 0 turns on and off, proof that the board,
// the tools and the upload all work.

module main #(
  // The counter's width. Its top bit flips every 2^(N-1) clock cycles, so at
  // 27 MHz, with N = 25, one blink (on and off) takes about 1.2 seconds.
  parameter N = 25
) (
  input clk,       // 27 MHz clock
  output [5:0] led // 6 LEDs, lit when 0
);

  // A free-running counter of clock cycles. It starts at 0, with the LED
  // off, and wraps around when it's full.
  reg [N-1:0] counter = {N{1'b0}};

  always @(posedge clk) begin
    counter <= counter + 1'b1;
  end

  // The counter's top bit lights LED 0, so it's on half the time. The LEDs
  // light at 0, so the bit is inverted, and the other LEDs are held off.
  assign led = {5'b11111, !counter[N-1]};

endmodule
