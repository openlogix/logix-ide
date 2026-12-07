// Testbench for the ECP5-Evaluation-Board's bare minimum: checks that the
// LEDs are off. Run Tests checks it; Simulate shows the signals.

`timescale 1ns / 1ps

// Reports an error, with both values, when actual_val isn't expected_val.
`define EXPECT_EQ(actual_val, expected_val) if ((actual_val) !== (expected_val)) $error("expected %b, got %b", (expected_val), (actual_val));

module main_tb;

  wire [7:0] led;
  reg button_1 = 1'b1;             // Not pressed.
  reg sw2 = 1'b1;                  // Not pressed.
  reg [2:0] sw5_bank6 = 3'b111;    // Off.
  reg [4:0] sw5_bank1 = 5'b11111;  // Off.

  main dut (.led(led), .button_1(button_1), .sw2(sw2), .sw5_bank6(sw5_bank6),
            .sw5_bank1(sw5_bank1));

  initial begin
    $dumpvars(0, main_tb);

    #100;
    `EXPECT_EQ(led, 8'b11111111)  // All off (lit when 0).

    // Add your own checks here.

    $display("End of simulation");
    $finish;
  end

endmodule
