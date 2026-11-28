// Testbench for the ticker: with DIV = 5, tick is high for one clock cycle
// after every fifth clock edge.

`timescale 1ns / 1ps

// Reports a failed check with the actual and expected values. Not fatal.
`define EXPECT_EQ(actual_val, expected_val) if ((actual_val) !== (expected_val)) $error("%s is %0h, expected %0h", `"actual_val`", (actual_val), (expected_val));

module ticker_tb;

  // The ticker's ports.
  reg sys_clk = 1'b0;
  wire tick;

  // A tick every 5 clock cycles.
  ticker #(.DIV(5)) dut (
    .sys_clk(sys_clk),
    .tick(tick)
  );

  // A 12 MHz clock, as the board's.
  always #41.667 sys_clk = !sys_clk;

  // Clock edges so far.
  integer edges = 0;
  always @(posedge sys_clk) edges <= edges + 1;

  initial begin
    $dumpvars(0, ticker_tb);

    // Low at first.
    #1;
    `EXPECT_EQ(tick, 1'b0)

    // High after edges 5, 10, 15 and so on, low after the others.
    repeat (30) begin
      @(posedge sys_clk);
      #1;
      `EXPECT_EQ(tick, edges % 5 == 0)
    end

    $display("End of simulation");
    $finish;
  end

endmodule
