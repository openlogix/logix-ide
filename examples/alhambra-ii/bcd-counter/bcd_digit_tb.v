// Testbench for one digit: it counts one at each tick, from 0 to 9 and back
// to 0, holds its value without one, and tells the next digit when it goes
// from 9 to 0.

`timescale 1ns / 1ps

// Reports a failed check with the actual and expected values. Not fatal.
`define EXPECT_EQ(actual_val, expected_val) if ((actual_val) !== (expected_val)) $error("%s is %0h, expected %0h", `"actual_val`", (actual_val), (expected_val));

module bcd_digit_tb;

  // The digit's ports.
  reg sys_clk = 1'b0;
  reg tick_in = 1'b0;
  wire tick_out;
  wire [3:0] count;

  bcd_digit dut (
    .sys_clk(sys_clk),
    .tick_in(tick_in),
    .tick_out(tick_out),
    .count(count)
  );

  // A 12 MHz clock, as the board's.
  always #41.667 sys_clk = !sys_clk;

  // Ticks so far, and the count they should give.
  integer i = 0;
  reg [3:0] expected = 4'd0;

  initial begin
    $dumpvars(0, bcd_digit_tb);

    // 0 at first.
    #1;
    `EXPECT_EQ(count, 4'd0)

    // 25 ticks, so the digit goes back to 0 twice.
    for (i = 1; i <= 25; i = i + 1) begin
      // A tick: tick_out is high only while the count is 9.
      tick_in = 1'b1;
      #1;
      `EXPECT_EQ(tick_out, count == 4'd9)

      // The digit counts at the next clock edge.
      @(posedge sys_clk);
      #1;
      tick_in = 1'b0;
      #1;
      expected = i % 10;
      `EXPECT_EQ(count, expected)
      `EXPECT_EQ(tick_out, 1'b0)

      // Without a tick, it holds its value.
      @(posedge sys_clk);
      #1;
      `EXPECT_EQ(count, expected)
    end

    $display("End of simulation");
    $finish;
  end

endmodule
