// Testbench for the numbers to plot. It plays the computer's part: it reads
// the lines the board sends, and checks that:
//   - each line is complete, with its two numbers;
//   - the names come before every 10th line of numbers;
//   - the target jumps between 50 and 200;
//   - the value moves toward the target, and gets there.
//
// To keep the run short, it uses a fast baud rate (a bit is 12 clock
// cycles) and sends each line soon after the one before.
// Run Tests checks it; Simulate shows the signals.

`timescale 1ns / 1ps

// Reports an error, with both values, when actual_val isn't expected_val.
`define EXPECT_EQ(value, wanted) if ((value) !== (wanted)) $error( \
  "expected %h, got %h", (wanted), (value));

module main_tb;

  localparam CYCLES_PER_BIT = 12;     // The baud rate below: the clock / 12.
  // The names and the numbers are 23 characters of 10 bits: 2760 cycles, and
  // some rest.
  localparam LINE_CYCLES = 3000;
  localparam LINES_PER_TARGET = 100;
  localparam LINES_PER_NAMES = 10;

  reg clk100mhz = 1'b0;
  wire uart_tx;

  // The last line's numbers, as read from the serial line.
  integer target = 0;
  integer value = 0;
  integer last_value = 0;   // The value of the line before.
  integer n = 0;            // The line of numbers read, from 0.

  main #(
    .BAUD(8_333_333),
    .LINE_CYCLES(LINE_CYCLES),
    .LINES_PER_TARGET(LINES_PER_TARGET),
    .LINES_PER_NAMES(LINES_PER_NAMES)
  ) dut (
    .clk100mhz(clk100mhz), .uart_tx(uart_tx)
  );

  // The board's 100 MHz clock.
  always #5.000 clk100mhz = ~clk100mhz;

  // Reads one character from the board, as the computer would: waits for
  // the start bit, then reads each bit in its middle.
  task read_char(output [7:0] c);
    integer i;
    begin
      @(negedge uart_tx);
      repeat (CYCLES_PER_BIT / 2) @(posedge clk100mhz);
      `EXPECT_EQ(uart_tx, 1'b0)  // Start bit.
      for (i = 0; i < 8; i = i + 1) begin
        repeat (CYCLES_PER_BIT) @(posedge clk100mhz);
        c[i] = uart_tx;          // Data bits, least significant first.
      end
      repeat (CYCLES_PER_BIT) @(posedge clk100mhz);
      `EXPECT_EQ(uart_tx, 1'b1)  // Stop bit.
    end
  endtask

  // Reads three digits as a number.
  task read_number(output integer number);
    reg [7:0] c;
    integer i;
    begin
      number = 0;
      for (i = 0; i < 3; i = i + 1) begin
        read_char(c);
        `EXPECT_EQ(c >= "0" && c <= "9", 1'b1)
        // The characters "0" to "9" have 0 to 9 in their lower 4 bits.
        number = number * 10 + {28'd0, c[3:0]};
      end
    end
  endtask

  // Reads the line of names, and checks its text.
  task read_names;
    reg [8*14-1:0] text;
    reg [7:0] c;
    integer i;
    begin
      text = 0;
      for (i = 0; i < 14; i = i + 1) begin
        read_char(c);
        text = {text[8*13-1:0], c};
      end
      `EXPECT_EQ(text, "target,value\015\012")
    end
  endtask

  // Reads one line of numbers into target and value, after the names when
  // it's their turn, and checks its text.
  task read_line;
    reg [7:0] c;
    begin
      if (n % LINES_PER_NAMES == 0) read_names;
      read_number(target);
      read_char(c);
      `EXPECT_EQ(c, ",")
      read_number(value);
      read_char(c);
      `EXPECT_EQ(c, 8'h0d)  // Carriage return.
      read_char(c);
      `EXPECT_EQ(c, 8'h0a)  // Line feed.
    end
  endtask

  initial begin
    $dumpvars(0, main_tb);

    // The value starts at 0 and goes up to the first target, 50.
    for (n = 0; n < LINES_PER_TARGET; n = n + 1) begin
      last_value = value;
      read_line;
      `EXPECT_EQ(target, 50)
      `EXPECT_EQ(value >= last_value, 1'b1)
    end
    `EXPECT_EQ(value, 50)

    // Then up to 200.
    for (n = 0; n < LINES_PER_TARGET; n = n + 1) begin
      last_value = value;
      read_line;
      `EXPECT_EQ(target, 200)
      `EXPECT_EQ(value >= last_value, 1'b1)
    end
    `EXPECT_EQ(value, 200)

    // And down to 50 again.
    for (n = 0; n < LINES_PER_TARGET; n = n + 1) begin
      last_value = value;
      read_line;
      `EXPECT_EQ(target, 50)
      `EXPECT_EQ(value <= last_value, 1'b1)
    end
    `EXPECT_EQ(value, 50)

    // Add your own checks here.

    $display("End of simulation");
    $finish;
  end

endmodule
