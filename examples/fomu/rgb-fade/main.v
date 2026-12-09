// rgb-fade for the Fomu: fades the RGB LED in and out, one color at
// a time: red, then green, then blue, then red again. Each color rises
// from off to its highest brightness and falls back to off, and the LED
// moves to the next color each time it's off. Red and green, which look
// brighter at the same power, go less high than blue, so the three look
// alike. The fade follows a 2.5 gamma curve (gamma.v), so it looks even
// to the eye from off to the top.
//
// Try it: Upload, and watch the RGB LED fade in and out, red, then green,
// then blue. Run Tests checks the design and the gamma table; Simulate
// shows the PWM and the fade.

// The LED is switched with 12-bit pulse width modulation: on for 'duty'
// of every 4096 clocks, about 11,719 times a second, far too fast to
// see. STEP sets the speed: the fade moves one step every STEP clocks,
// 4,094 steps up and down per color. With the default STEP = 46898 and
// the 48 MHz clock, each color rises and falls in about 4 seconds. The
// testbench uses a small STEP to run quickly.
//
// RED_MAX, GREEN_MAX and BLUE_MAX are each color's highest brightness, in
// PWM steps out of 4096: 2048 is 50%, 1024 is 25%. Tune red and green by
// eye until they look as bright as blue. To look X times as bright, all
// three take X^2.5 times the power (the gamma): 0.75^2.5 = 0.49 times
// the power looks 25% dimmer.
module main #(
    parameter integer STEP = 46898,
    parameter [11:0] RED_MAX = 121,
    parameter [11:0] GREEN_MAX = 76,
    parameter [11:0] BLUE_MAX = 243
) (
    input        clki,  // 48 MHz clock
    output [2:0] rgb,   // RGB LED: [0] red, [1] green, [2] blue, lit when 0.
    output       usb_dp,  // Held low: disconnects the board from USB.
    output       usb_dn,  // Held low: disconnects the board from USB.
    output       usb_dp_pu  // Held low: disconnects the board from USB.
);

  // Held low: disconnects the board from the computer's USB, which would
  // otherwise try to talk to a design without a USB stack.
  assign usb_dp = 1'b0;
  assign usb_dn = 1'b0;
  assign usb_dp_pu = 1'b0;

  // The PWM counter: the LED is on while it's below the duty.
  reg [11:0] pwm = 0;

  // Counts the clocks of a fade step, from 0 to STEP - 1.
  localparam integer TW = $clog2(STEP);
  localparam integer LAST = STEP - 1;
  reg  [TW-1:0] timer = 0;
  wire          step = timer == LAST[TW-1:0];

  // How far the fade is, from 0 (off) to 2047 (the top), whether it's
  // rising or falling, and the color: 0 red, 1 green, 2 blue.
  reg [10:0] fade = 0;
  reg        rising = 1;
  reg [ 1:0] color = 0;

  always @(posedge clki) begin
    pwm   <= pwm + 1;
    timer <= step ? 0 : timer + 1;
    // Once every STEP clocks, one step up or down.
    if (step) begin
      if (rising) begin
        fade <= fade + 1;
        if (fade == 2046) rising <= 0;
      end else begin
        fade <= fade - 1;
        // Off again: rise again, in the next color.
        if (fade == 1) begin
          rising <= 1;
          color  <= (color == 2) ? 2'd0 : color + 2'd1;
        end
      end
    end
  end

  // The gamma function: its input is the fade's top 8 bits (0 to 255),
  // its output the brightness on the gamma curve (0 to 4095), one clock
  // later. Simulate shows both as lines.
  wire [ 7:0] gamma_in = fade[10:3];
  wire [11:0] gamma_out;
  gamma gamma_table (
      .clk  (clki),
      .index(gamma_in),
      .value(gamma_out)
  );

  // The color's highest brightness, and the duty: the gamma function's
  // output scaled to it, so at the top it's the color's highest.
  wire [11:0] color_max = (color == 0) ? RED_MAX :
                          (color == 1) ? GREEN_MAX : BLUE_MAX;
  // The multiplication. At the Fomu's 48 MHz, a multiplication built from
  // logic cells is too slow for one clock, so the build uses one of the
  // FPGA's hardware multipliers; Simulate uses the plain multiplication.
  wire [31:0] product;
`ifdef SYNTHESIZE
  SB_MAC16 #(
      .TOPOUTPUT_SELECT(2'b11),  // the multiplier's output, not registered
      .BOTOUTPUT_SELECT(2'b11)
  ) multiplier (
      .CLK(clki),
      .CE(1'b1),
      .A({4'd0, gamma_out}),
      .B({4'd0, color_max}),
      .C(16'd0),
      .D(16'd0),
      .AHOLD(1'b0),
      .BHOLD(1'b0),
      .CHOLD(1'b0),
      .DHOLD(1'b0),
      .IRSTTOP(1'b0),
      .IRSTBOT(1'b0),
      .ORSTTOP(1'b0),
      .ORSTBOT(1'b0),
      .OLOADTOP(1'b0),
      .OLOADBOT(1'b0),
      .ADDSUBTOP(1'b0),
      .ADDSUBBOT(1'b0),
      .OHOLDTOP(1'b0),
      .OHOLDBOT(1'b0),
      .CI(1'b0),
      .ACCUMCI(1'b0),
      .SIGNEXTIN(1'b0),
      .O(product),
      .CO(),
      .ACCUMCO(),
      .SIGNEXTOUT()
  );
`else
  assign product = gamma_out * color_max;
`endif
  // A register, one clock behind: the long path from the gamma table
  // through the multiplication ends here, so the clock speed the build
  // reports counts it, and a debug build that watches the LED nets reports
  // the same speed.
  reg [11:0] duty = 12'd0;
  always @(posedge clki) duty <= product[23:12];  // gamma_out * color_max / 4096

  // Each color's PWM: on while the counter is below the duty, in the
  // fade's color only.
  wire on = pwm < duty;
  wire red_on = on && color == 0;
  wire green_on = on && color == 1;
  wire blue_on = on && color == 2;

  // The RGB LED driver. The board wires the LED to the driver's pads:
  // red to RGB1, green to RGB2, blue to RGB0.
  // A PWM input of 1 lights that color; the pads sink the lowest current,
  // 2 mA, plenty for an indicator LED.
`ifdef SYNTHESIZE
  SB_RGBA_DRV #(
      .CURRENT_MODE("0b1"),  // Half current: the lowest settings.
      .RGB0_CURRENT("0b000001"),
      .RGB1_CURRENT("0b000001"),
      .RGB2_CURRENT("0b000001")
  ) rgb_driver (
      .CURREN  (1'b1),  // Current reference on.
      .RGBLEDEN(1'b1),  // Driver on.
      .RGB0PWM (blue_on),
      .RGB1PWM (red_on),
      .RGB2PWM (green_on),
      .RGB0    (rgb[2]),
      .RGB1    (rgb[0]),
      .RGB2    (rgb[1])
  );
`else
  // Simulation only: each pad low (lit) while its color's PWM is 1.
  assign rgb = ~{blue_on, green_on, red_on};
`endif

endmodule
