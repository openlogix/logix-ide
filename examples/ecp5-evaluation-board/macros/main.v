// Macros for the ECP5-Evaluation-Board: blinks LED 0, on for ON_MS
// milliseconds and off for OFF_MS.
//
// ON_MS and OFF_MS are macros of the project. Change them in Project >
// Project Settings…, then upload again: the code stays as it is.
//
// The 12 MHz clock from the board's FTDI chip reaches the FPGA only with
// jumper JP2 fitted and JP1 removed, so the clock comes from the FPGA's
// internal oscillator (OSCG), about 2.4 MHz (310 MHz divided by 128).

`timescale 1ns / 1ps  // For the simulation-only clock below.

module main #(
  parameter CYCLES_PER_MS = 2400  // Clock cycles in a millisecond, at 2.4 MHz.
) (
  output [7:0] led  // 8 LEDs, lit when 0.
);

  // The clock: the internal oscillator, about 2.4 MHz.
  wire clk;
`ifdef SYNTHESIZE
  OSCG #(.DIV(128)) osc (.OSC(clk));  // 310 MHz / 128.
`else
  // Simulation only: a 2.42 MHz clock, as the oscillator gives.
  reg sim_clk = 1'b0;
  always #206.452 sim_clk = ~sim_clk;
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

  // LED 0 is lit while lit is 1; the others stay off.
  assign led = {7'b1111111, ~lit};

endmodule
