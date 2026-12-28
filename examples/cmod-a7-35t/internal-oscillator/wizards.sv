// This project's Wizard modules, each made by its Wizard (Open Logix Wizards).
// To change a module, open it in its Wizard; a module that is off isn't built.

// ---- Begin Open Logix Wizard ----
// To change this code, open it in its Wizard again, with the values below.
// {
//   "wizard": "oscillator",
//   "version": 1,
//   "parameters": {
//     "module_name": "oscillator",
//     "frequency_mhz": 65
//   }
// }
`timescale 1ns / 1ps

// Oscillator: clk is about 65 MHz, made inside the FPGA.
// - It needs no external clock and no pin.
// - The real frequency is 32.5 MHz to 97.5 MHz.
// - It differs from chip to chip and changes with the temperature.
// - That's fine for LEDs, buttons and delays, not for a UART or video.
// - It uses STARTUPE2, as the SPI Flash Wizard's module does: the FPGA has one.
// - Add this line to the .xdc file, so the build checks its fastest speed:
// - create_clock -period 10.256 [get_nets oscillator_clk]
module oscillator (
    output wire clk  // About 65 MHz
);
`ifdef SYNTHESIZE
  wire cfgmclk;  // The oscillator, before the clock buffer
  STARTUPE2 osc_i (
      .CFGCLK   (),
      .CFGMCLK  (cfgmclk),
      .EOS      (),
      .PREQ     (),
      .CLK      (1'b0),
      .GSR      (1'b0),
      .GTS      (1'b0),
      .KEYCLEARB(1'b1),
      .PACK     (1'b0),
      .USRCCLKO (1'b0),
      .USRCCLKTS(1'b1),
      .USRDONEO (1'b1),
      .USRDONETS(1'b1)
  );
  BUFG osc_bufg (
      .I(cfgmclk),
      .O(clk)
  );
`else
  // In simulation, clk is exactly 65 MHz.
  reg sim_clk = 1'b0;  // clk, changing every half period
  always #7.692ns sim_clk = !sim_clk;
  assign clk = sim_clk;
`endif
endmodule
// ---- End Open Logix Wizard (#fc9b) ----
