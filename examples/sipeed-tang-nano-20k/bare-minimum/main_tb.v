// Testbench for the Sipeed Tang Nano 20k's bare minimum: checks that the LEDs
// are off. Run Tests checks it; Simulate shows the signals.

`timescale 1ns / 1ps

// Reports an error, with both values, when actual_val isn't expected_val.
`define EXPECT_EQ(actual_val, expected_val) if ((actual_val) !== (expected_val)) $error("expected %b, got %b", (expected_val), (actual_val));

module main_tb;

  reg clk = 1'b0;
  wire [5:0] led;
  reg [1:0] buttons = 2'b00;  // Not pressed.

  main dut (.clk(clk), .led(led), .buttons(buttons));

  // The board's 27 MHz clock.
  always #18.519 clk = ~clk;

  initial begin
    $dumpvars(0, main_tb);

    repeat (32) @(posedge clk);
    #1;
    `EXPECT_EQ(led, 6'b111111)  // All off (lit when 0).

    // Add your own checks here.

    $display("End of simulation");
    $finish;
  end

endmodule
