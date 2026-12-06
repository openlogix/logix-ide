// Testbench for the ECP5 Versa's bare minimum: checks that the LEDs are off.
// Run Tests checks it; Simulate shows the signals.

`timescale 1ns / 1ps

// Reports an error, with both values, when actual_val isn't expected_val.
`define EXPECT_EQ(actual_val, expected_val) if ((actual_val) !== (expected_val)) $error("expected %b, got %b", (expected_val), (actual_val));

module main_tb;

  reg clk = 1'b0;
  wire [7:0] led;
  reg gsrn = 1'b1;            // Not pressed.
  reg [3:0] sw3_1 = 4'b1111;  // Off.
  reg [3:0] sw3_2 = 4'b1111;  // Off.

  main dut (.clk(clk), .led(led), .gsrn(gsrn), .sw3_1(sw3_1), .sw3_2(sw3_2));

  // The board's 100 MHz clock.
  always #5 clk = ~clk;

  initial begin
    $dumpvars(0, main_tb);

    repeat (32) @(posedge clk);
    #1;
    `EXPECT_EQ(led, 8'b11111111)  // All off (lit when 0).

    // Add your own checks here.

    $display("End of simulation");
    $finish;
  end

endmodule
