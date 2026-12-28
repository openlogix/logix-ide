// Internal oscillator, for the butterstick r1.0: two LEDs blink once a second
// each, LED 0 from the FPGA's own oscillator and LED 1 from the board's clock.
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
    parameter CLOCK_HALF = 15_000_000  // At 30 MHz
) (
    input clk_in,  // 30 MHz clock
    output [6:0] leds,  // LED matrix: one pin per LED, lit when 1
    output [2:0] leds_colors  // LED matrix colors: [0] red, [1] green, [2] blue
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
  always @(posedge clk_in) begin
    if (clock_count == CLOCK_HALF - 1) begin
      clock_count <= 24'd0;
      clock_blink <= !clock_blink;
    end else begin
      clock_count <= clock_count + 1'b1;
    end
  end

  // LED 0 is the oscillator's, LED 1 the board's clock's. The others stay
  // off.
  assign leds = {5'b00000, clock_blink, oscillator_blink};

  // The LEDs light in green.
  assign leds_colors = 3'b010;

endmodule
