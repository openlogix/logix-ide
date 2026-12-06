// Testbench for the ODT_IcyBlue_Feather's bare minimum: checks that the LED
// is off. Run Tests checks it; Simulate shows the signals.

`timescale 1ns / 1ps

// Reports an error, with both values, when actual_val isn't expected_val.
`define EXPECT_EQ(actual_val, expected_val) if ((actual_val) !== (expected_val)) $error("expected %b, got %b", (expected_val), (actual_val));

module main_tb;

  wire led2;

  main dut (.led2(led2));

  initial begin
    $dumpvars(0, main_tb);

    #100;
    `EXPECT_EQ(led2, 1'b0)  // Off (lit when 1).

    // Add your own checks here.

    $display("End of simulation");
    $finish;
  end

endmodule
