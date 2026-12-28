// Internal oscillator, for the iCESugar v1.5: the RGB LED blinks green from the
// FPGA's own oscillator and red from the board's clock, each once a second.
//
// Both start together, and while they agree the LED blinks yellow. The
// oscillator is only approximate, so its green drifts away from the red: at
// once, or after some minutes, depending on your FPGA. The board's clock is the
// exact one.
//
// The oscillator is in wizards.sv, made by the Internal Oscillator Wizard. To
// change its frequency, open that file, then set OSCILLATOR_HALF below to
// match.

module main #(
    // Clock cycles in half a blink, half a second.
    parameter OSCILLATOR_HALF = 6_000_000,  // At 12 MHz
    parameter CLOCK_HALF = 6_000_000  // At 12 MHz
) (
    input clk,  // 12 MHz clock
    output [2:0] rgb_led  // RGB LED: [0] red, [1] green, [2] blue, lit when 0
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
  reg [22:0] clock_count = 23'd0;
  reg clock_blink = 1'b0;
  always @(posedge clk) begin
    if (clock_count == CLOCK_HALF - 1) begin
      clock_count <= 23'd0;
      clock_blink <= !clock_blink;
    end else begin
      clock_count <= clock_count + 1'b1;
    end
  end

  // Green is the oscillator's, red the board's clock's. Blue stays off.
  wire green_on = oscillator_blink;
  wire red_on = clock_blink;
  wire blue_on = 1'b0;

  // The RGB LED is on the FPGA's RGB LED driver pads, which can only be
  // driven through SB_RGBA_DRV, the iCE40 UltraPlus's LED driver cell. It
  // pulls a pad low (lighting its color) while its PWM input is 1, and leaves
  // it off while it's 0.
`ifdef SYNTHESIZE
  // The driver's pads: green on RGB0, red on RGB1, blue on RGB2.
  SB_RGBA_DRV #(
      .CURRENT_MODE("0b1"),       // Half current mode
      .RGB0_CURRENT("0b000001"),  // The lowest current, bright enough
      .RGB1_CURRENT("0b000001"),
      .RGB2_CURRENT("0b000001")
  ) rgb_driver (
      .CURREN  (1'b1),        // Turn the driver's current source on
      .RGBLEDEN(1'b1),        // Turn the three LED outputs on
      .RGB0PWM (green_on),
      .RGB1PWM (red_on),
      .RGB2PWM (blue_on),
      .RGB0    (rgb_led[1]),
      .RGB1    (rgb_led[0]),
      .RGB2    (rgb_led[2])
  );
`else
  // Simulation only: the simulator has no model of SB_RGBA_DRV, so these
  // lines give the pads the levels the driver gives them: 0 (lit) while a
  // color's input is 1, else 1 (off).
  assign rgb_led[0] = !red_on;
  assign rgb_led[1] = !green_on;
  assign rgb_led[2] = !blue_on;
`endif

endmodule
