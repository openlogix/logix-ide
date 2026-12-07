// Bare minimum for the iCEBreaker: the board's pins, ready for your design.
// It does nothing yet: the LEDs are held off.
//
// The USB serial port isn't declared, so Debug can use it. The serial example
// shows how to use it in a design.
//
// The RGB LED is on the FPGA's RGB LED driver pads, so it's driven through
// the driver (SB_RGBA_DRV).

module main (
  input clk,              // 12 MHz clock.
  output [1:0] led,       // 2 LEDs: [0] red, [1] green, lit when 0.
  output [4:0] pmod_led,  // 5 LEDs on the break-off board, lit when 1.
  output [2:0] rgb_led,   // RGB LED: [0] red, [1] green, [2] blue, lit when 0.
  input btn,              // Button, 0 when pressed.
  input [2:0] pmod_btn    // 3 buttons on the break-off board, 1 when pressed.
);

  // Everything off for now.
  assign led = 2'b11;
  assign pmod_led = 5'b00000;

  // Which colors are lit: none yet.
  wire red_on = 1'b0;
  wire green_on = 1'b0;
  wire blue_on = 1'b0;

  // The RGB LED driver. The board wires red to its RGB0 pad, green to RGB1 and blue to RGB2.
  // A PWM input of 1 lights its color.
`ifdef SYNTHESIZE
  SB_RGBA_DRV #(
    .CURRENT_MODE("0b1"),       // Half current mode.
    .RGB0_CURRENT("0b000001"),  // The lowest current on each pad: bright enough.
    .RGB1_CURRENT("0b000001"),
    .RGB2_CURRENT("0b000001")
  ) driver (
    .CURREN(1'b1),    // Current reference on.
    .RGBLEDEN(1'b1),  // Driver on.
    .RGB0PWM(red_on),
    .RGB1PWM(green_on),
    .RGB2PWM(blue_on),
    .RGB0(rgb_led[0]),
    .RGB1(rgb_led[1]),
    .RGB2(rgb_led[2])
  );
`else
  // Simulation only: the driver pulls a pad low to light its color.
  assign rgb_led = ~{blue_on, green_on, red_on};
`endif

  // Your design goes here.

endmodule
