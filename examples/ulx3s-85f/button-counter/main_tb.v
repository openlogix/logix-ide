// Testbench for main.v.
// Run it in batch mode with Run Tests, or view the signals
// over time with Simulate.

// Checks that 'actual_val' equals 'expected_val'. On a mismatch, reports
// an error with both values. Run Tests stops at the first error; Simulate
// runs to the end so the signals can be viewed.
`define EXPECT_EQ(actual_val, expected_val) if ((actual_val) !== (expected_val)) $error("expected 'h%h, actual 'h%h", (expected_val), (actual_val));

`timescale 1ns / 1ps

module main_tb;

  // Clock.
  reg clk_25mhz = 0;
  always #5 clk_25mhz = ~clk_25mhz;

  // Number of clk_25mhz rising edges so far.
  integer clk_num = 0;
  always @(posedge clk_25mhz) clk_num <= clk_num + 1;

  // The button, driven by the testbench. Released at the start.
  reg btn = 0;

  // The signals driven by the design.
  wire [7:0] led;
  wire wifi_gpio0;

  // An 8 bit counter, so led[5:0] show bits 7 to 2 of the count.
  main #(
      .N(8)
  ) dut (
      .clk_25mhz(clk_25mhz),
      .btn(btn),
      .led(led),
      .wifi_gpio0(wifi_gpio0)
  );

  // Loop index for the checks.
  integer i = 0;

  // The expected counter bits on led[5:0]. Compared through [5:0], to match the
  // signal's width.
  integer expected = 0;

  // The test sequence.
  initial begin
    $dumpvars(0, main_tb);

    // Check after every clock, past the counter's wrap from 255 to 0.
    // The button is pressed from clock 50 to 100, and led[6] follows it
    // 2 clocks later, after the synchronizer.
    for (i = 0; i <= 270; i = i + 1) begin
      if (i > 0) @(posedge clk_25mhz);
      #1;
      expected = (i % 256) >> 2;
      `EXPECT_EQ(led[5:0], expected[5:0])
      `EXPECT_EQ(led[6], (i >= 52) && (i < 102))
      `EXPECT_EQ(led[7], 1'b1)
      `EXPECT_EQ(wifi_gpio0, 1'b1)
      if (i == 50) btn = 1;
      if (i == 100) btn = 0;
    end

    $display("End of simulation");
    $finish;
  end

endmodule
