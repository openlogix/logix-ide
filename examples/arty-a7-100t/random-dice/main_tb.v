// Testbench for the dice. It plays the computer's part: it reads what the
// board sends. It checks that:
//   - nothing is sent before the first roll;
//   - each roll sends one line, such as "dice:4", with a roll of 1 to 6;
//   - every roll from 1 to 6 comes up.
//
// To keep the run short, it rolls every 1,200 clock cycles instead of every
// second, with a fast baud rate (a bit is 12 clock cycles). The rolls are
// the same each time it runs; the board's are different each time.
// Run Tests checks it; Simulate shows the signals.

`timescale 1ns / 1ps

// Reports an error, with both values, when actual_val isn't expected_val.
`define EXPECT_EQ(value, wanted) if ((value) !== (wanted)) $error( \
  "expected %h, got %h", (wanted), (value));

module main_tb;

  localparam CYCLES_PER_BIT = 12;     // The baud rate below: the clock / 12.
  localparam ROLL_CYCLES    = 1_200;  // Clock cycles per roll.
  localparam ROLLS          = 40;     // How many rolls it reads.

  reg           clk100mhz = 1'b0;
  wire          uart_tx;
  integer       roll = 0;  // The last roll read.
  reg     [6:1] seen = 6'd0;  // Bit n is 1 once a roll was n.
  integer       n = 0;  // Counts the rolls.

  main #(
      .BAUD(8_333_333),
      .ROLL_CYCLES(ROLL_CYCLES)
  ) dut (
      .clk100mhz(clk100mhz),
      .uart_tx  (uart_tx)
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
        c[i] = uart_tx;  // Data bits, least significant first.
      end
      repeat (CYCLES_PER_BIT) @(posedge clk100mhz);
      `EXPECT_EQ(uart_tx, 1'b1)  // Stop bit.
    end
  endtask

  // Reads a line, such as "dice:4", checks its text and gives its roll.
  task read_roll(output integer rolled);
    reg [8*8-1:0] text;
    reg [7:0] c;
    integer i;
    begin
      text = 0;
      for (i = 0; i < 8; i = i + 1) begin
        read_char(c);
        text = {text[8*7-1:0], c};
      end
      // The digit is the third character from the end.
      c = text[8*2+:8];
      `EXPECT_EQ(text, {"dice:", c, "\015\012"})
      `EXPECT_EQ(c >= "1" && c <= "6", 1'b1)
      rolled = {29'd0, c[2:0]};
    end
  endtask

  initial begin
    $dumpvars(0, main_tb);

    // Nothing is sent before the first roll.
    repeat (ROLL_CYCLES - 1) begin
      @(posedge clk100mhz);
      `EXPECT_EQ(uart_tx, 1'b1)
    end

    // Read the rolls, and note each one.
    for (n = 0; n < ROLLS; n = n + 1) begin
      read_roll(roll);
      seen[roll] = 1'b1;
      $display("Roll %0d: %0d", n + 1, roll);
    end
    `EXPECT_EQ(seen, 6'b111111)

    // Add your own checks here.

    $display("End of simulation");
    $finish;
  end

endmodule
