// Checks that 'actual_val' equals 'expected_val'. On a mismatch, reports
// an error with both values. Run Tests stops at the first error; Simulate
// runs to the end so the signals can be viewed.
`define EXPECT_EQ(actual_val, expected_val) if ((actual_val) !== (expected_val)) $error("expected 'h%h, actual 'h%h", (expected_val), (actual_val));

`timescale 1ns / 1ps

module main_tb;

  // The clock: 12 MHz, as on the board.
  reg clk = 0;
  always #41.667 clk = ~clk;

  // The RGB LED: [0] red, [1] green, [2] blue, each lit when 0.
  wire [2:0] rgb_led;

  // Each color's top, the same as main.v's.
  localparam RED_MAX = 484;
  localparam GREEN_MAX = 304;
  localparam BLUE_MAX = 972;

  // The colors lit (1 = lit, [0] red, [1] green, [2] blue).
  wire [2:0] lit = ~rgb_led;

  // What the checks keep track of: the fade's color and the number of fades
  // done, the duty a clock ago, the fade's highest duty and whether its duty
  // has started falling, and the highest duty the color may reach.
  integer fades = 0;
  reg [1:0] fade_color = 0;
  reg [11:0] last_duty = 0;
  reg [11:0] peak = 0;
  reg duty_falling = 0;
  reg [11:0] top = 0;

  // The design, with STEP = 2: each fade lasts 4094 * 2 clock cycles.
  main #(
      .STEP     (2),
      .RED_MAX  (RED_MAX),
      .GREEN_MAX(GREEN_MAX),
      .BLUE_MAX (BLUE_MAX)
  ) dut (
      .clk    (clk),
      .rgb_led(rgb_led)
  );

  // The highest duty a color may reach: 65535 * top / 65536.
  function [11:0] top_of(input [1:0] c);
    case (c)
      2'd0: top_of = 65535 * RED_MAX / 65536;
      2'd1: top_of = 65535 * GREEN_MAX / 65536;
      default: top_of = 65535 * BLUE_MAX / 65536;
    endcase
  endfunction

  initial begin
    $dumpvars(0, main_tb);
    top = top_of(0);

    // Four fades, red, green, blue and red again, checked every clock.
    while (fades < 4) begin
      @(posedge clk);
      #1;

      // A new color: the fade before it reached exactly its top, and the
      // next color follows (red, green, blue, then red again).
      if (dut.color != fade_color) begin
        `EXPECT_EQ(peak, top)
        `EXPECT_EQ(dut.color, (fade_color == 2'd2) ? 2'd0 : fade_color + 2'd1)
        fades = fades + 1;
        fade_color = dut.color;
        top = top_of(fade_color);
        peak = 0;
        duty_falling = 0;
      end

      // The LED is off, or lit in the fade's color only.
      if (lit != 3'b000) `EXPECT_EQ(lit, 3'b001 << fade_color)

      // It's lit exactly while the PWM counter is below the duty.
      `EXPECT_EQ(lit != 3'b000, dut.pwm < dut.duty)

      // The duty never goes above the color's top.
      if (dut.duty > top) `EXPECT_EQ(dut.duty, top)

      // The duty rises, then falls: once it has fallen, it never rises again.
      if (dut.duty < last_duty) duty_falling = 1;
      if (duty_falling && dut.duty > last_duty) `EXPECT_EQ(dut.duty, last_duty)
      if (dut.duty > peak) peak = dut.duty;
      last_duty = dut.duty;
    end

    // Add your own checks here.

    $display("End of simulation");
    $finish;
  end

endmodule
