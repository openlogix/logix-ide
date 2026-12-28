// A dice for the iCESugar v1.5.
//
// What it does: each time you type a character, the board rolls a dice and
// sends the result, such as "You rolled 4".
//
// To try it: upload it, open Tools > Serial Monitor (115200 baud) and type any
// character, again and again.
//
// The random numbers come from the module random_16bit in wizards.sv, made by
// the Random Number Wizard, and the serial port is the module uart there, made
// by the UART Wizard. To add random numbers to a design of your own, use
// Project > Add Wizard Module.

module main #(
    parameter BAUD = 115_200  // Serial speed, in bits per second.
) (
    input  clk,      // 12 MHz clock.
    output uart_tx,  // Serial line to the computer.
    input  uart_rx   // Serial line from the computer.
);

  // ---------------------------------------------------------------------
  // The random numbers
  // ---------------------------------------------------------------------

  // The generator makes a new number in every clock cycle, 12 million a
  // second. They always come in the same order, the one the seed chooses. But
  // nobody can type at an exact clock cycle, so nobody knows which number a
  // roll will get.
  wire [15:0] number;  // 0 to 65535, each equally likely.

  random_16bit random_numbers (
      .clk   (clk),
      .reset (1'b0),   // Not needed: it starts by itself.
      .seed  (16'd1),  // Any number: each gives another order.
      .next  (1'b1),   // A new number in every cycle.
      .number(number)
  );

  // From 0 to 65535, to 1 to 6. The number is a fraction of 65536: number
  // 32768 is half of it. The same fraction of 6 is number * 6 / 65536, which
  // is 0 to 5 when rounded down. Dividing by 65536 needs no logic: it leaves
  // out the lower 16 bits.
  wire [18:0] number_times_6 = number * 19'd6;
  wire [ 2:0] roll = number_times_6[18:16] + 3'd1;

  // ---------------------------------------------------------------------
  // The text to send, one character at a time
  // ---------------------------------------------------------------------

  // The text, with a 0 where the roll goes. A carriage return and a line feed
  // (\015 and \012, in octal) end the line. The first character is in the
  // highest 8 bits.
  localparam LENGTH = 14;
  localparam [8*LENGTH-1:0] TEXT = "You rolled 0\015\012";
  localparam [3:0] DIGIT = 4'd11;     // Where the roll goes (0 is the "Y").
  localparam [3:0] LAST = LENGTH - 1;

  reg [2:0] rolled = 3'd0;  // The last roll, 1 to 6 (0 before the first).
  reg sending = 1'b0;  // 1 while the text is being sent.
  reg [3:0] char_number = 4'd0;  // The next character to send (0 first).

  // The next character. The codes of "0" to "9" are 30 to 39 in hex: a 3, then
  // the digit.
  wire [7:0] character = char_number == DIGIT ?
      {4'h3, 1'b0, rolled} : TEXT[8*(LENGTH-1-char_number) +: 8];

  // ---------------------------------------------------------------------
  // The serial port
  // ---------------------------------------------------------------------

  wire tx_ready;  // 1: the transmitter can take a character.
  wire rx_valid;  // 1 for one cycle when a character arrives.

  uart #(
      .BAUD(BAUD)
  ) serial_port (
      .clk     (clk),
      .reset   (1'b0),       // Not needed: every register starts at 0.
      .tx_data (character),
      .tx_valid(sending),
      .tx_ready(tx_ready),
      .tx      (uart_tx),
      .rx      (uart_rx),
      .rx_data (),           // Not used: any character rolls the dice.
      .rx_valid(rx_valid),
      .rx_error()            // Not used: a bad character is dropped.
  );

  // ---------------------------------------------------------------------
  // Rolling and sending
  // ---------------------------------------------------------------------

  always @(posedge clk) begin
    if (sending) begin
      // Characters that arrive while the text is sent are ignored.
      if (tx_ready) begin
        // This character is taken: go to the next. After the last, stop, and
        // go back to the first.
        if (char_number == LAST) begin
          sending <= 1'b0;
          char_number <= 4'd0;
        end else begin
          char_number <= char_number + 4'd1;
        end
      end
    end else if (rx_valid) begin
      // A character arrived: keep this cycle's roll, and send it.
      rolled  <= roll;
      sending <= 1'b1;
    end
  end

endmodule
