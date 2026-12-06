// Testbench for the ECP5-Mini-25's blinky. With a 4-bit counter, LED 0 is
// off at first, lit after 8 clock cycles and off again after 16; the other
// LEDs stay off. Run Tests checks it; Simulate shows the signals.

`timescale 1ns / 1ps

// Reports an error, with both values, when actual_val isn't expected_val.
`define EXPECT_EQ(actual_val, expected_val) if ((actual_val) !== (expected_val)) $error("expected %b, got %b", (expected_val), (actual_val));

module main_tb;

  reg clk_16mhz = 1'b0;
  wire [1:0] led;

  // The design, with a 4-bit counter so the LED changes every 8 cycles.
  main #(.N(4)) dut (.clk_16mhz(clk_16mhz), .led(led));

  // The board's 16 MHz clock.
  always #31.25 clk_16mhz = ~clk_16mhz;

  // Waits for n rising clock edges.
  task cycles(input integer n);
    repeat (n) @(posedge clk_16mhz);
  endtask

  initial begin
    $dumpvars(0, main_tb);

    #1 `EXPECT_EQ(led, 2'b00)  // All off.
    cycles(8);
    #1 `EXPECT_EQ(led, 2'b01)  // LED 0 lit.
    cycles(8);
    #1 `EXPECT_EQ(led, 2'b00)  // Off again.
    cycles(16);

    // Add your own checks here.

    $display("End of simulation");
    $finish;
  end

endmodule
