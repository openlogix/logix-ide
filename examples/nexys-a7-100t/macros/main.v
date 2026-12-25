// Macros for the Nexys A7-100T / Nexys 4 DDR: blinks LED 0, on for ON_MS
// milliseconds and off for OFF_MS.
//
// ON_MS and OFF_MS are macros of the project. Change them in Project >
// Project Settings…, then upload again: the code stays as it is.

module main #(
  // Clock cycles in a millisecond, at 100 MHz.
  parameter CYCLES_PER_MS = 100000
) (
  input clk100mhz,    // 100 MHz clock.
  output [15:0] ld    // 16 LEDs, lit when 1.
);

  // Counts the clock cycles of a millisecond, again and again.
  reg [16:0] cycles = 17'd0;
  wire ms_done = (cycles == CYCLES_PER_MS - 1);

  // Counts the milliseconds of a blink, up to 65,535: first those with the
  // LED off, then those with it on.
  reg [15:0] ms = 16'd0;
  wire blink_done = (ms == `OFF_MS + `ON_MS - 1);

  always @(posedge clk100mhz) begin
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
  assign ld = {15'b000000000000000, lit};

endmodule
