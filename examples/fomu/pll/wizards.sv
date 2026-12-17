// This project's Wizard modules, each made by its Wizard (Open Logix Wizards).
// To change a module, open it in its Wizard; a module that is off isn't built.

// ---- Begin Open Logix Wizard ----
// To change this code, open it in its Wizard again, with the values below.
// {
//   "wizard": "pll",
//   "version": 4,
//   "parameters": {
//     "module_name": "pll",
//     "input_mhz": 48,
//     "output_mhz": 24,
//     "pll_cell": "SB_PLL40_CORE",
//     "simulation": "exact"
//   }
// }
`timescale 1ns / 1ps

// PLL: 48 MHz in, 24 MHz wanted, 24 MHz out.
// - It divides the input, multiplies it in its VCO, then divides it again.
// - The input clock comes through the clock network.
// - The phase detector (PFD) runs at 48 MHz (10 to 133 MHz).
// - The oscillator (VCO) runs at 768 MHz (533 to 1066 MHz).
// - locked is 0 until clk_out is steady, and again if the PLL loses lock.
// - Logic on clk_out can use !locked as its reset.
module pll (
    input  wire clk_in,   // 48 MHz
    output wire clk_out,  // 24 MHz
    output wire locked    // 1 once clk_out is steady
);
  wire pll_lock;  // 1 while the PLL is locked
`ifdef SYNTHESIZE
  SB_PLL40_CORE #(
      .DIVR        (4'd0),
      .DIVF        (7'd15),
      .DIVQ        (3'd5),
      .FILTER_RANGE(3'd4)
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
  // In simulation the output is an ideal 24 MHz clock.
  // It's locked after 8 input clocks.
  reg pll_sim_clk = 1'b0;  // The ideal output clock
  reg pll_sim_locked = 1'b0;  // 1 after 8 input clocks
  reg [2:0] pll_sim_count = 3'd0;  // Input clocks until then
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

  // locked follows the PLL's lock, in step with clk_out.
  // It goes to 0 at once when the PLL loses lock.
  // It goes to 1 two cycles of clk_out after the PLL locks.
  // lock_sync shifts in a 1 on each cycle of clk_out while the PLL is locked.
  // It's cleared at once, without waiting for clk_out, which may stop.
  reg [1:0] lock_sync = 2'd0;
  always @(posedge clk_out or negedge pll_lock) begin
    if (!pll_lock) lock_sync <= 2'd0;
    else lock_sync <= {lock_sync[0], 1'b1};
  end
  assign locked = lock_sync[1];
endmodule
// ---- End Open Logix Wizard (#9b3f) ----
