// Testbench for the BCD counter: with a count every 3 clock cycles, the LEDs
// show the count in decimal, 00 to 99, and go back to 00 after 99.

`timescale 1ns / 1ps

// Reports a failed check with the actual and expected values. Not fatal.
`define EXPECT_EQ(actual_val, expected_val) if ((actual_val) !== (expected_val)) $error("%s is %0h, expected %0h", `"actual_val`", (actual_val), (expected_val));

module main_tb;

  // The design's ports.
  reg sys_clk = 1'b0;
  wire [7:0] leds;

  // A count every 3 clock cycles, so the test runs quickly.
  main #(.DIV(3)) dut (
    .sys_clk(sys_clk),
    .leds(leds)
  );

  // The board's 12 MHz clock: a period of 83.333 ns.
  always #41.667 sys_clk = !sys_clk;

  // Clock edges so far.
  integer edges = 0;
  always @(posedge sys_clk) edges <= edges + 1;

  // The expected count, 0 to 99, and its digits.
  integer count = 0;
  reg [3:0] expected_tens = 4'd0;
  reg [3:0] expected_units = 4'd0;

  initial begin
    $dumpvars(0, main_tb);

    // 00 at first.
    #1;
    `EXPECT_EQ(leds, 8'h00)

    // The ticker ticks after clock edges 3, 6, 9 and so on, and the units
    // digit counts at the next edge, so the count is n after edge 3n + 1.
    // 320 edges count past 99, to check that it goes back to 00.
    repeat (320) begin
      @(posedge sys_clk);
      #1;
      count = ((edges - 1) / 3) % 100;
      expected_tens = count / 10;
      expected_units = count % 10;
      `EXPECT_EQ(leds[7:4], expected_tens)
      `EXPECT_EQ(leds[3:0], expected_units)
    end

    $display("End of simulation");
    $finish;
  end

endmodule
