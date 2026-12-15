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
//   "wizard": "rgb_led",
//   "version": 2,
//   "parameters": {
//     "module_name": "rgb_led_driver",
//     "clock_mhz": 12,
//     "bits": 8,
//     "current": "ma2",
//     "active": "low"
//   }
// }
// RGB LED: lights each color of an RGB LED at a brightness from 0 (off) to 255
// (full), by PWM at 46.875 kHz.
// The LED is on the FPGA's RGB LED driver, which sinks 2 mA through each color
// while it's lit.
// FPGA: ICE40UP5K-SG48 (iCE40).
module rgb_led_driver (
    input  wire       clk,    // 12 MHz
    input  wire [7:0] red,    // Red's brightness
    input  wire [7:0] green,  // Green's brightness
    input  wire [7:0] blue,   // Blue's brightness
    output wire [2:0] led     // The LED: [0] red, [1] green, [2] blue
);
  // Counts clock cycles from 0 to 255, then overflows back to 0: one PWM
  // period. A color is lit while its brightness is more than count.
  reg [7:0] count = 8'd0;
  always @(posedge clk) count <= count + 8'd1;
  // Each color is lit while its bit here is 1: [0] red, [1] green, [2] blue.
  // It's set on every clock cycle, from comparing each brightness with count;
  // {a, b, c} joins bits, c lowest.
  reg [2:0] lit = 3'd0;
  always @(posedge clk) lit <= {blue > count, green > count, red > count};
`ifdef SYNTHESIZE
  // The LED's pads can only be driven through the FPGA's RGB LED driver,
  // which pulls a pad to 0 (lighting its color) while its PWM input is 1.
  // 2 mA through each color.
  SB_RGBA_DRV #(
      .CURRENT_MODE("0b1"),
      .RGB0_CURRENT("0b000001"),
      .RGB1_CURRENT("0b000001"),
      .RGB2_CURRENT("0b000001")
  ) driver (
      .CURREN  (1'b1),
      .RGBLEDEN(1'b1),
      // Pad RGBn lights while RGBnPWM is 1: RGB0 green, RGB1 red, RGB2 blue.
      .RGB0PWM (lit[1]),
      .RGB1PWM (lit[0]),
      .RGB2PWM (lit[2]),
      .RGB0    (led[1]),
      .RGB1    (led[0]),
      .RGB2    (led[2])
  );
`else
  // Simulation only: the simulator has no model of the driver, so this
  // gives the pads the levels it gives them.
  assign led = ~lit;
`endif
endmodule
// ---- End Open Logix Wizard (#921c) ----
