// PLL for the Fomu: blinks the RGB LED in green once a second, from a 24
// MHz clock that the FPGA's PLL (phase-locked loop) makes from the board's
// 48 MHz clock.
//
// Upload it to the board and the LED blinks once a second: half a second
// on, half a second off. The blink is timed by counting the PLL's clock,
// so a steady one-second blink shows the PLL makes the frequency it was
// asked for.
//
// The PLL is in pll.v, made by the PLL Wizard. To try the Wizard, put the
// cursor in pll.v and choose Tools > Wizards > Edit Wizard Code, change
// the frequency from 24 MHz to 48 MHz and upload again: the LED blinks
// twice a second, since CLOCKS_PER_BLINK below still counts 24 million
// clocks. Set it to 48_000_000 and the LED blinks once a second again. A
// design's timing constants must always match the clock it runs on.
//
// The RGB LED is on the FPGA's RGB LED driver pads, so it's driven through
// the driver (SB_RGBA_DRV).

module main #(
  // How many cycles of the PLL's clock one blink (on, then off) takes.
  // With the PLL at 24 MHz, 24 million make a blink of one second.
  // Change it with the frequency set in the PLL Wizard, to keep the same
  // blink.
  parameter CLOCKS_PER_BLINK = 24_000_000
) (
  input clki,           // 48 MHz clock.
  output [2:0] rgb,     // RGB LED: [0] red, [1] green, [2] blue, lit when 0.
  output usb_dp,        // Held low: disconnects the board from the computer's USB.
  output usb_dn,        // Held low: disconnects the board from the computer's USB.
  output usb_dp_pu      // Held low: disconnects the board from the computer's USB.
);

  // Held low in every design: they disconnect the board from the computer's
  // USB, which would otherwise try to talk to a design without a USB stack.
  assign usb_dp = 1'b0;
  assign usb_dn = 1'b0;
  assign usb_dp_pu = 1'b0;

  // The PLL, made by the PLL Wizard (pll.v): clk_pll is a 24 MHz clock made
  // from clki, and pll_locked goes high once that clock is stable. Until then
  // the PLL's output may run at the wrong speed.
  wire clk_pll;
  wire pll_locked;
  pll pll_i (
      .clk_in (clki),
      .clk_out(clk_pll),
      .locked (pll_locked)
  );

  // Half a blink: how long the LED stays on, then off.
  localparam HALF_BLINK = CLOCKS_PER_BLINK / 2;

  // The counter's width: just enough bits to count to HALF_BLINK - 1. A
  // narrower counter is smaller and faster.
  localparam WIDTH = $clog2(HALF_BLINK);

  // The counter's last value.
  localparam [31:0] LAST = HALF_BLINK - 1;

  // Counts the PLL's clock cycles, and flips blink every half blink, so
  // blink goes on and off once every CLOCKS_PER_BLINK cycles.
  reg [WIDTH-1:0] count = 0;
  reg blink = 1'b0;

  always @(posedge clk_pll) begin
    if (!pll_locked) begin
      // Until the PLL is locked its clock may be too fast or have glitches,
      // which can upset the counter, so hold it at 0. The blink starts
      // cleanly once the clock is stable.
      count <= 0;
      blink <= 1'b0;
    end else if (count >= LAST[WIDTH-1:0]) begin
      // >= rather than ==: if count ever gets past the end (say, from a
      // glitch), it starts over at the next clock instead of counting on
      // until it wraps around.
      count <= 0;
      blink <= !blink;
    end else begin
      count <= count + 1'b1;
    end
  end

  // Which colors are lit: green while blink is 1.
  wire red_on = 1'b0;
  wire green_on = blink;
  wire blue_on = 1'b0;

  // The RGB LED driver. The board wires red to its RGB1 pad, green to RGB2 and blue to RGB0.
  // A PWM input of 1 lights its color.
`ifdef SYNTHESIZE
  SB_RGBA_DRV #(
    .CURRENT_MODE("0b1"),       // Half current mode.
    .RGB0_CURRENT("0b000001"),  // The lowest current on each pad: bright enough.
    .RGB1_CURRENT("0b000001"),
    .RGB2_CURRENT("0b000001")
  ) driver (
    .CURREN(1'b1),    // Current reference on.
    .RGBLEDEN(1'b1),  // Driver on.
    .RGB0PWM(blue_on),
    .RGB1PWM(red_on),
    .RGB2PWM(green_on),
    .RGB0(rgb[2]),
    .RGB1(rgb[0]),
    .RGB2(rgb[1])
  );
`else
  // Simulation only: the driver pulls a pad low to light its color.
  assign rgb = ~{blue_on, green_on, red_on};
`endif

endmodule
