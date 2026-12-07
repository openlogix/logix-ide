// Bare minimum for the Sipeed Tang Nano: the board's pins, ready for your
// design. It does nothing yet: the LED is held off.
//
// The USB serial port isn't declared, so Debug can use it. The serial example
// shows how to use it in a design.

module main (
  input clk,     // 24 MHz clock.
  output led_r   // LED, lit when 0.
);

  // Everything off for now.
  assign led_r = 1'b1;

  // Your design goes here.

endmodule
