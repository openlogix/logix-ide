// Testbench for the iCEBreaker bitsy v0's bare minimum: checks that the LEDs
// are off. Run Tests checks it; Simulate shows the signals.

`timescale 1ns / 1ps

// Reports an error, with both values, when actual_val isn't expected_val.
`define EXPECT_EQ(value, wanted) if ((value) !== (wanted)) $error( \
  "expected %b, got %b", (wanted), (value));

module main_tb;

  reg clk = 1'b0;
  wire led;
  wire [2:0] rgb_led;

  main dut (.clk(clk), .led(led), .rgb_led(rgb_led));

  // The board's 12 MHz clock.
  always #41.667 clk = ~clk;

  initial begin
    $dumpvars(0, main_tb);

    repeat (32) @(posedge clk);
    #1;
    `EXPECT_EQ(led, 1'b1)      // Off (lit when 0).
    `EXPECT_EQ(rgb_led, 3'b111)  // All off (each color lit when 0).

    // Add your own checks here.

    $display("End of simulation");
    $finish;
  end

endmodule
