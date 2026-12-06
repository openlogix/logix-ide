// Testbench for the OrangeCrab r0.2 85K's bare minimum: checks that the LED
// is off. Run Tests checks it; Simulate shows the signals.

`timescale 1ns / 1ps

// Reports an error, with both values, when actual_val isn't expected_val.
`define EXPECT_EQ(actual_val, expected_val) if ((actual_val) !== (expected_val)) $error("expected %b, got %b", (expected_val), (actual_val));

module main_tb;

  reg ref_clk = 1'b0;
  wire led_r;

  main dut (.ref_clk(ref_clk), .led_r(led_r));

  // The board's 48 MHz clock.
  always #10.417 ref_clk = ~ref_clk;

  initial begin
    $dumpvars(0, main_tb);

    repeat (32) @(posedge ref_clk);
    #1;
    `EXPECT_EQ(led_r, 1'b1)  // Off (lit when 0).

    // Add your own checks here.

    $display("End of simulation");
    $finish;
  end

endmodule
