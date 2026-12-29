// Reads an SD card, for the Nexys A7-100T / Nexys 4 DDR (Xilinx, Artix7).
//
// What it does: every 3 seconds, the board reads the first 512 bytes of the SD
// card in its slot and sends them as text, 16 to a line, in hex. It never
// writes to the card.
//
// To try it: put in an SD card of 4 GB or more, upload it and open Tools >
// Serial Monitor (115200 baud). Each line starts with the number of its first
// byte. On most cards the last line ends with 55 AA, the mark of a disk's first
// block. Without a card, it says so.
//
// Which port: the board's USB chip (an FTDI) has two channels, so computers
// list two serial ports for it. Interface 0 programs the board; use the one
// for interface 1, usually the second of the two (on Linux usually
// /dev/ttyUSB1). If you see nothing, try the other.
//
// The card is read by the module sd_card in wizards.sv, made by the SD Card
// Wizard. It works with the card's blocks of 512 bytes, by number, not with its
// files. The memory that holds the block is made by the RAM Wizard, and the
// serial port by the UART Wizard. To read a card in a design of your own, use
// Project > Add Wizard Module.

module main #(
    parameter BAUD = 115_200,  // Serial speed, in bits per second.
    parameter WAIT_CYCLES = 300_000_000  // Clock cycles between reads: 3 s.
) (
    input clk100mhz,  // 100 MHz clock.
    output sd_clk,  // The card's clock.
    output sd_cmd,  // Data to the card.
    input sd_dat0,  // Data from the card.
    output sd_dat3,  // Selects the card, when 0.
    output sd_reset,  // Low: turns on the card slot's power.
    output uart_tx  // Serial line to the computer.
);

  // Turns on the card slot's power.
  assign sd_reset = 1'b0;

  // ---------------------------------------------------------------------
  // What the board does, one state after another
  // ---------------------------------------------------------------------

  localparam [1:0] WAITING = 2'd0;  // Waits for 3 seconds.
  localparam [1:0] READING = 2'd1;  // Reads the block into the memory.
  localparam [1:0] SENDING_BLOCK = 2'd2;  // Sends the block, as text.
  localparam [1:0] SENDING_ERROR = 2'd3;  // Says that there's no card.

  reg [1:0] state = WAITING;
  wire sending = state == SENDING_BLOCK || state == SENDING_ERROR;

  reg [28:0] cycles = 29'd0;  // Up to 536870911, enough for WAIT_CYCLES.
  wire time_to_read = state == WAITING && cycles == WAIT_CYCLES - 1;

  always @(posedge clk100mhz) begin
    if (state != WAITING || time_to_read) cycles <= 29'd0;
    else cycles <= cycles + 29'd1;
  end

  // ---------------------------------------------------------------------
  // The card
  // ---------------------------------------------------------------------

  wire card_ready;  // 1: there's a card, and it has started.
  wire card_busy;  // 1 while the block is read.
  wire card_error;  // 1: the read failed.
  wire [7:0] card_byte;  // A byte of the block.
  wire card_byte_valid;  // 1 for a cycle when card_byte is new.

  sd_card card (
      .clk(clk100mhz),
      .reset(1'b0),  // Not needed: it starts by itself.
      .read(time_to_read),  // Does nothing without a card.
      .block(32'd0),  // The card's first block.
      .rd_data(card_byte),
      .rd_valid(card_byte_valid),
      .ready(card_ready),
      .busy(card_busy),
      .error(card_error),
      .cs_n(sd_dat3),
      .sck(sd_clk),
      .mosi(sd_cmd),
      .miso(sd_dat0)
  );

  // ---------------------------------------------------------------------
  // The memory
  // ---------------------------------------------------------------------

  // The card gives the bytes much faster than the serial port can send them, so
  // the block waits here.
  reg  [8:0] byte_number = 9'd0;  // The byte that is stored or sent: 0 to 511.
  wire [7:0] stored_byte;  // That byte, from the memory.

  block_ram memory (
      .clk(clk100mhz),
      .addr(byte_number),
      .write(card_byte_valid),
      .write_data(card_byte),
      .read_data(stored_byte)
  );

  // ---------------------------------------------------------------------
  // The text to send, one character at a time
  // ---------------------------------------------------------------------

  // A line of the block, such as "1F0 00 00 (and so on) 55 AA", is sent in 18
  // groups of characters: the number of its first byte, 16 bytes, and the end
  // of the line, a carriage return and a line feed.
  localparam [4:0] NUMBER = 5'd0;
  localparam [4:0] FIRST_BYTE = 5'd1;
  localparam [4:0] LAST_BYTE = 5'd16;
  localparam [4:0] LINE_END = 5'd17;
  localparam [7:0] CARRIAGE_RETURN = 8'd13;
  localparam [7:0] LINE_FEED = 8'd10;

  reg [4:0] group = 5'd0;  // The group being sent.
  reg [1:0] place = 2'd0;  // The next character's place in it: 0, 1 or 2.

  // The next hex digit: one of the number's three, or one of the byte's two.
  wire [3:0] number_digit =
      place == 2'd0 ? {3'd0, byte_number[8]} :
      place == 2'd1 ? byte_number[7:4] : byte_number[3:0];
  wire [3:0] byte_digit = place == 2'd1 ? stored_byte[7:4] : stored_byte[3:0];
  wire [3:0] digit = group == NUMBER ? number_digit : byte_digit;

  // Its character: "0" to "9", or "A" to "F" for 10 to 15.
  wire [7:0] digit_base = digit < 4'd10 ? "0" : "A" - 8'd10;
  wire [7:0] digit_character = digit_base + {4'd0, digit};

  // The next character of the block's text. Each byte has a space before it.
  wire at_space = group != NUMBER && place == 2'd0;
  wire [7:0] line_end_character = place == 2'd0 ? CARRIAGE_RETURN : LINE_FEED;
  wire [7:0] block_character =
      group == LINE_END ? line_end_character :
      at_space ? " " : digit_character;

  // The other text. A carriage return and a line feed (\015 and \012, in octal)
  // end it. The first character is in the highest 8 bits.
  localparam LENGTH = 26;
  localparam [8*LENGTH-1:0] ERROR_TEXT = "No SD card, or no answer\015\012";
  localparam [4:0] LAST_CHARACTER = 5'd25;  // LENGTH - 1.
  reg [4:0] error_place = 5'd0;  // The next character's place in it.
  wire [7:0] error_character = ERROR_TEXT[8*(LENGTH-1-error_place)+:8];

  // ---------------------------------------------------------------------
  // Sending it
  // ---------------------------------------------------------------------

  wire tx_ready;  // 1: the transmitter can take a character.
  wire character_sent = sending && tx_ready;

  uart #(
      .BAUD(BAUD)
  ) serial_port (
      .clk(clk100mhz),
      .reset(1'b0),  // Not needed: every register starts at 0.
      .tx_data(state == SENDING_BLOCK ? block_character : error_character),
      .tx_valid(sending),
      .tx_ready(tx_ready),
      .tx(uart_tx)
  );

  wire last_place = place == (group == LINE_END ? 2'd1 : 2'd2);

  always @(posedge clk100mhz) begin
    case (state)
      WAITING: begin
        if (time_to_read) state <= card_ready ? READING : SENDING_ERROR;
      end

      READING: begin
        // After its last byte, byte_number goes from 511 back to 0.
        if (card_byte_valid) byte_number <= byte_number + 9'd1;
        if (!card_busy) begin
          // A read that failed may have stopped anywhere.
          byte_number <= 9'd0;
          state <= card_error ? SENDING_ERROR : SENDING_BLOCK;
        end
      end

      SENDING_BLOCK: begin
        if (character_sent && !last_place) begin
          place <= place + 2'd1;
        end else if (character_sent) begin
          // This group is sent: go to the next, or to the next line.
          place <= 2'd0;
          group <= group == LINE_END ? NUMBER : group + 5'd1;
          // After a byte comes the next one. After the block's last, it's 0
          // again, and the line's end is all that is left.
          if (group >= FIRST_BYTE && group <= LAST_BYTE) begin
            byte_number <= byte_number + 9'd1;
          end
          if (group == LINE_END && byte_number == 9'd0) state <= WAITING;
        end
      end

      default: begin  // SENDING_ERROR
        if (character_sent) begin
          if (error_place == LAST_CHARACTER) begin
            error_place <= 5'd0;
            state <= WAITING;
          end else begin
            error_place <= error_place + 5'd1;
          end
        end
      end
    endcase
  end

endmodule
