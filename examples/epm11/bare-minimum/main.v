// Bare minimum for the BrisbaneSilicon EPM11: the board's pins, ready for
// your design. It does nothing yet: the LED is held off.

module main (
  input clk_27mhz, // 27 MHz clock.
  output led       // LED, lit when 0.
);

  // Everything off for now.
  assign led = 1'b1;

  // Your design goes here.

endmodule
