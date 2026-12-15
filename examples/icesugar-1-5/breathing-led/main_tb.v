// Testbench for breathing-led: with STEP_CLOCKS set to 4 and PWM_DIVIDE to 1,
// the brightness takes a step every 4 cycles, and a PWM period is 256 cycles.
// It checks that the brightness starts at 0 with the LED off, rises to 255,
// turns around, falls to 0 and rises again, and that while it rises the LED is
// lit about half the time, as a brightness going evenly from 0 to 255 should.

`timescale 1ns / 1ps

// Reports a failed check with the actual and expected values. Not fatal.
`define EXPECT_EQ(actual_val, expected_val) if ((actual_val) !== (expected_val)) $error("%s is %0h, expected %0h", `"actual_val`", (actual_val), (expected_val));

module main_tb;

  // The design's ports.
  reg clk = 1'b0;
  wire [2:0] rgb_led;

  // Tiny STEP_CLOCKS and PWM_DIVIDE, so a breath takes 2040 cycles.
  main #(
    .STEP_CLOCKS(4),
    .PWM_DIVIDE(1)
  ) dut (
    .clk(clk),
    .rgb_led(rgb_led)
  );

  // The board's 12 MHz clock: a period of 83.333 ns.
  always #41.667 clk = !clk;

  // Counts the cycles in which the green LED is lit (rgb_led[1] is 0), and
  // all the cycles, while counting is 1.
  reg counting = 1'b0;
  integer lit_cycles = 0;
  integer all_cycles = 0;
  always @(posedge clk) begin
    if (counting) begin
      all_cycles <= all_cycles + 1;
      if (!rgb_led[1]) lit_cycles <= lit_cycles + 1;
    end
  end

  initial begin
    $dumpvars(0, main_tb);

    // At first the brightness is 0, going up, and the LED is off. Red and
    // blue are held off.
    #1;
    `EXPECT_EQ(dut.brightness, 8'd0)
    `EXPECT_EQ(dut.down, 1'b0)
    `EXPECT_EQ(rgb_led, 3'b111)

    // While the brightness rises from 0 to 255, the LED is lit about half the
    // time.
    counting = 1'b1;
    wait (dut.brightness == 8'd255);
    counting = 1'b0;
    if (lit_cycles * 100 < all_cycles * 40 || lit_cycles * 100 > all_cycles * 60)
      $error("The LED was lit %0d cycles of %0d while rising, expected about half",
             lit_cycles, all_cycles);

    // At 255 it turns around: down is 1, and the next step is 254.
    @(posedge clk);
    #1;
    `EXPECT_EQ(dut.down, 1'b1)
    wait (dut.brightness != 8'd255);
    #1;
    `EXPECT_EQ(dut.brightness, 8'd254)

    // It falls to 0 and turns around again: the next step is 1.
    wait (dut.brightness == 8'd0);
    @(posedge clk);
    #1;
    `EXPECT_EQ(dut.down, 1'b0)
    wait (dut.brightness != 8'd0);
    #1;
    `EXPECT_EQ(dut.brightness, 8'd1)

    // Add your own checks here.

    // Run on for 256 more cycles: a PWM period.
    repeat (256) @(posedge clk);

    $display("End of simulation");
    $finish;
  end

endmodule
