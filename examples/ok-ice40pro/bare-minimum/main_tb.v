// Testbench for the OK-iCE40Pro's bare minimum: checks that the LEDs are
// off. Run Tests checks it; Simulate shows the signals.

`timescale 1ns / 1ps

// Reports an error, with both values, when actual_val isn't expected_val.
`define EXPECT_EQ(actual_val, expected_val) if ((actual_val) !== (expected_val)) $error("expected %b, got %b", (expected_val), (actual_val));

module main_tb;

  reg clk = 1'b0;
  wire led_usr_r;
  wire led_usr_b;
  reg key_a = 1'b1;  // Not pressed.
  reg key_b = 1'b1;  // Not pressed.
  reg key_m = 1'b1;  // Not pressed.
  reg key_u = 1'b1;  // Not pressed.
  reg key_d = 1'b1;  // Not pressed.
  reg key_l = 1'b1;  // Not pressed.
  reg key_r = 1'b1;  // Not pressed.

  main dut (.clk(clk), .led_usr_r(led_usr_r), .led_usr_b(led_usr_b), .key_a(key_a),
            .key_b(key_b), .key_m(key_m), .key_u(key_u), .key_d(key_d), .key_l(key_l),
            .key_r(key_r));

  // The board's 12 MHz clock.
  always #41.667 clk = ~clk;

  initial begin
    $dumpvars(0, main_tb);

    repeat (32) @(posedge clk);
    #1;
    `EXPECT_EQ(led_usr_r, 1'b1)  // Off (lit when 0).
    `EXPECT_EQ(led_usr_b, 1'b1)  // Off (lit when 0).

    // Add your own checks here.

    $display("End of simulation");
    $finish;
  end

endmodule
