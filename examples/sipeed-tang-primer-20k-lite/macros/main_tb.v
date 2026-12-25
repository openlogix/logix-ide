// Testbench for the Sipeed Tang Primer 20K Lite's macros example. With 2
// clock cycles in a millisecond, so the simulation is short, it checks that
// the segment is off for OFF_MS milliseconds, then on for ON_MS, TB_BLINKS
// times. A testbench sees the project's macros as the design does: it takes
// the times from them, so it passes whatever their values, and TB_BLINKS and
// TB_VERBOSE are only for the testbench.

// Checks that 'actual_val' equals 'expected_val'. On a mismatch, reports
// an error with both values. Run Tests stops at the first error; Simulate
// runs to the end so the signals can be viewed.
`define EXPECT_EQ(actual_val, expected_val) if ((actual_val) !== (expected_val)) $error("expected 'h%h, actual 'h%h", (expected_val), (actual_val));

`timescale 1ns / 1ps

module main_tb;

  // Clock.
  reg clk = 0;
  always #5 clk = ~clk;

  // The display pins driven by the design.
  wire [6:0] segs_n;
  wire digit_sel;

  // The design, with 2 clock cycles in a millisecond.
  main #(
      .CYCLES_PER_MS(2)
  ) dut (
      .clk(clk),
      .segs_n(segs_n),
      .digit_sel(digit_sel)
  );

  // The test sequence.
  initial begin
    $dumpvars(0, main_tb);

    // All the segments are off at first, and the right-hand digit is selected.
    #1;
    `EXPECT_EQ(segs_n, 7'b111_1111)
    `EXPECT_EQ(digit_sel, 1'b1)

    repeat (`TB_BLINKS) begin
      // Segment A is on (low) after OFF_MS milliseconds.
      repeat (2 * `OFF_MS) @(posedge clk);
      #1;
      `EXPECT_EQ(segs_n, 7'b111_1110)

      // Off again after ON_MS more.
      repeat (2 * `ON_MS) @(posedge clk);
      #1;
      `EXPECT_EQ(segs_n, 7'b111_1111)

`ifdef TB_VERBOSE
      $display("One blink checked.");
`endif
    end

    $display("End of simulation");
    $finish;
  end

endmodule
