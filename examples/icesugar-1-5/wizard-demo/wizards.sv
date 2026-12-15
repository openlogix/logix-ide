// This project's Wizard modules, each made by its Wizard (Open Logix Wizards).
// To change a module, open it in its Wizard; a module that is off isn't built.

// ---- Begin Open Logix Wizard ----
// To change this code, open it in its Wizard again, with the values below.
// {
//   "wizard": "clock_divider",
//   "version": 4,
//   "parameters": {
//     "module_name": "clock_divider",
//     "divide_by": "parameter",
//     "output": "enable",
//     "reset": false
//   }
// }
// Clock enable: enable is 1 for one cycle of clk every DIVISOR cycles.
// Logic that should run DIVISOR times slower stays on clk and does its work in
// the cycles where enable is 1: if (enable) ...
// DIVISOR, 2 or more, must be set where the module is instantiated: it has no
// default.
// It counts from power-up: enable is first 1 after DIVISOR - 1 cycles of clk,
// then once every DIVISOR.
module clock_divider #(
    parameter integer DIVISOR  // required, 2 to 2147483647
) (
    input  wire clk,
    output reg  enable = 1'b0  // 1 for a cycle every DIVISOR cycles
);
  // W is the count's width in bits, enough for the counts 0 to DIVISOR - 1.
  localparam W = $clog2(DIVISOR);
  // BEFORE_LAST is the count's value just before its last, DIVISOR - 1.
  localparam integer BEFORE_LAST = DIVISOR - 2;
  // count counts clk's cycles: 0, 1, 2 and so on up to DIVISOR - 1, then 0
  // again. {W{1'b0}} is W bits of 0.
  reg [W-1:0] count = {W{1'b0}};
  always @(posedge clk) begin
    // Once count is at its last value, DIVISOR - 1 (enable is 1 then), it
    // starts again from 0.
    if (enable) count <= {W{1'b0}};
    else count <= count + 1'b1;
    // enable is 1 while count is DIVISOR - 1. It's set one cycle early, when
    // count is BEFORE_LAST, so it comes from a register (a flip-flop): the
    // logic it drives gets the whole clock cycle. [W-1:0] takes the low W bits
    // of a number, the count's width.
    enable <= count == BEFORE_LAST[W-1:0];
  end
endmodule
// ---- End Open Logix Wizard (#e3e9) ----

// ---- Begin Open Logix Wizard ----
// To change this code, open it in its Wizard again, with the values below.
// {
//   "wizard": "counter",
//   "version": 3,
//   "parameters": {
//     "module_name": "counter_256_up_down",
//     "values_by": "number",
//     "modulus": 256,
//     "direction": "up_down",
//     "enable": true,
//     "clear": false,
//     "load": false
//   }
// }
// Counter: counts up or down through 256 values, 0 to 255, one step a cycle
// while enable is 1, and wraps around.
// wrap is 1 for one cycle each round, while count is 255 counting up, or 0
// counting down, and enable is 1. Wire it to another counter's enable to count
// 256 times slower.
module counter_256_up_down (
    input  wire       clk,           // The clock
    input  wire       enable,        // 1: count this cycle
    input  wire       down,          // 1: count down, 0: up
    output reg  [7:0] count = 8'd0,  // The count, 0 to 255
    output wire       wrap           // 1 in a step that wraps around
);
  // at_last is 1 while count is 255, and above_0 is 1 while count isn't 0 (that
  // way round, so it starts at 0): registers set a cycle early, in the same
  // steps as count, so wrap needs no comparison of count.
  reg at_last = 1'b0;
  reg above_0 = 1'b0;
  assign wrap = enable && (down ? !above_0 : at_last);
  // count takes a step each cycle while enable is 1. Counting up, after 255 it
  // wraps to 0 by itself (256 doesn't fit in 8 bits); counting down, after 0 it
  // wraps to 255 by itself (0 - 1 gives 255 in 8 bits).
  always @(posedge clk) begin
    if (enable) begin
      if (down) begin
        count   <= count - 8'd1;
        at_last <= count == 8'd0;
        above_0 <= count != 8'd1;
      end else begin
        count   <= count + 8'd1;
        at_last <= count == 8'd254;
        above_0 <= count != 8'd255;
      end
    end
  end
endmodule
// ---- End Open Logix Wizard (#9de3) ----

// ---- Begin Open Logix Wizard ----
// To change this code, open it in its Wizard again, with the values below.
// {
//   "wizard": "pwm",
//   "version": 4,
//   "parameters": {
//     "module_name": "pwm",
//     "frequency_by": "parameter",
//     "bits": 8,
//     "channels": 1
//   }
// }
// PWM: a channel, each 1 for its duty out of 256 steps of a period (8-bit
// resolution): 0 is always off, 255 is on for 255 steps of 256.
// Each step is DIVIDE cycles of clk, so the frequency is clk's / DIVIDE / 256.
// DIVIDE, 1 or more, must be set where the module is instantiated: it has no
// default.
// duty can change at any time and acts from the next cycle of clk, so the
// period it changes in can have a pulse of neither the old length nor the new.
module pwm #(
    parameter integer DIVIDE,  // required, 1 to 2147483647
    // W is divide's width in bits, enough for 0 to DIVIDE - 1, and 1 at least.
    localparam W = DIVIDE > 1 ? $clog2(DIVIDE) : 1
) (
    input  wire       clk,        // The clock
    input  wire [7:0] duty,       // 0 to 255
    output reg        pwm = 1'd0  // 1 for duty steps of each period
);
  // divide counts the clock cycles of a step, 0 to LAST, DIVIDE - 1, then
  // starts again; step is 1 in a step's last cycle, and always with DIVIDE 1.
  // [W-1:0] takes LAST's low W bits, divide's width.
  localparam integer LAST = DIVIDE - 1;
  reg [W-1:0] divide = '0;
  wire step = divide == LAST[W-1:0];
  always @(posedge clk) divide <= step ? '0 : divide + 1'b1;
  // count is the step in the period, 0 to 255: it takes a step when step is 1,
  // and goes from 255 back to 0 by itself, since 256 doesn't fit in 8 bits.
  reg [7:0] count = 8'd0;
  always @(posedge clk) begin
    if (step) count <= count + 8'd1;
  end
  // pwm is 1 for the steps before duty: duty steps of each period.
  always @(posedge clk) pwm <= count < duty;
endmodule
// ---- End Open Logix Wizard (#0368) ----
