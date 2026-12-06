// Testbench for the MicroPhase A7-Lite's bare minimum: checks that the LEDs
// are off. Run Tests checks it; Simulate shows the signals.

`timescale 1ns / 1ps

// Reports an error, with both values, when actual_val isn't expected_val.
`define EXPECT_EQ(actual_val, expected_val) if ((actual_val) !== (expected_val)) $error("expected %b, got %b", (expected_val), (actual_val));

module main_tb;

  reg clk_50m = 1'b0;
  wire [1:0] led;

  main dut (.clk_50m(clk_50m), .led(led));

  // The board's 50 MHz clock.
  always #10 clk_50m = ~clk_50m;

  initial begin
    $dumpvars(0, main_tb);

    repeat (32) @(posedge clk_50m);
    #1;
    `EXPECT_EQ(led, 2'b11)  // All off (lit when 0).

    // Add your own checks here.

    $display("End of simulation");
    $finish;
  end

endmodule
