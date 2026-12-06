// Bare minimum for the FleaFPGA-Ohm: the board's pins, ready for your
// design. It does nothing yet: the LED is held off.

module main (
  input clk,     // 25 MHz clock.
  output stat    // LED, lit when 0.
);

  // Everything off for now.
  assign stat = 1'b1;

  // Your design goes here.

endmodule
