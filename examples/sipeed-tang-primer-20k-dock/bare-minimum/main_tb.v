// Testbench for the Sipeed Tang Primer 20K Dock's bare minimum: checks that
// the LEDs are off. Run Tests checks it; Simulate shows the signals.

`timescale 1ns / 1ps

// Reports an error, with both values, when actual_val isn't expected_val.
`define EXPECT_EQ(actual_val, expected_val) if ((actual_val) !== (expected_val)) $error("expected %b, got %b", (expected_val), (actual_val));

module main_tb;

  reg clk = 1'b0;
  wire [5:0] led;

  main dut (.clk(clk), .led(led));

  // The board's 27 MHz clock.
  always #18.519 clk = ~clk;

  initial begin
    $dumpvars(0, main_tb);

    repeat (32) @(posedge clk);
    #1;
    `EXPECT_EQ(led, 6'b000000)  // All off (lit when 1).

    // Add your own checks here.

    $display("End of simulation");
    $finish;
  end

endmodule
