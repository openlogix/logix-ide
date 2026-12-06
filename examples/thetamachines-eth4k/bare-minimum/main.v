// Bare minimum for the Theta Machines ETH4K: the board's pins, ready for
// your design. It does nothing yet: the LEDs are held off.

module main (
  input clk_25mhz,   // 25 MHz clock.
  output [3:0] led   // 4 LEDs, lit when 1.
);

  // Everything off for now.
  assign led = 4'b0000;

  // Your design goes here.

endmodule
