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
//     "output": "enable"
//   }
// }
// Clock enable: enable is 1 for one cycle of clk every DIVISOR cycles.
// Logic that should run DIVISOR times slower stays on clk and does its work in
// the cycles where enable is 1: if (enable) ...
// DIVISOR, 2 or more, must be set where the module is instantiated: it has no
// default.
// It counts from power-up, and again from when reset goes back to 0 (enable
// stays 0 while reset is 1): enable is first 1 after DIVISOR - 1 cycles of clk,
// then once every DIVISOR.
module clock_divider #(
    parameter integer DIVISOR  // required, 2 to 2147483647
) (
    input  wire clk,
    input  wire reset,         // 1: stop, back to its start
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
    // On reset, or once count is at its last value, DIVISOR - 1 (enable is 1
    // then), it starts again from 0.
    if (reset || enable) count <= {W{1'b0}};
    else count <= count + 1'b1;
    // enable is 1 while count is DIVISOR - 1. It's set one cycle early, when
    // count is BEFORE_LAST, so it comes from a register (a flip-flop): the
    // logic it drives gets the whole clock cycle. !reset keeps it at 0 after a
    // reset. [W-1:0] takes the low W bits of a number, the count's width.
    enable <= !reset && count == BEFORE_LAST[W-1:0];
  end
endmodule
// ---- End Open Logix Wizard (#cab2) ----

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
//     "load": false
//   }
// }
// Counter: counts up or down through 256 values, 0 to 255, one step a cycle
// while enable is 1, and wraps around.
// count starts at 0 at power-up, and goes back to 0 while reset is 1, whether
// or not enable is 1.
// wrap is 1 for one cycle each round, while count is 255 counting up, or 0
// counting down, and enable is 1. Wire it to another counter's enable to count
// 256 times slower.
module counter_256_up_down (
    input  wire       clk,           // The clock
    input  wire       reset,         // 1: back to 0, before counting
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
  // count takes a step each cycle while enable is 1. reset comes before
  // counting. Counting up, after 255 it wraps to 0 by itself (256 doesn't fit
  // in 8 bits); counting down, after 0 it wraps to 255 by itself (0 - 1 gives
  // 255 in 8 bits).
  always @(posedge clk) begin
    if (reset) begin
      count   <= 8'd0;
      at_last <= 1'b0;
      above_0 <= 1'b0;
    end else if (enable) begin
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
// ---- End Open Logix Wizard (#fc11) ----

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
// The LED is on the FPGA's RGB LED driver, which limits the current through
// each color to 2 mA while it's lit.
// While reset is 1, every color is off, as at power-up.
// FPGA: ICE40UP5K-SG48 (iCE40).
module rgb_led_driver (
    input  wire       clk,    // 12 MHz
    input  wire       reset,  // 1: every color off
    input  wire [7:0] red,    // Red's brightness
    input  wire [7:0] green,  // Green's brightness
    input  wire [7:0] blue,   // Blue's brightness
    output wire [2:0] led     // The LED: [0] red, [1] green, [2] blue
);
  // Counts clock cycles from 0 to 255, then overflows back to 0: one PWM
  // period. A color is lit while its brightness is more than count. Reset
  // brings it back to 0.
  reg [7:0] count = 8'd0;
  always @(posedge clk) begin
    if (reset) count <= 8'd0;
    else count <= count + 8'd1;
  end
  // Each color is lit while its bit here is 1: [0] red, [1] green, [2] blue.
  // It's set on every clock cycle, from comparing each brightness with count;
  // {a, b, c} joins bits, c lowest. Reset turns every color off.
  reg [2:0] lit = 3'd0;
  always @(posedge clk) begin
    if (reset) lit <= 3'd0;
    else lit <= {blue > count, green > count, red > count};
  end
`ifdef SYNTHESIZE
  // The LED's pads can only be driven through the FPGA's RGB LED driver,
  // which pulls a pad to 0 (lighting its color) while its PWM input is 1.
  // Current limit: 2 mA through each color.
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
// ---- End Open Logix Wizard (#a8a7) ----

// ---- Begin Open Logix Wizard ----
// To change this code, open it in its Wizard again, with the values below.
// {
//   "wizard": "lookup_table",
//   "version": 1,
//   "parameters": {
//     "module_name": "gamma_8bit",
//     "function": "gamma",
//     "gamma": 2.2,
//     "input_bits": 8,
//     "output_bits": 8
//   }
// }
// Lookup table: Gamma, y = 255 * (x / 255) ^ 2.2, rounded, for each x from 0 to
// 255; 8 bits in, 8 bits out.
// The values were worked out when this code was made, and the FPGA holds them
// from its start.
// Give x, and y has its value from the next rising edge of clk, one cycle
// later: delay what goes with x by a cycle to keep them together. y is 0 until
// that first edge, and while reset is 1.
module gamma_8bit (
    input  wire       clk,      // the clock
    input  wire       reset,    // 1: y back to 0
    input  wire [7:0] x,        // 0 to 255
    output reg  [7:0] y = 8'd0  // 0 to 255, a cycle after x
);
  // values holds y for every x. The initial block fills it as the FPGA starts,
  // and a build makes it a memory or logic.
  reg [7:0] values[0:255];
  initial begin
    values[0]   = 8'd0;
    values[1]   = 8'd0;
    values[2]   = 8'd0;
    values[3]   = 8'd0;
    values[4]   = 8'd0;
    values[5]   = 8'd0;
    values[6]   = 8'd0;
    values[7]   = 8'd0;
    values[8]   = 8'd0;
    values[9]   = 8'd0;
    values[10]  = 8'd0;
    values[11]  = 8'd0;
    values[12]  = 8'd0;
    values[13]  = 8'd0;
    values[14]  = 8'd0;
    values[15]  = 8'd1;
    values[16]  = 8'd1;
    values[17]  = 8'd1;
    values[18]  = 8'd1;
    values[19]  = 8'd1;
    values[20]  = 8'd1;
    values[21]  = 8'd1;
    values[22]  = 8'd1;
    values[23]  = 8'd1;
    values[24]  = 8'd1;
    values[25]  = 8'd2;
    values[26]  = 8'd2;
    values[27]  = 8'd2;
    values[28]  = 8'd2;
    values[29]  = 8'd2;
    values[30]  = 8'd2;
    values[31]  = 8'd2;
    values[32]  = 8'd3;
    values[33]  = 8'd3;
    values[34]  = 8'd3;
    values[35]  = 8'd3;
    values[36]  = 8'd3;
    values[37]  = 8'd4;
    values[38]  = 8'd4;
    values[39]  = 8'd4;
    values[40]  = 8'd4;
    values[41]  = 8'd5;
    values[42]  = 8'd5;
    values[43]  = 8'd5;
    values[44]  = 8'd5;
    values[45]  = 8'd6;
    values[46]  = 8'd6;
    values[47]  = 8'd6;
    values[48]  = 8'd6;
    values[49]  = 8'd7;
    values[50]  = 8'd7;
    values[51]  = 8'd7;
    values[52]  = 8'd8;
    values[53]  = 8'd8;
    values[54]  = 8'd8;
    values[55]  = 8'd9;
    values[56]  = 8'd9;
    values[57]  = 8'd9;
    values[58]  = 8'd10;
    values[59]  = 8'd10;
    values[60]  = 8'd11;
    values[61]  = 8'd11;
    values[62]  = 8'd11;
    values[63]  = 8'd12;
    values[64]  = 8'd12;
    values[65]  = 8'd13;
    values[66]  = 8'd13;
    values[67]  = 8'd13;
    values[68]  = 8'd14;
    values[69]  = 8'd14;
    values[70]  = 8'd15;
    values[71]  = 8'd15;
    values[72]  = 8'd16;
    values[73]  = 8'd16;
    values[74]  = 8'd17;
    values[75]  = 8'd17;
    values[76]  = 8'd18;
    values[77]  = 8'd18;
    values[78]  = 8'd19;
    values[79]  = 8'd19;
    values[80]  = 8'd20;
    values[81]  = 8'd20;
    values[82]  = 8'd21;
    values[83]  = 8'd22;
    values[84]  = 8'd22;
    values[85]  = 8'd23;
    values[86]  = 8'd23;
    values[87]  = 8'd24;
    values[88]  = 8'd25;
    values[89]  = 8'd25;
    values[90]  = 8'd26;
    values[91]  = 8'd26;
    values[92]  = 8'd27;
    values[93]  = 8'd28;
    values[94]  = 8'd28;
    values[95]  = 8'd29;
    values[96]  = 8'd30;
    values[97]  = 8'd30;
    values[98]  = 8'd31;
    values[99]  = 8'd32;
    values[100] = 8'd33;
    values[101] = 8'd33;
    values[102] = 8'd34;
    values[103] = 8'd35;
    values[104] = 8'd35;
    values[105] = 8'd36;
    values[106] = 8'd37;
    values[107] = 8'd38;
    values[108] = 8'd39;
    values[109] = 8'd39;
    values[110] = 8'd40;
    values[111] = 8'd41;
    values[112] = 8'd42;
    values[113] = 8'd43;
    values[114] = 8'd43;
    values[115] = 8'd44;
    values[116] = 8'd45;
    values[117] = 8'd46;
    values[118] = 8'd47;
    values[119] = 8'd48;
    values[120] = 8'd49;
    values[121] = 8'd49;
    values[122] = 8'd50;
    values[123] = 8'd51;
    values[124] = 8'd52;
    values[125] = 8'd53;
    values[126] = 8'd54;
    values[127] = 8'd55;
    values[128] = 8'd56;
    values[129] = 8'd57;
    values[130] = 8'd58;
    values[131] = 8'd59;
    values[132] = 8'd60;
    values[133] = 8'd61;
    values[134] = 8'd62;
    values[135] = 8'd63;
    values[136] = 8'd64;
    values[137] = 8'd65;
    values[138] = 8'd66;
    values[139] = 8'd67;
    values[140] = 8'd68;
    values[141] = 8'd69;
    values[142] = 8'd70;
    values[143] = 8'd71;
    values[144] = 8'd73;
    values[145] = 8'd74;
    values[146] = 8'd75;
    values[147] = 8'd76;
    values[148] = 8'd77;
    values[149] = 8'd78;
    values[150] = 8'd79;
    values[151] = 8'd81;
    values[152] = 8'd82;
    values[153] = 8'd83;
    values[154] = 8'd84;
    values[155] = 8'd85;
    values[156] = 8'd87;
    values[157] = 8'd88;
    values[158] = 8'd89;
    values[159] = 8'd90;
    values[160] = 8'd91;
    values[161] = 8'd93;
    values[162] = 8'd94;
    values[163] = 8'd95;
    values[164] = 8'd97;
    values[165] = 8'd98;
    values[166] = 8'd99;
    values[167] = 8'd100;
    values[168] = 8'd102;
    values[169] = 8'd103;
    values[170] = 8'd105;
    values[171] = 8'd106;
    values[172] = 8'd107;
    values[173] = 8'd109;
    values[174] = 8'd110;
    values[175] = 8'd111;
    values[176] = 8'd113;
    values[177] = 8'd114;
    values[178] = 8'd116;
    values[179] = 8'd117;
    values[180] = 8'd119;
    values[181] = 8'd120;
    values[182] = 8'd121;
    values[183] = 8'd123;
    values[184] = 8'd124;
    values[185] = 8'd126;
    values[186] = 8'd127;
    values[187] = 8'd129;
    values[188] = 8'd130;
    values[189] = 8'd132;
    values[190] = 8'd133;
    values[191] = 8'd135;
    values[192] = 8'd137;
    values[193] = 8'd138;
    values[194] = 8'd140;
    values[195] = 8'd141;
    values[196] = 8'd143;
    values[197] = 8'd145;
    values[198] = 8'd146;
    values[199] = 8'd148;
    values[200] = 8'd149;
    values[201] = 8'd151;
    values[202] = 8'd153;
    values[203] = 8'd154;
    values[204] = 8'd156;
    values[205] = 8'd158;
    values[206] = 8'd159;
    values[207] = 8'd161;
    values[208] = 8'd163;
    values[209] = 8'd165;
    values[210] = 8'd166;
    values[211] = 8'd168;
    values[212] = 8'd170;
    values[213] = 8'd172;
    values[214] = 8'd173;
    values[215] = 8'd175;
    values[216] = 8'd177;
    values[217] = 8'd179;
    values[218] = 8'd181;
    values[219] = 8'd182;
    values[220] = 8'd184;
    values[221] = 8'd186;
    values[222] = 8'd188;
    values[223] = 8'd190;
    values[224] = 8'd192;
    values[225] = 8'd194;
    values[226] = 8'd196;
    values[227] = 8'd197;
    values[228] = 8'd199;
    values[229] = 8'd201;
    values[230] = 8'd203;
    values[231] = 8'd205;
    values[232] = 8'd207;
    values[233] = 8'd209;
    values[234] = 8'd211;
    values[235] = 8'd213;
    values[236] = 8'd215;
    values[237] = 8'd217;
    values[238] = 8'd219;
    values[239] = 8'd221;
    values[240] = 8'd223;
    values[241] = 8'd225;
    values[242] = 8'd227;
    values[243] = 8'd229;
    values[244] = 8'd231;
    values[245] = 8'd234;
    values[246] = 8'd236;
    values[247] = 8'd238;
    values[248] = 8'd240;
    values[249] = 8'd242;
    values[250] = 8'd244;
    values[251] = 8'd246;
    values[252] = 8'd248;
    values[253] = 8'd251;
    values[254] = 8'd253;
    values[255] = 8'd255;
  end
  // At each rising edge of clk, y takes the value for x, or 0 on reset, as at
  // the start. values stays as it is.
  always @(posedge clk) begin
    if (reset) y <= 8'd0;
    else y <= values[x];
  end
endmodule
// ---- End Open Logix Wizard (#cd04) ----

// ---- Begin Open Logix Wizard ----
// To change this code, open it in its Wizard again, with the values below.
// {
//   "wizard": "reset_gen",
//   "version": 2,
//   "parameters": {
//     "module_name": "reset_gen",
//     "period": 16
//   }
// }
// Reset generator: reset is 1 for 16 cycles of clk from the first clock edge
// after the FPGA starts, and while reset_in is 1, then for 18 cycles after it
// goes back to 0. It comes from a register, in step with clk, so every register
// it resets leaves reset in the same cycle, with the whole cycle to spare.
// reset_in may change at any time, but must stay 1 for at least a cycle of clk.
// reset rises within 3 cycles of it. With reset_in tied to 0, it's a power-on
// reset: a reset when the FPGA starts.
module reset_gen (
    input  wire clk,          // The clock of the logic it resets
    input  wire reset_in,     // 1 to reset, at any time
    output reg  reset = 1'b0  // 1 while resetting
);
  // in is reset_in in step with clk: two registers in a row, so a change of
  // reset_in close to a clock edge never reaches the rest. {in[0], reset_in}
  // shifts in one bit up, with reset_in coming in at bit 0.
  // count counts the cycles of the reset, from 0 once in[1] is 0, and stays at
  // 16 once the reset is over.
  reg [1:0] in = 2'd0;
  reg [4:0] count = 5'd0;
  // reset is 1 until count reaches 16, and while in[1] is 1. Like every
  // register, it starts at 0, so it rises at the first clock edge, before any
  // other register has changed.
  always @(posedge clk) begin
    in <= {in[0], reset_in};
    if (in[1]) count <= 5'd0;
    else if (count != 5'd16) count <= count + 5'd1;
    reset <= in[1] || count != 5'd16;
  end
endmodule
// ---- End Open Logix Wizard (#a69d) ----
