// Testbench for main.v.
// Run it in batch mode with Run Tests, or view the signals
// over time with Simulate.

// Checks that 'actual_val' equals 'expected_val'. On a mismatch, reports
// an error with both values. Run Tests stops at the first error; Simulate
// runs to the end so the signals can be viewed.
`define EXPECT_EQ(actual_val, expected_val) if ((actual_val) !== (expected_val)) $error("expected 'h%h, actual 'h%h", (expected_val), (actual_val));

`timescale 1ns / 1ps

module main_tb;

  // Clock. The design has no clock, it only paces the checks.
  reg clk_25mhz = 0;
  always #5 clk_25mhz = ~clk_25mhz;

  // Number of clk_25mhz rising edges so far.
  integer clk_num = 0;
  always @(posedge clk_25mhz) clk_num <= clk_num + 1;

  // The LEDs driven by the design.
  wire [7:0] led;

  main dut (.led(led));

  // Loop index for the checks.
  integer i = 0;

  // The test sequence.
  initial begin
    $dumpvars(0, main_tb);

    // Only led[0] is on, from the start and on every clock.
    for (i = 0; i <= 10; i = i + 1) begin
      if (i > 0) @(posedge clk_25mhz);
      #1;
      `EXPECT_EQ(led, 8'b0000_0001)
    end

    $display("End of simulation");
    $finish;
  end

endmodule
