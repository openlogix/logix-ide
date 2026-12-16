// This project's Wizard modules, each made by its Wizard (Open Logix Wizards).
// To change a module, open it in its Wizard; a module that is off isn't built.

// ---- Begin Open Logix Wizard ----
// To change this code, open it in its Wizard again, with the values below.
// {
//   "wizard": "pll",
//   "version": 4,
//   "parameters": {
//     "module_name": "pll",
//     "input_mhz": 100,
//     "output_mhz": 24,
//     "simulation": "exact"
//   }
// }
`timescale 1ns / 1ps

// PLL: 100 MHz in, 24 MHz wanted, 24 MHz out.
// - The FPGA is the XC7A100T-1CSG324 (Artix-7).
// - The board is the Nexys A7-100T / Nexys 4 DDR (Xilinx, Artix7).
// - The VCO is input / DIVCLK_DIVIDE × CLKFBOUT_MULT.
// - The output is VCO / CLKOUT0_DIVIDE.
// - The PFD is 100 MHz (19 to 450 MHz).
// - The VCO is 1200 MHz (800 to 1600 MHz, for speed grade -1).
module pll (
    input  wire clk_in,   // 100 MHz
    output wire clk_out,  // 24 MHz
    output wire locked
);
  wire pll_lock;
`ifdef SYNTHESIZE
  wire pll_clkout0;
  wire pll_clkfb;
  PLLE2_BASE #(
      .CLKIN1_PERIOD ("10.0"),
      .DIVCLK_DIVIDE (1),
      .CLKFBOUT_MULT (12),
      .CLKOUT0_DIVIDE(50)
  ) pll_i (
      .CLKIN1  (clk_in),
      .CLKOUT0 (pll_clkout0),
      .CLKFBOUT(pll_clkfb),
      .CLKFBIN (pll_clkfb),
      .LOCKED  (pll_lock),
      .PWRDWN  (1'b0),
      .RST     (1'b0),
      .CLKOUT1 (),
      .CLKOUT2 (),
      .CLKOUT3 (),
      .CLKOUT4 (),
      .CLKOUT5 ()
  );
  BUFG pll_bufg (
      .I(pll_clkout0),
      .O(clk_out)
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
// ---- End Open Logix Wizard (#ecfe) ----
