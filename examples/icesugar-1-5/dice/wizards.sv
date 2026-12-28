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
//     "bits": 16
//   }
// }
// Random numbers: 16 bits each, in a sequence that seed chooses.
// - Every value of number is equally likely.
// - next moves to a new number, which is there in the following cycle.
// - next can stay 1, for a new number every cycle.
// - seed chooses the sequence: the same seed gives the same numbers again.
// - seed is read when the FPGA starts and while reset is 1, at no other time.
// - Every seed works, 0 included, and seeds next to each other are unrelated.
// - The first number comes 7 cycles after the start, 6 after a reset.
// - Until then, number is 0 and next is ignored.
// - The sequence repeats after 4294967295 numbers.
// - For 0 to N - 1, multiply number by N and keep the bits above its own.
// - Such as 16 bits and N = 6: with product = number * 19'd6, product[18:16].
// - Give number 10 bits more than N needs, so its values stay equally likely.
// - Don't use it for passwords or keys: the numbers can be predicted.
module random_16bit (
    input  wire        clk,            // The clock
    input  wire        reset,          // 1: start again, from seed
    input  wire [15:0] seed,           // Chooses the sequence
    input  wire        next,           // 1: move to the next number
    output reg  [15:0] number = 16'd0  // The random number
);
  // state is the generator's 32 bits. Each number is its top bits.
  // phase counts the cycles from the start or a reset:
  // - 0: take the seed (only at the start; a reset takes it by itself).
  // - 1 to 5: mix the seed, so that each of its bits changes them all.
  // - 6: give the first number.
  // - 7: running. It stays there, and next gives each number.
  reg [31:0] state = 32'd0;
  reg [2:0] phase = 3'd0;
  wire mixing = phase < 3'd6;
  wire first = phase == 3'd6;

  // While it mixes the seed, bits 31 to 16 change where two of the bits 15
  // to 0 are both 1. {a, b} joins bits: here, bits 15 to 0 rotated by 5 and
  // by 11 places.
  wire [15:0] both = {state[10:0], state[15:11]} & {state[4:0], state[15:5]};
  wire [31:0] mixed = mixing ? state ^ {both, 16'd0} : state;

  // The state that follows: three times, XOR it with itself, shifted.
  // The shifts are by fixed amounts, so they're only wires, and take no cycles.
  // This goes through every 32-bit value but 0 (Marsaglia's xorshift32).
  wire [31:0] step_1 = mixed ^ (mixed << 13);
  wire [31:0] step_2 = step_1 ^ (step_1 >> 17);
  wire [31:0] step_3 = step_2 ^ (step_2 << 5);

  always @(posedge clk) begin
    if (reset || phase == 3'd0) begin
      // The bits joined to seed only keep state from being 0.
      state  <= {16'b1001111000110111, seed};
      phase  <= 3'd1;
      number <= 16'd0;
    end else begin
      if (mixing || first) phase <= phase + 3'd1;
      if (mixing || first || next) state <= step_3;
      if (first || (next && !mixing)) number <= state[31:16];
    end
  end
endmodule
// ---- End Open Logix Wizard (#645c) ----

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
//     "parts": "both",
//     "tx_fifo": "none",
//     "rx_fifo": "none"
//   }
// }
// UART: a transmitter and a receiver at BAUD baud, 8N1.
// - 8N1 is 8 data bits, no parity and 1 stop bit.
// - BAUD, the baud rate, is 115200 unless the instantiation sets it.
// - Each bit lasts CYCLES clk cycles: the clock over the baud rate, rounded.
// - A clock less than 8 times the baud rate stops the build.
// - Keep the clock / CYCLES within 2% of the baud rate at the other end.
// - tx_valid sends tx_data in a cycle when tx_ready is 1.
// - tx_ready is 0 while a byte is sent, and tx_valid is ignored then.
// - rx_valid is 1 for a cycle when rx_data gets a byte: take it then.
// - rx_data keeps the byte until the next one replaces it.
// - A byte without its stop bit is dropped: rx_error is 1 for a cycle.
// - Half a stop bit is enough: some USB serial chips send no more.
// - It has no parity bit and no flow control (RTS and CTS).
// - While reset is 1, it stops, and a byte being sent or received is lost.
// - tx is 1 during reset, as when the line rests.
// - Reset sets rx_data to 0.
module uart #(
    parameter integer BAUD = 115200  // the baud rate
) (
    input  wire       clk,              // 12 MHz
    input  wire       reset,            // 1: stop, drop what it holds
    input  wire [7:0] tx_data,          // The byte to send
    input  wire       tx_valid,         // 1: send tx_data, if tx_ready
    output wire       tx_ready,         // 1: it can take a byte
    output wire       tx,               // The serial line out
    input  wire       rx,               // The serial line in
    output reg  [7:0] rx_data = 8'd0,   // The last byte received
    output reg        rx_valid = 1'b0,  // 1 for a cycle when a byte arrives
    output reg        rx_error = 1'b0   // 1 for a cycle: no stop bit
);

  // CYCLES is the clk cycles per bit: the clock over the baud rate, rounded.
  // W is the cycle counts' width in bits, enough for 0 to CYCLES - 1.
  // LAST is a bit's last cycle.
  // HALF is a bit's middle cycle.
  // QUARTER is the cycle a quarter into a bit, rounded up.
  // {W{1'b0}} is W bits of 0.
  // [W-1:0] takes the low W bits of a number, the counts' width.
  localparam integer CYCLES = (12000000 + BAUD / 2) / BAUD;
  localparam W = $clog2(CYCLES);
  localparam integer LAST = CYCLES - 1;
  localparam integer HALF = CYCLES / 2 - 1;
  localparam integer QUARTER = (CYCLES + 3) / 4 - 1;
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

  // Receiver: it finds a start bit by the line's fall.
  // Then it reads each bit in its middle.
  // It checks the stop bit twice, so half a stop bit is enough:
  // - Some USB serial chips send only half when bytes come back to back.
  // - The next start bit then begins right at the stop bit's middle.
  // - A check only there may miss that start bit, and lose the next byte.
  // - So it checks a quarter in first: if the line is high, the byte is done.
  // - If it's low, the sender may be slow, its last data bit still on the line.
  // - So it checks again in the middle: if it's still low, there's no stop bit.
  // rx_low is rx, inverted, shifted in each cycle.
  // Its bit 1 has gone through two flip-flops: it has settled in step with clk.
  // Its bit 2 is bit 1's value a cycle before.
  // All 0 while the line rests at 1.
  reg [2:0] rx_low = 3'd0;
  wire low = rx_low[1];  // 1 while the line is low
  reg [3:0] rx_left = 4'd0;  // The bits left to read: 10 at the start bit
  reg [W-1:0] rx_cycle = {W{1'b0}};  // Cycles into the bit being read
  reg [7:0] rx_bits = 8'd0;  // The data bits read, each in at bit 7
  // 1 in the cycle to read this bit
  wire rx_now = rx_cycle == HALF[W-1:0] ||
      (rx_left == 4'd1 && rx_cycle == QUARTER[W-1:0] && !low);
  always @(posedge clk) begin
    rx_low   <= {rx_low[1:0], !rx};
    rx_valid <= 1'b0;
    rx_error <= 1'b0;
    if (reset) begin
      // The last assignment in a cycle wins: these override the ones above.
      rx_low   <= 3'd0;
      rx_left  <= 4'd0;
      rx_cycle <= {W{1'b0}};
      rx_bits  <= 8'd0;
      rx_data  <= 8'd0;
    end else if (rx_left == 4'd0) begin
      rx_cycle <= {W{1'b0}};
      if (low && !rx_low[2]) rx_left <= 4'd10;
    end else begin
      if (rx_cycle == LAST[W-1:0]) rx_cycle <= {W{1'b0}};
      else rx_cycle <= rx_cycle + 1'b1;
      if (rx_now) begin
        // Read the bit.
        rx_left <= rx_left - 4'd1;
        if (rx_left == 4'd10) begin
          if (!low) rx_left <= 4'd0;  // A glitch, not a start bit
        end else if (rx_left != 4'd1) begin
          rx_bits <= {!low, rx_bits[7:1]};
        end else if (low) begin
          rx_error <= 1'b1;  // No stop bit
        end else begin
          rx_data  <= rx_bits;
          rx_valid <= 1'b1;
        end
      end
    end
  end
endmodule
// ---- End Open Logix Wizard (#a242) ----
