// Testbench for wizard-demo: with STEP_CLOCKS set to 256, the phase takes a
// step every 256 cycles, and a period of the sine takes 65_536 cycles. It
// checks that the phase starts at 0 and goes up, that over a period of the
// sine green goes from 1 to 255 and is never 0, and that the LED is lit about
// 1/8 of the time: the average of (sin + 1) / 2 over a period is 1 / 2, and
// the LED's dimming to a quarter makes it 1.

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

  // A small STEP_CLOCKS, so a period of the sine takes 256 * 256 cycles.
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

  // While counting is 1: the cycles in which the green LED is lit (rgb[1] is
  // 0), all the cycles, and the lowest and highest green.
  reg counting = 1'b0;
  integer lit_cycles = 0;
  integer all_cycles = 0;
  reg [7:0] lowest = 8'd255;
  reg [7:0] highest = 8'd0;
  always @(posedge clki) begin
    if (counting) begin
      all_cycles <= all_cycles + 1;
      if (!rgb[1]) lit_cycles <= lit_cycles + 1;
      if (dut.green < lowest) lowest <= dut.green;
      if (dut.green > highest) highest <= dut.green;
    end
  end

  initial begin
    $dumpvars(0, main_tb);

    // At first the phase is 0 and the LED is off.
    #1;
    `EXPECT_EQ(dut.phase, 8'd0)
    `EXPECT_EQ(rgb, 3'b111)

    // Once the phase has taken a step, green is past the sine's middle and
    // rising: the table gives 128 at phase 0, 131 at 1.
    wait (dut.phase == 8'd1);
    @(posedge clki);
    #1;
    `EXPECT_EQ(dut.green, 8'd131)

    // Over one whole period of the sine, from phase 1 back to phase 1, green
    // goes from 1 to 255, never dark, and the LED is lit about
    // 1/8 of the time. Red and blue stay off.
    counting = 1'b1;
    wait (dut.phase == 8'd0);
    wait (dut.phase == 8'd1);
    counting = 1'b0;
    `EXPECT_EQ(lowest, 8'd1)
    `EXPECT_EQ(highest, 8'd255)
    if (lit_cycles * 10000 < all_cycles * 1100 ||
        lit_cycles * 10000 > all_cycles * 1400)
      $error("The LED was lit %0d of %0d cycles, expected 1/8 of the time",
             lit_cycles, all_cycles);
    `EXPECT_EQ(rgb[0], 1'b1)
    `EXPECT_EQ(rgb[2], 1'b1)

    // Add your own checks here.

    // Run on for 1024 more cycles: a PWM period.
    repeat (1024) @(posedge clki);

    $display("End of simulation");
    $finish;
  end

endmodule
