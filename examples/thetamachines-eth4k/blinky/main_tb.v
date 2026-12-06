// Testbench for the Theta Machines ETH4K's blinky. With a 4-bit counter,
// LED 0 is off at first, lit after 8 clock cycles and off again after 16;
// the other LEDs stay off. Run Tests checks it; Simulate shows the signals.

`timescale 1ns / 1ps

// Reports an error, with both values, when actual_val isn't expected_val.
`define EXPECT_EQ(actual_val, expected_val) if ((actual_val) !== (expected_val)) $error("expected %b, got %b", (expected_val), (actual_val));

module main_tb;

  reg clk_25mhz = 1'b0;
  wire [3:0] led;

  // The design, with a 4-bit counter so the LED changes every 8 cycles.
  main #(.N(4)) dut (.clk_25mhz(clk_25mhz), .led(led));

  // The board's 25 MHz clock.
  always #20 clk_25mhz = ~clk_25mhz;

  // Waits for n rising clock edges.
  task cycles(input integer n);
    repeat (n) @(posedge clk_25mhz);
  endtask

  initial begin
    $dumpvars(0, main_tb);

    #1 `EXPECT_EQ(led, 4'b0000)  // All off.
    cycles(8);
    #1 `EXPECT_EQ(led, 4'b0001)  // LED 0 lit.
    cycles(8);
    #1 `EXPECT_EQ(led, 4'b0000)  // Off again.
    cycles(16);

    // Add your own checks here.

    $display("End of simulation");
    $finish;
  end

endmodule
