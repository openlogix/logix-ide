// Internal oscillator, for the ARiCE v1: two LEDs blink once a second each, LED
// 0 from the FPGA's own oscillator and LED 1 from the board's clock.
//
// Both start together. The oscillator is only approximate, so they drift apart:
// at once, or after some minutes, depending on your FPGA. LED 1 is the exact
// one.
//
// The oscillator is in wizards.sv, made by the Internal Oscillator Wizard. To
// change its frequency, open that file, then set OSCILLATOR_HALF below to
// match.

module main #(
    // Clock cycles in half a blink, half a second.
    parameter OSCILLATOR_HALF = 6_000_000,  // At 12 MHz
    parameter CLOCK_HALF = 6_000_000  // At 12 MHz
) (
    input clk,  // 12 MHz clock
    output [2:0] rgb_led  // 3 LEDs, lit when 0
);

  // The FPGA's own oscillator.
  wire oscillator_clk;
  oscillator oscillator_i (.clk(oscillator_clk));

  // Changes every half second, by the oscillator.
  reg [22:0] oscillator_count = 23'd0;
  reg oscillator_blink = 1'b0;
  always @(posedge oscillator_clk) begin
    if (oscillator_count == OSCILLATOR_HALF - 1) begin
      oscillator_count <= 23'd0;
      oscillator_blink <= !oscillator_blink;
    end else begin
      oscillator_count <= oscillator_count + 1'b1;
    end
  end

  // The same, by the board's clock.
  reg [22:0] clock_count = 23'd0;
  reg clock_blink = 1'b0;
  always @(posedge clk) begin
    if (clock_count == CLOCK_HALF - 1) begin
      clock_count <= 23'd0;
      clock_blink <= !clock_blink;
    end else begin
      clock_count <= clock_count + 1'b1;
    end
  end

  // LED 0 is the oscillator's, LED 1 the board's clock's. LED 2 stays off.
  wire [2:0] led_on = {1'b0, clock_blink, oscillator_blink};

  // The RGB LED driver. The board wires bit 0 to its RGB0 pad, bit 1 to RGB1
  // and bit 2 to RGB2. A PWM input of 1 lights its LED.
`ifdef SYNTHESIZE
  SB_RGBA_DRV #(
      .CURRENT_MODE("0b1"),       // Half current mode.
      .RGB0_CURRENT("0b000001"),  // The lowest current, which is bright enough.
      .RGB1_CURRENT("0b000001"),
      .RGB2_CURRENT("0b000001")
  ) driver (
      .CURREN(1'b1),  // Current reference on.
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
