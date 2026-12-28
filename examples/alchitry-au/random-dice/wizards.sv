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
//     "seed_mode": "random"
//   }
// }
// Random numbers: 16 bits each, in another sequence each time.
// - The seed comes from noise in the FPGA, so nobody can know it in advance.
// - seeded is 1 once number is a random number, and stays 1 until a reset.
// - That is about 16384 cycles after the start or a reset.
// - Until then, number is 0 and next is ignored.
// - If the noise fails, the module tries again, and seeded stays 0.
// - Every value of number is equally likely.
// - next moves to a new number, which is there in the following cycle.
// - next can stay 1, for a new number every cycle.
// - A reset makes another seed, so the numbers are others each time.
// - In simulation, the seed is the simulator's, the same in each run.
// - The sequence repeats after 4294967295 numbers.
// - For 0 to N - 1, multiply number by N and keep the bits above its own.
// - Such as 16 bits and N = 6: with product = number * 19'd6, product[18:16].
// - Give number 10 bits more than N needs, so its values stay equally likely.
// - Don't use it for passwords or keys: the numbers can be predicted.
module random_16bit (
    input  wire        clk,            // The clock
    input  wire        reset,          // 1: start again, with another seed
    input  wire        next,           // 1: move to the next number
    output reg         seeded = 1'b0,  // 1: number is a random number
    output reg  [15:0] number = 16'd0  // The random number
);
  // state is the generator's 32 bits. Each number is its top bits.
  // Until seeded, noise goes into it.
  reg [31:0] state = 32'd0;
  reg [13:0] count = 14'd0;  // Clock cycles of gathering noise.
  reg noise = 1'b0;  // One noisy bit, new in each cycle.
  wire done;  // 1 in the last cycle of gathering noise, if it went well.

`ifdef SYNTHESIZE
  // The noise comes from 8 rings. A ring is a loop that inverts a signal, so
  // it turns between 0 and 1 by itself, much faster than clk. Heat makes the
  // moment of each turn vary a little, and that adds up.
  reg run = 1'b0;  // 1: the rings run. 0: they rest.
  wire [7:0] ring;  // The rings' signals.
  genvar r, s;
  generate
    for (r = 0; r < 8; r = r + 1) begin : g_ring
      // Rings of 2 and 3 stages, so they don't all turn at one speed.
      localparam integer STAGES = 2 + r % 2;
      // Each stage passes its input on, a moment later. It has a flip-flop
      // for each edge of its input: after a rising edge rise and fall differ,
      // after a falling edge they're equal. So rise ^ fall follows the input.
      // keep tells the build to leave the signals as they are, clkbuf_inhibit
      // to give them none of the FPGA's few clock buffers, and
      // logix_untimed_clock that they have no speed to reach.
      (* keep, clkbuf_inhibit, logix_untimed_clock *)
      wire [STAGES-1:0] in;
      wire [STAGES-1:0] out;
      reg  [STAGES-1:0] rise = {STAGES{1'b0}};
      reg  [STAGES-1:0] fall = {STAGES{1'b0}};
      assign out = rise ^ fall;

      // The last stage's output goes back to the first, inverted by run.
      assign in  = {out[STAGES-2:0], out[STAGES-1] ^ run};
      for (s = 0; s < STAGES; s = s + 1) begin : g_stage
        always @(posedge in[s]) rise[s] <= !fall[s];
        always @(negedge in[s]) fall[s] <= rise[s];
      end
      assign ring[r] = in[0];
    end
  endgenerate

  // The rings don't follow clk, so their signals go through two registers.
  // noise is 1 when an odd number of them are 1 (^sample).
  reg [7:0] ring_meta = 8'd0;
  reg [7:0] sample = 8'd0;
  always @(posedge clk) begin
    ring_meta <= ring;
    sample    <= ring_meta;
    noise     <= ^sample;
  end

  // The seed is good only if every ring's signal changed. If one didn't, the
  // rings rest for 16 cycles, then start again, for another 16384 cycles.
  // Once seeded, they rest.
  reg [7:0] changed = 8'd0;  // For each ring, 1: its signal changed.
  assign done = &count && &changed;
  always @(posedge clk) begin
    if (reset || seeded || &count) begin
      run     <= 1'b0;
      changed <= 8'd0;
    end else if (count == 14'd15) begin
      run     <= 1'b1;
      changed <= 8'd0;
    end else begin
      changed <= changed | (sample ^ ring_meta);
    end
  end
`else
  // A simulator can't show the rings' noise, so it makes a seed of its own,
  // the same in each run, and sooner than on the board: after 256 cycles.
  assign done = &count[7:0];
  always @(posedge clk) noise <= ($random & 1) != 0;
`endif

  // While gathering noise, state's bits move up by one in each cycle. The new
  // bit is an XOR of four of them and noise, so in the end each bit depends on
  // many noisy ones.
  wire noisy_bit = state[31] ^ state[21] ^ state[1] ^ state[0] ^ noise;

  // The state that follows: three times, XOR it with itself, shifted.
  // The shifts are by fixed amounts, so they're only wires, and take no cycles.
  // This goes through every 32-bit value but 0 (Marsaglia's xorshift32).
  wire [31:0] step_1 = state ^ (state << 13);
  wire [31:0] step_2 = step_1 ^ (step_1 >> 17);
  wire [31:0] step_3 = step_2 ^ (step_2 << 5);

  always @(posedge clk) begin
    if (reset) begin
      state  <= 32'd0;
      count  <= 14'd0;
      seeded <= 1'b0;
      number <= 16'd0;
    end else if (!seeded) begin
      count <= count + 14'd1;
      if (done && state != 32'd0) begin
        // Give the first number.
        seeded <= 1'b1;
        state  <= step_3;
        number <= state[31:16];
      end else begin
        state <= {state[30:0], noisy_bit};
      end
    end else if (next) begin
      state  <= step_3;
      number <= state[31:16];
    end
  end
endmodule
// ---- End Open Logix Wizard (#318a) ----

// ---- Begin Open Logix Wizard ----
// To change this code, open it in its Wizard again, with the values below.
// {
//   "wizard": "uart",
//   "version": 4,
//   "parameters": {
//     "module_name": "uart",
//     "clock_mode": "hard_coded",
//     "clock_mhz": 100,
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
    input  wire       clk,       // 100 MHz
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
  localparam integer CYCLES = (100000000 + BAUD / 2) / BAUD;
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
// ---- End Open Logix Wizard (#0e83) ----
