// Testbench for the iCEBreaker's bare minimum: checks that the LEDs are off.
// Run Tests checks it; Simulate shows the signals.

`timescale 1ns / 1ps

// Reports an error, with both values, when actual_val isn't expected_val.
`define EXPECT_EQ(actual_val, expected_val) if ((actual_val) !== (expected_val)) $error("expected %b, got %b", (expected_val), (actual_val));

module main_tb;

  reg clk = 1'b0;
  wire [1:0] led;
  wire [4:0] pmod_led;
  wire [2:0] rgb_led;
  reg btn = 1'b1;               // Not pressed.
  reg [2:0] pmod_btn = 3'b000;  // Not pressed.

  main dut (.clk(clk), .led(led), .pmod_led(pmod_led), .rgb_led(rgb_led), .btn(btn), .pmod_btn(pmod_btn));

  // The board's 12 MHz clock.
  always #41.667 clk = ~clk;

  initial begin
    $dumpvars(0, main_tb);

    repeat (32) @(posedge clk);
    #1;
    `EXPECT_EQ(led, 2'b11)          // All off (lit when 0).
    `EXPECT_EQ(pmod_led, 5'b00000)  // All off (lit when 1).
    `EXPECT_EQ(rgb_led, 3'b111)     // All off (each color lit when 0).

    // Add your own checks here.

    $display("End of simulation");
    $finish;
  end

endmodule
