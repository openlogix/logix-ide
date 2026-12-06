// Bare minimum for the ZedBoard: the board's pins, ready for your design.
// It does nothing yet: the LEDs are held off.

module main (
  input gclk,        // 100 MHz clock.
  output [3:0] ld    // 4 LEDs, lit when 1.
);

  // Everything off for now.
  assign ld = 4'b0000;

  // Your design goes here.

endmodule
