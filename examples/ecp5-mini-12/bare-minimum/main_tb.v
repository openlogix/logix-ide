// Testbench for the ECP5-Mini-12's bare minimum: checks that the LEDs are
// off. Run Tests checks it; Simulate shows the signals.

`timescale 1ns / 1ps

// Reports an error, with both values, when actual_val isn't expected_val.
`define EXPECT_EQ(actual_val, expected_val) if ((actual_val) !== (expected_val)) $error("expected %b, got %b", (expected_val), (actual_val));

module main_tb;

  reg clk_16mhz = 1'b0;
  wire [1:0] led;

  main dut (.clk_16mhz(clk_16mhz), .led(led));

  // The board's 16 MHz clock.
  always #31.25 clk_16mhz = ~clk_16mhz;

  initial begin
    $dumpvars(0, main_tb);

    repeat (32) @(posedge clk_16mhz);
    #1;
    `EXPECT_EQ(led, 2'b00)  // All off (lit when 1).

    // Add your own checks here.

    $display("End of simulation");
    $finish;
  end

endmodule
