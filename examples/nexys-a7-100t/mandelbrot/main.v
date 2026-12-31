// The Mandelbrot set as text, for the
// Nexys A7-100T / Nexys 4 DDR (Xilinx, Artix7).
//
// What it does: every 3 seconds, the board works out a picture of the
// Mandelbrot set and sends it as 24 lines of 64 characters. Its heart is a
// multiplier, made by the Multiplier Wizard.
//
// To try it: upload it and open Tools > Serial Monitor (115200 baud).
//
// How the picture is made: each character is a point (cx, cy) of the plane.
// From x = 0 and y = 0, the board repeats this step:
//
//   new x = x * x - y * y + cx
//   new y = 2 * x * y + cy
//
// For some points, x and y stay small forever: they are the Mandelbrot set,
// drawn as @. For the others, (x, y) sooner or later gets farther than 2 from
// the center, and the number of steps it took picks the character.
//
// Numbers with a fraction: the board counts in 1/4096ths, so 1.5 is 6144.
// The product of two such numbers is in 1/4096ths of 1/4096ths, so its lowest
// 12 bits are dropped to get 1/4096ths again (4096 is 2 to the power of 12).
//
// The modules multiplier and uart are in wizards.sv, made by the Multiplier
// Wizard and the UART Wizard. Open wizards.sv to see them or change them.
//
// Which port: the board's USB chip (an FTDI) has two channels, so computers
// list two serial ports for it. Interface 0 programs the board; use the one
// for interface 1, usually the second of the two (on Linux usually
// /dev/ttyUSB1). If you see no lines, try the other.

