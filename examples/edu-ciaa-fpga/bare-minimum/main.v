// Bare minimum for the EDU-CIAA-FPGA: the board's pins, ready for your
// design. It does nothing yet: the LEDs are held off.
//
// The USB serial port isn't declared, so Debug can use it.

module main (
  input clk,          // 12 MHz clock.
  output [3:0] led,   // 4 LEDs, lit when 1.
  input [3:0] boton   // 4 buttons, 0 when pressed.
);

  // Everything off for now.
  assign led = 4'b0000;

  // Your design goes here.

endmodule
