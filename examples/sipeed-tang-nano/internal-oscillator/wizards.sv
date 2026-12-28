// This project's Wizard modules, each made by its Wizard (Open Logix Wizards).
// To change a module, open it in its Wizard; a module that is off isn't built.

// ---- Begin Open Logix Wizard ----
// To change this code, open it in its Wizard again, with the values below.
// {
//   "wizard": "oscillator",
//   "version": 1,
//   "parameters": {
//     "module_name": "oscillator",
//     "frequency_mhz": 12
//   }
// }
`timescale 1ns / 1ps

// Oscillator: clk is about 12 MHz, made inside the FPGA.
// - It needs no external clock and no pin.
// - The real frequency is 10.8 MHz to 13.2 MHz.
// - It differs from chip to chip and changes with the temperature.
// - That's fine for LEDs, buttons and delays, not for a UART or video.
module oscillator (
    output wire clk  // About 12 MHz
);
`ifdef SYNTHESIZE
  wire osc;  // The oscillator, before the clock buffer
  OSCH #(
      .FREQ_DIV(20)
  ) osc_i (
      .OSCOUT(osc)
  );
  BUFG osc_bufg (
      .I(osc),
      .O(clk)
  );
`else
  // In simulation, clk is exactly 12 MHz.
  reg sim_clk = 1'b0;  // clk, changing every half period
  always #41.667ns sim_clk = !sim_clk;
  assign clk = sim_clk;
`endif
endmodule
// ---- End Open Logix Wizard (#bb60) ----
