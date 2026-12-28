// A dice for the Nexys A7-100T / Nexys 4 DDR (Xilinx, Artix7).
//
// What it does: once a second, the board rolls a dice and sends the result,
// such as "dice:4".
//
// To try it: upload it and open Tools > Serial Monitor (115200 baud). Click
// Plot to see the rolls as a graph.
//
// Which port: the board's USB chip (an FTDI) has two channels, so computers
// list two serial ports for it. Interface 0 programs the board; use the one
// for interface 1, usually the second of the two (on Linux usually
// /dev/ttyUSB1). If you see no rolls, try the other.
//
// The rolls are different each time the board starts: the random numbers start
// from a random seed, made from electrical noise in the FPGA. In a simulation
// they're the same each time. For the same rolls on the board too, open
// wizards.sv, click Edit on random_16bit and change Seed as.
//
// The random numbers come from the module random_16bit in wizards.sv, made by
// the Random Number Wizard, and the serial port is the module uart there, made
// by the UART Wizard. To add random numbers to a design of your own, use
// Project > Add Wizard Module.

module main #(
    parameter BAUD        = 115_200,     // Serial speed, in bits per second.
    parameter ROLL_CYCLES = 100_000_000  // Clock cycles per roll: 1 second.
) (
    input  clk100mhz,  // 100 MHz clock.
    output uart_tx     // Serial line to the computer.
);

  // ---------------------------------------------------------------------
  // When to roll: once a second
  // ---------------------------------------------------------------------

  // 1 once the random numbers have their seed, a moment after the board starts.
  // The first second starts then.
  wire seeded;

  reg [26:0] cycles = 27'd0;  // Up to 134217727, enough for ROLL_CYCLES.
  wire next_roll = cycles == ROLL_CYCLES - 1;

  always @(posedge clk100mhz) begin
    if (!seeded || next_roll) cycles <= 27'd0;
    else cycles <= cycles + 27'd1;
  end

  // ---------------------------------------------------------------------
  // The dice
  // ---------------------------------------------------------------------

  // The number changes once a second, and stays the same until the next roll.
  wire [15:0] number;  // 0 to 65535, each equally likely.

  random_16bit random_numbers (
      .clk   (clk100mhz),
      .reset (1'b0),       // Not needed: it starts by itself.
      .next  (next_roll),
      .number(number),
      .seeded(seeded)
  );

  // From 0 to 65535, to 1 to 6. The number is a fraction of 65536: number
  // 32768 is half of it. The same fraction of 6 is number * 6 / 65536, which
  // is 0 to 5 when rounded down. Dividing by 65536 needs no logic: it leaves
  // out the lower 16 bits.
  wire [18:0] number_times_6 = number * 19'd6;

  // The roll is kept in a register, ready long before the text gets to it.
  // Doing it all in one clock cycle would be too slow for a board with a fast
  // clock.
  reg  [ 2:0] roll = 3'd0;
  always @(posedge clk100mhz) roll <= number_times_6[18:16] + 3'd1;

  // ---------------------------------------------------------------------
  // The text to send, one character at a time
  // ---------------------------------------------------------------------

  // The text, with a 0 where the roll goes. Plot takes "dice" as the name of
  // the line it draws. A carriage return and a line feed (\015 and \012, in
  // octal) end the text. The first character is in the highest 8 bits.
  localparam LENGTH = 8;
  localparam [8*LENGTH-1:0] TEXT = "dice:0\015\012";
  localparam [2:0] DIGIT = 3'd5;     // Where the roll goes (0 is the "d").
  localparam [2:0] LAST = 3'd7;  // LENGTH - 1.

  reg sending = 1'b0;  // 1 while the text is being sent.
  reg [2:0] char_number = 3'd0;  // The next character to send (0 first).

  // The next character. The codes of "0" to "9" are 30 to 39 in hex: a 3, then
  // the digit.
  wire [7:0] character = char_number == DIGIT ?
      {4'h3, 1'b0, roll} : TEXT[8*(LENGTH-1-char_number) +: 8];

  // ---------------------------------------------------------------------
  // Sending it
  // ---------------------------------------------------------------------

  wire tx_ready;  // 1: the transmitter can take a character.

  uart #(
      .BAUD(BAUD)
  ) serial_port (
      .clk     (clk100mhz),
      .reset   (1'b0),       // Not needed: every register starts at 0.
      .tx_data (character),
      .tx_valid(sending),
      .tx_ready(tx_ready),
      .tx      (uart_tx)
  );

  always @(posedge clk100mhz) begin
    if (next_roll) begin
      // The new number is there in the next cycle, when the text starts. The
      // text before was sent long ago: it takes less than 1 ms.
      sending <= 1'b1;
      char_number <= 3'd0;
    end else if (sending && tx_ready) begin
      // This character is taken: go to the next. After the last, stop, and
      // go back to the first.
      if (char_number == LAST) begin
        sending <= 1'b0;
        char_number <= 3'd0;
      end else begin
        char_number <= char_number + 3'd1;
      end
    end
  end

endmodule
