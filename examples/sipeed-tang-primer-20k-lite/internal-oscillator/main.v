// Internal oscillator, for the Sipeed Tang Primer 20K Lite: two segments blink
// once a second each, segment A, the top one from the FPGA's own oscillator and
// segment D, the bottom one from the board's clock.
//
// The board has no LEDs, so this needs the iCEBreaker 7-segment display PMOD on
// the Lite's top-right PMOD connector, as blinky does.
//
// Both start together. The oscillator is only approximate, so they drift apart:
// at once, or after some minutes, depending on your FPGA. Segment D is the
// exact one.
//
// The oscillator is in wizards.sv, made by the Internal Oscillator Wizard. To
// change its frequency, open that file, then set OSCILLATOR_HALF below to
// match.

module main #(
    // Clock cycles in half a blink, half a second.
    parameter OSCILLATOR_HALF = 6_250_000,  // At 12.5 MHz
    parameter CLOCK_HALF = 13_500_000  // At 27 MHz
) (
    input clk,  // 27 MHz clock
    output [6:0] segs_n,  // Segments A to G, active low
    output digit_sel  // Digit select: 1 shows the right-hand digit
);

  // The FPGA's own oscillator.
  wire oscillator_clk;
  oscillator oscillator_i (.clk(oscillator_clk));

  // Changes every half second, by the oscillator.
  reg [22:0] oscillator_count = 23'd0;
  reg oscillator_blink = 1'b0;
  always @(posedge oscillator_clk) begin
    if (oscillator_count == OSCILLATOR_HALF - 1) begin
      oscillator_count <= 23'd0;
      oscillator_blink <= !oscillator_blink;
    end else begin
      oscillator_count <= oscillator_count + 1'b1;
    end
  end

  // The same, by the board's clock.
  reg [23:0] clock_count = 24'd0;
  reg clock_blink = 1'b0;
  always @(posedge clk) begin
    if (clock_count == CLOCK_HALF - 1) begin
      clock_count <= 24'd0;
      clock_blink <= !clock_blink;
    end else begin
      clock_count <= clock_count + 1'b1;
    end
  end

  // Segment A (bit 0) is the oscillator's, segment D (bit 3) the board's
  // clock's. The others stay off. They light at 0, so the bits are inverted.
  assign segs_n = {3'b111, !clock_blink, 2'b11, !oscillator_blink};

  // Show the right-hand digit.
  assign digit_sel = 1'b1;

endmodule
