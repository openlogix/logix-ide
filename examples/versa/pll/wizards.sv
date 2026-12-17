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
// - It divides the input, multiplies it in its VCO, then divides it again.
// - The phase detector (PFD) runs at 4 MHz (3.125 to 400 MHz).
// - The oscillator (VCO) runs at 600 MHz (400 to 800 MHz).
// - locked is 0 until clk_out is steady, and again if the PLL loses lock.
// - Logic on clk_out can use !locked as its reset.
module pll (
    input  wire clk_in,   // 100 MHz
    output wire clk_out,  // 24 MHz
    output wire locked    // 1 once clk_out is steady
);
  wire pll_lock;  // 1 while the PLL is locked
`ifdef SYNTHESIZE
  (* FREQUENCY_PIN_CLKI="100" *)
  (* FREQUENCY_PIN_CLKOP="24" *)
  (* ICP_CURRENT="12" *)
  (* LPF_RESISTOR="8" *)
  (* MFG_ENABLE_FILTEROPAMP="1" *)
  (* MFG_GMCREF_SEL="2" *)
  EHXPLLL #(
      .CLKI_DIV    (25),
      .CLKFB_DIV   (6),
      .CLKOP_DIV   (25),
      .CLKOP_CPHASE(12)
  ) pll_i (
      .CLKI        (clk_in),
      .CLKOP       (clk_out),
      .CLKFB       (clk_out),
      .LOCK        (pll_lock),
      .RST         (1'b0),
      .STDBY       (1'b0),
      .PHASESEL0   (),
      .PHASESEL1   (),
      .PHASEDIR    (),
      .PHASESTEP   (),
      .PHASELOADREG(),
      .PLLWAKESYNC (),
      .ENCLKOP     (),
      .ENCLKOS     (),
      .ENCLKOS2    (),
      .ENCLKOS3    (),
      .CLKOS       (),
      .CLKOS2      (),
      .CLKOS3      (),
      .CLKINTFB    (),
      .INTLOCK     (),
      .REFCLK      ()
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
// ---- End Open Logix Wizard (#f132) ----
