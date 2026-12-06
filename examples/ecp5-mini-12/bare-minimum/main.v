// Bare minimum for the ECP5-Mini-12: the board's pins, ready for your
// design. It does nothing yet: the LEDs are held off.

module main (
  input clk_16mhz,   // 16 MHz clock.
  output [1:0] led   // 2 LEDs, lit when 1.
);

  // Everything off for now.
  assign led = 2'b00;

  // Your design goes here.

endmodule
