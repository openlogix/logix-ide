// Testbench for the UPduino v3.0's macros example. With 2 clock cycles in a
// millisecond, so the simulation is short, it checks that the LED is off for
// OFF_MS milliseconds, then on for ON_MS, TB_BLINKS times. A testbench sees
// the project's macros as the design does: it takes the times from them, so
// it passes whatever their values, and TB_BLINKS and TB_VERBOSE are only for
// the testbench.

`timescale 1ns / 1ps

// Reports an error, with both values, when actual_val isn't expected_val.
`define EXPECT_EQ(actual_val, expected_val) if ((actual_val) !== (expected_val)) $error("expected %b, got %b", (expected_val), (actual_val));

module main_tb;

  wire [2:0] rgb_led;

  // The design, with 2 clock cycles in a millisecond.
  main #(.CYCLES_PER_MS(2)) dut (.rgb_led(rgb_led));

  // Waits for n rising edges of the design's clock (the internal oscillator).
  task cycles(input integer n);
    repeat (n) @(posedge dut.clk);
  endtask

  initial begin
    $dumpvars(0, main_tb);

    #1 `EXPECT_EQ(rgb_led, 3'b111)  // All off (each color lit when 0).

    repeat (`TB_BLINKS) begin
      cycles(2 * `OFF_MS);
      #1 `EXPECT_EQ(rgb_led, 3'b101)  // Green lit.
      cycles(2 * `ON_MS);
      #1 `EXPECT_EQ(rgb_led, 3'b111)  // Off again.

`ifdef TB_VERBOSE
      $display("One blink checked.");
`endif
    end

    // Add your own checks here.

    $display("End of simulation");
    $finish;
  end

endmodule
