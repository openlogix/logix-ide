// Numbers to plot, for the Nexys A7-100T / Nexys 4 DDR (Xilinx, Artix7).
//
// What it does: 50 times a second, the board sends a line with two numbers.
// Before every 10th of them, it sends a line with their names:
//
//   target,value
//   200,143
//   200,146
//
//   - The target jumps between 50 and 200, every 2 seconds.
//   - The value follows it smoothly: at each line it goes 1/16 of the way
//     that's left, fast at first and slower as it gets close.
//
// To try it: upload it, open Tools > Serial Monitor (115200 baud) and click
// Plot. Text shows the lines themselves.
//
// To plot numbers of your own, send lines like these. The names are repeated
// so that Plot gets them soon, whenever you open it. They aren't points.
//
// The serial port is the module uart in wizards.sv, made by the UART Wizard.
//
// Which port: the board's USB chip (an FTDI) has two channels, so computers
// list two serial ports for it. Interface 0 programs the board; use the one
// for interface 1, usually the second of the two (on Linux usually
// /dev/ttyUSB1). If you see no lines, try the other.

module main #(
  parameter BAUD = 115_200,           // Serial speed, in bits per second.
  parameter LINE_CYCLES = 2_000_000,  // Clock cycles per line: 1/50 s.
  parameter LINES_PER_TARGET = 100,   // Lines before the target jumps: 2 s.
  parameter LINES_PER_NAMES = 10      // Lines of numbers for each of names.
) (
  input clk100mhz,    // 100 MHz clock.
  output uart_tx      // Serial line to the computer.
);

  // ---------------------------------------------------------------------
  // When to send a line: 50 times a second
  // ---------------------------------------------------------------------

  reg [20:0] cycles = 21'd0;   // Up to 2097151, enough for LINE_CYCLES.
  wire next_line = cycles == LINE_CYCLES - 1;

  always @(posedge clk100mhz) begin
    if (next_line) cycles <= 21'd0;
    else cycles <= cycles + 21'd1;
  end

  // ---------------------------------------------------------------------
  // The two numbers, 0 to 255 each
  // ---------------------------------------------------------------------

  reg [6:0] lines = 7'd0;      // Lines since the target's last jump.
  reg high = 1'b0;             // 1 while the target is the high one.
  wire [7:0] target = high ? 8'd200 : 8'd50;

  // The value, in 1/256ths, so it can move by less than 1 at a time: the
  // upper 8 bits are the whole number, the lower 8 bits the fraction.
  reg [15:0] value_256 = 16'd0;

  // How far the target is, with a sign, and 1/16 of that. >>> divides by 16
  // here and keeps the sign.
  reg signed [16:0] distance = 17'd0;
  wire signed [16:0] step = distance >>> 4;

  // The value to print: the nearest whole number (adding a half first).
  reg [15:0] value_rounded = 16'd0;
  wire [7:0] value = value_rounded[15:8];

  always @(posedge clk100mhz) begin
    // Both are kept in registers, ready long before the next line. Doing it
    // all in one clock cycle would be too slow for a board with a fast clock.
    distance <= {1'b0, target, 8'd0} - {1'b0, value_256};
    value_rounded <= value_256 + 16'd128;

    if (next_line) begin
      value_256 <= value_256 + step[15:0];
      if (lines == LINES_PER_TARGET - 1) begin
        lines <= 7'd0;
        high <= !high;
      end else begin
        lines <= lines + 7'd1;
      end
    end
  end

  // ---------------------------------------------------------------------
  // The text to send, one character at a time
  // ---------------------------------------------------------------------

  // The names, then the numbers, with 000 where the digits go. A carriage
  // return and a line feed (\015 and \012, in octal) end each line. The first
  // character is in the highest 8 bits.
  localparam LENGTH = 23;
  localparam [8*LENGTH-1:0] TEXT = "target,value\015\012000,000\015\012";
  localparam [4:0] NAMES = 5'd0;      // Where the line of names starts.
  localparam [4:0] NUMBERS = 5'd14;   // Where the line of numbers starts.
  localparam [4:0] LAST = LENGTH - 1;

  reg sending = 1'b0;            // 1 while the text is being sent.
  reg [4:0] char_number = 5'd0;  // The next character to send (0 first).

  // The digits of the line's two numbers. They're worked out when the line
  // starts, which takes a few clock cycles, and stay the same until the next
  // one.
  wire target_ready;
  wire [3:0] target_hundreds, target_tens, target_ones;
  digits target_digits (
      .clk     (clk100mhz),
      .start   (next_line),
      .number  (target),
      .ready   (target_ready),
      .hundreds(target_hundreds),
      .tens    (target_tens),
      .ones    (target_ones)
  );

  wire value_ready;
  wire [3:0] value_hundreds, value_tens, value_ones;
  digits value_digits (
      .clk     (clk100mhz),
      .start   (next_line),
      .number  (value),
      .ready   (value_ready),
      .hundreds(value_hundreds),
      .tens    (value_tens),
      .ones    (value_ones)
  );

  // The next character. The codes of "0" to "9" are 30 to 39 in hex: a 3, then
  // the digit.
  reg [7:0] character;
  always @(*) begin
    case (char_number)
      5'd14: character = {4'h3, target_hundreds};
      5'd15: character = {4'h3, target_tens};
      5'd16: character = {4'h3, target_ones};
      5'd18: character = {4'h3, value_hundreds};
      5'd19: character = {4'h3, value_tens};
      5'd20: character = {4'h3, value_ones};
      default: character = TEXT[8*(LENGTH-1-char_number) +: 8];
    endcase
  end

  // ---------------------------------------------------------------------
  // Sending it
  // ---------------------------------------------------------------------

  wire tx_ready;   // 1: the transmitter can take a character.
  // 1: there's a character to send. It waits for the digits.
  wire tx_valid = sending && target_ready && value_ready;

  // A Wizard module, defined in wizards.sv by the UART Wizard.
  uart #(
      .BAUD(BAUD)
  ) serial_port (
      .clk     (clk100mhz),
      .reset   (1'b0),      // Not needed: every register starts at 0.
      .tx_data (character),
      .tx_valid(tx_valid),
      .tx_ready(tx_ready),
      .tx      (uart_tx)
  );

  // Lines of numbers since the names were sent. 0: send the names first.
  reg [3:0] lines_since_names = 4'd0;

  always @(posedge clk100mhz) begin
    if (next_line) begin
      // Start a line, from the names when it's their turn. The one before was
      // sent long ago: even with the names, it takes 2 ms.
      sending <= 1'b1;
      char_number <= lines_since_names == 4'd0 ? NAMES : NUMBERS;
      if (lines_since_names == LINES_PER_NAMES - 1) begin
        lines_since_names <= 4'd0;
      end else begin
        lines_since_names <= lines_since_names + 4'd1;
      end
    end else if (tx_valid && tx_ready) begin
      // This character is taken: go to the next. After the last, stop, and
      // go back to the first.
      if (char_number == LAST) begin
        sending <= 1'b0;
        char_number <= NAMES;
      end else begin
        char_number <= char_number + 5'd1;
      end
    end
  end

endmodule

// Splits a number from 0 to 255 into its decimal digits, such as 143 into 1,
// 4 and 3. It counts how many times 100 can be taken away, then how many
// times 10 can. What is left is the ones. This takes a few clock cycles, one
// for each time.
module digits (
  input clk,
  input start,                // 1 for a cycle: take the number and start.
  input [7:0] number,
  output ready,               // 1: the digits are ready.
  output reg [3:0] hundreds,
  output reg [3:0] tens,
  output [3:0] ones
);

  reg [7:0] left = 8'd0;      // What is left of the number.
  assign ones = left[3:0];
  assign ready = left < 8'd10;

  initial begin
    hundreds = 4'd0;
    tens = 4'd0;
  end

  always @(posedge clk) begin
    if (start) begin
      left <= number;
      hundreds <= 4'd0;
      tens <= 4'd0;
    end else if (left >= 8'd100) begin
      left <= left - 8'd100;
      hundreds <= hundreds + 4'd1;
    end else if (left >= 8'd10) begin
      left <= left - 8'd10;
      tens <= tens + 4'd1;
    end
  end

endmodule
