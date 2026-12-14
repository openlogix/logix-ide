// PLL for the ULX3S 85K: blinks LED 0 once a second, from a 50 MHz clock
// that the FPGA's PLL (phase-locked loop) makes from the board's 25 MHz
// clock.
//
// Upload it to the board and the LED blinks once a second: half a second
// on, half a second off. The blink is timed by counting the PLL's clock,
// so a steady one-second blink shows the PLL makes the frequency it was
// asked for.
//
// The PLL is in pll.v, made by the PLL Wizard. To try the Wizard, put the
// cursor in pll.v and choose Tools > Wizards > Edit Wizard Code, change
// the frequency from 50 MHz to 100 MHz and upload again: the LED blinks
// twice a second, since CLOCKS_PER_BLINK below still counts 50 million
// clocks. Set it to 100_000_000 and the LED blinks once a second again. A
// design's timing constants must always match the clock it runs on.

module main #(
  // How many cycles of the PLL's clock one blink (on, then off) takes.
  // With the PLL at 50 MHz, 50 million make a blink of one second.
  // Change it with the frequency set in the PLL Wizard, to keep the same
  // blink.
  parameter CLOCKS_PER_BLINK = 50_000_000
) (
  input clk_25mhz,    // 25 MHz clock.
  output [7:0] led,   // 8 LEDs, lit when 1.
  output wifi_gpio0   // Held high: GPIO0 of the board's ESP32 WiFi module.
);

  // Held high in every design: low, it makes the ESP32 reset the board.
  assign wifi_gpio0 = 1'b1;

  // The PLL, made by the PLL Wizard (pll.v): clk_pll is a 50 MHz clock made
  // from clk_25mhz, and pll_locked goes high once that clock is stable. Until then
  // the PLL's output may run at the wrong speed.
  wire clk_pll;
  wire pll_locked;
  pll pll_i (
      .clk_in (clk_25mhz),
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

  // LED 0 is lit while blink is 1; the others stay off.
  assign led = {7'b0000000, blink};

endmodule
