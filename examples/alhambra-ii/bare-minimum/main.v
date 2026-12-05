// Bare minimum for the Alhambra II: a design that does nothing yet.
//
// The board's clock and LEDs are already declared and wired in pinout.pcf, so
// you can start adding your own logic right away. The LEDs are held off until
// your logic uses them. Build and upload it as it is: nothing lights up, which
// shows the board takes a design.
//
// The USB serial port isn't declared, so Debug can use it. The serial example
// shows how to use it in a design.

module main (
  input sys_clk,     // 12 MHz clock
  output [7:0] leds  // LEDs 0 to 7, lit when 1
);

  // Hold the LEDs off: they light at 1.
  assign leds = 8'b00000000;

  // Your logic goes here.

endmodule
