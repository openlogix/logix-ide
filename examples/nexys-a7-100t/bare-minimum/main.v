// Bare minimum for the Nexys A7-100T / Nexys 4 DDR: the board's pins, ready
// for your design. It does nothing yet: the LEDs are held off.

module main (
  input clk100mhz,    // 100 MHz clock.
  output [15:0] ld    // 16 LEDs, lit when 1.
);

  // Everything off for now.
  assign ld = 16'b0000000000000000;

  // Your design goes here.

endmodule
