// Testbench for wizard-demo: with STEP_CLOCKS set to 256, the brightness
// takes a step every 256 cycles, a quarter of the LED driver's PWM period.
// It checks that the LED is off at first, that the reset sets the brightness
// to 64, that it rises to 255, turns around, falls to 64 with the LED never
// dark, and rises again. It also checks that while it rises the LED is lit
// about a tenth of the time: the gamma table's average from 64 to 255 is
// about 0.41 of full, and the LED's dimming to a quarter makes it 0.10.

`timescale 1ns / 1ps

// Reports a failed check with the actual and expected values. Not fatal.
`define EXPECT_EQ(actual_val, expected_val) if ((actual_val) !== (expected_val)) $error("%s is %0h, expected %0h", `"actual_val`", (actual_val), (expected_val));

module main_tb;

  // The design's ports.
  reg clki = 1'b0;
  wire [2:0] rgb;
  wire usb_dp;
  wire usb_dn;
  wire usb_dp_pu;

  // A small STEP_CLOCKS, so a breath takes 382 * 256 cycles.
  // Each step lasts a quarter of a PWM period, so every 4 steps cover a
  // whole period, and the share of the time the LED is lit is still right.
  main #(
    .STEP_CLOCKS(256)
  ) dut (
    .clki(clki),
    .rgb(rgb),
    .usb_dp(usb_dp),
    .usb_dn(usb_dn),
    .usb_dp_pu(usb_dp_pu)
  );

  // The board's 48 MHz clock: a period of 20.833 ns.
  always #10.417 clki = !clki;

  // Counts the cycles in which the green LED is lit (rgb[1] is 0),
  // and all the cycles, while counting is 1.
  reg counting = 1'b0;
  integer lit_cycles = 0;
  integer all_cycles = 0;
  always @(posedge clki) begin
    if (counting) begin
      all_cycles <= all_cycles + 1;
      if (!rgb[1]) lit_cycles <= lit_cycles + 1;
    end
  end

  // Counts the cycles in which the LED's level, green, is 0 (dark), while
  // falling is 1.
  reg falling = 1'b0;
  integer dark_cycles = 0;
  always @(posedge clki) begin
    if (falling && dut.green == 8'd0) dark_cycles <= dark_cycles + 1;
  end

  initial begin
    $dumpvars(0, main_tb);

    // At first every register is 0: the brightness is 0 and the LED is off.
    #1;
    `EXPECT_EQ(dut.brightness, 8'd0)
    `EXPECT_EQ(rgb, 3'b111)

    // The reset sets the brightness to 64, going up.
    wait (dut.reset == 1'b1);
    wait (dut.reset == 1'b0);
    #1;
    `EXPECT_EQ(dut.brightness, 8'd64)
    `EXPECT_EQ(dut.down, 1'b0)

    // While the brightness rises from 64 to 255, the LED is lit about
    // a tenth of the time. Red and blue stay off.
    counting = 1'b1;
    wait (dut.brightness == 8'd255);
    counting = 1'b0;
    if (lit_cycles * 100 < all_cycles * 8 ||
        lit_cycles * 100 > all_cycles * 13)
      $error("The LED was lit %0d cycles of %0d while rising, expected a tenth",
             lit_cycles, all_cycles);
    `EXPECT_EQ(rgb[0], 1'b1)
    `EXPECT_EQ(rgb[2], 1'b1)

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

    // Run on for 1024 more cycles: a PWM period.
    repeat (1024) @(posedge clki);

    $display("End of simulation");
    $finish;
  end

endmodule
