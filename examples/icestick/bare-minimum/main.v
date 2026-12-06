// Bare minimum for the iCEstick Eval Kit: the board's pins, ready for your
// design. It does nothing yet: the LEDs are held off.

module main (
  input clk,         // 12 MHz clock.
  output [4:0] led   // 5 LEDs, lit when 1.
);

  // Everything off for now.
  assign led = 5'b00000;

  // Your design goes here.

endmodule