module main #(
  parameter BAUD = 115_200,              // Serial speed, in bits per second.
  parameter PAUSE_CYCLES = 300_000_000   // Clock cycles between pictures: 3 s.
) (
  input clk100mhz,    // 100 MHz clock.
  output uart_tx      // Serial line to the computer.
);

  // ---------------------------------------------------------------------
  // The picture's points
  // ---------------------------------------------------------------------

  localparam COLUMNS = 64;
  localparam ROWS = 24;

  // The first point, top left, and the distance between points, all in
  // 1/4096ths. A character is about twice as high as it's wide, so the rows
  // are twice as far apart as the columns.
  localparam signed [15:0] LEFT = -16'sd9000;     // -2.2
  localparam signed [15:0] TOP = 16'sd4715;       // 1.15
  localparam signed [15:0] COLUMN_STEP = 16'sd200;
  localparam signed [15:0] ROW_STEP = 16'sd410;

  reg [6:0] column = 7'd0;       // 0 to 63: a point. 64 and 65: end of line.
  reg [4:0] row = 5'd0;          // 0 to 23. 24: the empty line at the end.
  reg signed [15:0] cx = 16'sd0;
  reg signed [15:0] cy = 16'sd0;

  // Works out one point: how many steps it takes to get far from the center.
  reg start_point = 1'b0;
  wire point_done;
  wire [5:0] steps;
  mandelbrot_point point (
      .clk  (clk100mhz),
      .start(start_point),
      .cx   (cx),
      .cy   (cy),
      .done (point_done),
      .steps(steps)
  );

  // ---------------------------------------------------------------------
  // The character to send
  // ---------------------------------------------------------------------

  reg [7:0] character;
  always @(*) begin
    if (column == COLUMNS) character = 8'h0d;           // Carriage return.
    else if (column == COLUMNS + 1) character = 8'h0a;  // Line feed.
    else if (steps == 6'd63) character = "@";           // In the set.
    else if (steps >= 6'd13) character = "%";
    else if (steps >= 6'd9) character = "#";
    else if (steps >= 6'd7) character = "*";
    else if (steps == 6'd6) character = "+";
    else if (steps == 6'd5) character = "=";
    else if (steps == 6'd4) character = "-";
    else if (steps == 6'd3) character = ":";
    else if (steps == 6'd2) character = ".";
    else character = " ";
  end

  // ---------------------------------------------------------------------
  // Point after point, line after line
  // ---------------------------------------------------------------------

  localparam [1:0] PAUSE = 2'd0;       // Waiting to start a picture.
  localparam [1:0] CALCULATE = 2'd1;   // Working out a point.
  localparam [1:0] SEND = 2'd2;        // Sending a character.

  reg [1:0] state = PAUSE;
  reg [28:0] pause_count = 29'd0;    // Enough bits for PAUSE_CYCLES.

  wire tx_ready;                       // 1: the serial port takes a character.
  wire tx_valid = state == SEND;       // 1: there's a character to send.

  always @(posedge clk100mhz) begin
    start_point <= 1'b0;               // 1 for only one cycle at a time.

    case (state)
      PAUSE: begin
        pause_count <= pause_count + 29'd1;
        if (pause_count == PAUSE_CYCLES - 1) begin
          // Start a picture, at its first point.
          pause_count <= 29'd0;
          row <= 5'd0;
          column <= 7'd0;
          cx <= LEFT;
          cy <= TOP;
          start_point <= 1'b1;
          state <= CALCULATE;
        end
      end

      CALCULATE: if (point_done) state <= SEND;

      SEND:
      if (tx_ready) begin
        // This character is taken: go to the next.
        if (column < COLUMNS - 1) begin
          // The next point of the line.
          column <= column + 7'd1;
          cx <= cx + COLUMN_STEP;
          start_point <= 1'b1;
          state <= CALCULATE;
        end else if (column < COLUMNS + 1) begin
          // The two characters that end a line need no point.
          column <= column + 7'd1;
        end else if (row < ROWS - 1) begin
          // The next line.
          row <= row + 5'd1;
          column <= 7'd0;
          cx <= LEFT;
          cy <= cy - ROW_STEP;
          start_point <= 1'b1;
          state <= CALCULATE;
        end else if (row == ROWS - 1) begin
          // After the last line, an empty one: only the end of a line.
          row <= row + 5'd1;
          column <= COLUMNS;
        end else begin
          state <= PAUSE;
        end
      end

      default: state <= PAUSE;
    endcase
  end

  // A Wizard module, defined in wizards.sv by the UART Wizard.
  uart #(
      .BAUD(BAUD)
  ) serial_port (
      .clk     (clk100mhz),
      .reset   (1'b0),        // Not needed: every register starts at 0.
      .tx_data (character),
      .tx_valid(tx_valid),
      .tx_ready(tx_ready),
      .tx      (uart_tx)
  );

endmodule

// Works out one point (cx, cy) of the Mandelbrot set: the number of steps
// until (x, y) is farther than 2 from the center, or 63 if it's still near
// after 63 steps. All numbers but steps are in 1/4096ths.
//
// Each step needs three products: x * x, y * y and x * y. One multiplier
// makes all three. It takes a new pair of numbers in every clock cycle, so
// they go in one right after the other, and the products come out in the same
// order, two cycles later:
//
//   clock      1      2      3      4      5
//   pair     x * x  y * y  x * y
//   product                x * x  y * y  x * y
module mandelbrot_point (
  input clk,
  input start,                // 1 for a cycle: take cx and cy, and start.
  input signed [15:0] cx,     // The point. It must stay the same until done.
  input signed [15:0] cy,
  output reg done,            // 1 for a cycle: steps is ready.
  output reg [5:0] steps
);

  initial begin
    done = 1'b0;
    steps = 6'd0;
  end

  reg signed [15:0] x = 16'sd0;
  reg signed [15:0] y = 16'sd0;

  // ---------------------------------------------------------------------
  // Three pairs of numbers go into the multiplier
  // ---------------------------------------------------------------------

  reg start_step = 1'b0;      // 1 for a cycle: x and y are ready for a step.

  // The pair going in now: 1 is x * x, 2 is y * y, 3 is x * y. 0 is none.
  reg [1:0] pair = 2'd0;
  wire signed [15:0] a = pair == 2'd2 ? y : x;
  wire signed [15:0] b = pair == 2'd1 ? x : y;

  always @(posedge clk) begin
    if (start_step) pair <= 2'd1;
    else if (pair != 2'd0) pair <= pair + 2'd1;   // After 3 comes 0.
  end

  // A Wizard module, defined in wizards.sv by the Multiplier Wizard. valid
  // says that a and b are a pair to multiply, and p_valid that p is the
  // product of such a pair.
  wire signed [31:0] product;
  wire product_valid;
  multiplier multiplier_1 (
      .clk    (clk),
      .reset  (1'b0),         // Not needed: every register starts at 0.
      .valid  (pair != 2'd0),
      .a      (a),
      .b      (b),
      .p_valid(product_valid),
      .p      (product)
  );

  // ---------------------------------------------------------------------
  // Three products come out, in the same order
  // ---------------------------------------------------------------------

  // The product in 1/4096ths: without its lowest 12 bits. Its top bit is only
  // a copy of the sign, since x and y are never larger than 7.
  wire signed [18:0] scaled = product[30:12];

  reg [1:0] product_number = 2'd0;    // The next product: 0, 1 or 2.
  reg signed [18:0] xx = 19'sd0;      // x * x
  reg signed [18:0] yy = 19'sd0;      // y * y
  reg signed [18:0] xy = 19'sd0;      // x * y
  reg products_ready = 1'b0;          // 1 for a cycle: all three are ready.

  always @(posedge clk) begin
    products_ready <= product_valid && product_number == 2'd2;
    if (product_valid) begin
      case (product_number)
        2'd0: xx <= scaled;
        2'd1: yy <= scaled;
        default: xy <= scaled;
      endcase
      product_number <= product_number == 2'd2 ? 2'd0 : product_number + 2'd1;
    end
  end

  // ---------------------------------------------------------------------
  // The end of a step
  // ---------------------------------------------------------------------

  // The distance from the center is over 2 when its square, x * x + y * y, is
  // over 4.
  localparam signed [18:0] FOUR = 19'sd16384;

  // cx and cy as 19 bits, as wide as the products: 3 copies of the sign bit go
  // in front.
  wire signed [18:0] wide_cx = {{3{cx[15]}}, cx};
  wire signed [18:0] wide_cy = {{3{cy[15]}}, cy};

  // The results of the step. They have a clock cycle of their own, so the
  // design is fast enough for a board with a fast clock.
  reg signed [18:0] distance_squared = 19'sd0;
  reg signed [18:0] new_x = 19'sd0;
  reg signed [18:0] new_y = 19'sd0;
  reg step_ready = 1'b0;

  always @(posedge clk) begin
    step_ready <= products_ready;
    distance_squared <= xx + yy;
    new_x <= xx - yy + wide_cx;
    new_y <= xy + xy + wide_cy;
  end

  always @(posedge clk) begin
    start_step <= 1'b0;
    done <= 1'b0;
    if (start) begin
      x <= 16'sd0;
      y <= 16'sd0;
      steps <= 6'd0;
      start_step <= 1'b1;
    end else if (step_ready) begin
      if (distance_squared > FOUR || steps == 6'd63) begin
        done <= 1'b1;
      end else begin
        // Still near the center: do another step. Near it, the new x and y
        // are small enough for 16 bits.
        x <= new_x[15:0];
        y <= new_y[15:0];
        steps <= steps + 6'd1;
        start_step <= 1'b1;
      end
    end
  end

endmodule
