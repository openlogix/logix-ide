// Bare minimum for the BrisbaneSilicon 9k: the board's pins, ready for your
// design. It does nothing yet: the LEDs are held off.
//
// The UART's pins aren't declared, so Debug can use them.

module main (
  input clk_27mhz,   // 27 MHz clock.
  output [5:0] led,  // 6 LEDs, lit when 0.
  input [1:0] s      // 2 buttons, 0 when pressed; s[1] is also JTAG_SEL.
);

  // Everything off for now.
  assign led = 6'b111111;

  // Your design goes here.

endmodule
