// Macros for the Fomu: blinks the RGB LED in green, on for ON_MS milliseconds
// and off for OFF_MS.
//
// ON_MS and OFF_MS are macros of the project. Change them in Project >
// Project Settings…, then upload again: the code stays as it is.
//
// The RGB LED is on the FPGA's RGB LED driver pads, so it's driven through
// the driver (SB_RGBA_DRV).

module main #(
  parameter CYCLES_PER_MS = 48000  // Clock cycles in a millisecond, at 48 MHz.
) (
  input clki,           // 48 MHz clock.
  output [2:0] rgb,     // RGB LED: [0] red, [1] green, [2] blue, lit when 0.
  output usb_dp,        // Held low: disconnects the board from the computer's USB.
  output usb_dn,        // Held low: disconnects the board from the computer's USB.
  output usb_dp_pu      // Held low: disconnects the board from the computer's USB.
);

  // Held low in every design: they disconnect the board from the computer's
  // USB, which would otherwise try to talk to a design without a USB stack.
  assign usb_dp = 1'b0;
  assign usb_dn = 1'b0;
  assign usb_dp_pu = 1'b0;

  // Counts the clock cycles of a millisecond, again and again.
  reg [16:0] cycles = 17'd0;
  wire ms_done = (cycles == CYCLES_PER_MS - 1);

  // Counts the milliseconds of a blink, up to 65,535: first those with the
  // LED off, then those with it on.
  reg [15:0] ms = 16'd0;
  wire blink_done = (ms == `OFF_MS + `ON_MS - 1);

  always @(posedge clki) begin
    if (ms_done) begin
      cycles <= 17'd0;
      ms <= blink_done ? 16'd0 : ms + 1'b1;
    end else begin
      cycles <= cycles + 1'b1;
    end
  end

  // 1 while the LED is on.
  wire lit = (ms >= `OFF_MS);

  // Which colors are lit: green while lit is 1.
  wire red_on = 1'b0;
  wire green_on = lit;
  wire blue_on = 1'b0;

  // The RGB LED driver. The board wires red to its RGB1 pad, green to RGB2 and blue to RGB0.
  // A PWM input of 1 lights its color.
`ifdef SYNTHESIZE
  SB_RGBA_DRV #(
    .CURRENT_MODE("0b1"),       // Half current mode.
    .RGB0_CURRENT("0b000001"),  // The lowest current on each pad: bright enough.
    .RGB1_CURRENT("0b000001"),
    .RGB2_CURRENT("0b000001")
  ) driver (
    .CURREN(1'b1),    // Current reference on.
    .RGBLEDEN(1'b1),  // Driver on.
    .RGB0PWM(blue_on),
    .RGB1PWM(red_on),
    .RGB2PWM(green_on),
    .RGB0(rgb[2]),
    .RGB1(rgb[0]),
    .RGB2(rgb[1])
  );
`else
  // Simulation only: the driver pulls a pad low to light its color.
  assign rgb = ~{blue_on, green_on, red_on};
`endif

endmodule
