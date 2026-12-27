// Serial port demo for the OK-iCE40Pro.
//
// What it does:
//   - Every character you type is sent back to you (an "echo").
//   - The LED shows the lowest bit of the code of the last character you
//     typed: lit for an odd code, such as "A" (65), off for an even one, such
//     as "B" (66).
//   - When you haven't typed anything for 5 seconds, the board sends
//     "Hello from your FPGA board", then again every 5 seconds. Each
//     character you type starts the 5 seconds over, so the greeting waits
//     while you type. After you've typed, the greeting starts on a new line.
//
// The serial port is the module uart in wizards.sv, made by the UART Wizard.
// To see or change its values, open wizards.sv and click Edit on it. To add a
// serial port to a design of your own, use Project > Add Wizard Module.
//
// To try it: upload it, then open Tools > Serial Monitor (115200 baud).
//
// Which port: the board's USB chip (an FTDI) has two channels, so computers
// list two serial ports for it. Interface 0 programs the board; use the one
// for interface 1, usually the second of the two (on Linux usually
// /dev/ttyUSB1). If you see no greeting or echo, try the other.

module main #(
  parameter BAUD = 115_200,         // Serial speed, in bits per second.
  // Clock cycles of quiet before a greeting: 5 s at 12 MHz.
  parameter QUIET_CYCLES = 60_000_000
) (
  input clk,          // 12 MHz clock.
  output uart_tx,     // Serial line to the computer.
  input uart_rx,      // Serial line from the computer.
  output led_usr_r    // LED, lit when 0.
);

  // ---------------------------------------------------------------------
  // The serial port: a transmitter and a receiver
  // ---------------------------------------------------------------------

  wire [7:0] tx_data;     // The character to send.
  wire tx_valid;          // 1: there's a character to send.
  wire tx_ready;          // 1: the transmitter can take a character.
  wire [7:0] rx_data;     // The last character received.
  wire rx_valid;          // 1 for one cycle when a character arrives.

  // A Wizard module, defined in wizards.sv by the UART Wizard. The module is
  // made for this board's 12 MHz clock; the baud rate is set here.
  uart #(
      .BAUD(BAUD)
  ) serial_port (
      .clk     (clk),
      .reset   (1'b0),      // Not needed: every register starts at 0.
      .tx_data (tx_data),
      .tx_valid(tx_valid),
      .tx_ready(tx_ready),
      .tx      (uart_tx),
      .rx      (uart_rx),
      .rx_data (rx_data),
      .rx_valid(rx_valid),
      .rx_error()           // Not used: a bad character is dropped.
  );

  // A character is handed to the transmitter in a cycle where we have one
  // (tx_valid) and it can take it (tx_ready).
  wire char_sent = tx_valid && tx_ready;

  // ---------------------------------------------------------------------
  // The LED: the last character received
  // ---------------------------------------------------------------------

  reg [7:0] last_char = 8'd0;
  always @(posedge clk) begin
    if (rx_valid) last_char <= rx_data;
  end
  // The LED is lit while the lowest bit is 1. It's on the FPGA's RGB LED
  // driver pad, so it's driven through the driver (SB_RGBA_DRV).
  wire led_on = last_char[0];

  // The RGB LED driver. The board wires the LED to its RGB2 pad.
  // A PWM input of 1 lights the LED.
`ifdef SYNTHESIZE
  SB_RGBA_DRV #(
    .CURRENT_MODE("0b1"),       // Half current mode.
    .RGB0_CURRENT("0b000001"),  // The lowest current, which is bright enough.
    .RGB1_CURRENT("0b000001"),
    .RGB2_CURRENT("0b000001")
  ) driver (
    .CURREN(1'b1),    // Current reference on.
    .RGBLEDEN(1'b1),  // Driver on.
    .RGB0PWM(1'b0),
    .RGB1PWM(1'b0),
    .RGB2PWM(led_on),
    .RGB2(led_usr_r),
    .RGB0(),  // The pads the board doesn't use.
    .RGB1()
  );
`else
  // Simulation only: the driver pulls the pad low to light the LED.
  assign led_usr_r = ~led_on;
`endif

  // ---------------------------------------------------------------------
  // The echo
  // ---------------------------------------------------------------------

  // A received character waits here until the transmitter can send it back.
  // If you type faster than it's sent, the newer character replaces the
  // waiting one.
  reg echo_waiting = 1'b0;
  reg [7:0] echo_char = 8'd0;

  // ---------------------------------------------------------------------
  // The greeting
  // ---------------------------------------------------------------------

  // The text, with a carriage return and a line feed (written in octal as
  // \015 and \012) before and after it. The ones before are sent only after
  // you've typed, to end the line of echoed characters first; the ones after
  // end the greeting's own line. The first character is in the highest 8
  // bits.
  localparam LENGTH = 30;
  localparam [8*LENGTH-1:0] GREETING =
      "\015\012Hello from your FPGA board\015\012";
  // Where the greeting starts after typing: the new line.
  localparam [4:0] FIRST = 5'd0;
  localparam [4:0] HELLO = 5'd2;   // Where it starts otherwise: "Hello".
  localparam [4:0] LAST = LENGTH - 1;

  // Counts the quiet time. Every character received starts it over.
  // 26 bits count up to 67 million, enough for 5 seconds at 12 MHz.
  reg [25:0] quiet_cycles = 26'd0;

  reg sending_greeting = 1'b0;   // 1 while the greeting is being sent.
  reg [4:0] char_number = 5'd0;  // The greeting's next character (0 first).
  reg typed = 1'b0;              // 1 if you typed since the last greeting.

  // The greeting's next character: 8 bits, counted from the top.
  wire [7:0] greeting_char = GREETING[8*(LENGTH-1-char_number) +: 8];

  // ---------------------------------------------------------------------
  // What to send next: an echo first, else the greeting's next character
  // ---------------------------------------------------------------------

  assign tx_valid = echo_waiting || sending_greeting;
  assign tx_data = echo_waiting ? echo_char : greeting_char;

  always @(posedge clk) begin
    // The echo: keep each received character until it's sent.
    if (rx_valid) begin
      echo_waiting <= 1'b1;
      echo_char <= rx_data;
    end else if (char_sent && echo_waiting) begin
      echo_waiting <= 1'b0;
    end

    // The quiet time: start over on each character received; when it
    // reaches QUIET_CYCLES, start a greeting (unless one is being sent).
    if (rx_valid) begin
      quiet_cycles <= 26'd0;
      typed <= 1'b1;
    end else if (quiet_cycles == QUIET_CYCLES - 1) begin
      quiet_cycles <= 26'd0;
      if (!sending_greeting) begin
        // Start a greeting: on a new line if something was typed since the
        // last one.
        sending_greeting <= 1'b1;
        char_number <= typed ? FIRST : HELLO;
        typed <= 1'b0;
      end
    end else begin
      quiet_cycles <= quiet_cycles + 26'd1;
    end

    // The greeting: move to the next character each time one is sent. After
    // the last, stop, and go back to the start, so char_number never points
    // past the end of the text (greeting_char would read nothing there).
    if (char_sent && !echo_waiting) begin
      if (char_number == LAST) begin
        sending_greeting <= 1'b0;
        char_number <= FIRST;
      end else begin
        char_number <= char_number + 5'd1;
      end
    end
  end

endmodule
