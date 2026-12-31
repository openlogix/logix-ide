// This project's Wizard modules, each made by its Wizard (Open Logix Wizards).
// To change a module, open it in its Wizard; a module that is off isn't built.

// ---- Begin Open Logix Wizard ----
// To change this code, open it in its Wizard again, with the values below.
// {
//   "wizard": "uart",
//   "version": 4,
//   "parameters": {
//     "module_name": "uart",
//     "clock_mode": "hard_coded",
//     "clock_mhz": 12,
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
    input  wire       clk,       // 12 MHz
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
  localparam integer CYCLES = (12000000 + BAUD / 2) / BAUD;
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
// ---- End Open Logix Wizard (#1233) ----

// ---- Begin Open Logix Wizard ----
// To change this code, open it in its Wizard again, with the values below.
// {
//   "wizard": "dsp",
//   "version": 4,
//   "parameters": {
//     "module_name": "multiplier",
//     "operation": "multiply",
//     "optimize": "balanced",
//     "handshake": true,
//     "a_mode": "port",
//     "width_a": 16,
//     "a_signed": "yes",
//     "b_mode": "port",
//     "width_b": 16,
//     "b_signed": "yes"
//   }
// }
// Multiplier: p = a * b, 16 by 16 bits.
// - a and b are signed.
// - p comes 2 clock cycles after its a and b.
// - A new multiply can start every cycle.
// - a and b are taken at each clock edge where valid is 1.
// - p_valid is 1 for a cycle with each result, and p keeps it until the next.
// - reset drops the multiplies under way, and p is 0 until the next result.
module multiplier (
    input  wire               clk,            // Rising edge
    input  wire               reset,          // 1: stop, p back to 0
    // Producer
    input  wire               valid,          // 1: a and b are here
    input  wire signed [15:0] a,              // The first number
    input  wire signed [15:0] b,              // The second number
    // Consumer
    output wire signed [31:0] p,              // The result
    output reg                p_valid = 1'b0  // 1: p has a result
);
  // on follows the numbers through the steps, a bit per step.
  // A 1 in its last bit says that p's next value is ready.
  reg on = 1'b0;
  // A build defines SYNTHESIZE and uses the DSP block.
  // A simulation takes the plain code after `else.
`ifdef SYNTHESIZE
  wire [31:0] o;
  assign p = o;
  // The block's last register is p.
  // It takes 0 while reset is 1, and keeps its value when no new product comes.
  SB_MAC16 #(
      .A_REG               (1'b1),
      .B_REG               (1'b1),
      .TOPOUTPUT_SELECT    (2'b01),
      .TOPADDSUB_LOWERINPUT(2'b10),
      .TOPADDSUB_UPPERINPUT(1'b1),
      .BOTOUTPUT_SELECT    (2'b01),
      .BOTADDSUB_LOWERINPUT(2'b10),
      .BOTADDSUB_UPPERINPUT(1'b1),
      .A_SIGNED            (1'b1),
      .B_SIGNED            (1'b1)
  ) mac (
      .CLK       (clk),
      .CE        (1'b1),
      .A         (a),
      .B         (b),
      .C         (16'd0),
      .D         (16'd0),
      .AHOLD     (1'b0),
      .BHOLD     (1'b0),
      .CHOLD     (1'b0),
      .DHOLD     (1'b0),
      .IRSTTOP   (1'b0),
      .IRSTBOT   (1'b0),
      .ORSTTOP   (1'b0),
      .ORSTBOT   (1'b0),
      .OLOADTOP  (reset),
      .OLOADBOT  (reset),
      .ADDSUBTOP (1'b0),
      .ADDSUBBOT (1'b0),
      .OHOLDTOP  (!(on || reset)),
      .OHOLDBOT  (!(on || reset)),
      .CI        (1'b0),
      .ACCUMCI   (1'b0),
      .SIGNEXTIN (1'b0),
      .O         (o),
      .CO        (),
      .ACCUMCO   (),
      .SIGNEXTOUT()
  );
`else
  reg signed [15:0] ra = 16'd0;
  reg signed [15:0] rb = 16'd0;
  reg signed [31:0] rp = 32'd0;
  always @(posedge clk) begin
    ra <= a;
    rb <= b;
  end
  always @(posedge clk) begin
    if (reset) rp <= 32'd0;
    else if (on) rp <= ra * rb;
  end
  assign p = rp;
`endif
  // What reset clears: on, p_valid.
  always @(posedge clk) begin
    if (reset) begin
      on      <= 1'd0;
      p_valid <= 1'b0;
    end else begin
      on      <= valid;
      p_valid <= on;
    end
  end
endmodule
// ---- End Open Logix Wizard (#e40e) ----
