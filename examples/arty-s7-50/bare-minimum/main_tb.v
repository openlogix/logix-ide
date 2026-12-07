// Testbench for the Arty S7-50's bare minimum: checks that the LEDs are
// off. Run Tests checks it; Simulate shows the signals.

`timescale 1ns / 1ps

// Reports an error, with both values, when actual_val isn't expected_val.
`define EXPECT_EQ(actual_val, expected_val) if ((actual_val) !== (expected_val)) $error("expected %b, got %b", (expected_val), (actual_val));

module main_tb;

  reg clk12mhz = 1'b0;
  reg clk100mhz = 1'b0;
  wire [3:0] ld;

  main dut (.clk12mhz(clk12mhz), .clk100mhz(clk100mhz), .ld(ld));

  // The board's 12 MHz clock.
  always #41.667 clk12mhz = ~clk12mhz;

  // The board's 100 MHz clock.
  always #5 clk100mhz = ~clk100mhz;

  initial begin
    $dumpvars(0, main_tb);

    repeat (32) @(posedge clk12mhz);
    #1;
    `EXPECT_EQ(ld, 4'b0000)  // All off (lit when 1).

    // Add your own checks here.

    $display("End of simulation");
    $finish;
  end

endmodule
