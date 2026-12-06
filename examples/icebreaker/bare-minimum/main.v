// Bare minimum for the iCEBreaker: the board's pins, ready for your design.
// It does nothing yet: the LEDs are held off.
//
// The USB serial port isn't declared, so Debug can use it. The serial example
// shows how to use it in a design.

module main (
  input clk,              // 12 MHz clock.
  output [1:0] led,       // 2 LEDs: [0] red, [1] green, lit when 0.
  output [4:0] pmod_led,  // 5 LEDs on the break-off board, lit when 1.
  input btn,              // Button, 0 when pressed.
  input [2:0] pmod_btn    // 3 buttons on the break-off board, 1 when pressed.
);

  // Everything off for now.
  assign led = 2'b11;
  assign pmod_led = 5'b00000;

  // Your design goes here.

endmodule
