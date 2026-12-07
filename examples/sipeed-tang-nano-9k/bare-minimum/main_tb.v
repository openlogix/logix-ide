// Testbench for the bare minimum design: checks that every output is at its
// resting level (the LEDs off). Add your own checks as your design grows.

`timescale 1ns / 1ps

// Reports a failed check with the actual and expected values. Not fatal.
`define EXPECT_EQ(actual_val, expected_val) if ((actual_val) !== (expected_val)) $error("%s is %0h, expected %0h", `"actual_val`", (actual_val), (expected_val));

module main_tb;

  // The design's ports.
  reg clk = 1'b0;
  wire [5:0] led;

  main dut (
    .clk(clk),
    .led(led)
  );

  // The board's 27 MHz clock: a period of 37.037 ns.
  always #18.519 clk = !clk;

  initial begin
    $dumpvars(0, main_tb);

    // Let the design run for 32 clock cycles.
    repeat (32) @(posedge clk);
    #1;

    // The LEDs are off, at 1.
    `EXPECT_EQ(led, 6'b111111)

    // Add your own checks here.

    $display("End of simulation");
    $finish;
  end

endmodule
