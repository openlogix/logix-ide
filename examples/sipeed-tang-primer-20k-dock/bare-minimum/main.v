// Bare minimum for the Sipeed Tang Primer 20K Dock: the board's pins, ready
// for your design. It does nothing yet: the LEDs are held off.

module main (
  input clk,         // 27 MHz clock.
  output [5:0] led   // 6 LEDs, lit when 0.
);

  // Everything off for now: the LEDs light at 0.
  assign led = 6'b111111;

  // Your design goes here.

endmodule
