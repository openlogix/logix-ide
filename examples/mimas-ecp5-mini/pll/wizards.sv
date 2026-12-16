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
// - The FPGA is the LFE5U-45F-6BG256C (ECP5).
// - The board is the Mimas ECP5 Mini.
// - The output is input / CLKI_DIV × CLKFB_DIV.
// - The VCO is output × CLKOP_DIV.
// - The PFD is 4 MHz (3.125 to 400 MHz).
// - The VCO is 600 MHz (400 to 800 MHz).
module pll (
    input  wire clk_in,   // 100 MHz
    output wire clk_out,  // 24 MHz
    output wire locked
);
  wire pll_lock;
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
// ---- End Open Logix Wizard (#31a5) ----
