// Bare minimum for the Sipeed Tang Nano 20k: the board's pins, ready for your
// design. It does nothing yet: the LEDs are held off.
//
// The USB serial port isn't declared, so Debug can use it. The serial example
// shows how to use it in a design.

module main (
  input clk,            // 27 MHz clock.
  output [5:0] led,     // 6 LEDs, lit when 0.
  input [1:0] buttons   // 2 buttons, 1 when pressed.
);

  // Everything off for now.
  assign led = 6'b111111;

  // Your design goes here.

endmodule
