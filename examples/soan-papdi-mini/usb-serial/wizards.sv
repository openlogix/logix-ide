// This project's Wizard modules, each made by its Wizard (Open Logix Wizards).
// To change a module, open it in its Wizard; a module that is off isn't built.

// ---- Begin Open Logix Wizard ----
// To change this code, open it in its Wizard again, with the values below.
// {
//   "wizard": "pll",
//   "version": 4,
//   "parameters": {
//     "module_name": "pll_48mhz",
//     "input_mhz": 12,
//     "output_mhz": 48,
//     "pll_cell": "SB_PLL40_PAD",
//     "simulation": "bypass"
//   }
// }
// PLL: 12 MHz in, 48 MHz wanted, 48 MHz out.
// - It divides the input, multiplies it in its VCO, then divides it again.
// - The input clock comes in on the PLL's own pin.
// - The phase detector (PFD) runs at 12 MHz (10 to 133 MHz).
// - The oscillator (VCO) runs at 768 MHz (533 to 1066 MHz).
// - locked is 0 until clk_out is steady, and again if the PLL loses lock.
// - Logic on clk_out can use !locked as its reset.
module pll_48mhz (
    input  wire clk_in,   // 12 MHz
    output wire clk_out,  // 48 MHz
    output wire locked    // 1 once clk_out is steady
);
  wire pll_lock;  // 1 while the PLL is locked
`ifdef SYNTHESIZE
  SB_PLL40_PAD #(
      .DIVR        (4'd0),
      .DIVF        (7'd63),
      .DIVQ        (3'd4),
      .FILTER_RANGE(3'd1)
  ) pll_i (
      .PACKAGEPIN     (clk_in),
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
  // In simulation the PLL is bypassed.
  // Its output is its input, and it's always locked.
  assign clk_out  = clk_in;
  assign pll_lock = 1'b1;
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
// ---- End Open Logix Wizard (#126c) ----
