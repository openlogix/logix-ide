// Macros for the ARiCE v1: blinks LED 0, on for ON_MS milliseconds and off
// for OFF_MS.
//
// ON_MS and OFF_MS are macros of the project. Change them in Project >
// Project Settings…, then upload again: the code stays as it is.
//
// The LEDs are on the FPGA's RGB LED driver pads, so they're driven through
// the driver (SB_RGBA_DRV).

module main #(
  parameter CYCLES_PER_MS = 12000  // Clock cycles in a millisecond, at 12 MHz.
) (
  input clk,            // 12 MHz clock.
  output [2:0] rgb_led  // 3 LEDs, lit when 0.
);

  // Counts the clock cycles of a millisecond, again and again.
  reg [16:0] cycles = 17'd0;
  wire ms_done = (cycles == CYCLES_PER_MS - 1);

  // Counts the milliseconds of a blink, up to 65,535: first those with the
  // LED off, then those with it on.
  reg [15:0] ms = 16'd0;
  wire blink_done = (ms == `OFF_MS + `ON_MS - 1);

  always @(posedge clk) begin
    if (ms_done) begin
      cycles <= 17'd0;
      ms <= blink_done ? 16'd0 : ms + 1'b1;
    end else begin
      cycles <= cycles + 1'b1;
    end
  end

  // 1 while the LED is on.
  wire lit = (ms >= `OFF_MS);

  // Which LEDs are lit: LED 0 while lit is 1.
  wire [2:0] led_on = {2'b00, lit};

  // The RGB LED driver. The board wires bit 0 to its RGB0 pad, bit 1 to RGB1 and bit 2 to RGB2.
  // A PWM input of 1 lights its LED.
`ifdef SYNTHESIZE
  SB_RGBA_DRV #(
    .CURRENT_MODE("0b1"),       // Half current mode.
    .RGB0_CURRENT("0b000001"),  // The lowest current on each pad: bright enough.
    .RGB1_CURRENT("0b000001"),
    .RGB2_CURRENT("0b000001")
  ) driver (
    .CURREN(1'b1),    // Current reference on.
    .RGBLEDEN(1'b1),  // Driver on.
    .RGB0PWM(led_on[0]),
    .RGB1PWM(led_on[1]),
    .RGB2PWM(led_on[2]),
    .RGB0(rgb_led[0]),
    .RGB1(rgb_led[1]),
    .RGB2(rgb_led[2])
  );
`else
  // Simulation only: the driver pulls a pad low to light its LED.
  assign rgb_led = ~led_on;
`endif

endmodule
