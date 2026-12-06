// Bare minimum for the ECP5 Versa: the board's pins, ready for your design.
// It does nothing yet: the LEDs are held off.
//
// The USB serial port isn't declared, so Debug can use it. The serial example
// shows how to use it in a design.

module main (
  input clk,          // 100 MHz clock.
  output [7:0] led,   // 8 LEDs, lit when 0.
  input gsrn,         // Button SW1, 0 when pressed; also the FPGA's GSRN reset.
  input [3:0] sw3_1,  // 4 switches, 0 when on.
  input [3:0] sw3_2   // 4 more switches, 0 when on.
);

  // Everything off for now.
  assign led = 8'b11111111;

  // Your design goes here.

endmodule
