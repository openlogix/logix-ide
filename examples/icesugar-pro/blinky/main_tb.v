// Testbench for blinky: with a 4-bit counter, the LED is off at first, on
// after 8 clock cycles and off again after 16.

`timescale 1ns / 1ps

// Reports a failed check with the actual and expected values. Not fatal.
`define EXPECT_EQ(actual_val, expected_val) if ((actual_val) !== (expected_val)) $error("%s is %0h, expected %0h", `"actual_val`", (actual_val), (expected_val));

module main_tb;

  // The design's ports.
  reg clk_25mhz = 1'b0;
  wire led;

  // A 4-bit counter, so the LED changes every 8 clock cycles.
  main #(.N(4)) dut (
    .clk_25mhz(clk_25mhz),
    .led(led)
  );

  // The board's 25 MHz clock: a period of 40 ns.
  always #20.000 clk_25mhz = !clk_25mhz;

  initial begin
    $dumpvars(0, main_tb);

    // The LED is off at first (it lights at 0).
    #1;
    `EXPECT_EQ(led, 1'b1)

    // On after 8 clock cycles.
    repeat (8) @(posedge clk_25mhz);
    #1;
    `EXPECT_EQ(led, 1'b0)

    // Off again after 16.
    repeat (8) @(posedge clk_25mhz);
    #1;
    `EXPECT_EQ(led, 1'b1)

    // Add your own checks here.

    // Run on to 32 clock cycles.
    repeat (16) @(posedge clk_25mhz);

    $display("End of simulation");
    $finish;
  end

endmodule
