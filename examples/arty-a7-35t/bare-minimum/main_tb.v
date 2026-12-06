// Testbench for the bare minimum design: checks that every output is at its
// resting level (the LEDs off). Add your own checks as your design grows.

`timescale 1ns / 1ps

// Reports a failed check with the actual and expected values. Not fatal.
`define EXPECT_EQ(actual_val, expected_val) if ((actual_val) !== (expected_val)) $error("%s is %0h, expected %0h", `"actual_val`", (actual_val), (expected_val));

module main_tb;

  // The design's ports.
  reg clk100mhz = 1'b0;
  wire [3:0] ld;

  main dut (
    .clk100mhz(clk100mhz),
    .ld(ld)
  );

  // The board's 100 MHz clock: a period of 10 ns.
  always #5.000 clk100mhz = !clk100mhz;

  initial begin
    $dumpvars(0, main_tb);

    // Let the design run for 32 clock cycles.
    repeat (32) @(posedge clk100mhz);
    #1;

    // The LEDs are off, at 0.
    `EXPECT_EQ(ld, 4'b0000)

    // Add your own checks here.

    $display("End of simulation");
    $finish;
  end

endmodule
