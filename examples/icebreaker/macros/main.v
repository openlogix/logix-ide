// Macros for the iCEBreaker: blinks LED 0, the red one, on for ON_MS
// milliseconds and off for OFF_MS.
//
// ON_MS and OFF_MS are macros of the project. Change them in Project >
// Project Settings…, then upload again: the code stays as it is.

module main #(
  parameter CYCLES_PER_MS = 12000  // Clock cycles in a millisecond, at 12 MHz.
) (
  input clk,         // 12 MHz clock.
  output [1:0] led   // 2 LEDs: [0] red, [1] green, lit when 0.
);

  // Counts the clock cycles of a millisecond, again and again.
  reg [16:0] cycles = 17'd0;
  wire ms_done = (cycles == CYCLES_PER_MS - 1);

  // Counts the milliseconds of a blink, up to 65,535: first those with the
  // LED off, then those with it on.
  reg [15:0] ms = 16'd0;
  wire blink_done = (ms == `OFF_MS + `ON_MS - 1);

  always @(posedge clk) begin
    if (ms_done) begin
      cycles <= 17'd0;
      ms <= blink_done ? 16'd0 : ms + 1'b1;
    end else begin
      cycles <= cycles + 1'b1;
    end
  end

  // 1 while the LED is on.
  wire lit = (ms >= `OFF_MS);

  // LED 0 is lit while lit is 1; the others stay off.
  assign led = {1'b1, ~lit};

endmodule
