// Testbench for blinky: with a 4-bit counter, LED 0 is off at first, on
// after 8 clock cycles and off again after 16.

`timescale 1ns / 1ps

// Reports a failed check with the actual and expected values. Not fatal.
`define EXPECT_EQ(actual_val, expected_val) if ((actual_val) !== (expected_val)) $error("%s is %0h, expected %0h", `"actual_val`", (actual_val), (expected_val));

module main_tb;

  // The design's ports.
  reg clk = 1'b0;
  wire [5:0] led;

  // A 4-bit counter, so LED 0 changes every 8 clock cycles.
  main #(.N(4)) dut (
    .clk(clk),
    .led(led)
  );

  // The board's 27 MHz clock: a period of 37.037 ns.
  always #18.519 clk = !clk;

  initial begin
    $dumpvars(0, main_tb);

    // The LEDs are off at first (they light at 0).
    #1;
    `EXPECT_EQ(led, 6'b111111)

    // On after 8 clock cycles.
    repeat (8) @(posedge clk);
    #1;
    `EXPECT_EQ(led, 6'b111110)

    // Off again after 16.
    repeat (8) @(posedge clk);
    #1;
    `EXPECT_EQ(led, 6'b111111)

    // Add your own checks here.

    // Run on to 32 clock cycles.
    repeat (16) @(posedge clk);

    $display("End of simulation");
    $finish;
  end

endmodule
