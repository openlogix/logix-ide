// Forth for the ECP5 Versa: a small computer, made in the FPGA, that runs a
// Forth system you talk to over the USB serial port.
//
// Forth is a programming language you type at, one line at a time: each word
// runs as soon as you press Enter, and you make new words out of old ones.
// To try it: upload it, open Tools > Serial Monitor (115200 baud), press
// Enter, and type, for example:
//
//   2 3 + .          prints 5
//   5 LED!           lights LEDs 0 and 2 (a bit per LED, 0 off)
//   : BLINK  10 0 DO  1 LED! 200 MS  0 LED! 200 MS  LOOP ;
//   BLINK            blinks LED 0 10 times
//   HELP             lists what you can type, and HELP <word> explains one
//   SAVE             keeps your words in the board's flash memory
//
// README.md, in the project's folder (Project > Show Project Folder), has a
// benchmark that times the CPU.
//
// Ctrl-C stops a word that runs forever (the CPU starts over, keeping your
// words).
//
// Which port: the board's USB chip (an FTDI) has two channels, so computers
// list two serial ports for it. Interface 0 programs the board; use the one
// for interface 1, usually the second of the two (on Linux usually
// /dev/ttyUSB1). If Enter brings no greeting, try the other.
//
// What's inside:
//   - cpu.v: a 16-bit stack CPU, made to run Forth.
//   - Memory: 8 KB of RAM, which starts with the Forth system (forth.hex),
//     and a 4 KB help text (help.hex). Both are made from forth.fs by
//     make-image.py.
//   - uart.v: the serial port, with a 256-byte queue for what you type.
//   - spi.v: the port to the board's flash memory, where SAVE keeps your
//     words.
//   - The LEDs and a millisecond counter.
//
// The CPU sees everything at byte addresses (hex):
//
//   0000-1FFF  RAM: the Forth system, your words, the line you type.
//   8000-8FFF  The help text (read only).
//   F000       Serial data: a read takes the next byte you typed; a write
//              sends a byte.
//   F002       Serial status: bit 0, a byte has arrived; bit 1, sending.
//   F010       LEDs: bit 0 is LED 0, up to bit 7 (1 lights it).
//   F020       Flash data: a write sends a byte; a read gives the byte that
//              came back.
//   F022       Flash control: bit 0 selects the flash, bit 1 is 1 while a
//              byte is being sent, bit 15 is 1 since this board has flash
//              the program can reach.
//   F030       Milliseconds since the start (counts up, wraps around).

module main #(
  parameter CLK_HZ = 50_000_000,      // The CPU's clock frequency.
  parameter BAUD = 115_200,           // Serial speed, in bits per second.
  parameter CYCLES_PER_MS = CLK_HZ / 1000  // Clock cycles in a millisecond.
) (
  input clk,              // 100 MHz clock.
  output uart_tx,         // Serial line to the computer.
  input uart_rx,          // Serial line from the computer.
  output [7:0] led,       // 8 LEDs, lit when 0.
  // The board's SPI flash memory, which also holds the FPGA's design.
  output flash_cs_n,      // Chip select, low while selected.
  output flash_mosi,      // Data to the flash.
  input flash_miso        // Data from the flash.
);

  // The board's 100 MHz is faster than the CPU can run, so the FPGA's PLL
  // makes a 50 MHz clock from it (settings from ecppll -i 100 -o 50).
  wire cpu_clk;           // The 50 MHz clock everything below runs on.
  wire pll_locked;        // 1 once the PLL's clock is steady.

