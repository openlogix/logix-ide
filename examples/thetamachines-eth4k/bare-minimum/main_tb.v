// Testbench for the Theta Machines ETH4K's bare minimum: checks that the
// LEDs are off. Run Tests checks it; Simulate shows the signals.

`timescale 1ns / 1ps

// Reports an error, with both values, when actual_val isn't expected_val.
`define EXPECT_EQ(actual_val, expected_val) if ((actual_val) !== (expected_val)) $error("expected %b, got %b", (expected_val), (actual_val));

module main_tb;

  reg clk_25mhz = 1'b0;
  wire [3:0] led;

  main dut (.clk_25mhz(clk_25mhz), .led(led));

  // The board's 25 MHz clock.
  always #20 clk_25mhz = ~clk_25mhz;

  initial begin
    $dumpvars(0, main_tb);

    repeat (32) @(posedge clk_25mhz);
    #1;
    `EXPECT_EQ(led, 4'b0000)  // All off (lit when 1).

    // Add your own checks here.

    $display("End of simulation");
    $finish;
  end

endmodule
