// Testbench for the Icepi Zero's blinky. With a 4-bit counter, LED 0 is off
// at first, lit after 8 clock cycles and off again after 16; the other LEDs
// stay off. Run Tests checks it; Simulate shows the signals.

`timescale 1ns / 1ps

// Reports an error, with both values, when actual_val isn't expected_val.
`define EXPECT_EQ(actual_val, expected_val) if ((actual_val) !== (expected_val)) $error("expected %b, got %b", (expected_val), (actual_val));

module main_tb;

  reg global_clk = 1'b0;
  wire [4:0] led;

  // The design, with a 4-bit counter so the LED changes every 8 cycles.
  main #(.N(4)) dut (.global_clk(global_clk), .led(led));

  // The board's 50 MHz clock.
  always #10 global_clk = ~global_clk;

  // Waits for n rising clock edges.
  task cycles(input integer n);
    repeat (n) @(posedge global_clk);
  endtask

  initial begin
    $dumpvars(0, main_tb);

    #1 `EXPECT_EQ(led, 5'b00000)  // All off.
    cycles(8);
    #1 `EXPECT_EQ(led, 5'b00001)  // LED 0 lit.
    cycles(8);
    #1 `EXPECT_EQ(led, 5'b00000)  // Off again.
    cycles(16);

    // Add your own checks here.

    $display("End of simulation");
    $finish;
  end

endmodule
