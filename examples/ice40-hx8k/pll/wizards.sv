// This project's Wizard modules, each made by its Wizard (Open Logix Wizards).
// To change a module, open it in its Wizard; a module that is off isn't built.

// ---- Begin Open Logix Wizard ----
// To change this code, open it in its Wizard again, with the values below.
// {
//   "wizard": "pll",
//   "version": 4,
//   "parameters": {
//     "module_name": "pll",
//     "input_mhz": 12,
//     "output_mhz": 24,
//     "pll_cell": "SB_PLL40_CORE",
//     "simulation": "exact"
//   }
// }
`timescale 1ns / 1ps

// PLL: 12 MHz in, 24 MHz wanted, 24 MHz out.
// - The FPGA is the ICE40HX8K-CT256 (iCE40).
// - The board is the iCE40-HX8K Breakout Board.
// - The input clock comes through the clock network.
// - The output is input × (DIVF + 1) / ((DIVR + 1) × 2^DIVQ).
// - The PFD is 12 MHz (10 to 133 MHz).
// - The VCO is 768 MHz (533 to 1066 MHz).
module pll (
    input  wire clk_in,   // 12 MHz
    output wire clk_out,  // 24 MHz
    output wire locked
);
  wire pll_lock;
`ifdef SYNTHESIZE
  SB_PLL40_CORE #(
      .DIVR        (4'd0),
      .DIVF        (7'd63),
      .DIVQ        (3'd5),
      .FILTER_RANGE(3'd1)
  ) pll_i (
      .REFERENCECLK   (clk_in),
      .PLLOUTCORE     (clk_out),
      .LOCK           (pll_lock),
      .RESETB         (1'b1),
      .BYPASS         (1'b0),
      .PLLOUTGLOBAL   (),
      .EXTFEEDBACK    (),
      .DYNAMICDELAY   (),
      .LATCHINPUTVALUE(),
      .SDI            (),
      .SCLK           (),
      .SDO            ()
  );
`else
  // In simulation the output is an ideal 24 MHz clock,
  // locked after 8 input clocks.
  reg pll_sim_clk = 1'b0;
  reg pll_sim_locked = 1'b0;
  reg [2:0] pll_sim_count = 3'd0;
  always @(posedge clk_in) begin
    if (!pll_sim_locked) begin
      pll_sim_count <= pll_sim_count + 3'd1;
      if (pll_sim_count == 3'd7) pll_sim_locked <= 1'b1;
    end
  end
  always begin
    #20.833ns;
    pll_sim_clk = pll_sim_locked ? !pll_sim_clk : 1'b0;
  end
  assign clk_out  = pll_sim_clk;
  assign pll_lock = pll_sim_locked;
`endif

  // locked follows the PLL's lock, in step with clk_out, so logic on clk_out
  // can use it as a reset: it goes low at once when the PLL loses lock, and
  // high 2 cycles of clk_out after it locks.
  reg [1:0] lock_sync = 2'b00;
  always @(posedge clk_out or negedge pll_lock) begin
    if (!pll_lock) lock_sync <= 2'b00;
    else lock_sync <= {lock_sync[0], 1'b1};
  end
  assign locked = lock_sync[1];
endmodule
// ---- End Open Logix Wizard (#f0e9) ----
