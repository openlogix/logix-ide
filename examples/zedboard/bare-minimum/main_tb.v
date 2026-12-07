// Testbench for the ZedBoard's bare minimum: checks that the LEDs are off.
// Run Tests checks it; Simulate shows the signals.

`timescale 1ns / 1ps

// Reports an error, with both values, when actual_val isn't expected_val.
`define EXPECT_EQ(actual_val, expected_val) if ((actual_val) !== (expected_val)) $error("expected %b, got %b", (expected_val), (actual_val));

module main_tb;

  reg gclk = 1'b0;
  wire [7:0] ld;

  main dut (.gclk(gclk), .ld(ld));

  // The board's 100 MHz clock.
  always #5 gclk = ~gclk;

  initial begin
    $dumpvars(0, main_tb);

    repeat (32) @(posedge gclk);
    #1;
    `EXPECT_EQ(ld, 8'b00000000)  // All off (lit when 1).

    // Add your own checks here.

    $display("End of simulation");
    $finish;
  end

endmodule
