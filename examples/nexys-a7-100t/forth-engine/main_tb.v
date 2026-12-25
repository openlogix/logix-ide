// Testbench for Forth on the Nexys A7-100T. It plays the computer's part over
// the serial port: it types lines and checks what Forth answers. It checks
// that:
//   - the greeting comes on the first Enter;
//   - numbers and words work, and new words can be made;
//   - LED! lights the LEDs;
//   - an unknown word gets "?", and HELP explains a word;
//   - Ctrl-C stops a word that runs forever;
//   - SAVE says this board can't, and EMPTY forgets your words.
//
// To keep the run short, it uses a fast baud rate (5 Mbit/s), so a bit is 20
// cycles of the board's 100 MHz clock (16 of the CPU's 80 MHz), and a short
// millisecond. Run Tests checks it; Simulate shows the signals.

`timescale 1ns / 1ps

// Reports an error, with both values, when actual_val isn't expected_val.
`define EXPECT_EQ(value, wanted) if ((value) !== (wanted)) $error( \
  "expected %h, got %h", (wanted), (value));

module main_tb;

  localparam CYCLES_PER_BIT = 20;   // 100 MHz / 5 Mbit/s.
  localparam MAX_TEXT = 80;         // The longest text a check compares.

  reg clk100mhz = 1'b0;
  reg uart_rx = 1'b1;   // The computer's TX line, idle high.

  wire uart_tx;
  wire [15:0] ld;

  main #(.BAUD(5_000_000), .CYCLES_PER_MS(12)) board (
    .clk100mhz(clk100mhz), .uart_tx(uart_tx), .uart_rx(uart_rx), .ld(ld)
  );

  // The board's 100 MHz clock, and a count of its cycles.
  always #5 clk100mhz = ~clk100mhz;
  integer cycle = 0;
  always @(posedge clk100mhz) cycle = cycle + 1;

  // A run that takes too long has hung: stop it.
  initial begin
    #500_000_000;
    $error("timed out");
    $finish;
  end

  // ---------------------------------------------------------------------
  // What the board sends: every character, in order, in received[]
  // ---------------------------------------------------------------------

  reg [7:0] received [0:16383];
  integer received_count = 0;
  integer checked = 0;      // How many of them the checks have looked at.

  // Reads each character as the computer would: waits for the start bit,
  // then reads each bit in its middle.
  reg [7:0] c = 8'd0;
  integer bit_i = 0;
  always begin
    @(negedge uart_tx);
    repeat (CYCLES_PER_BIT / 2) @(posedge clk100mhz);
    `EXPECT_EQ(uart_tx, 1'b0)  // Start bit.
    for (bit_i = 0; bit_i < 8; bit_i = bit_i + 1) begin
      repeat (CYCLES_PER_BIT) @(posedge clk100mhz);
      c[bit_i] = uart_tx;        // Data bits, least significant first.
    end
    repeat (CYCLES_PER_BIT) @(posedge clk100mhz);
    `EXPECT_EQ(uart_tx, 1'b1)  // Stop bit.
    received[received_count] = c;
    received_count = received_count + 1;
  end

  // The length of a text in a reg: its characters are at the right, with
  // zeros at the left.
  function integer text_length(input [8*MAX_TEXT-1:0] text);
    integer i;
    begin
      text_length = 0;
      for (i = 0; i < MAX_TEXT; i = i + 1)
        if (text[8*i +: 8] != 8'd0) text_length = i + 1;
    end
  endfunction

  // Waits for the board's next characters and checks they're text.
  task expect_text(input [8*MAX_TEXT-1:0] text);
    integer length;
    integer i;
    reg [8*MAX_TEXT-1:0] got;
    begin
      length = text_length(text);
      wait (received_count >= checked + length);
      got = 0;
      for (i = 0; i < length; i = i + 1)
        got = {got[8*MAX_TEXT-9:0], received[checked + i]};
      if (got !== text) $error("expected \"%0s\", got \"%0s\"", text, got);
      checked = checked + length;
    end
  endtask

  // ---------------------------------------------------------------------
  // What the computer types
  // ---------------------------------------------------------------------

  // Types one character: start bit, 8 data bits (least significant first),
  // stop bit.
  task type_char(input [7:0] ch);
    integer i;
    begin
      uart_rx = 1'b0;
      repeat (CYCLES_PER_BIT) @(posedge clk100mhz);
      for (i = 0; i < 8; i = i + 1) begin
        uart_rx = ch[i];
        repeat (CYCLES_PER_BIT) @(posedge clk100mhz);
      end
      uart_rx = 1'b1;
      repeat (CYCLES_PER_BIT) @(posedge clk100mhz);
    end
  endtask

  // Types a line and Enter, then checks that the line is echoed and what
  // comes after it: answer.
  task run_line(input [8*MAX_TEXT-1:0] line, input [8*MAX_TEXT-1:0] answer);
    integer i;
    begin
      for (i = text_length(line) - 1; i >= 0; i = i - 1)
        type_char(line[8*i +: 8]);
      type_char(8'd13);
      expect_text(line);
      expect_text(answer);
    end
  endtask

  // ---------------------------------------------------------------------
  // The checks
  // ---------------------------------------------------------------------

  initial begin
    $dumpvars(0, main_tb);

    repeat (100) @(posedge clk100mhz);
    `EXPECT_EQ(received_count, 0)   // Quiet until the first Enter.
    `EXPECT_EQ(ld, 16'd0)           // The LEDs are off.

    // The greeting comes on the first Enter.
    type_char(8'd13);
    expect_text({"\015\012Forth on the Nexys A7-100T.",
                 " Type HELP for help.\015\012"});
    expect_text("ok\015\012");

    // An empty line: ok at the start of the line.
    type_char(8'd13);
    expect_text("ok\015\012");

    // Numbers and words.
    run_line("2 3 + .", " 5 ok\015\012");
    run_line("7 -3 * .  100 7 / .  100 7 MOD .", " -21 14 2 ok\015\012");
    run_line("255 HEX . DECIMAL", " FF ok\015\012");

    // A new word, with its stack comment as its help.
    run_line(": SQUARE ( n -- n*n )  DUP * ;", " ok\015\012");
    run_line("12 SQUARE .", " 144 ok\015\012");
    run_line("HELP square", " \015\012SQUARE ( n -- n*n )\015\012ok\015\012");
    run_line(": TWICE", " compiled\015\012");
    run_line("  2 * ;  21 TWICE .", " 42 ok\015\012");

    // A system word's help.
    run_line("HELP DUP", {" \015\012DUP ( n -- n n ) copies the top value",
                          "\015\012ok\015\012"});

    // LED!: 5 lights LEDs 0 and 2.
    run_line("5 LED!", " ok\015\012");
    `EXPECT_EQ(ld, 16'd5)

    // A loop.
    run_line(": COUNT-UP  5 0 DO I . LOOP ;  COUNT-UP",
             " 0 1 2 3 4 ok\015\012");

    // An unknown word, as typed, then the stack is cleared.
    run_line("1 2 Oops", " Oops ?\015\012");
    run_line("DEPTH .", " 0 ok\015\012");

    // Ctrl-C stops a word that runs forever.
    run_line(": FOREVER  BEGIN AGAIN ;", " ok\015\012");
    run_line("FOREVER", " ");
    repeat (1000) @(posedge clk100mhz);
    type_char(8'd3);
    expect_text("\015\012stopped\015\012");
    run_line("3 SQUARE .", " 9 ok\015\012");

    // SAVE can't, on this board; EMPTY forgets your words.
    run_line("SAVE", " no flash on this board ok\015\012");
    run_line("EMPTY", " no flash on this board ok\015\012");
    run_line("5 SQUARE", " SQUARE ?\015\012");

    // Add your own checks here.

    $display("End of simulation");
    $finish;
  end

endmodule
