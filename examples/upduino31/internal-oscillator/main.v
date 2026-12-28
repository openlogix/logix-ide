// Internal oscillator, for the UPduino v3.1: the RGB LED blinks green once a
// second from the FPGA's own oscillator, with no clock from the board.
//
// The oscillator is only approximate, so a blink is a little shorter or longer
// than a second, depending on your FPGA.
//
// The oscillator is in wizards.sv, made by the Internal Oscillator Wizard. To
// change its frequency, open that file, then set OSCILLATOR_HALF below to
// match.

module main #(
    // Clock cycles in half a blink, half a second.
    parameter OSCILLATOR_HALF = 6_000_000  // At 12 MHz
) (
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

  // Green is the oscillator's. Red and blue stay off.
  wire green_on = oscillator_blink;
  wire red_on = 1'b0;
  wire blue_on = 1'b0;

  // The RGB LED driver. The board wires red to its RGB2 pad, green to RGB0
  // and blue to RGB1. A PWM input of 1 lights its color.
`ifdef SYNTHESIZE
  SB_RGBA_DRV #(
      .CURRENT_MODE("0b1"),       // Half current mode.
      .RGB0_CURRENT("0b000001"),  // The lowest current, which is bright enough.
      .RGB1_CURRENT("0b000001"),
      .RGB2_CURRENT("0b000001")
  ) driver (
      .CURREN(1'b1),  // Current reference on.
      .RGBLEDEN(1'b1),  // Driver on.
      .RGB0PWM(green_on),
      .RGB1PWM(blue_on),
      .RGB2PWM(red_on),
      .RGB0(rgb_led[1]),
      .RGB1(rgb_led[2]),
      .RGB2(rgb_led[0])
  );
`else
  // Simulation only: the driver pulls a pad low to light its color.
  assign rgb_led = ~{blue_on, green_on, red_on};
`endif

endmodule
