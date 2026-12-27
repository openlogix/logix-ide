// Numbers to plot, for the iCESugar v1.5.
//
// What it does: 50 times a second, the board sends a line with two numbers,
// such as
//
//   target:200 value:143
//
//   - The target jumps between 50 and 200, every 2 seconds.
//   - The value follows it smoothly: at each line it goes 1/16 of the way
//     that's left, fast at first and slower as it gets close.
//
// To try it: upload it, open Tools > Serial Monitor (115200 baud) and click
// Plot. Text shows the lines themselves.
//
// To plot numbers of your own, send lines like these: a name, a colon and a
// number, with a space before the next name.
//
// The serial port is the module uart in wizards.sv, made by the UART Wizard.

module main #(
  parameter BAUD = 115_200,           // Serial speed, in bits per second.
  parameter LINE_CYCLES = 240_000,    // Clock cycles per line: 1/50 s.
  parameter LINES_PER_TARGET = 100    // Lines before the target jumps: 2 s.
) (
  input clk,        // 12 MHz clock.
  output uart_tx    // Serial line to the computer.
);

  // ---------------------------------------------------------------------
  // When to send a line: 50 times a second
  // ---------------------------------------------------------------------

  reg [17:0] cycles = 18'd0;   // Up to 262143, enough for LINE_CYCLES.
  wire next_line = cycles == LINE_CYCLES - 1;

  always @(posedge clk) begin
    if (next_line) cycles <= 18'd0;
    else cycles <= cycles + 18'd1;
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
  wire signed [16:0] distance = {1'b0, target, 8'd0} - {1'b0, value_256};
  wire signed [16:0] step = distance >>> 4;

  // The value to print: the nearest whole number (adding a half first).
  wire [15:0] value_rounded = value_256 + 16'd128;
  wire [7:0] value = value_rounded[15:8];

  always @(posedge clk) begin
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
  // The line's text, one character at a time
  // ---------------------------------------------------------------------

  // The text, with 000 where the digits go. A carriage return and a line
  // feed (\015 and \012, in octal) end the line. The first character is in
  // the highest 8 bits.
  localparam LENGTH = 22;
  localparam [8*LENGTH-1:0] TEXT = "target:000 value:000\015\012";
  localparam [4:0] LAST = LENGTH - 1;

  reg sending = 1'b0;            // 1 while a line is being sent.
  reg [4:0] char_number = 5'd0;  // The next character to send (0 first).

  // The numbers of the line being sent, kept so they don't change halfway.
  reg [7:0] sent_target = 8'd0;
  reg [7:0] sent_value = 8'd0;

  // A digit's character: "0" is 48, "1" is 49, and so on. % is what is left
  // after dividing. With small numbers, the FPGA divides in one clock cycle.
  reg [7:0] character;
  always @(*) begin
    case (char_number)
      5'd7: character = "0" + sent_target / 8'd100;            // Hundreds.
      5'd8: character = "0" + (sent_target / 8'd10) % 8'd10;   // Tens.
      5'd9: character = "0" + sent_target % 8'd10;             // Ones.
      5'd17: character = "0" + sent_value / 8'd100;
      5'd18: character = "0" + (sent_value / 8'd10) % 8'd10;
      5'd19: character = "0" + sent_value % 8'd10;
      default: character = TEXT[8*(LENGTH-1-char_number) +: 8];
    endcase
  end

  // ---------------------------------------------------------------------
  // Sending it
  // ---------------------------------------------------------------------

  wire tx_ready;   // 1: the transmitter can take a character.

  // A Wizard module, defined in wizards.sv by the UART Wizard.
  uart #(
      .BAUD(BAUD)
  ) serial_port (
      .clk     (clk),
      .reset   (1'b0),      // Not needed: every register starts at 0.
      .tx_data (character),
      .tx_valid(sending),
      .tx_ready(tx_ready),
      .tx      (uart_tx)
  );

  always @(posedge clk) begin
    if (next_line) begin
      // Start a line. The one before was sent long ago: it takes 2 ms.
      sending <= 1'b1;
      sent_target <= target;
      sent_value <= value;
    end else if (sending && tx_ready) begin
      // This character is taken: go to the next. After the last, stop, and
      // go back to the first.
      if (char_number == LAST) begin
        sending <= 1'b0;
        char_number <= 5'd0;
      end else begin
        char_number <= char_number + 5'd1;
      end
    end
  end

endmodule
