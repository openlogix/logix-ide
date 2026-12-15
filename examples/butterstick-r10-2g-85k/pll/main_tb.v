// Testbench for pll: with CLOCKS_PER_BLINK set to 16, the LED flips every 8
// cycles of the PLL's clock. It stays off until the PLL is locked, turns on
// after 8 cycles of the PLL's clock and off again after 16.
//
// The PLL's clock comes from wizards.sv, which in simulation makes an ideal
// clock of the frequency set in the PLL Wizard. So the checks count the PLL's
// clock cycles, never time: change the frequency in the Wizard and they still
// pass, while the waveform shows the new clock.

`timescale 1ns / 1ps

// Reports a failed check with the actual and expected values. Not fatal.
`define EXPECT_EQ(actual_val, expected_val) if ((actual_val) !== (expected_val)) $error("%s is %0h, expected %0h", `"actual_val`", (actual_val), (expected_val));

module main_tb;

  // The design's ports.
  reg clk_in = 1'b0;
  wire [6:0] leds;
  wire [2:0] leds_colors;

  // A tiny CLOCKS_PER_BLINK, so the LED changes every 8 cycles of the PLL's clock.
  main #(.CLOCKS_PER_BLINK(16)) dut (
    .clk_in(clk_in),
    .leds(leds),
    .leds_colors(leds_colors)
  );

  // The board's 30 MHz clock: a period of 33.333 ns.
  always #16.667 clk_in = !clk_in;

  initial begin
    $dumpvars(0, main_tb);

    // The LED is off at first, and the PLL isn't locked.
    #1;
    `EXPECT_EQ(leds, 7'b0000000)
    `EXPECT_EQ(leds_colors, 3'b010)
    `EXPECT_EQ(dut.pll_locked, 1'b0)

    // Wait for the PLL to lock. The LED is still off.
    wait (dut.pll_locked);
    #1;
    `EXPECT_EQ(leds, 7'b0000000)
    `EXPECT_EQ(leds_colors, 3'b010)

    // The LED is on after 8 cycles of the PLL's clock.
    repeat (8) @(posedge dut.clk_pll);
    #1;
    `EXPECT_EQ(leds, 7'b0000001)
    `EXPECT_EQ(leds_colors, 3'b010)

    // Off again after 16.
    repeat (8) @(posedge dut.clk_pll);
    #1;
    `EXPECT_EQ(leds, 7'b0000000)
    `EXPECT_EQ(leds_colors, 3'b010)

    // Add your own checks here.

    // Run on for 16 more cycles of the PLL's clock.
    repeat (16) @(posedge dut.clk_pll);

    $display("End of simulation");
    $finish;
  end

endmodule
