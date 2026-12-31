// Testbench for the Mandelbrot set. It plays the computer's part: it reads the
// picture the board sends, works out each point by itself, and checks that:
//   - every character is the right one for its point;
//   - every line ends with a carriage return and a line feed;
//   - an empty line follows the picture.
// It also prints the picture, so you can see it without a board.
//
// To keep the run short, it uses a fast baud rate (a bit is 12 clock cycles)
// and a short pause.
// Run Tests checks it; Simulate shows the signals.

`timescale 1ns / 1ps

// Reports an error, with both values, when actual_val isn't expected_val.
`define EXPECT_EQ(value, wanted) if ((value) !== (wanted)) $error( \
  "expected %h, got %h", (wanted), (value));

module main_tb;

  localparam CYCLES_PER_BIT = 12;

  reg clk_25mhz = 1'b0;
  wire uart_tx;

  main #(
    .BAUD(2_083_333),
    .PAUSE_CYCLES(100)
  ) dut (
    .clk_25mhz(clk_25mhz), .uart_tx(uart_tx)
  );

  // The board's 25 MHz clock.
  always #20.000 clk_25mhz = ~clk_25mhz;

  // Reads one character from the board, as the computer would: waits for
  // the start bit, then reads each bit in its middle.
  task read_char(output [7:0] c);
    integer i;
    begin
      @(negedge uart_tx);
      repeat (CYCLES_PER_BIT / 2) @(posedge clk_25mhz);
      `EXPECT_EQ(uart_tx, 1'b0)  // Start bit.
      for (i = 0; i < 8; i = i + 1) begin
        repeat (CYCLES_PER_BIT) @(posedge clk_25mhz);
        c[i] = uart_tx;          // Data bits, least significant first.
      end
      repeat (CYCLES_PER_BIT) @(posedge clk_25mhz);
      `EXPECT_EQ(uart_tx, 1'b1)  // Stop bit.
    end
  endtask

  // Works out the character of a point, in 1/4096ths as the board does. The
  // simulator multiplies here.
  function [7:0] expected_char(input integer cx, input integer cy);
    integer x, y, xx, yy, xy, steps;
    begin
      x = 0;
      y = 0;
      xx = 0;
      yy = 0;
      steps = 0;
      while (xx + yy <= 4 * 4096 && steps < 63) begin
        xy = (x * y) >>> 12;     // >>> drops the lowest 12 bits.
        x = xx - yy + cx;
        y = 2 * xy + cy;
        xx = (x * x) >>> 12;
        yy = (y * y) >>> 12;
        steps = steps + 1;
      end
      if (steps == 63) expected_char = "@";
      else if (steps >= 13) expected_char = "%";
      else if (steps >= 9) expected_char = "#";
      else if (steps >= 7) expected_char = "*";
      else if (steps == 6) expected_char = "+";
      else if (steps == 5) expected_char = "=";
      else if (steps == 4) expected_char = "-";
      else if (steps == 3) expected_char = ":";
      else if (steps == 2) expected_char = ".";
      else expected_char = " ";
    end
  endfunction

  integer row = 0;
  integer column = 0;
  reg [7:0] c = 8'd0;

  initial begin
    $dumpvars(0, main_tb);

    for (row = 0; row < 24; row = row + 1) begin
      for (column = 0; column < 64; column = column + 1) begin
        read_char(c);
        `EXPECT_EQ(c, expected_char(-9000 + 200 * column, 4715 - 410 * row))
        $write("%c", c);
      end
      read_char(c);
      `EXPECT_EQ(c, 8'h0d)  // Carriage return.
      read_char(c);
      `EXPECT_EQ(c, 8'h0a)  // Line feed.
      $write("\n");
    end

    // The empty line.
    read_char(c);
    `EXPECT_EQ(c, 8'h0d)
    read_char(c);
    `EXPECT_EQ(c, 8'h0a)

    // Add your own checks here.

    $display("End of simulation");
    $finish;
  end

endmodule
