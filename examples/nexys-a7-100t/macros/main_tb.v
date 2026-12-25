// Testbench for the Nexys A7-100T / Nexys 4 DDR's macros example. With 2
// clock cycles in a millisecond, so the simulation is short, it checks that
// the LED is off for OFF_MS milliseconds, then on for ON_MS, TB_BLINKS times.
// A testbench sees the project's macros as the design does: it takes the
// times from them, so it passes whatever their values, and TB_BLINKS and
// TB_VERBOSE are only for the testbench.

`timescale 1ns / 1ps

// Reports an error, with both values, when actual_val isn't expected_val.
`define EXPECT_EQ(actual_val, expected_val) if ((actual_val) !== (expected_val)) $error("expected %b, got %b", (expected_val), (actual_val));

module main_tb;

  reg clk100mhz = 1'b0;
  wire [15:0] ld;

  // The design, with 2 clock cycles in a millisecond.
  main #(.CYCLES_PER_MS(2)) dut (.clk100mhz(clk100mhz), .ld(ld));

  // The board's 100 MHz clock.
  always #5 clk100mhz = ~clk100mhz;

  // Waits for n rising clock edges.
  task cycles(input integer n);
    repeat (n) @(posedge clk100mhz);
  endtask

  initial begin
    $dumpvars(0, main_tb);

    #1 `EXPECT_EQ(ld, 16'b0000000000000000)  // All off.

    repeat (`TB_BLINKS) begin
      cycles(2 * `OFF_MS);
      #1 `EXPECT_EQ(ld, 16'b0000000000000001)  // LED 0 lit.
      cycles(2 * `ON_MS);
      #1 `EXPECT_EQ(ld, 16'b0000000000000000)  // Off again.

`ifdef TB_VERBOSE
      $display("One blink checked.");
`endif
    end

    // Add your own checks here.

    $display("End of simulation");
    $finish;
  end

endmodule
