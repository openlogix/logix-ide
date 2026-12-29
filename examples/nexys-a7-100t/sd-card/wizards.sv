// This project's Wizard modules, each made by its Wizard (Open Logix Wizards).
// To change a module, open it in its Wizard; a module that is off isn't built.

// ---- Begin Open Logix Wizard ----
// To change this code, open it in its Wizard again, with the values below.
// {
//   "wizard": "sd_card",
//   "version": 1,
//   "parameters": {
//     "module_name": "sd_card",
//     "clock_mhz": 100.0,
//     "sck_hz": 25000000,
//     "access": "read",
//     "cards": "all"
//   }
// }
// SD card: reads an SD or microSD card's 512-byte blocks.
// - It takes SD, SDHC and SDXC cards, of any size.
// - It works with blocks by number, not with files.
// - SCK is up to 400 kHz while the card starts, then 25 MHz.
// - It starts the card by itself, then sets ready to 1.
// - With no card, or one it can't use, error is 1 after 1.5 s.
// - It keeps trying: once a card starts, error is 0 and ready is 1.
// - To read a block, wait for ready, then set read to 1 for a cycle.
// - block is taken then: it may change afterwards.
// - read is ignored while ready is 0.
// - A read gives 512 bytes in rd_data, each with rd_valid 1 for a cycle.
// - They come at least 32 cycles apart, and can't be paused.
// - busy is 1 until the read has ended: then check error.
// - error is 1 when it failed: don't use the bytes it gave.
// - After an error it starts the card again.
// - error then stays 1 until the next read.
// - A card taken out is noticed only by the next read.
// - While reset is 1, it stops at once. Then it starts the card again.
module sd_card (
    input  wire        clk,              // 100 MHz
    input  wire        reset,            // 1: stop, start again
    input  wire        read,             // 1: read block, if ready
    input  wire [31:0] block,            // The block's number, from 0
    output reg  [ 7:0] rd_data = 8'd0,   // The byte read last
    output reg         rd_valid = 1'b0,  // 1 for a cycle: rd_data is new
    output reg         ready = 1'b0,     // 1: the card has started
    output reg         busy = 1'b0,      // 1: reading
    output reg         error = 1'b0,     // 1: no card, or it failed
    output wire        cs_n,             // The card's CS (DAT3)
    output wire        sck,              // The card's CLK
    output wire        mosi,             // The card's DI (CMD)
    input  wire        miso              // The card's DO (DAT0)
);
  // The stages, in the order they're done: each is a command to the card.
  // WAKE puts the card in SPI mode, and VERSION asks if it's a newer one.
  // CHECKS turns on its checks of what it gets.
  // PREFIX and START, again and again, start it.
  // KIND asks if it's SDHC or SDXC, or a small card.
  // SIZE sets a small card's blocks to 512 bytes. Others always have that.
  // At READY, there's nothing to do until read is 1.
  localparam [3:0] WAKE = 4'd0, VERSION = 4'd1, CHECKS = 4'd2, PREFIX = 4'd3,
    START = 4'd4, KIND = 4'd5, SIZE = 4'd6,
    READY = 4'd8, READ = 4'd9;
  // The phases of a stage.
  // GAP waits with cs_n high, then SEND sends the command.
  // ANSWER waits for the card's answer, and MORE gets the rest of it.
  // TOKEN waits for the mark before the data, then DATA and CHECKSUM.
  // NEXT ends the stage, and FAILED starts the card again.
  // IDLE is READY's own phase.
  localparam [3:0] FAILED = 4'd0, GAP = 4'd1, SEND = 4'd2, ANSWER = 4'd3,
    MORE = 4'd4, NEXT = 4'd5, IDLE = 4'd6, TOKEN = 4'd7, DATA = 4'd8,
    CHECKSUM = 4'd9;
  // Every register starts at 0, and reset sets them back to 0.
  // A byte goes out while another comes in, over 8 SCK periods.
  reg [3:0] stage = 4'd0;  // The stage, above
  reg [3:0] phase = 4'd0;  // Its phase, above
  reg fast = 1'b0;  // 1 once the card has started: SCK at full speed
  reg [6:0] count = 7'd0;  // Cycles of SCK's half period
  reg [4:0] edges = 5'd0;  // SCK edges left in the byte
  reg level = 1'b0;  // SCK, which flips after each half period
  reg selected = 1'b0;  // 1 while the card listens, cs_n low
  // The byte going out, inverted, so it rests at 0 while mosi rests at 1.
  reg [7:0] tx_n = 8'd0;
  reg [7:0] rx = 8'd0;  // The byte coming in
  // The number the command carries, such as the block's.
  // Its next byte is on top.
  reg [31:0] argument = 32'd0;
  reg [8:0] left = 9'd0;  // Bytes left in the phase
  // A small card, of 2 GB or less, numbers its bytes and not its blocks.
  // So its number for a block is block * 512.
  // It has no byte for a block of 2^23 or more: all 1s, which it refuses.
  reg small_card = 1'b0;  // 1: the card is a small one
  wire past = |block[31:23];
  wire [31:0] first_byte = past ? 32'hFFFF_FFFF : {block[22:0], 9'd0};
  // The checksums (CRC) of the command going out and of the data.
  // They change with every bit, and show a bit that changed on the way.
  reg [6:0] crc7 = 7'd0;
  reg [15:0] crc16 = 16'd0;
  // Cycles since it began to start the card, or to read.
  // It stops at 1.5 s.
  reg [27:0] timer = 28'd0;
  reg keep_error = 1'b0;  // 1: error is about a read, so it stays
  assign cs_n = !selected;
  assign sck  = level;
  assign mosi = !tx_n[7];
  wire late = timer == 28'd150000000;
  wire [6:0] half = fast ? 7'd1 : 7'd124;
  // The card's first answer is 0 when all is well, or 1 while it's starting.
  wire answer_ok = rx == (stage < START ? 8'd1 : 8'd0);
  // At each rising edge of clk: while a byte goes, SCK flips every half period.
  // As it falls, rx takes in miso, and mosi shows the next bit.
  // The card changes miso only after that: it had a whole period to settle.
  // Between bytes, the phase says what the next one is.
  // It's all 1s unless a line below says so: the card takes it as nothing.
  // The last assignment in a cycle wins.
  always @(posedge clk) begin
    rd_valid <= 1'b0;
    if (reset) begin
      stage      <= WAKE;
      phase      <= FAILED;
      fast       <= 1'b0;
      count      <= 7'd0;
      edges      <= 5'd0;
      level      <= 1'b0;
      selected   <= 1'b0;
      tx_n       <= 8'd0;
      rx         <= 8'd0;
      argument   <= 32'd0;
      left       <= 9'd0;
      small_card <= 1'b0;
      crc7       <= 7'd0;
      crc16      <= 16'd0;
      timer      <= 28'd0;
      keep_error <= 1'b0;
      rd_data    <= 8'd0;
      ready      <= 1'b0;
      busy       <= 1'b0;
      error      <= 1'b0;
    end else begin
      if (!late) timer <= timer + 28'd1;
      if (edges != 5'd0) begin
        if (count != half) begin
          count <= count + 7'd1;
        end else begin
          count <= 7'd0;
          edges <= edges - 5'd1;
          level <= !level;
          if (level) begin  // SCK falls
            rx    <= {rx[6:0], miso};
            tx_n  <= {tx_n[6:0], 1'b0};
            crc7  <= {crc7[5:0], 1'b0} ^ (crc7[6] ^ mosi ? 7'h09 : 7'h00);
            crc16 <= {crc16[14:0], 1'b0} ^
                (crc16[15] ^ miso ? 16'h1021 : 16'h0000);
          end
        end
      end else if (phase == IDLE) begin
        if (read) begin
          ready      <= 1'b0;
          busy       <= 1'b1;
          error      <= 1'b0;
          keep_error <= 1'b0;
          timer      <= 28'd0;
          argument   <= small_card ? first_byte : block;
          stage      <= READ;
          phase      <= GAP;
        end
      end else begin
        // A byte has gone, and rx is the one that came: the next one.
        edges <= 5'd16;
        if (left != 9'd0) left <= left - 9'd1;
        case (phase)
          GAP: begin
            if (left == 9'd0 && stage == READY) begin
              edges <= 5'd0;
              phase <= IDLE;
              ready <= 1'b1;
              busy  <= 1'b0;
              if (!keep_error) error <= 1'b0;
            end else if (left == 9'd0) begin
              selected <= 1'b1;
              crc7     <= 7'd0;
              left     <= 9'd5;
              phase    <= SEND;
              // The command is 0x40 plus its number in the SD specification.
              // argument is 0 here, but for a block's number.
              case (stage)
                WAKE:    tx_n <= ~8'h40;
                VERSION: begin
                  tx_n     <= ~8'h48;
                  argument <= 32'h0000_01AA;
                end
                CHECKS: begin
                  tx_n     <= ~8'h7B;
                  argument <= 32'd1;
                end
                PREFIX:  tx_n <= ~8'h77;
                START: begin  // It says the module takes SDHC and SDXC
                  tx_n     <= ~8'h69;
                  argument <= 32'h4000_0000;
                end
                KIND:    tx_n <= ~8'h7A;
                SIZE: begin
                  tx_n     <= ~8'h50;
                  argument <= 32'd512;
                end
                default: tx_n <= ~8'h51;  // READ
              endcase
            end
          end
          SEND: begin  // The number's 4 bytes, then the checksum
            argument <= {argument[23:0], 8'd0};
            if (left > 9'd1) begin
              tx_n <= ~argument[31:24];
            end else if (left == 9'd1) begin
              tx_n <= ~{crc7, 1'b1};
            end else begin
              left  <= 9'd9;
              phase <= ANSWER;
            end
          end
          ANSWER: begin  // It comes within 8 bytes
            if (rx[7]) begin
              if (left == 9'd0) phase <= FAILED;
            end else if (stage == START && rx == 8'd1 && !late) begin
              stage <= CHECKS;  // Still starting: NEXT goes on to PREFIX
              phase <= NEXT;
            end else if (stage == VERSION && rx == 8'd5) begin
              phase <= NEXT;  // An old card doesn't know this command
            end else if (!answer_ok) begin
              phase <= FAILED;
            end else if (stage == VERSION || stage == KIND) begin
              left  <= 9'd3;
              phase <= MORE;
            end else begin
              phase <= stage < READY ? NEXT : TOKEN;
            end
          end
          MORE: begin
            if (left == 9'd0) phase <= NEXT;
            // The card repeats the number that VERSION sends.
            if (stage == VERSION && left == 9'd0 && rx != 8'hAA) begin
              phase <= FAILED;
            end
            // The first byte's top bits: started, and SDHC or SDXC.
            if (stage == KIND && left == 9'd3) begin
              small_card <= !rx[6];
              if (!rx[7]) phase <= FAILED;
            end
          end
          TOKEN: begin  // The mark is 0xFE, and all 1s is not yet
            if (rx == 8'hFE) begin
              crc16 <= 16'd0;
              left  <= 9'd511;
              phase <= DATA;
            end else if (rx != 8'hFF || late) begin
              phase <= FAILED;
            end
          end
          DATA: begin
            rd_data  <= rx;
            rd_valid <= 1'b1;
            if (left == 9'd0) begin
              left  <= 9'd1;
              phase <= CHECKSUM;
            end
          end
          CHECKSUM: begin  // 2 bytes
            // With the data's own checksum taken in too, crc16 is 0.
            if (left == 9'd0) phase <= crc16 == 16'd0 ? NEXT : FAILED;
          end
          NEXT: begin
            selected <= 1'b0;
            left     <= 9'd0;
            phase    <= GAP;
            if (stage < SIZE) stage <= stage + 4'd1;
            else stage <= READY;
            if (stage == SIZE) fast <= 1'b1;
          end
          default: begin  // FAILED, and the first phase after a reset
            // 64 bytes with cs_n high: over 1 ms, for a card just put in.
            selected <= 1'b0;
            left     <= 9'd63;
            phase    <= GAP;
            stage    <= WAKE;
            fast     <= 1'b0;
            busy     <= 1'b0;
            if (busy || late) begin
              error <= 1'b1;
              timer <= 28'd0;
            end
            if (busy) keep_error <= 1'b1;
          end
        endcase
      end
    end
  end
endmodule
// ---- End Open Logix Wizard (#49a6) ----

// ---- Begin Open Logix Wizard ----
// To change this code, open it in its Wizard again, with the values below.
// {
//   "wizard": "ram",
//   "version": 3,
//   "parameters": {
//     "module_name": "block_ram",
//     "width_mode": "hard_coded",
//     "width": 8,
//     "depth_mode": "hard_coded",
//     "depth": 512,
//     "ports": "single",
//     "init_file": "",
//     "file_format": "hex"
//   }
// }
// RAM: 512 words of 8 bits.
// - One port, which writes or reads.
// - write stores write_data at addr, at a rising edge of clk.
// - read_data shows addr's word after the next rising edge of clk.
// - While writing, it shows the word as it was before the write.
// - Every word starts at 0.
// - It has no reset input: its words change only by writing.
module block_ram (
    input  wire       clk,              // Acts on its rising edges
    input  wire [8:0] addr,             // The word written or read
    input  wire       write,            // 1: write write_data at addr
    input  wire [7:0] write_data,       // The word to write
    output reg  [7:0] read_data = 8'd0  // The word at addr, a cycle later
);
  // mem holds the words: 512 of 8 bits, mem[0] to mem[511].
  // The FPGA keeps them in its block RAM.
  reg [7:0] mem[0:511];
`ifndef SYNTHESIZE
  // In a simulation, every word starts at 0, as it does on the FPGA.
  // A build leaves this loop out: the block RAM starts at 0 by itself.
  integer i;
  initial for (i = 0; i < 512; i = i + 1) mem[i] = 8'd0;
`endif
  // On each rising edge of clk, a write stores write_data at addr.
  // read_data gets addr's word as it was before the write.
  always @(posedge clk) begin
    if (write) mem[addr] <= write_data;
    read_data <= mem[addr];
  end
endmodule
// ---- End Open Logix Wizard (#5d91) ----

// ---- Begin Open Logix Wizard ----
// To change this code, open it in its Wizard again, with the values below.
// {
//   "wizard": "uart",
//   "version": 4,
//   "parameters": {
//     "module_name": "uart",
//     "clock_mode": "hard_coded",
//     "clock_mhz": 100,
//     "baud_mode": "optional",
//     "baud": 115200,
//     "parts": "tx",
//     "tx_fifo": "none"
//   }
// }
// UART: a transmitter at BAUD baud, 8N1.
// - 8N1 is 8 data bits, no parity and 1 stop bit.
// - BAUD, the baud rate, is 115200 unless the instantiation sets it.
// - Each bit lasts CYCLES clk cycles: the clock over the baud rate, rounded.
// - A clock less than 8 times the baud rate stops the build.
// - Keep the clock / CYCLES within 2% of the baud rate at the other end.
// - tx_valid sends tx_data in a cycle when tx_ready is 1.
// - tx_ready is 0 while a byte is sent, and tx_valid is ignored then.
// - It has no parity bit and no flow control (RTS and CTS).
// - While reset is 1, it stops, and a byte being sent or received is lost.
// - tx is 1 during reset, as when the line rests.
module uart #(
    parameter integer BAUD = 115200  // the baud rate
) (
    input  wire       clk,       // 100 MHz
    input  wire       reset,     // 1: stop, drop what it holds
    input  wire [7:0] tx_data,   // The byte to send
    input  wire       tx_valid,  // 1: send tx_data, if tx_ready
    output wire       tx_ready,  // 1: it can take a byte
    output wire       tx         // The serial line out
);

  // CYCLES is the clk cycles per bit: the clock over the baud rate, rounded.
  // W is the cycle counts' width in bits, enough for 0 to CYCLES - 1.
  // LAST is a bit's last cycle.
  // {W{1'b0}} is W bits of 0.
  // [W-1:0] takes the low W bits of a number, the counts' width.
  localparam integer CYCLES = (100000000 + BAUD / 2) / BAUD;
  localparam W = $clog2(CYCLES);
  localparam integer LAST = CYCLES - 1;
  // A clock less than 8 times the baud rate stops the build.
  if (CYCLES < 8) begin : g_cycles_check
    $error("The clock must be 8 or more times the baud rate.");
  end

  // Transmitter: a start bit (0), 8 data bits from bit 0, then a stop bit (1).
  // The line rests at 1.
  reg [9:0] tx_bits = 10'd0;  // The bits to send, the next at bit 0
  reg [3:0] tx_left = 4'd0;  // The bits left to send
  reg tx_busy = 1'b0;  // 1 while bits are left
  reg [W-1:0] tx_cycle = {W{1'b0}};  // Cycles into the bit being sent
  assign tx_ready = !tx_busy;
  assign tx = tx_ready ? 1'b1 : tx_bits[0];
  always @(posedge clk) begin
    if (reset) begin
      tx_bits  <= 10'd0;
      tx_left  <= 4'd0;
      tx_busy  <= 1'b0;
      tx_cycle <= {W{1'b0}};
    end else if (tx_ready) begin
      if (tx_valid) begin
        // {} joins bits: the stop bit, the byte, then the start bit at bit 0.
        tx_bits  <= {1'b1, tx_data, 1'b0};
        tx_left  <= 4'd10;
        tx_busy  <= 1'b1;
        tx_cycle <= {W{1'b0}};
      end
    end else if (tx_cycle == LAST[W-1:0]) begin
      tx_bits  <= tx_bits >> 1;
      tx_left  <= tx_left - 4'd1;
      tx_busy  <= tx_left != 4'd1;
      tx_cycle <= {W{1'b0}};
    end else begin
      tx_cycle <= tx_cycle + 1'b1;
    end
  end
endmodule
// ---- End Open Logix Wizard (#0e83) ----
