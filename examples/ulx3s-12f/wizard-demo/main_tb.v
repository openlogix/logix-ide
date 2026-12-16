// Testbench for wizard-demo: with STEP_CLOCKS set to 256, the phase takes a
// step every 256 cycles, and a period of the sine takes 65_536 cycles. It
// checks that the phase starts at 0 and goes up, that over a period of the
// sine level goes from 1 to 255 and is never 0, and that the LED is lit about
// half the time: the average of (sin + 1) / 2 over a period is 1 / 2.

`timescale 1ns / 1ps

// Reports a failed check with the actual and expected values. Not fatal.
`define EXPECT_EQ(actual_val, expected_val) if ((actual_val) !== (expected_val)) $error("%s is %0h, expected %0h", `"actual_val`", (actual_val), (expected_val));

module main_tb;

  // The design's ports.
  reg clk_25mhz = 1'b0;
  wire [7:0] led;
  wire wifi_gpio0;

  // A small STEP_CLOCKS, so a period of the sine takes 256 * 256 cycles.
  main #(
    .STEP_CLOCKS(256)
  ) dut (
    .clk_25mhz(clk_25mhz),
    .led(led),
    .wifi_gpio0(wifi_gpio0)
  );

  // The board's 25 MHz clock: a period of 40.000 ns.
  always #20.000 clk_25mhz = !clk_25mhz;

  // While counting is 1: the cycles in which the LED is lit (led[0] is 1), all
  // the cycles, and the lowest and highest level.
  reg counting = 1'b0;
  integer lit_cycles = 0;
  integer all_cycles = 0;
  reg [7:0] lowest = 8'd255;
  reg [7:0] highest = 8'd0;
  always @(posedge clk_25mhz) begin
    if (counting) begin
      all_cycles <= all_cycles + 1;
      if (led[0]) lit_cycles <= lit_cycles + 1;
      if (dut.level < lowest) lowest <= dut.level;
      if (dut.level > highest) highest <= dut.level;
    end
  end

  initial begin
    $dumpvars(0, main_tb);

    // At first the phase is 0 and the LED is off.
    #1;
    `EXPECT_EQ(dut.phase, 8'd0)
    `EXPECT_EQ(led, 8'b00000000)

    // Once the phase has taken a step, level is past the sine's middle and
    // rising: the table gives 128 at phase 0, 131 at 1.
    wait (dut.phase == 8'd1);
    @(posedge clk_25mhz);
    #1;
    `EXPECT_EQ(dut.level, 8'd131)

    // Over one whole period of the sine, from phase 1 back to phase 1, level
    // goes from 1 to 255, never dark, and the LED is lit about
    // half the time. The other LEDs stay off.
    counting = 1'b1;
    wait (dut.phase == 8'd0);
    wait (dut.phase == 8'd1);
    counting = 1'b0;
    `EXPECT_EQ(lowest, 8'd1)
    `EXPECT_EQ(highest, 8'd255)
    if (lit_cycles * 10000 < all_cycles * 4500 ||
        lit_cycles * 10000 > all_cycles * 5500)
      $error("The LED was lit %0d of %0d cycles, expected half the time",
             lit_cycles, all_cycles);
    `EXPECT_EQ(led[7:1], 7'b0000000)

    // Add your own checks here.

    // Run on for 256 more cycles: a PWM period.
    repeat (256) @(posedge clk_25mhz);

    $display("End of simulation");
    $finish;
  end

endmodule
