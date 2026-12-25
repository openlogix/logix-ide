// Testbench for the butterstick r1.0's macros example. With 2 clock cycles in
// a millisecond, so the simulation is short, it checks that the LED is off
// for OFF_MS milliseconds, then on for ON_MS, TB_BLINKS times. A testbench
// sees the project's macros as the design does: it takes the times from them,
// so it passes whatever their values, and TB_BLINKS and TB_VERBOSE are only
// for the testbench.

`timescale 1ns / 1ps

// Reports an error, with both values, when actual_val isn't expected_val.
`define EXPECT_EQ(actual_val, expected_val) if ((actual_val) !== (expected_val)) $error("expected %b, got %b", (expected_val), (actual_val));

module main_tb;

  reg clk_in = 1'b0;
  wire [6:0] leds;
  wire [2:0] leds_colors;

  // The design, with 2 clock cycles in a millisecond.
  main #(.CYCLES_PER_MS(2)) dut (.clk_in(clk_in), .leds(leds), .leds_colors(leds_colors));

  // The board's 30 MHz clock.
  always #16.667 clk_in = ~clk_in;

  // Waits for n rising clock edges.
  task cycles(input integer n);
    repeat (n) @(posedge clk_in);
  endtask

  initial begin
    $dumpvars(0, main_tb);

    #1 `EXPECT_EQ(leds, 7'b0000000)  // All off.
    `EXPECT_EQ(leds_colors, 3'b010)  // Green.

    repeat (`TB_BLINKS) begin
      cycles(2 * `OFF_MS);
      #1 `EXPECT_EQ(leds, 7'b0000001)  // LED 0 lit.
      cycles(2 * `ON_MS);
      #1 `EXPECT_EQ(leds, 7'b0000000)  // Off again.

`ifdef TB_VERBOSE
      $display("One blink checked.");
`endif
    end

    // Add your own checks here.

    $display("End of simulation");
    $finish;
  end

endmodule
