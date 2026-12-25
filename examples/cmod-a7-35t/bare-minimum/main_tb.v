// Testbench for the Cmod A7-35T's bare minimum: checks that the LEDs are
// off. Run Tests checks it; Simulate shows the signals.

`timescale 1ns / 1ps

// Reports an error, with both values, when actual_val isn't expected_val.
`define EXPECT_EQ(value, wanted) if ((value) !== (wanted)) $error( \
  "expected %b, got %b", (wanted), (value));

module main_tb;

  reg sysclk = 1'b0;
  wire [1:0] ld;

  main dut (.sysclk(sysclk), .ld(ld));

  // The board's 12 MHz clock.
  always #41.667 sysclk = ~sysclk;

  initial begin
    $dumpvars(0, main_tb);

    repeat (32) @(posedge sysclk);
    #1;
    `EXPECT_EQ(ld, 2'b00)  // All off (lit when 1).

    // Add your own checks here.

    $display("End of simulation");
    $finish;
  end

endmodule
