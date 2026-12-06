// Bare minimum for the MicroPhase A7-Lite: the board's pins, ready for your
// design. It does nothing yet: the LEDs are held off.

module main (
  input clk_50m,       // 50 MHz clock.
  output [1:0] led     // 2 LEDs, lit when 0.
);

  // Everything off for now.
  assign led = 2'b11;

  // Your design goes here.

endmodule
