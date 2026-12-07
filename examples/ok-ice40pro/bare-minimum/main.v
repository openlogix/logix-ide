// Bare minimum for the OK-iCE40Pro: the board's pins, ready for your
// design. It does nothing yet: the LEDs are held off. The USB serial port
// isn't declared, so Debug can use it. The serial example shows how to use
// it in a design.
//
// The LEDs are on the FPGA's RGB LED driver pads, so they're driven through
// the driver (SB_RGBA_DRV).

module main (
  input clk,         // 12 MHz clock.
  output led_usr_r,  // Red LED, lit when 0.
  output led_usr_b,  // Blue LED, lit when 0.
  input key_a,       // Button A, 0 when pressed.
  input key_b,       // Button B, 0 when pressed.
  input key_m,       // Button M, 0 when pressed.
  input key_u,       // Button U, 0 when pressed.
  input key_d,       // Button D, 0 when pressed.
  input key_l,       // Button L, 0 when pressed.
  input key_r        // Button R, 0 when pressed.
);

  // Which LEDs are lit: none yet.
  wire red_on = 1'b0;
  wire blue_on = 1'b0;

  // The RGB LED driver. The board wires the red LED to its RGB2 pad and the blue LED to RGB1.
  // A PWM input of 1 lights its LED.
`ifdef SYNTHESIZE
  SB_RGBA_DRV #(
    .CURRENT_MODE("0b1"),       // Half current mode.
    .RGB0_CURRENT("0b000001"),  // The lowest current on each pad: bright enough.
    .RGB1_CURRENT("0b000001"),
    .RGB2_CURRENT("0b000001")
  ) driver (
    .CURREN(1'b1),    // Current reference on.
    .RGBLEDEN(1'b1),  // Driver on.
    .RGB0PWM(1'b0),
    .RGB1PWM(blue_on),
    .RGB2PWM(red_on),
    .RGB2(led_usr_r),
    .RGB1(led_usr_b),
    .RGB0()  // The pad the board doesn't use.
  );
`else
  // Simulation only: the driver pulls a pad low to light its LED.
  assign led_usr_r = ~red_on;
  assign led_usr_b = ~blue_on;
`endif

  // Your design goes here.

endmodule
