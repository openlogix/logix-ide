// Testbench for the EDU-CIAA-FPGA's bare minimum: checks that the LEDs are
// off. Run Tests checks it; Simulate shows the signals.

`timescale 1ns / 1ps

// Reports an error, with both values, when actual_val isn't expected_val.
`define EXPECT_EQ(value, wanted) if ((value) !== (wanted)) $error( \
  "expected %b, got %b", (wanted), (value));

module main_tb;

  reg clk = 1'b0;
  wire [3:0] led;
  reg [3:0] boton = 4'b1111;  // Not pressed.

  main dut (.clk(clk), .led(led), .boton(boton));

  // The board's 12 MHz clock.
  always #41.667 clk = ~clk;

  initial begin
    $dumpvars(0, main_tb);

    repeat (32) @(posedge clk);
    #1;
    `EXPECT_EQ(led, 4'b0000)  // All off (lit when 1).

    // Add your own checks here.

    $display("End of simulation");
    $finish;
  end

endmodule
