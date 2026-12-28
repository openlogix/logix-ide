// Internal oscillator, for the ECP5 Versa: two LEDs blink once a second each,
// LED 0 from the FPGA's own oscillator and LED 1 from the board's clock.
//
// Both start together. The oscillator is only approximate, so they drift apart:
// at once, or after some minutes, depending on your FPGA. LED 1 is the exact
// one.
//
// The oscillator is in wizards.sv, made by the Internal Oscillator Wizard. To
// change its frequency, open that file, then set OSCILLATOR_HALF below to
// match.

module main #(
    // Clock cycles in half a blink, half a second.
    parameter OSCILLATOR_HALF = 5_000_000,  // At 10 MHz
    parameter CLOCK_HALF = 50_000_000  // At 100 MHz
) (
    input clk,  // 100 MHz clock
    output [7:0] led  // 8 LEDs, lit when 0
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
  reg [25:0] clock_count = 26'd0;
  reg clock_blink = 1'b0;
  always @(posedge clk) begin
    if (clock_count == CLOCK_HALF - 1) begin
      clock_count <= 26'd0;
      clock_blink <= !clock_blink;
    end else begin
      clock_count <= clock_count + 1'b1;
    end
  end

  // LED 0 is the oscillator's, LED 1 the board's clock's. The others stay
  // off. The LEDs light at 0, so the bits are inverted.
  assign led = {6'b111111, !clock_blink, !oscillator_blink};

endmodule
