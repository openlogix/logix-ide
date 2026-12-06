// Bare minimum for the Zybo Z7-20: the board's pins, ready for your design.
// It does nothing yet: the LEDs are held off.

module main (
  input sysclk,      // 125 MHz clock.
  output [3:0] ld    // 4 LEDs, lit when 1.
);

  // Everything off for now.
  assign ld = 4'b0000;

  // Your design goes here.

endmodule
