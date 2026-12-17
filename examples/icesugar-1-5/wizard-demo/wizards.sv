// This project's Wizard modules, each made by its Wizard (Open Logix Wizards).
// To change a module, open it in its Wizard; a module that is off isn't built.

// ---- Begin Open Logix Wizard ----
// To change this code, open it in its Wizard again, with the values below.
// {
//   "wizard": "reset_gen",
//   "version": 3,
//   "parameters": {
//     "module_name": "reset_gen",
//     "period_mode": "hard_coded",
//     "period": 16
//   }
// }
// Power-on reset: reset is 1 while the design starts, then 0.
// - After power-up, reset is 1 for 16 cycles of clk, then 0.
// - Wire reset to every module's reset input and to your own logic.
// - It comes from a register, so all it resets leaves reset in the same cycle.
// - Before clk's first edge, reset is 0, like every register.
module reset_gen (
    input  wire clk,          // The clock of the logic it resets
    output reg  reset = 1'b0  // 1 while resetting
);
  // count counts the cycles of the reset, from 0.
  // It stays at 16 once the reset is over.
  reg [4:0] count = 5'd0;
  // reset is 1 until count reaches 16.
  // Like every register, it starts at 0, so it rises at the first clock edge.
  // That's before any other register has changed.
  always @(posedge clk) begin
    if (count != 5'd16) count <= count + 5'd1;
    reset <= count != 5'd16;
  end
endmodule
// ---- End Open Logix Wizard (#2fef) ----

// ---- Begin Open Logix Wizard ----
// To change this code, open it in its Wizard again, with the values below.
// {
//   "wizard": "clock_divider",
//   "version": 5,
//   "parameters": {
//     "module_name": "clock_divider",
//     "divide_by": "number",
//     "divisor_mode": "required",
//     "output": "enable"
//   }
// }
// Clock divider: tick is 1 for one clk cycle out of every DIVISOR.
// - Slower logic stays on clk and does its work only when tick is 1.
// - The rest of the logic, such as reset, runs on every clk cycle.
// - DIVISOR, 2 or more, has no default: the instantiation sets it.
// - While reset is 1, tick stays 0.
// - The first tick comes DIVISOR - 1 cycles after power-up or reset.
module clock_divider #(
    parameter integer DIVISOR  // required, 2 to 2147483647
) (
    input  wire clk,
    input  wire reset,       // 1: stop, back to its start
    output reg  tick = 1'b0  // 1 for a cycle every DIVISOR cycles
);
  // A DIVISOR below 2 stops the build.
  if (DIVISOR < 2) begin : g_divisor_check
    $error("DIVISOR must be 2 or more.");
  end
  // W is the count's width in bits, enough for the counts 0 to DIVISOR - 1.
  localparam W = $clog2(DIVISOR);
  // BEFORE_LAST is the count's value just before its last, DIVISOR - 1.
  localparam integer BEFORE_LAST = DIVISOR - 2;
  // count counts clk's cycles: 0, 1, 2 and so on up to DIVISOR - 1.
  // Then it starts again at 0.
  // {W{1'b0}} is W bits of 0.
  reg [W-1:0] count = {W{1'b0}};
  always @(posedge clk) begin
    // On reset, or once count is at its last value, it starts again from 0.
    // Its last value is DIVISOR - 1, and tick is 1 then.
    if (reset || tick) count <= {W{1'b0}};
    else count <= count + 1'b1;
    // tick is 1 while count is DIVISOR - 1.
    // It's set one cycle early, when count is BEFORE_LAST.
    // So it comes from a register (a flip-flop).
    // The logic it drives gets the whole clock cycle.
    // !reset keeps it at 0 after a reset.
    // [W-1:0] takes the low W bits of a number, the count's width.
    tick <= !reset && count == BEFORE_LAST[W-1:0];
  end
endmodule
// ---- End Open Logix Wizard (#b6c3) ----

// ---- Begin Open Logix Wizard ----
// To change this code, open it in its Wizard again, with the values below.
// {
//   "wizard": "counter",
//   "version": 4,
//   "parameters": {
//     "module_name": "counter_256_up_down",
//     "modulus_mode": "hard_coded",
//     "modulus": 256,
//     "direction": "up_down",
//     "enable": true,
//     "load": false
//   }
// }
// Counter: counts 0 to 255, up or down, and wraps around.
// - After 255 counting up comes 0, after 0 counting down 255.
// - It takes one step in each clk cycle where enable is 1.
// - Drive enable from a tick to count slowly.
// - down picks the direction.
// - wrap is 1 in the step that wraps around.
// - Wire wrap to another counter's enable to count 256 times slower.
// - count starts at 0.
// - While reset is 1, count goes back to 0 and stays there.
// - This holds whatever enable is.
module counter_256_up_down (
    input  wire       clk,           // The clock
    input  wire       reset,         // 1: back to 0, before counting
    input  wire       enable,        // 1: count this cycle
    input  wire       down,          // 1: count down, 0: up
    output reg  [7:0] count = 8'd0,  // The count, 0 to 255
    output wire       wrap           // 1 in a step that wraps around
);
  // at_last is 1 while count is 255.
  // above_0 is 1 while count isn't 0.
  // It's that way round so that it starts at 0.
  // They're set a cycle early, in the same steps as count.
  // So wrap needs no comparison of count.
  reg at_last = 1'b0;
  reg above_0 = 1'b0;
  assign wrap = enable && (down ? !above_0 : at_last);
  // count takes a step each cycle while enable is 1.
  // reset comes before counting.
  // Counting up, after 255 it wraps to 0 by itself.
  // 256 doesn't fit in 8 bits.
  // Counting down, after 0 it wraps to 255 by itself.
  // 0 - 1 gives 255 in 8 bits.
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
//   "wizard": "lookup_table",
//   "version": 1,
//   "parameters": {
//     "module_name": "sine_8bit",
//     "function": "sine",
//     "input_bits": 8,
//     "output_bits": 8,
//     "output": "unsigned"
//   }
// }
// Sine: y = 128 + 127 * sin(2 * pi * x / 256), for x from 0 to 255.
// - That's one period over the 256 values of x.
// - y is rounded to the nearest whole number.
// - y follows x one clk cycle later.
// - So delay anything that goes with x by one clk cycle too.
// - y is 0 at power-up and while reset is 1.
// - The values are fixed when the FPGA starts: they can't change while it runs.
module sine_8bit (
    input  wire       clk,      // The clock
    input  wire       reset,    // 1: y back to 0
    input  wire [7:0] x,        // 0 to 255
    output reg  [7:0] y = 8'd0  // 1 to 255, a cycle after x
);
  // values holds y for every x.
  // The initial block fills it as the FPGA starts.
  // A build makes it a memory or logic.
  reg [7:0] values[0:255];
  initial begin
    values[0]   = 8'd128;
    values[1]   = 8'd131;
    values[2]   = 8'd134;
    values[3]   = 8'd137;
    values[4]   = 8'd140;
    values[5]   = 8'd144;
    values[6]   = 8'd147;
    values[7]   = 8'd150;
    values[8]   = 8'd153;
    values[9]   = 8'd156;
    values[10]  = 8'd159;
    values[11]  = 8'd162;
    values[12]  = 8'd165;
    values[13]  = 8'd168;
    values[14]  = 8'd171;
    values[15]  = 8'd174;
    values[16]  = 8'd177;
    values[17]  = 8'd179;
    values[18]  = 8'd182;
    values[19]  = 8'd185;
    values[20]  = 8'd188;
    values[21]  = 8'd191;
    values[22]  = 8'd193;
    values[23]  = 8'd196;
    values[24]  = 8'd199;
    values[25]  = 8'd201;
    values[26]  = 8'd204;
    values[27]  = 8'd206;
    values[28]  = 8'd209;
    values[29]  = 8'd211;
    values[30]  = 8'd213;
    values[31]  = 8'd216;
    values[32]  = 8'd218;
    values[33]  = 8'd220;
    values[34]  = 8'd222;
    values[35]  = 8'd224;
    values[36]  = 8'd226;
    values[37]  = 8'd228;
    values[38]  = 8'd230;
    values[39]  = 8'd232;
    values[40]  = 8'd234;
    values[41]  = 8'd235;
    values[42]  = 8'd237;
    values[43]  = 8'd239;
    values[44]  = 8'd240;
    values[45]  = 8'd241;
    values[46]  = 8'd243;
    values[47]  = 8'd244;
    values[48]  = 8'd245;
    values[49]  = 8'd246;
    values[50]  = 8'd248;
    values[51]  = 8'd249;
    values[52]  = 8'd250;
    values[53]  = 8'd250;
    values[54]  = 8'd251;
    values[55]  = 8'd252;
    values[56]  = 8'd253;
    values[57]  = 8'd253;
    values[58]  = 8'd254;
    values[59]  = 8'd254;
    values[60]  = 8'd254;
    values[61]  = 8'd255;
    values[62]  = 8'd255;
    values[63]  = 8'd255;
    values[64]  = 8'd255;
    values[65]  = 8'd255;
    values[66]  = 8'd255;
    values[67]  = 8'd255;
    values[68]  = 8'd254;
    values[69]  = 8'd254;
    values[70]  = 8'd254;
    values[71]  = 8'd253;
    values[72]  = 8'd253;
    values[73]  = 8'd252;
    values[74]  = 8'd251;
    values[75]  = 8'd250;
    values[76]  = 8'd250;
    values[77]  = 8'd249;
    values[78]  = 8'd248;
    values[79]  = 8'd246;
    values[80]  = 8'd245;
    values[81]  = 8'd244;
    values[82]  = 8'd243;
    values[83]  = 8'd241;
    values[84]  = 8'd240;
    values[85]  = 8'd239;
    values[86]  = 8'd237;
    values[87]  = 8'd235;
    values[88]  = 8'd234;
    values[89]  = 8'd232;
    values[90]  = 8'd230;
    values[91]  = 8'd228;
    values[92]  = 8'd226;
    values[93]  = 8'd224;
    values[94]  = 8'd222;
    values[95]  = 8'd220;
    values[96]  = 8'd218;
    values[97]  = 8'd216;
    values[98]  = 8'd213;
    values[99]  = 8'd211;
    values[100] = 8'd209;
    values[101] = 8'd206;
    values[102] = 8'd204;
    values[103] = 8'd201;
    values[104] = 8'd199;
    values[105] = 8'd196;
    values[106] = 8'd193;
    values[107] = 8'd191;
    values[108] = 8'd188;
    values[109] = 8'd185;
    values[110] = 8'd182;
    values[111] = 8'd179;
    values[112] = 8'd177;
    values[113] = 8'd174;
    values[114] = 8'd171;
    values[115] = 8'd168;
    values[116] = 8'd165;
    values[117] = 8'd162;
    values[118] = 8'd159;
    values[119] = 8'd156;
    values[120] = 8'd153;
    values[121] = 8'd150;
    values[122] = 8'd147;
    values[123] = 8'd144;
    values[124] = 8'd140;
    values[125] = 8'd137;
    values[126] = 8'd134;
    values[127] = 8'd131;
    values[128] = 8'd128;
    values[129] = 8'd125;
    values[130] = 8'd122;
    values[131] = 8'd119;
    values[132] = 8'd116;
    values[133] = 8'd112;
    values[134] = 8'd109;
    values[135] = 8'd106;
    values[136] = 8'd103;
    values[137] = 8'd100;
    values[138] = 8'd97;
    values[139] = 8'd94;
    values[140] = 8'd91;
    values[141] = 8'd88;
    values[142] = 8'd85;
    values[143] = 8'd82;
    values[144] = 8'd79;
    values[145] = 8'd77;
    values[146] = 8'd74;
    values[147] = 8'd71;
    values[148] = 8'd68;
    values[149] = 8'd65;
    values[150] = 8'd63;
    values[151] = 8'd60;
    values[152] = 8'd57;
    values[153] = 8'd55;
    values[154] = 8'd52;
    values[155] = 8'd50;
    values[156] = 8'd47;
    values[157] = 8'd45;
    values[158] = 8'd43;
    values[159] = 8'd40;
    values[160] = 8'd38;
    values[161] = 8'd36;
    values[162] = 8'd34;
    values[163] = 8'd32;
    values[164] = 8'd30;
    values[165] = 8'd28;
    values[166] = 8'd26;
    values[167] = 8'd24;
    values[168] = 8'd22;
    values[169] = 8'd21;
    values[170] = 8'd19;
    values[171] = 8'd17;
    values[172] = 8'd16;
    values[173] = 8'd15;
    values[174] = 8'd13;
    values[175] = 8'd12;
    values[176] = 8'd11;
    values[177] = 8'd10;
    values[178] = 8'd8;
    values[179] = 8'd7;
    values[180] = 8'd6;
    values[181] = 8'd6;
    values[182] = 8'd5;
    values[183] = 8'd4;
    values[184] = 8'd3;
    values[185] = 8'd3;
    values[186] = 8'd2;
    values[187] = 8'd2;
    values[188] = 8'd2;
    values[189] = 8'd1;
    values[190] = 8'd1;
    values[191] = 8'd1;
    values[192] = 8'd1;
    values[193] = 8'd1;
    values[194] = 8'd1;
    values[195] = 8'd1;
    values[196] = 8'd2;
    values[197] = 8'd2;
    values[198] = 8'd2;
    values[199] = 8'd3;
    values[200] = 8'd3;
    values[201] = 8'd4;
    values[202] = 8'd5;
    values[203] = 8'd6;
    values[204] = 8'd6;
    values[205] = 8'd7;
    values[206] = 8'd8;
    values[207] = 8'd10;
    values[208] = 8'd11;
    values[209] = 8'd12;
    values[210] = 8'd13;
    values[211] = 8'd15;
    values[212] = 8'd16;
    values[213] = 8'd17;
    values[214] = 8'd19;
    values[215] = 8'd21;
    values[216] = 8'd22;
    values[217] = 8'd24;
    values[218] = 8'd26;
    values[219] = 8'd28;
    values[220] = 8'd30;
    values[221] = 8'd32;
    values[222] = 8'd34;
    values[223] = 8'd36;
    values[224] = 8'd38;
    values[225] = 8'd40;
    values[226] = 8'd43;
    values[227] = 8'd45;
    values[228] = 8'd47;
    values[229] = 8'd50;
    values[230] = 8'd52;
    values[231] = 8'd55;
    values[232] = 8'd57;
    values[233] = 8'd60;
    values[234] = 8'd63;
    values[235] = 8'd65;
    values[236] = 8'd68;
    values[237] = 8'd71;
    values[238] = 8'd74;
    values[239] = 8'd77;
    values[240] = 8'd79;
    values[241] = 8'd82;
    values[242] = 8'd85;
    values[243] = 8'd88;
    values[244] = 8'd91;
    values[245] = 8'd94;
    values[246] = 8'd97;
    values[247] = 8'd100;
    values[248] = 8'd103;
    values[249] = 8'd106;
    values[250] = 8'd109;
    values[251] = 8'd112;
    values[252] = 8'd116;
    values[253] = 8'd119;
    values[254] = 8'd122;
    values[255] = 8'd125;
  end
  // At each rising edge of clk, y takes the value for x.
  // On reset, y goes back to 0, as at the start.
  // values stays as it is.
  always @(posedge clk) begin
    if (reset) y <= 8'd0;
    else y <= values[x];
  end
endmodule
// ---- End Open Logix Wizard (#9407) ----

// ---- Begin Open Logix Wizard ----
// To change this code, open it in its Wizard again, with the values below.
// {
//   "wizard": "rgb_led",
//   "version": 2,
//   "parameters": {
//     "module_name": "rgb_led_driver",
//     "clock_mhz": 12.0,
//     "bits": 8,
//     "dimming": "thirtysecond",
//     "current": "ma2",
//     "active": "low"
//   }
// }
// RGB LED: red, green and blue each from 0 (off) to 255 (brightest).
// - Set red, green and blue at any time.
// - Each color is lit by PWM at 1.4648 kHz, too fast to see.
// - Its brightest is 1/32 of full: 255 lights a color 3.1% of the time.
// - The FPGA's RGB LED driver limits each color to 2 mA.
// - Every color is off at power-up and while reset is 1.
module rgb_led_driver (
    input  wire       clk,    // 12 MHz
    input  wire       reset,  // 1: every color off
    input  wire [7:0] red,    // Red's brightness
    input  wire [7:0] green,  // Green's brightness
    input  wire [7:0] blue,   // Blue's brightness
    output wire [2:0] led     // The LED: [0] red, [1] green, [2] blue
);
  // count counts clock cycles from 0 to 8191, then overflows back to 0.
  // Each time round is one PWM period.
  // A color is lit while its brightness is more than count.
  // count has 5 bits more than a brightness, for the dimming.
  // So even the brightest is lit only about 1/32 of the time.
  // Reset brings count back to 0.
  reg [12:0] count = 13'd0;
  always @(posedge clk) begin
    if (reset) count <= 13'd0;
    else count <= count + 13'd1;
  end
  // Each brightness with 0s added on top, to count's width.
  // {a, b} joins bits, b lowest.
  wire [12:0] red_wide = {5'd0, red};
  wire [12:0] green_wide = {5'd0, green};
  wire [12:0] blue_wide = {5'd0, blue};
  // lit holds a 1 for each color that is lit: [0] red, [1] green, [2] blue.
  // It's set on every clock cycle, from each brightness and count.
  // {a, b, c} joins bits, c lowest.
  // Reset turns every color off.
  reg  [ 2:0] lit = 3'd0;
  always @(posedge clk) begin
    if (reset) lit <= 3'd0;
    else lit <= {blue_wide > count, green_wide > count, red_wide > count};
  end
`ifdef SYNTHESIZE
  // The LED's pads can only be driven through the FPGA's RGB LED driver.
  // It pulls a color's pad to 0, lighting it, while its bit of lit is 1.
  // It lets at most 2 mA through each color.
  SB_RGBA_DRV #(
      .CURRENT_MODE("0b1"),
      .RGB0_CURRENT("0b000001"),
      .RGB1_CURRENT("0b000001"),
      .RGB2_CURRENT("0b000001")
  ) driver (
      .CURREN  (1'b1),
      .RGBLEDEN(1'b1),
      .RGB0PWM (lit[1]),
      .RGB1PWM (lit[0]),
      .RGB2PWM (lit[2]),
      .RGB0    (led[1]),
      .RGB1    (led[0]),
      .RGB2    (led[2])
  );
`else
  // Simulation only: the simulator has no model of the driver.
  // So this gives the pads the levels the driver gives them.
  assign led = ~lit;
`endif
endmodule
// ---- End Open Logix Wizard (#6ffd) ----
