// RGB LED colors, on the Fomu: the RGB LED shows red, then green, then blue, then goes off, about
// 1.4 seconds each, and starts again, through the FPGA's RGB LED driver. It shows that each color
// of the LED works and is wired where the board says.

module main #(
    // The timer's width, without the step's 2 bits: the smallest N with 2^N at least the clock's
    // frequency (48 MHz), so each step lasts 67,108,864 clock cycles, about 1.4 seconds.
    parameter N = 26
) (
    input        clki,      // 48 MHz clock
    output [2:0] rgb,       // RGB LED: [0] red, [1] green, [2] blue, each lit when 0
    output       usb_dp,    // held low (see below)
    output       usb_dn,    // held low (see below)
    output       usb_dp_pu  // held low (see below)
);

  // The timer: a free-running counter of clock cycles. It wraps around to 0
  // after the last step, and the steps start again.
  reg [N+1:0] counter = 0;

  always @(posedge clki) begin
    counter <= counter + 1'b1;
  end

  // The step: the counter's top 2 bits, 0 red, 1 green, 2 blue, 3 off.
  wire [1:0] step = counter[N+1:N];

  // Each color is lit alone in its step.
  wire red_on = (step == 2'd0);
  wire green_on = (step == 2'd1);
  wire blue_on = (step == 2'd2);

  // The LED is wired to the FPGA's RGB LED driver (SB_RGBA_DRV), which
  // sinks a set current through each color while its PWM input is 1, so
  // the LED needs no resistors. Half current mode and the lowest current,
  // 2 mA per color: bright enough, and easy on the eyes.
`ifdef SYNTHESIZE
  SB_RGBA_DRV #(
      .CURRENT_MODE("0b1"),       // half current mode
      .RGB0_CURRENT("0b000001"),  // 2 mA
      .RGB1_CURRENT("0b000001"),  // 2 mA
      .RGB2_CURRENT("0b000001")   // 2 mA
  ) led_driver (
      .CURREN  (1'b1),  // turn the driver's current source on
      .RGBLEDEN(1'b1),  // and its outputs
      .RGB0PWM (green_on),
      .RGB1PWM (red_on),
      .RGB2PWM (blue_on),
      .RGB0    (rgb[1]),  // pad RGB0: green
      .RGB1    (rgb[0]),  // pad RGB1: red
      .RGB2    (rgb[2])   // pad RGB2: blue
  );
`else
  // Simulation only: the simulator has no model of the driver. It pulls a
  // color's pin to 0, lighting it, while that color's PWM input is 1.
  assign rgb = ~{blue_on, green_on, red_on};
`endif

  // usb_dp: held low. Disconnects the board from the computer's USB, which would otherwise try to
  // talk to a design without a USB stack.
  assign usb_dp = 1'b0;
  // usb_dn: held low. Disconnects the board from the computer's USB, which would otherwise try to
  // talk to a design without a USB stack.
  assign usb_dn = 1'b0;
  // usb_dp_pu: held low. Disconnects the board from the computer's USB, which would otherwise try
  // to talk to a design without a USB stack.
  assign usb_dp_pu = 1'b0;

endmodule
