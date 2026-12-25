// Macros for the BrisbaneSilicon EPM11: blinks its LED, on for ON_MS
// milliseconds and off for OFF_MS.
//
// ON_MS and OFF_MS are macros of the project. Change them in Project >
// Project Settings…, then upload again: the code stays as it is.

module main #(
  parameter CYCLES_PER_MS = 27000  // Clock cycles in a millisecond, at 27 MHz.
) (
  input clk_27mhz, // 27 MHz clock.
  output led       // LED, lit when 0.
);

  // Counts the clock cycles of a millisecond, again and again.
  reg [16:0] cycles = 17'd0;
  wire ms_done = (cycles == CYCLES_PER_MS - 1);

  // Counts the milliseconds of a blink, up to 65,535: first those with the
  // LED off, then those with it on.
  reg [15:0] ms = 16'd0;
  wire blink_done = (ms == `OFF_MS + `ON_MS - 1);

  always @(posedge clk_27mhz) begin
    if (ms_done) begin
      cycles <= 17'd0;
      ms <= blink_done ? 16'd0 : ms + 1'b1;
    end else begin
      cycles <= cycles + 1'b1;
    end
  end

  // 1 while the LED is on.
  wire lit = (ms >= `OFF_MS);

  // The LED is lit while lit is 1 (it lights at 0, so inverted).
  assign led = ~lit;

endmodule
