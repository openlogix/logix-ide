// Testbench for debug-demo: with a fade step every 2 clock cycles, the fade
// goes up to 255, turns, goes down to 0 and turns again; a 1 on reverse
// turns it around at once; a higher speed makes it step faster; and the LED
// is lit for brightness clock cycles out of every 256.

`timescale 1ns / 1ps

// Reports a failed check with the actual and expected values. Not fatal.
`define EXPECT_EQ(actual_val, expected_val) if ((actual_val) !== (expected_val)) $error("%s is %0h, expected %0h", `"actual_val`", (actual_val), (expected_val));

module main_tb;

  // The design's ports.
  reg sys_clk = 1'b0;
  wire [7:0] leds;

  // A fade step every 2 clock cycles, so the test runs quickly: the 8-bit
  // timer overflows every 2 clock cycles with a speed of 128.
  main #(.SPEED(128), .TIMER_BITS(8)) dut (
    .sys_clk(sys_clk),
    .leds(leds)
  );

  // The board's 12 MHz clock: a period of 83.333 ns.
  always #41.667 sys_clk = !sys_clk;

  // Clock cycles LED 0 was lit, out of 256.
  integer lit = 0;

  initial begin
    $dumpvars(0, main_tb);

    // At first the fade is at 0, going up, and the LED is off.
    #1;
    `EXPECT_EQ(dut.level, 8'd0)
    `EXPECT_EQ(dut.direction, 1'b0)
    `EXPECT_EQ(leds, 8'b00000000)

    // Up to 255, then it turns and goes down.
    wait (dut.level == 8'd255);
    `EXPECT_EQ(dut.direction, 1'b0)
    wait (dut.direction == 1'b1);
    #1;
    `EXPECT_EQ(dut.level, 8'd255)

    // Down to 0, then it turns and goes up again.
    wait (dut.level == 8'd0);
    wait (dut.direction == 1'b0);

    // A 1 on reverse for one clock cycle, as the Debugger's Pulse gives
    // it, turns the fade around at once.
    wait (dut.level == 8'd100);
    @(negedge sys_clk);
    force dut.reverse = 1'b1;
    @(negedge sys_clk);
    release dut.reverse;
    `EXPECT_EQ(dut.direction, 1'b1)
    `EXPECT_EQ(dut.level, 8'd100)

    // With speed at 255, as the Debugger can drive it, the timer overflows
    // on almost every clock cycle: here 10 clock cycles take 10 steps down.
    force dut.speed = 8'd255;
    repeat (10) @(negedge sys_clk);
    `EXPECT_EQ(dut.level, 8'd90)
    release dut.speed;

    // At the top, half the intensity gives half the brightness: 254 * 254
    // / 256 is 252, and half of it 126.
    wait (dut.level == 8'd254);
    #1;
    `EXPECT_EQ(dut.brightness, 8'd126)

    // The PWM: with brightness held at 64, as the Debugger can drive it,
    // the LED is lit 64 clock cycles out of 256.
    force dut.brightness = 8'd64;
    repeat (2) @(posedge sys_clk);
    repeat (256) begin
      @(posedge sys_clk);
      #1;
      if (leds[0] == 1'b1) lit = lit + 1;
    end
    `EXPECT_EQ(lit, 64)
    release dut.brightness;

    // The other LEDs are held off.
    `EXPECT_EQ(leds[7:1], 7'b0000000)

    // Add your own checks here.

    // Run on for a little more of the fade.
    repeat (200) @(posedge sys_clk);

    $display("End of simulation");
    $finish;
  end

endmodule
