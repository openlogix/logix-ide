// Testbench for the BrisbaneSilicon 9k's bare minimum: checks that the LEDs
// are off. Run Tests checks it; Simulate shows the signals.

`timescale 1ns / 1ps

// Reports an error, with both values, when actual_val isn't expected_val.
`define EXPECT_EQ(actual_val, expected_val) if ((actual_val) !== (expected_val)) $error("expected %b, got %b", (expected_val), (actual_val));

module main_tb;

  reg clk_27mhz = 1'b0;
  wire [5:0] led;
  reg [1:0] s = 2'b11;  // Not pressed.

  main dut (.clk_27mhz(clk_27mhz), .led(led), .s(s));

  // The board's 27 MHz clock.
  always #18.519 clk_27mhz = ~clk_27mhz;

  initial begin
    $dumpvars(0, main_tb);

    repeat (32) @(posedge clk_27mhz);
    #1;
    `EXPECT_EQ(led, 6'b111111)  // All off (lit when 0).

    // Add your own checks here.

    $display("End of simulation");
    $finish;
  end

endmodule
