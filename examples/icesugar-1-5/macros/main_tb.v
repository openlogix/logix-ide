// Testbench for the iCESugar v1.5's macros example. With 2 clock cycles in a
// millisecond, so the simulation is short, it checks that the LED is off for
// OFF_MS milliseconds, then on for ON_MS, TB_BLINKS times. A testbench sees
// the project's macros as the design does: it takes the times from them, so
// it passes whatever their values, and TB_BLINKS and TB_VERBOSE are only for
// the testbench.

`timescale 1ns / 1ps

// Reports a failed check with the actual and expected values. Not fatal.
`define EXPECT_EQ(actual_val, expected_val) if ((actual_val) !== (expected_val)) $error("%s is %0h, expected %0h", `"actual_val`", (actual_val), (expected_val));

module main_tb;

  // The design's ports.
  reg clk = 1'b0;
  wire [2:0] rgb_led;

  // The design, with 2 clock cycles in a millisecond.
  main #(.CYCLES_PER_MS(2)) dut (
    .clk(clk),
    .rgb_led(rgb_led)
  );

  // The board's 12 MHz clock: a period of 83.333 ns.
  always #41.667 clk = !clk;

  initial begin
    $dumpvars(0, main_tb);

    // Green is off at first (the LED lights at 0).
    #1;
    `EXPECT_EQ(rgb_led[1], 1'b1)

    // Red and blue are held off.
    `EXPECT_EQ(rgb_led[0], 1'b1)
    `EXPECT_EQ(rgb_led[2], 1'b1)

    repeat (`TB_BLINKS) begin
      // Green is on after OFF_MS milliseconds.
      repeat (2 * `OFF_MS) @(posedge clk);
      #1;
      `EXPECT_EQ(rgb_led[1], 1'b0)

      // Off again after ON_MS more.
      repeat (2 * `ON_MS) @(posedge clk);
      #1;
      `EXPECT_EQ(rgb_led[1], 1'b1)

`ifdef TB_VERBOSE
      $display("One blink checked.");
`endif
    end

    // Add your own checks here.

    $display("End of simulation");
    $finish;
  end

endmodule
