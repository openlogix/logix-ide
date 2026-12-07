// Bare minimum for the Sipeed Tang Nano 1k: the board's pins, ready for
// your design. It does nothing yet: the LED is held off.

module main (
  input clk,         // 27 MHz clock.
  output led_r,      // LED, lit when 0.
  input [1:0] key    // 2 buttons, 0 when pressed; key[1] is also JTAGSEL_N.
);

  // Everything off for now.
  assign led_r = 1'b1;

  // Your design goes here.

endmodule
