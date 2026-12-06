// Testbench for the bare minimum design: checks that every output is at its
// resting level (the LED off). Add your own checks as your design grows.

`timescale 1ns / 1ps

// Reports a failed check with the actual and expected values. Not fatal.
`define EXPECT_EQ(actual_val, expected_val) if ((actual_val) !== (expected_val)) $error("%s is %0h, expected %0h", `"actual_val`", (actual_val), (expected_val));

module main_tb;

  // The design's ports.
  reg clk_25mhz = 1'b0;
  wire led;

  main dut (
    .clk_25mhz(clk_25mhz),
    .led(led)
  );

  // The board's 25 MHz clock: a period of 40 ns.
  always #20.000 clk_25mhz = !clk_25mhz;

  initial begin
    $dumpvars(0, main_tb);

    // Let the design run for 32 clock cycles.
    repeat (32) @(posedge clk_25mhz);
    #1;

    // The LED is off, at 1.
    `EXPECT_EQ(led, 1'b1)

    // Add your own checks here.

    $display("End of simulation");
    $finish;
  end

endmodule
