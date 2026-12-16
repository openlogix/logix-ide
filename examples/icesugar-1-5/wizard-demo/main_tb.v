// Testbench for wizard-demo: with STEP_CLOCKS set to 4, the brightness takes a
// step every 4 cycles, and the LED driver's PWM period is 256 cycles.
// It checks that the brightness starts at 0 with the LED off, rises to 255,
// turns around, falls to 64 (LOWEST) with the LED never dark, rises again, and that while it rises the LED is
// lit about a third of the time: the gamma table gives 255 * (x / 255) ^ 2.2,
// whose average over a rise is 1 / 3.2 of full, where a brightness going
// evenly from 0 to 255 would give half.

`timescale 1ns / 1ps

// Reports a failed check with the actual and expected values. Not fatal.
`define EXPECT_EQ(actual_val, expected_val) if ((actual_val) !== (expected_val)) $error("%s is %0h, expected %0h", `"actual_val`", (actual_val), (expected_val));

module main_tb;

  // The design's ports.
  reg clk = 1'b0;
  wire [2:0] rgb_led;

  // A tiny STEP_CLOCKS, so a breath takes 1528 cycles.
  main #(
    .STEP_CLOCKS(4)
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

  // Counts the cycles in which the LED's level, green, is 0 (dark), while
  // falling is 1.
  reg falling = 1'b0;
  integer dark_cycles = 0;
  always @(posedge clk) begin
    if (falling && dut.green == 8'd0) dark_cycles <= dark_cycles + 1;
  end

  initial begin
    $dumpvars(0, main_tb);

    // At first the brightness is 0, going up, and the LED is off. Red and
    // blue are held off.
    #1;
    `EXPECT_EQ(dut.brightness, 8'd0)
    `EXPECT_EQ(dut.down, 1'b0)
    `EXPECT_EQ(rgb_led, 3'b111)

    // While the brightness rises from 0 to 255, the LED is lit about a third
    // of the time (31%, measured over only 4 cycles a step).
    counting = 1'b1;
    wait (dut.brightness == 8'd255);
    counting = 1'b0;
    if (lit_cycles * 100 < all_cycles * 25 || lit_cycles * 100 > all_cycles * 40)
      $error("The LED was lit %0d cycles of %0d while rising, expected a third",
             lit_cycles, all_cycles);

    // At 255 it turns around: down is 1, and the next step is 254.
    @(posedge clk);
    #1;
    `EXPECT_EQ(dut.down, 1'b1)
    wait (dut.brightness != 8'd255);
    #1;
    `EXPECT_EQ(dut.brightness, 8'd254)

    // It falls to 64, LOWEST, with the LED never dark on the way, and turns
    // around again: the next step is 65.
    falling = 1'b1;
    wait (dut.brightness == 8'd64);
    falling = 1'b0;
    `EXPECT_EQ(dark_cycles, 0)
    @(posedge clk);
    #1;
    `EXPECT_EQ(dut.down, 1'b0)
    wait (dut.brightness != 8'd64);
    #1;
    `EXPECT_EQ(dut.brightness, 8'd65)

    // Add your own checks here.

    // Run on for 256 more cycles: a PWM period.
    repeat (256) @(posedge clk);

    $display("End of simulation");
    $finish;
  end

endmodule