`ifdef SYNTHESIZE
  EHXPLLL #(
    .CLKI_DIV(2),                  // 100 MHz / 2: 50 MHz into the phase detector
    .CLKFB_DIV(1),
    .CLKOP_DIV(12),                // A 600 MHz oscillator / 12: 50 MHz
    .CLKOP_CPHASE(5),
    .CLKOP_FPHASE(0),
    .CLKOP_ENABLE("ENABLED"),
    .FEEDBK_PATH("CLKOP")
  ) pll (
    .CLKI(clk), .CLKFB(cpu_clk), .CLKOP(cpu_clk), .LOCK(pll_locked),
    .RST(1'b0), .STDBY(1'b0), .PHASESEL0(1'b0), .PHASESEL1(1'b0),
    .PHASEDIR(1'b0), .PHASESTEP(1'b0), .PHASELOADREG(1'b0),
    .PLLWAKESYNC(1'b0), .ENCLKOP(1'b0),
    // Unused.
    .CLKOS(), .CLKOS2(), .CLKOS3(), .ENCLKOS(1'b0), .ENCLKOS2(1'b0),
    .ENCLKOS3(1'b0), .INTLOCK(), .REFCLK(), .CLKINTFB()
  );
`else
  // Simulation only: the simulator has no model of the PLL, so the design
  // runs on the board's clock (the testbench sets CLK_HZ to match).
  assign cpu_clk = clk;
  // It says it's locked after a few cycles, as a real PLL does after a while.
  reg [2:0] lock_wait = 3'd0;
  always @(posedge clk) if (!pll_locked) lock_wait <= lock_wait + 3'd1;
  assign pll_locked = (lock_wait == 3'd7);
`endif

  // ---------------------------------------------------------------------
  // The CPU
  // ---------------------------------------------------------------------

  wire [15:0] addr;       // Byte address.
  wire [15:0] wdata;      // Value to write.
  wire write_cell;        // 1: write wdata to the cell at addr.
  wire write_byte;        // 1: write wdata's low byte to the byte at addr.
  wire read;              // 1: a data read.
  wire [15:0] rdata;      // The value read, one cycle after the address.
  wire ctrl_c;            // 1 for one cycle when Ctrl-C arrives.

  cpu cpu (
    .clk(cpu_clk), .reset(!pll_locked), .restart(ctrl_c),
    .addr(addr), .wdata(wdata), .write_cell(write_cell),
    .write_byte(write_byte), .read(read), .rdata(rdata)
  );

  // Which part of the address space addr is in.
  wire in_ram = (addr[15:13] == 3'b000);    // 0000-1FFF
  wire in_io = (addr[15:12] == 4'hF);       // F000-FFFF
  wire io_write = in_io && (write_cell || write_byte);
  wire io_read = in_io && read;

  // ---------------------------------------------------------------------
  // RAM: 4096 cells of 16 bits, starting with the Forth system
  // ---------------------------------------------------------------------

  reg [15:0] ram [0:4095];
  initial $readmemh("forth.hex", ram);

  reg [15:0] ram_out = 16'd0;
  wire [11:0] ram_cell = addr[12:1];
  // A byte write goes to the cell's low byte at even addresses, its high
  // byte at odd ones.
  wire write_low = in_ram && (write_cell || (write_byte && !addr[0]));
  wire write_high = in_ram && (write_cell || (write_byte && addr[0]));

  always @(posedge cpu_clk) begin
    if (write_low) ram[ram_cell][7:0] <= wdata[7:0];
    if (write_high) ram[ram_cell][15:8] <= wdata[15:8];
    ram_out <= ram[ram_cell];
  end

  // ---------------------------------------------------------------------
  // The help text: 2048 cells, read only
  // ---------------------------------------------------------------------

  reg [15:0] help [0:2047];
  initial $readmemh("help.hex", help);

  reg [15:0] help_out = 16'd0;
  always @(posedge cpu_clk) help_out <= help[addr[11:1]];

  // ---------------------------------------------------------------------
  // The serial port
  // ---------------------------------------------------------------------

  wire tx_ready;          // 1: the transmitter can take a byte.
  wire [7:0] rx_data;     // The last byte received.
  wire rx_valid;          // 1 for one cycle when a byte arrives.

  // A byte the CPU wrote waits here until the transmitter takes it.
  reg tx_waiting = 1'b0;
  reg [7:0] tx_byte = 8'd0;

  uart_tx #(.CLK_HZ(CLK_HZ), .BAUD(BAUD)) sender (
    .clk(cpu_clk),
    .data(tx_byte), .valid(tx_waiting), .ready(tx_ready), .tx(uart_tx)
  );

  uart_rx #(.CLK_HZ(CLK_HZ), .BAUD(BAUD)) receiver (
    .clk(cpu_clk),
    .rx(uart_rx), .data(rx_data), .valid(rx_valid), .error()
  );

  // 1 while a byte is waiting or being sent.
  wire tx_busy = tx_waiting || !tx_ready;

  always @(posedge cpu_clk) begin
    if (io_write && addr[11:0] == 12'h000) begin
      tx_waiting <= 1'b1;
      tx_byte <= wdata[7:0];
    end else if (tx_waiting && tx_ready) begin
      tx_waiting <= 1'b0;
    end
  end

  // The bytes you type wait in a queue of 256 until the CPU reads them, so
  // nothing is lost while it's busy (pasting a page of code, say). rx_in is
  // where the next byte goes, rx_out the next one to read; the queue is
  // empty when they're equal. A byte that arrives when it's full is lost.
  reg [7:0] rx_queue [0:255];
  reg [7:0] rx_in = 8'd0;
  reg [7:0] rx_out = 8'd0;
  reg [7:0] rx_next = 8'd0;     // The byte at rx_out, read from the queue.
  wire rx_any = (rx_in != rx_out);

  // Ctrl-C (byte 3) doesn't go in the queue: it stops the CPU, which starts
  // over at once, whatever it was doing.
  assign ctrl_c = rx_valid && rx_data == 8'd3;

  always @(posedge cpu_clk) begin
    if (rx_valid && !ctrl_c && rx_in + 8'd1 != rx_out) begin
      rx_queue[rx_in] <= rx_data;
      rx_in <= rx_in + 8'd1;
    end
    rx_next <= rx_queue[rx_out];
    if (io_read && addr[11:0] == 12'h000 && rx_any) rx_out <= rx_out + 8'd1;
  end

  // ---------------------------------------------------------------------
  // The LEDs
  // ---------------------------------------------------------------------

  reg [7:0] lit = 8'd0;   // 1 lights an LED: bit 0 is LED 0.

  always @(posedge cpu_clk) begin
    if (io_write && addr[11:0] == 12'h010) lit <= wdata[7:0];
  end

  assign led = ~lit;      // The LEDs are lit when their pins are 0.

  // ---------------------------------------------------------------------
  // The flash memory
  // ---------------------------------------------------------------------

  reg flash_select = 1'b0;      // 1: the flash is selected.
  wire flash_busy;              // 1 while a byte is being sent.
  wire [7:0] flash_byte;        // The last byte that came back.
  wire flash_sck;               // The SPI clock (see USRMCLK below).

  always @(posedge cpu_clk) begin
    if (io_write && addr[11:0] == 12'h022) flash_select <= wdata[0];
  end

  spi flash (
    .clk(cpu_clk),
    .start(io_write && addr[11:0] == 12'h020), .tx_byte(wdata[7:0]),
    .rx_byte(flash_byte), .busy(flash_busy), .select(flash_select),
    .cs_n(flash_cs_n), .sck(flash_sck), .mosi(flash_mosi), .miso(flash_miso)
  );

  // The flash's clock pin is also the pin that clocks the FPGA's design in
  // from the flash when the board starts, so it isn't a pin a design can
  // name: the ECP5's USRMCLK cell drives it.
`ifdef SYNTHESIZE
  USRMCLK flash_clock (.USRMCLKI(flash_sck), .USRMCLKTS(1'b0));
`endif

  // ---------------------------------------------------------------------
  // The millisecond counter
  // ---------------------------------------------------------------------

  localparam [31:0] MS_LAST = CYCLES_PER_MS - 1;  // The millisecond's last cycle.

  reg [15:0] ms_cycles = 16'd0;  // Clock cycles into the current millisecond.
  reg [15:0] ms = 16'd0;         // Milliseconds since the start.

  always @(posedge cpu_clk) begin
    if (ms_cycles == MS_LAST[15:0]) begin
      ms_cycles <= 16'd0;
      ms <= ms + 16'd1;
    end else begin
      ms_cycles <= ms_cycles + 16'd1;
    end
  end

  // ---------------------------------------------------------------------
  // Reads: the value at addr arrives in rdata one cycle later
  // ---------------------------------------------------------------------

  reg [15:0] io_out = 16'd0;
  always @(posedge cpu_clk) begin
    case (addr[11:0])
      12'h000: io_out <= {8'd0, rx_next};
      12'h002: io_out <= {14'd0, tx_busy, rx_any};
      12'h010: io_out <= {8'd0, lit};
      12'h020: io_out <= {8'd0, flash_byte};
      12'h022: io_out <= {1'b1, 13'd0, flash_busy, flash_select};
      12'h030: io_out <= ms;
      default: io_out <= 16'd0;
    endcase
  end

  // Which part the last address was in, to pick its value.
  localparam PART_RAM = 2'd0, PART_HELP = 2'd1, PART_IO = 2'd2;
  reg [1:0] last_part = PART_RAM;
  always @(posedge cpu_clk) begin
    last_part <= in_ram ? PART_RAM : in_io ? PART_IO : PART_HELP;
  end

  assign rdata = (last_part == PART_IO) ? io_out
               : (last_part == PART_HELP) ? help_out
               : ram_out;

endmodule
