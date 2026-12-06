// Bare minimum for the Mimas ECP5 Mini: the board's pins, ready for your
// design. It does nothing yet: the LEDs are held off.

module main (
  input clk,             // 100 MHz clock.
  output [3:0] led,      // 4 LEDs, lit when 1.
  output [2:0] rgb_led,  // RGB LED: [0] red, [1] green, [2] blue, lit when 0.
  input [3:0] sw,        // 4 buttons, 1 when pressed.
  input reset            // Reset button, 1 when pressed.
);

  // Everything off for now.
  assign led = 4'b0000;
  assign rgb_led = 3'b111;

  // Your design goes here.

endmodule
