// Internal oscillator, for the OK-iCE40Pro: the LED blinks once a second from
// the FPGA's own oscillator, with no clock from the board.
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
    output led_usr_r  // LED, lit when 0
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

  wire led_on = oscillator_blink;

  // The RGB LED driver. The board wires the LED to its RGB2 pad.
  // A PWM input of 1 lights the LED.
`ifdef SYNTHESIZE
  SB_RGBA_DRV #(
      .CURRENT_MODE("0b1"),       // Half current mode.
      .RGB0_CURRENT("0b000001"),  // The lowest current, which is bright enough.
      .RGB1_CURRENT("0b000001"),
      .RGB2_CURRENT("0b000001")
  ) driver (
      .CURREN(1'b1),  // Current reference on.
      .RGBLEDEN(1'b1),  // Driver on.
      .RGB0PWM(1'b0),
      .RGB1PWM(1'b0),
      .RGB2PWM(led_on),
      .RGB2(led_usr_r),
      .RGB0(),  // The pads the board doesn't use.
      .RGB1()
  );
`else
  // Simulation only: the driver pulls the pad low to light the LED.
  assign led_usr_r = ~led_on;
`endif

endmodule
