// Macros for the butterstick r1.0: blinks LED 0 in green, on for ON_MS
// milliseconds and off for OFF_MS.
//
// ON_MS and OFF_MS are macros of the project. Change them in Project >
// Project Settings…, then upload again: the code stays as it is.
//
// Its seven RGB LEDs are a matrix: an LED lights when its pin in leds and a
// color pin in leds_colors are both 1.

module main #(
  parameter CYCLES_PER_MS = 30000  // Clock cycles in a millisecond, at 30 MHz.
) (
  input clk_in,             // 30 MHz clock.
  output [6:0] leds,        // LED matrix: one pin per LED, lit when 1.
  output [2:0] leds_colors  // LED matrix colors: [0] red, [1] green, [2] blue.
);

  // Counts the clock cycles of a millisecond, again and again.
  reg [16:0] cycles = 17'd0;
  wire ms_done = (cycles == CYCLES_PER_MS - 1);

  // Counts the milliseconds of a blink, up to 65,535: first those with the
  // LED off, then those with it on.
  reg [15:0] ms = 16'd0;
  wire blink_done = (ms == `OFF_MS + `ON_MS - 1);

  always @(posedge clk_in) begin
    if (ms_done) begin
      cycles <= 17'd0;
      ms <= blink_done ? 16'd0 : ms + 1'b1;
    end else begin
      cycles <= cycles + 1'b1;
    end
  end

  // 1 while the LED is on.
  wire lit = (ms >= `OFF_MS);

  // Green only, and LED 0 lit while lit is 1; the others stay off.
  assign leds_colors = 3'b010;
  assign leds = {6'b000000, lit};

endmodule
