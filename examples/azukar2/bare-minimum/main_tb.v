// Testbench for the AZUKAR v2's bare minimum: checks that the LEDs are off.
// Run Tests checks it; Simulate shows the signals.

`timescale 1ns / 1ps

// Reports an error, with both values, when actual_val isn't expected_val.
`define EXPECT_EQ(actual_val, expected_val) if ((actual_val) !== (expected_val)) $error("expected %b, got %b", (expected_val), (actual_val));

module main_tb;

  reg clk12 = 1'b0;
  reg clk100 = 1'b0;
  wire [7:0] led;

  main dut (.clk12(clk12), .clk100(clk100), .led(led));

  // The board's 12 MHz clock.
  always #41.667 clk12 = ~clk12;

  // The board's 100 MHz clock.
  always #5 clk100 = ~clk100;

  initial begin
    $dumpvars(0, main_tb);

    repeat (32) @(posedge clk12);
    #1;
    `EXPECT_EQ(led, 8'b00000000)  // All off (lit when 1).

    // Add your own checks here.

    $display("End of simulation");
    $finish;
  end

endmodule
