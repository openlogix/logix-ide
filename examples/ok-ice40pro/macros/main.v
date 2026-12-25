// Macros for the OK-iCE40Pro: blinks its LED, on for ON_MS milliseconds and
// off for OFF_MS.
//
// ON_MS and OFF_MS are macros of the project. Change them in Project >
// Project Settings…, then upload again: the code stays as it is.
//
// The LED is on the FPGA's RGB LED driver pad, so it's driven through the
// driver (SB_RGBA_DRV).

module main #(
  parameter CYCLES_PER_MS = 12000  // Clock cycles in a millisecond, at 12 MHz.
) (
  input clk,       // 12 MHz clock.
  output led_usr_r // LED, lit when 0.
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

  // The LED is lit while lit is 1.
  wire led_on = lit;

  // The RGB LED driver. The board wires the LED to its RGB2 pad.
  // A PWM input of 1 lights the LED.
`ifdef SYNTHESIZE
  SB_RGBA_DRV #(
    .CURRENT_MODE("0b1"),       // Half current mode.
    .RGB0_CURRENT("0b000001"),  // The lowest current on each pad: bright enough.
    .RGB1_CURRENT("0b000001"),
    .RGB2_CURRENT("0b000001")
  ) driver (
    .CURREN(1'b1),    // Current reference on.
    .RGBLEDEN(1'b1),  // Driver on.
    .RGB0PWM(1'b0),
    .RGB1PWM(1'b0),
    .RGB2PWM(led_on),
    .RGB2(led_usr_r),
    .RGB0(),  // The pads the board doesn't use.
    .RGB1()
  );
`else
  // Simulation only: the driver pulls the pad low to light the LED.
  assign led_usr_r = ~led_on;
`endif

endmodule
