// Testbench for the Arty A7-35T's macros example. With 2 clock cycles in a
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
  reg clk100mhz = 1'b0;
  wire [3:0] ld;

  // The design, with 2 clock cycles in a millisecond.
  main #(.CYCLES_PER_MS(2)) dut (
    .clk100mhz(clk100mhz),
    .ld(ld)
  );

  // The board's 100 MHz clock: a period of 10 ns.
  always #5.000 clk100mhz = !clk100mhz;

  initial begin
    $dumpvars(0, main_tb);

    // The LED is off at first.
    #1;
    `EXPECT_EQ(ld[0], 1'b0)

    // The other LEDs are held off.
    `EXPECT_EQ(ld[3:1], 3'b000)

    repeat (`TB_BLINKS) begin
      // On after OFF_MS milliseconds.
      repeat (2 * `OFF_MS) @(posedge clk100mhz);
      #1;
      `EXPECT_EQ(ld[0], 1'b1)

      // Off again after ON_MS more.
      repeat (2 * `ON_MS) @(posedge clk100mhz);
      #1;
      `EXPECT_EQ(ld[0], 1'b0)

`ifdef TB_VERBOSE
      $display("One blink checked.");
`endif
    end

    // Add your own checks here.

    $display("End of simulation");
    $finish;
  end

endmodule
