// Internal oscillator, for the Fomu: the RGB LED blinks green from the FPGA's
// own oscillator and red from the board's clock, each once a second.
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
    parameter CLOCK_HALF = 24_000_000  // At 48 MHz
) (
    input clki,  // 48 MHz clock
    output [2:0] rgb,  // RGB LED: [0] red, [1] green, [2] blue, lit when 0
    output usb_dp,  // Held low: disconnects the board's USB
    output usb_dn,  // Held low: disconnects the board's USB
    output usb_dp_pu  // Held low: disconnects the board's USB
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
  reg [24:0] clock_count = 25'd0;
  reg clock_blink = 1'b0;
  always @(posedge clki) begin
    if (clock_count == CLOCK_HALF - 1) begin
      clock_count <= 25'd0;
      clock_blink <= !clock_blink;
    end else begin
      clock_count <= clock_count + 1'b1;
    end
  end

  // Green is the oscillator's, red the board's clock's. Blue stays off.
  wire green_on = oscillator_blink;
  wire red_on = clock_blink;
  wire blue_on = 1'b0;

  // The RGB LED driver. The board wires red to its RGB1 pad, green to RGB2
  // and blue to RGB0. A PWM input of 1 lights its color.
`ifdef SYNTHESIZE
  SB_RGBA_DRV #(
      .CURRENT_MODE("0b1"),       // Half current mode.
      .RGB0_CURRENT("0b000001"),  // The lowest current, which is bright enough.
      .RGB1_CURRENT("0b000001"),
      .RGB2_CURRENT("0b000001")
  ) driver (
      .CURREN(1'b1),  // Current reference on.
      .RGBLEDEN(1'b1),  // Driver on.
      .RGB0PWM(blue_on),
      .RGB1PWM(red_on),
      .RGB2PWM(green_on),
      .RGB0(rgb[2]),
      .RGB1(rgb[0]),
      .RGB2(rgb[1])
  );
`else
  // Simulation only: the driver pulls a pad low to light its color.
  assign rgb = ~{blue_on, green_on, red_on};
`endif

  // Held low in every design: they disconnect the board from the computer's
  // USB, which would otherwise try to talk to a design without a USB stack.
  assign usb_dp = 1'b0;
  assign usb_dn = 1'b0;
  assign usb_dp_pu = 1'b0;

endmodule
