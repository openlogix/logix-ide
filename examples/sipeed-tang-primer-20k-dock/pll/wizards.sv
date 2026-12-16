// This project's Wizard modules, each made by its Wizard (Open Logix Wizards).
// To change a module, open it in its Wizard; a module that is off isn't built.

// ---- Begin Open Logix Wizard ----
// To change this code, open it in its Wizard again, with the values below.
// {
//   "wizard": "pll",
//   "version": 4,
//   "parameters": {
//     "module_name": "pll",
//     "input_mhz": 27,
//     "output_mhz": 24,
//     "simulation": "exact"
//   }
// }
`timescale 1ns / 1ps

// PLL: 27 MHz in, 24 MHz wanted, 24 MHz out.
// - The FPGA is the GW2A-LV18PG256C8/I7 (GW2A).
// - The board is the Sipeed Tang Primer 20K Dock.
// - The output is input × (FBDIV_SEL + 1) / (IDIV_SEL + 1).
// - The VCO is output × ODIV_SEL.
// - The PFD is 3 MHz (3 to 500 MHz).
// - The VCO is 768 MHz (500 to 1250 MHz).
module pll (
    input  wire clk_in,   // 27 MHz
    output wire clk_out,  // 24 MHz
    output wire locked
);
  wire pll_lock;
`ifdef SYNTHESIZE
  rPLL #(
      .FCLKIN   ("27.0"),
      .IDIV_SEL (8),
      .FBDIV_SEL(7),
      .ODIV_SEL (32),
      .DEVICE   ("GW2A-18")
  ) pll_i (
      .CLKIN   (clk_in),
      .CLKOUT  (clk_out),
      .LOCK    (pll_lock),
      .RESET   (1'b0),
      .RESET_P (1'b0),
      .CLKFB   (),
      .FBDSEL  (),
      .IDSEL   (),
      .ODSEL   (),
      .PSDA    (),
      .DUTYDA  (),
      .FDLY    (),
      .CLKOUTP (),
      .CLKOUTD (),
      .CLKOUTD3()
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
// ---- End Open Logix Wizard (#8fa9) ----
