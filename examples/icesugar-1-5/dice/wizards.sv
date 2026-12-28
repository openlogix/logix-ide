// This project's Wizard modules, each made by its Wizard (Open Logix Wizards).
// To change a module, open it in its Wizard; a module that is off isn't built.

// ---- Begin Open Logix Wizard ----
// To change this code, open it in its Wizard again, with the values below.
// {
//   "wizard": "random",
//   "version": 1,
//   "parameters": {
//     "module_name": "random_16bit",
//     "bits_mode": "hard_coded",
//     "bits": 16,
//     "seed_mode": "hard_coded",
//     "seed": 1
//   }
// }
// Random numbers: 16 bits each, in the sequence of seed 1.
// - Every value of number is equally likely.
// - next moves to a new number, which is there in the following cycle.
// - next can stay 1, for a new number every cycle.
// - The same seed gives the same numbers again, after a start or a reset.
// - For other numbers, make the module with another seed.
// - The first number is there one cycle after the start, and during a reset.
// - Until then, number is 0.
// - The sequence repeats after 4294967295 numbers.
// - For 0 to N - 1, multiply number by N and keep the bits above its own.
// - Such as 16 bits and N = 6: with product = number * 19'd6, product[18:16].
// - Give number 10 bits more than N needs, so its values stay equally likely.
// - Don't use it for passwords or keys: the numbers can be predicted.
module random_16bit (
    input  wire        clk,    // The clock
    input  wire        reset,  // 1: start again, from the first number
    input  wire        next,   // 1: move to the next number
    output wire [15:0] number  // The random number
);
  // The first number's state. The Wizard worked it out from seed 1.
  localparam [31:0] START = 32'hC436_BD8D;

  // The generator's 32 bits. Each number is its top bits.
  reg [31:0] state = 32'd0;
  reg started = 1'b0;  // 0 only in the first cycle: state isn't START yet.
  assign number = state[31:16];

  // The state that follows: three times, XOR it with itself, shifted.
  // The shifts are by fixed amounts, so they're only wires, and take no cycles.
  // This goes through every 32-bit value but 0 (Marsaglia's xorshift32).
  wire [31:0] step_1 = state ^ (state << 13);
  wire [31:0] step_2 = step_1 ^ (step_1 >> 17);
  wire [31:0] step_3 = step_2 ^ (step_2 << 5);

  always @(posedge clk) begin
    started <= 1'b1;
    if (reset || !started) state <= START;
    else if (next) state <= step_3;
  end
endmodule
// ---- End Open Logix Wizard (#79a5) ----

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
