// Testbench for the VSDSquadron FPGA Mini's macros example. With 2 clock
// cycles in a millisecond, so the simulation is short, it checks that the LED
// is off for OFF_MS milliseconds, then on for ON_MS. It uses the project's
// macros too, so it passes whatever their values.

`timescale 1ns / 1ps

// Reports an error, with both values, when actual_val isn't expected_val.
`define EXPECT_EQ(actual_val, expected_val) if ((actual_val) !== (expected_val)) $error("expected %b, got %b", (expected_val), (actual_val));

module main_tb;

  reg hw_clk = 1'b0;
  wire [2:0] rgb_led;

  // The design, with 2 clock cycles in a millisecond.
  main #(.CYCLES_PER_MS(2)) dut (.hw_clk(hw_clk), .rgb_led(rgb_led));

  // The board's 12 MHz clock.
  always #41.667 hw_clk = ~hw_clk;

  // Waits for n rising edges of the clock.
  task cycles(input integer n);
    repeat (n) @(posedge hw_clk);
  endtask

  initial begin
    $dumpvars(0, main_tb);

    #1 `EXPECT_EQ(rgb_led, 3'b111)  // All off (each color lit when 0).
    cycles(2 * `OFF_MS);
    #1 `EXPECT_EQ(rgb_led, 3'b101)  // Green lit.
    cycles(2 * `ON_MS);
    #1 `EXPECT_EQ(rgb_led, 3'b111)  // Off again.
    cycles(2 * (`OFF_MS + `ON_MS));

    // Add your own checks here.

    $display("End of simulation");
    $finish;
  end

endmodule
