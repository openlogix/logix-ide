// Macros for the ODT_IcyBlue_Feather: blinks its LED, on for ON_MS
// milliseconds and off for OFF_MS.
//
// ON_MS and OFF_MS are macros of the project. Change them in Project >
// Project Settings…, then upload again: the code stays as it is.
//
// No board clock is described, so the clock comes from the FPGA's internal 48
// MHz oscillator (SB_HFOSC).

`timescale 1ns / 1ps  // For the simulation-only clock below.

module main #(
  parameter CYCLES_PER_MS = 48000  // Clock cycles in a millisecond, at 48 MHz.
) (
  output led2  // LED, lit when 1.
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

  // The LED is lit while lit is 1.
  assign led2 = lit;

endmodule
