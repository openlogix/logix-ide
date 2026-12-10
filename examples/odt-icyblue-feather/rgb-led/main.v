`timescale 1ns / 1ps  // for the simulation-only oscillator below

// RGB LED colors, on the ODT_IcyBlue_Feather: the RGB LED shows red, then green, then blue, then
// goes off, about 1.4 seconds each, and starts again, through the FPGA's RGB LED driver. It shows
// that each color of the LED works and is wired where the board says.

module main #(
    // The timer's width, without the step's 2 bits: the smallest N with 2^N at least the clock's
    // frequency (12 MHz), so each step lasts 16,777,216 clock cycles, about 1.4 seconds.
    parameter N = 24
) (
    output [2:0] rgb_led  // RGB LED: [0] red, [1] green, [2] blue, each lit when 0
);

  // The clock: the FPGA's internal oscillator (SB_HFOSC), 48 MHz divided
  // by 4, so 12 MHz. The board has no clock that works as shipped.
  wire clk;

`ifdef SYNTHESIZE
  SB_HFOSC #(
      .CLKHF_DIV("0b10")  // 48 MHz / 4 = 12 MHz
  ) oscillator (
      .CLKHFPU(1'b1),  // power it up
      .CLKHFEN(1'b1),  // and turn its output on
      .CLKHF  (clk),
      // Trim inputs: unused, left unconnected (they act only with
      // CLKHF_TRIM_EN).
      .TRIM0  (),
      .TRIM1  (),
      .TRIM2  (),
      .TRIM3  (),
      .TRIM4  (),
      .TRIM5  (),
      .TRIM6  (),
      .TRIM7  (),
      .TRIM8  (),
      .TRIM9  ()
  );
`else
  // Simulation only: the simulator has no model of the oscillator, so this
  // makes the same 12 MHz clock.
  reg sim_clk = 0;
  always #41.667 sim_clk = ~sim_clk;
  assign clk = sim_clk;
`endif

  // The timer: a free-running counter of clock cycles. It wraps around to 0
  // after the last step, and the steps start again.
  reg [N+1:0] counter = 0;

  always @(posedge clk) begin
    counter <= counter + 1'b1;
  end

  // The step: the counter's top 2 bits, 0 red, 1 green, 2 blue, 3 off.
  wire [1:0] step = counter[N+1:N];

  // Each color is lit alone in its step.
  wire red_on = (step == 2'd0);
  wire green_on = (step == 2'd1);
  wire blue_on = (step == 2'd2);

  // The LED is wired to the FPGA's RGB LED driver (SB_RGB_DRV), which
  // sinks a set current through each color while its PWM input is 1, so
  // the LED needs no resistors. SB_LED_DRV_CUR powers up the driver's
  // current reference. The lowest current, 4 mA per color.
`ifdef SYNTHESIZE
  wire led_power;  // the current reference is up

  SB_LED_DRV_CUR led_current (
      .EN   (1'b1),
      .LEDPU(led_power)
  );

  SB_RGB_DRV #(
      .RGB0_CURRENT("0b000001"),  // 4 mA
      .RGB1_CURRENT("0b000001"),  // 4 mA
      .RGB2_CURRENT("0b000001")   // 4 mA
  ) led_driver (
      .RGBLEDEN(1'b1),       // turn the driver's outputs on
      .RGBPU   (led_power),  // once the current reference is up
      .RGB0PWM (blue_on),
      .RGB1PWM (green_on),
      .RGB2PWM (red_on),
      .RGB0    (rgb_led[2]),  // pad RGB0: blue
      .RGB1    (rgb_led[1]),  // pad RGB1: green
      .RGB2    (rgb_led[0])   // pad RGB2: red
  );
`else
  // Simulation only: the simulator has no model of the driver. It pulls a
  // color's pin to 0, lighting it, while that color's PWM input is 1.
  assign rgb_led = ~{blue_on, green_on, red_on};
`endif

endmodule
