// Bare minimum for the ZedBoard: the board's pins, ready for your design.
// It does nothing yet: the LEDs are held off.

module main (
  input gclk,        // 100 MHz clock.
  output [7:0] ld    // 8 LEDs, lit when 1.
);

  // Everything off for now.
  assign ld = 8'b00000000;

  // Your design goes here.

endmodule
