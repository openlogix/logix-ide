// Testbench for the Icepi Zero's bare minimum: checks that the LEDs are
// off. Run Tests checks it; Simulate shows the signals.

`timescale 1ns / 1ps

// Reports an error, with both values, when actual_val isn't expected_val.
`define EXPECT_EQ(actual_val, expected_val) if ((actual_val) !== (expected_val)) $error("expected %b, got %b", (expected_val), (actual_val));

module main_tb;

  reg global_clk = 1'b0;
  wire [4:0] led;

  main dut (.global_clk(global_clk), .led(led));

  // The board's 50 MHz clock.
  always #10 global_clk = ~global_clk;

  initial begin
    $dumpvars(0, main_tb);

    repeat (32) @(posedge global_clk);
    #1;
    `EXPECT_EQ(led, 5'b00000)  // All off (lit when 1).

    // Add your own checks here.

    $display("End of simulation");
    $finish;
  end

endmodule
