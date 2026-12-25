// Testbench for the ODT_IcyBlue_Feather's macros example. With 2 clock cycles
// in a millisecond, so the simulation is short, it checks that the LED is off
// for OFF_MS milliseconds, then on for ON_MS. It uses the project's macros
// too, so it passes whatever their values.

`timescale 1ns / 1ps

// Reports an error, with both values, when actual_val isn't expected_val.
`define EXPECT_EQ(actual_val, expected_val) if ((actual_val) !== (expected_val)) $error("expected %b, got %b", (expected_val), (actual_val));

module main_tb;

  wire led2;

  // The design, with 2 clock cycles in a millisecond.
  main #(.CYCLES_PER_MS(2)) dut (.led2(led2));

  // Waits for n rising edges of the design's clock (the internal oscillator).
  task cycles(input integer n);
    repeat (n) @(posedge dut.clk);
  endtask

  initial begin
    $dumpvars(0, main_tb);

    #1 `EXPECT_EQ(led2, 1'b0)  // Off (lit when 1).
    cycles(2 * `OFF_MS);
    #1 `EXPECT_EQ(led2, 1'b1)  // Lit.
    cycles(2 * `ON_MS);
    #1 `EXPECT_EQ(led2, 1'b0)  // Off again.
    cycles(2 * (`OFF_MS + `ON_MS));

    // Add your own checks here.

    $display("End of simulation");
    $finish;
  end

endmodule
