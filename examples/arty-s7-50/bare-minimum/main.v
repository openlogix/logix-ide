// Bare minimum for the Arty S7-50: the board's pins, ready for your design.
// It does nothing yet: the LEDs are held off.

module main (
  input clk12mhz,    // 12 MHz clock.
  input clk100mhz,   // 100 MHz clock.
  output [3:0] ld    // 4 LEDs, lit when 1.
);

  // Everything off for now.
  assign ld = 4'b0000;

  // Your design goes here.

endmodule
