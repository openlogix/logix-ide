// Macros for the UPduino v3.0: blinks the RGB LED in green, on for ON_MS
// milliseconds and off for OFF_MS.
//
// ON_MS and OFF_MS are macros of the project. Change them in Project >
// Project Settings…, then upload again: the code stays as it is.
//
// The board's 12 MHz oscillator reaches the FPGA only with a jumper shorted,
// so the clock comes from the FPGA's internal 48 MHz oscillator (SB_HFOSC).
// The RGB LED is on the FPGA's RGB LED driver pads, so it's driven through
// the driver (SB_RGBA_DRV).

`timescale 1ns / 1ps  // For the simulation-only clock below.

module main #(
  parameter CYCLES_PER_MS = 48000  // Clock cycles in a millisecond, at 48 MHz.
) (
  output [2:0] rgb_led  // RGB LED: [0] red, [1] green, [2] blue, lit when 0.
);

  // The clock: the internal oscillator at 48 MHz.
  wire clk;
`ifdef SYNTHESIZE
  SB_HFOSC #(.CLKHF_DIV("0b00")) osc (  // 0b00: 48 MHz, undivided.
    .CLKHFPU(1'b1),  // Powered up.
    .CLKHFEN(1'b1),  // Output enabled.
    .CLKHF(clk),
    // Trim inputs: unused, left unconnected (they act only with
    // CLKHF_TRIM_EN).
    .TRIM0(), .TRIM1(), .TRIM2(), .TRIM3(), .TRIM4(),
    .TRIM5(), .TRIM6(), .TRIM7(), .TRIM8(), .TRIM9()
  );
`else
  // Simulation only: a 48 MHz clock, as the oscillator gives.
  reg sim_clk = 1'b0;
  always #10.417 sim_clk = ~sim_clk;
  assign clk = sim_clk;
`endif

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

  // Which colors are lit: green while lit is 1.
  wire red_on = 1'b0;
  wire green_on = lit;
  wire blue_on = 1'b0;

  // The RGB LED driver. The board wires red to its RGB2 pad, green to RGB0 and blue to RGB1.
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
    .RGB0PWM(green_on),
    .RGB1PWM(blue_on),
    .RGB2PWM(red_on),
    .RGB0(rgb_led[1]),
    .RGB1(rgb_led[2]),
    .RGB2(rgb_led[0])
  );
`else
  // Simulation only: the driver pulls a pad low to light its color.
  assign rgb_led = ~{blue_on, green_on, red_on};
`endif

endmodule
