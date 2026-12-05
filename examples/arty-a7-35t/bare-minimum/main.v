// Bare minimum for the Arty A7-35T: a design that does nothing yet.
//
// The board's clock and LEDs are already declared and wired in pinout.xdc, so
// you can start adding your own logic right away. The LEDs are held off until
// your logic uses them. Build and upload it as it is: nothing lights up, which
// shows the board takes a design.
//
// The USB serial port isn't declared, so Debug can use it. The serial example
// shows how to use it in a design.

module main (
  input sys_clk,     // 100 MHz clock
  output [3:0] leds  // LEDs 0 to 3, lit when 1
);

  // Hold the LEDs off: they light at 1.
  assign leds = 4'b0000;

  // Your logic goes here.

endmodule
