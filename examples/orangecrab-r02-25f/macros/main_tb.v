// Testbench for the OrangeCrab r0.2 25K's macros example. With 2 clock cycles
// in a millisecond, so the simulation is short, it checks that the LED is off
// for OFF_MS milliseconds, then on for ON_MS. It uses the project's macros
// too, so it passes whatever their values.

`timescale 1ns / 1ps

// Reports an error, with both values, when actual_val isn't expected_val.
`define EXPECT_EQ(actual_val, expected_val) if ((actual_val) !== (expected_val)) $error("expected %b, got %b", (expected_val), (actual_val));

module main_tb;

  reg ref_clk = 1'b0;
  wire led_r;

  // The design, with 2 clock cycles in a millisecond.
  main #(.CYCLES_PER_MS(2)) dut (.ref_clk(ref_clk), .led_r(led_r));

  // The board's 48 MHz clock.
  always #10.417 ref_clk = ~ref_clk;

  // Waits for n rising clock edges.
  task cycles(input integer n);
    repeat (n) @(posedge ref_clk);
  endtask

  initial begin
    $dumpvars(0, main_tb);

    #1 `EXPECT_EQ(led_r, 1'b1)  // Off (lit when 0).
    cycles(2 * `OFF_MS);
    #1 `EXPECT_EQ(led_r, 1'b0)  // Lit.
    cycles(2 * `ON_MS);
    #1 `EXPECT_EQ(led_r, 1'b1)  // Off again.
    cycles(2 * (`OFF_MS + `ON_MS));

    // Add your own checks here.

    $display("End of simulation");
    $finish;
  end

endmodule
