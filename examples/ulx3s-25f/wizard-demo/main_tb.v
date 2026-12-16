// Testbench for wizard-demo: with STEP_CLOCKS set to 256, the brightness
// takes a step every 256 cycles, one period of the LED's PWM. It checks
// that the LED is off at first, that the reset sets the brightness to 64,
// that it rises to 255, turns around, falls to 64 with the LED never dark,
// and rises again. It also checks that while it rises the LED is lit about
// 0.41 of the time: the gamma table's average from 64 to 255.

`timescale 1ns / 1ps

// Reports a failed check with the actual and expected values. Not fatal.
`define EXPECT_EQ(actual_val, expected_val) if ((actual_val) !== (expected_val)) $error("%s is %0h, expected %0h", `"actual_val`", (actual_val), (expected_val));

module main_tb;

  // The design's ports.
  reg clk_25mhz = 1'b0;
  wire [7:0] led;
  wire wifi_gpio0;

  // A small STEP_CLOCKS, so a breath takes 382 * 256 cycles. Each step
  // lasts one PWM period, so the share of the time the LED is lit is right.
  main #(
    .STEP_CLOCKS(256)
  ) dut (
    .clk_25mhz(clk_25mhz),
    .led(led),
    .wifi_gpio0(wifi_gpio0)
  );

  // The board's 25 MHz clock: a period of 40.000 ns.
  always #20.000 clk_25mhz = !clk_25mhz;

  // Counts the cycles in which the LED is lit (led[0] is 1),
  // and all the cycles, while counting is 1.
  reg counting = 1'b0;
  integer lit_cycles = 0;
  integer all_cycles = 0;
  always @(posedge clk_25mhz) begin
    if (counting) begin
      all_cycles <= all_cycles + 1;
      if (led[0]) lit_cycles <= lit_cycles + 1;
    end
  end

  // Counts the cycles in which the LED's level, level, is 0 (dark), while
  // falling is 1.
  reg falling = 1'b0;
  integer dark_cycles = 0;
  always @(posedge clk_25mhz) begin
    if (falling && dut.level == 8'd0) dark_cycles <= dark_cycles + 1;
  end

  initial begin
    $dumpvars(0, main_tb);

    // At first every register is 0: the brightness is 0 and the LED is off.
    #1;
    `EXPECT_EQ(dut.brightness, 8'd0)
    `EXPECT_EQ(led, 8'b00000000)

    // The reset sets the brightness to 64, going up.
    wait (dut.reset == 1'b1);
    wait (dut.reset == 1'b0);
    #1;
    `EXPECT_EQ(dut.brightness, 8'd64)
    `EXPECT_EQ(dut.down, 1'b0)

    // While the brightness rises from 64 to 255, the LED is lit about
    // 0.41 of the time. The other LEDs stay off.
    counting = 1'b1;
    wait (dut.brightness == 8'd255);
    counting = 1'b0;
    if (lit_cycles * 100 < all_cycles * 35 ||
        lit_cycles * 100 > all_cycles * 47)
      $error("The LED was lit %0d cycles of %0d while rising, expected 0.41",
             lit_cycles, all_cycles);
    `EXPECT_EQ(led[7:1], 7'b0000000)

    // At 255 it turns around: down is 1, and the next step is 254.
    #1;
    `EXPECT_EQ(dut.down, 1'b1)
    wait (dut.brightness != 8'd255);
    #1;
    `EXPECT_EQ(dut.brightness, 8'd254)

    // It falls to 64 with the LED never dark on the way, and turns around
    // again: the next step is 65.
    falling = 1'b1;
    wait (dut.brightness == 8'd64);
    falling = 1'b0;
    `EXPECT_EQ(dark_cycles, 0)
    #1;
    `EXPECT_EQ(dut.down, 1'b0)
    wait (dut.brightness != 8'd64);
    #1;
    `EXPECT_EQ(dut.brightness, 8'd65)

    // Add your own checks here.

    // Run on for 256 more cycles: a PWM period.
    repeat (256) @(posedge clk_25mhz);

    $display("End of simulation");
    $finish;
  end

endmodule
