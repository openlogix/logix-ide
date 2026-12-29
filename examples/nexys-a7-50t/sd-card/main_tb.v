// Testbench for the SD card reader. It plays two parts: the SD card, which
// answers the design's commands, and the computer, which reads what the board
// sends. It checks that:
//   - with no card, the board says so;
//   - once there's a card, it sends the card's first block, byte by byte.
//
// To keep the run short, it waits for 5 ms between reads instead of 3 s, with a
// fast baud rate (a bit is 12 clock cycles).
// Run Tests checks it; Simulate shows the signals.

`timescale 1ns / 1ps

// Reports an error, with both values, when actual_val isn't expected_val.
`define EXPECT_EQ(value, wanted) if ((value) !== (wanted)) $error( \
  "expected %h, got %h", (wanted), (value));

module main_tb;

  localparam CYCLES_PER_BIT = 12;  // The baud rate below: the clock / 12.
  localparam WAIT_CYCLES = 500_000;  // 5 ms.

  reg clk100mhz = 1'b0;
  wire uart_tx;
  wire sd_dat3;
  wire sd_clk;
  wire sd_cmd;
  reg sd_dat0 = 1'b1;
  wire sd_reset;
  reg card_in = 1'b0;  // 1 once the card is in the slot.
  integer n = 0;  // Counts the bytes read by the computer.
  integer line = 0;  // Counts the lines.

  main #(
      .BAUD(8_333_333),
      .WAIT_CYCLES(WAIT_CYCLES)
  ) dut (
      .clk100mhz(clk100mhz),
      .sd_clk(sd_clk),
      .sd_cmd(sd_cmd),
      .sd_dat0(sd_dat0),
      .sd_dat3(sd_dat3),
      .uart_tx(uart_tx),
      .sd_reset(sd_reset)
  );

  // The board's 100 MHz clock.
  always #5 clk100mhz = ~clk100mhz;

  // ---------------------------------------------------------------------
  // The card
  // ---------------------------------------------------------------------

  // Byte n of its first block. The last two are 55 AA, as on a real card.
  function [7:0] card_byte(input integer number);
    begin
      if (number == 510) card_byte = 8'h55;
      else if (number == 511) card_byte = 8'hAA;
      else card_byte = number * 7 + number / 256;
    end
  endfunction

  // Receives a byte from the design and sends one to it, bit by bit: the design
  // makes the card's clock.
  task card_exchange(input [7:0] to_send, output [7:0] received);
    integer i;
    begin
      for (i = 7; i >= 0; i = i - 1) begin
        sd_dat0 = to_send[i];
        @(posedge sd_clk);
        received[i] = sd_cmd;
        @(negedge sd_clk);
      end
      sd_dat0 = 1'b1;
    end
  endtask

  task card_send(input [7:0] to_send);
    reg [7:0] ignored;
    card_exchange(to_send, ignored);
  endtask

  // Sends the block: its mark (FE), its 512 bytes and its checksum, a CRC.
  task card_send_block;
    integer i;
    integer j;
    reg [15:0] crc;
    reg [7:0] value;
    begin
      card_send(8'hFF);
      card_send(8'hFE);
      crc = 16'd0;
      for (i = 0; i < 512; i = i + 1) begin
        value = card_byte(i);
        for (j = 7; j >= 0; j = j - 1) begin
          crc = {crc[14:0], 1'b0} ^ (crc[15] ^ value[j] ? 16'h1021 : 16'h0000);
        end
        card_send(value);
      end
      card_send(crc[15:8]);
      card_send(crc[7:0]);
    end
  endtask

  // The card's answers to the commands that the design sends. A command is 6
  // bytes, and its number is in the first.
  reg [ 7:0] command = 8'hFF;
  reg [ 7:0] skipped = 8'h00;
  reg [31:0] block = 32'd0;
  initial begin
    wait (card_in);
    // In the slot, it listens from the next time it's selected.
    @(negedge sd_dat3);
    forever begin
      command = 8'hFF;
      while (command[7:6] != 2'b01) begin
        wait (!sd_dat3);
        card_exchange(8'hFF, command);
      end
      card_exchange(8'hFF, block[31:24]);
      card_exchange(8'hFF, block[23:16]);
      card_exchange(8'hFF, block[15:8]);
      card_exchange(8'hFF, block[7:0]);
      card_exchange(8'hFF, skipped);  // The command's checksum.
      card_send(8'hFF);
      case (command[5:0])
        6'd8: begin  // A card of a newer kind repeats what it got.
          card_send(8'h01);
          card_send(8'h00);
          card_send(8'h00);
          card_send(8'h01);
          card_send(8'hAA);
        end
        6'd16, 6'd41: card_send(8'h00);  // It has started.
        6'd58: begin  // It has started, and it's 4 GB or more.
          card_send(8'h00);
          card_send(8'hC0);
          card_send(8'hFF);
          card_send(8'h80);
          card_send(8'h00);
        end
        6'd17: begin  // Read a block.
          `EXPECT_EQ(block, 32'd0)
          card_send(8'h00);
          card_send_block;
        end
        default: card_send(8'h01);  // Still starting.
      endcase
    end
  end

  // ---------------------------------------------------------------------
  // The computer
  // ---------------------------------------------------------------------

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

  // Reads the end of a line.
  task expect_line_end;
    reg [7:0] c;
    begin
      read_char(c);
      `EXPECT_EQ(c, 8'd13)
      read_char(c);
      `EXPECT_EQ(c, 8'd10)
    end
  endtask

  // Reads hex digits, such as "1F0", and gives their value.
  task read_hex(input integer digits, output [11:0] value);
    reg [7:0] c;
    integer i;
    begin
      value = 12'd0;
      for (i = 0; i < digits; i = i + 1) begin
        read_char(c);
        `EXPECT_EQ((c >= "0" && c <= "9") || (c >= "A" && c <= "F"), 1'b1)
        // "A" is 41 in hex, so its low 4 bits are 1, for 10.
        value = {value[7:0], c[6] ? c[3:0] + 4'd9 : c[3:0]};
      end
    end
  endtask

  reg [7:0] c = 8'd0;
  reg [11:0] value = 12'd0;
  reg [8*24-1:0] text = 0;
  initial begin
    $dumpvars(0, main_tb);

    // Turns on the card slot's power.
    `EXPECT_EQ(sd_reset, 1'b0)

    // With no card, the board says so.
    for (n = 0; n < 24; n = n + 1) begin
      read_char(c);
      text = {text[8*23-1:0], c};
    end
    `EXPECT_EQ(text, "No SD card, or no answer")
    expect_line_end;

    // With the card in, it starts it and sends its first block.
    card_in = 1'b1;
    for (line = 0; line < 32; line = line + 1) begin
      read_hex(3, value);
      `EXPECT_EQ(value, line * 16)
      for (n = 0; n < 16; n = n + 1) begin
        read_char(c);
        `EXPECT_EQ(c, " ")
        read_hex(2, value);
        `EXPECT_EQ(value[7:0], card_byte(line * 16 + n))
      end
      expect_line_end;
    end

    // Add your own checks here.

    $display("End of simulation");
    $finish;
  end

endmodule
