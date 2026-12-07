// Bare minimum for the Sipeed Tang Nano 9k: a design that does nothing yet.
//
// The board's clock and LEDs are already declared and wired in pinout.cst, so
// you can start adding your own logic right away. The LEDs are held off until
// your logic uses them. Build and upload it as it is: nothing lights up, which
// shows the board takes a design.
//
// The USB serial port isn't declared, so Debug can use it. The serial example
// shows how to use it in a design.

module main (
  input clk,      // 27 MHz clock
  output [5:0] led  // 6 LEDs, lit when 0
);

  // Hold the LEDs off: they light at 0.
  assign led = 6'b111111;

  // Your logic goes here.

endmodule
