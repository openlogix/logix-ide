// Bare minimum for the Icesugar Pro: a design that does nothing yet.
//
// The board's clock and LED are already declared and wired in pinout.lpf, so
// you can start adding your own logic right away. The LED is held off until
// your logic uses it. Build and upload it as it is: nothing lights up, which
// shows the board takes a design.
//
// The USB serial port isn't declared, so Debug can use it. The serial example
// shows how to use it in a design.

module main (
  input clk_25mhz,  // 25 MHz clock
  output led        // LED, lit when 0
);

  // Hold the LED off: it lights at 0.
  assign led = 1'b1;

  // Your logic goes here.

endmodule
