// Testbench for the dice. It plays the computer's part: it types characters to
// the board and reads what it sends. It checks that:
//   - nothing is sent before a character is typed;
//   - each character typed gives a complete line, with a roll of 1 to 6;
//   - every roll from 1 to 6 comes up.
//
// To keep the run short, it uses a fast baud rate (1 Mbit/s, so a bit is 12
// clock cycles). A simulation repeats exactly, so it gives the same rolls each
// time you run it. On the board, the moment you type changes them.
// Run Tests checks it; Simulate shows the signals.

`timescale 1ns / 1ps

// Reports an error, with both values, when actual_val isn't expected_val.
`define EXPECT_EQ(value, wanted) if ((value) !== (wanted)) $error( \
  "expected %h, got %h", (wanted), (value));

module main_tb;

  localparam CYCLES_PER_BIT = 12;  // 12 MHz / 1 Mbit/s.
  localparam ROLLS          = 40;  // How many times it rolls the dice.

  reg           clk = 1'b0;
  reg           uart_rx = 1'b1;  // The computer's TX line, idle high.
  wire          uart_tx;
  integer       roll = 0;  // The last roll read.
  reg     [6:1] seen = 6'd0;  // Bit n is 1 once a roll was n.
  integer       n = 0;  // Counts the rolls.

  main #(
      .BAUD(1_000_000)
  ) dut (
      .clk(clk),
      .uart_tx(uart_tx),
      .uart_rx(uart_rx)
  );

  // The board's 12 MHz clock.
  always #41.667 clk = ~clk;

  // Types one character to the board: start bit, 8 data bits (least
  // significant first), stop bit.
  task type_char(input [7:0] c);
    integer i;
    begin
      uart_rx = 1'b0;
      repeat (CYCLES_PER_BIT) @(posedge clk);
      for (i = 0; i < 8; i = i + 1) begin
        uart_rx = c[i];
        repeat (CYCLES_PER_BIT) @(posedge clk);
      end
      uart_rx = 1'b1;
      repeat (CYCLES_PER_BIT) @(posedge clk);
    end
  endtask

  // Reads one character from the board, as the computer would: waits for
  // the start bit, then reads each bit in its middle.
  task read_char(output [7:0] c);
    integer i;
    begin
      @(negedge uart_tx);
      repeat (CYCLES_PER_BIT / 2) @(posedge clk);
      `EXPECT_EQ(uart_tx, 1'b0)  // Start bit.
      for (i = 0; i < 8; i = i + 1) begin
        repeat (CYCLES_PER_BIT) @(posedge clk);
        c[i] = uart_tx;  // Data bits, least significant first.
      end
      repeat (CYCLES_PER_BIT) @(posedge clk);
      `EXPECT_EQ(uart_tx, 1'b1)  // Stop bit.
    end
  endtask

  // Reads a line, such as "You rolled 4", checks its text and gives its roll.
  task read_roll(output integer rolled);
    reg [8*14-1:0] text;
    reg [7:0] c;
    integer i;
    begin
      text = 0;
      for (i = 0; i < 14; i = i + 1) begin
        read_char(c);
        text = {text[8*13-1:0], c};
      end
      // The digit is the third character from the end.
      c = text[8*2+:8];
      `EXPECT_EQ(text, {"You rolled ", c, "\015\012"})
      `EXPECT_EQ(c >= "1" && c <= "6", 1'b1)
      rolled = {29'd0, c[2:0]};
    end
  endtask

  initial begin
    $dumpvars(0, main_tb);

    // Nothing is sent until something is typed.
    repeat (20 * CYCLES_PER_BIT) begin
      @(posedge clk);
      `EXPECT_EQ(uart_tx, 1'b1)
    end

    // Roll the dice, and note each roll.
    for (n = 0; n < ROLLS; n = n + 1) begin
      fork
        type_char("r");
        read_roll(roll);
      join
      seen[roll] = 1'b1;
      $display("Roll %0d: %0d", n + 1, roll);
    end
    `EXPECT_EQ(seen, 6'b111111)

    // Add your own checks here.

    $display("End of simulation");
    $finish;
  end

endmodule
