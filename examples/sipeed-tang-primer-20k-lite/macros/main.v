// Macros for the Sipeed Tang Primer 20K Lite: blinks segment A of a 7-segment
// PMOD, on for ON_MS milliseconds and off for OFF_MS.
//
// ON_MS and OFF_MS are macros of the project. Change them in Project >
// Project Settings…, then upload again: the code stays as it is.
//
// The board has no user LEDs, so this blinks the top bar (segment A) of the
// right-hand digit of an iCEBreaker 7-segment display PMOD plugged into the
// board's top-right PMOD connector.

module main #(
  parameter CYCLES_PER_MS = 27000  // Clock cycles in a millisecond, at 27 MHz.
) (
    input        clk,       // 27MHz clock
    output [6:0] segs_n,    // Segments A to G, active low.
    output       digit_sel  // Digit select: 1 shows the right-hand digit.
);

  // Counts the clock cycles of a millisecond, again and again.
  reg [16:0] cycles = 17'd0;
  wire ms_done = (cycles == CYCLES_PER_MS - 1);

  // Counts the milliseconds of a blink, up to 65,535: first those with the
  // segment off, then those with it on.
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

  // 1 while the segment is on.
  wire lit = (ms >= `OFF_MS);

  // Segment A is on while lit is 1; the others stay off (high, since the
  // segments are active low).
  assign segs_n = {6'b11_1111, ~lit};

  // Show the right-hand digit.
  assign digit_sel = 1'b1;

endmodule
