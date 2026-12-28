// This project's Wizard modules, each made by its Wizard (Open Logix Wizards).
// To change a module, open it in its Wizard; a module that is off isn't built.

// ---- Begin Open Logix Wizard ----
// To change this code, open it in its Wizard again, with the values below.
// {
//   "wizard": "oscillator",
//   "version": 1,
//   "parameters": {
//     "module_name": "oscillator",
//     "frequency_mhz": 12.5
//   }
// }
`timescale 1ns / 1ps

// Oscillator: clk is about 12.5 MHz, made inside the FPGA.
// - It needs no external clock and no pin.
// - The real frequency is 11.3 MHz to 13.8 MHz.
// - It differs from chip to chip and changes with the temperature.
// - That's fine for LEDs, buttons and delays, not for a UART or video.
module oscillator (
    output wire clk  // About 12.5 MHz
);
`ifdef SYNTHESIZE
  wire osc;  // The oscillator, before the clock buffer
  OSC #(
      .FREQ_DIV(20),
      .DEVICE  ("GW1N-9C")
  ) osc_i (
      .OSCOUT(osc)
  );
  BUFG osc_bufg (
      .I(osc),
      .O(clk)
  );
`else
  // In simulation, clk is exactly 12.5 MHz.
  reg sim_clk = 1'b0;  // clk, changing every half period
  always #40ns sim_clk = !sim_clk;
  assign clk = sim_clk;
`endif
endmodule
// ---- End Open Logix Wizard (#6fb8) ----
