// USB serial for the iCESugar v1.5: your design talks to the computer over
// the board's micro-USB port, which is wired straight to the FPGA. It's a
// second serial port, made by the design, beside the one the board's
// programmer has on its USB-C port.
//
// Try it: Upload, then plug the micro-USB port into the computer too
// (the USB-C cable stays). Open the Serial Monitor and pick the new port in
// its menu (any speed: the port is USB, not a real UART). What you type
// comes back in upper case, and r, g and b switch the LED's red, green and
// blue. The LED shows a dim blue until the computer has recognized the
// port. Leave PMOD1 empty: D+ and D- are also on it.
//
// Write your design in app.v. This file connects it to the board:
// - pll_48mhz (wizards.sv, made by the PLL Wizard) makes 48 MHz from the
//   board's 12 MHz clock, for the USB.
// - usb_serial (usb_serial.v) is the USB serial port, on the micro-USB
//   port's pins, with the USB core it uses (ulixxe's usb_cdc).
//
// The build report gives the 48 MHz clock a max clock of about 25 MHz,
// below the 48 MHz it runs at, and it still works. usb_cdc updates its
// protocol logic only once every 4 cycles of that clock (its clk_gate), so
// its slowest path, about 39 ns, has 4 cycles (83 ns) to settle. The timing
// analysis doesn't know that and counts it as one cycle.

module main (
    input        clk,          // 12 MHz clock
    inout        usb_dp,       // micro-USB data lines
    inout        usb_dn,
    output       usb_pull_up,  // micro-USB pull-up, active high
    output [2:0] rgb_led       // RGB LED: [0] red, [1] green, [2] blue, lit when 0
);

  // 48 MHz for the USB, made by the PLL from the board's 12 MHz clock.
  // pll_48mhz_locked is 1 once that clock is steady.
  wire pll_48mhz_clk_out;
  wire pll_48mhz_locked;
  pll_48mhz pll_48mhz_i (
      .clk_in (clk),
      .clk_out(pll_48mhz_clk_out),
      .locked (pll_48mhz_locked)
  );

  // 12 MHz for app.v: the 48 MHz clock divided by 4, in step with it.
  reg [1:0] divider = 2'd0;
  always @(posedge pll_48mhz_clk_out) divider <= divider + 2'd1;
  wire app_clk = divider[1];

  // app.v's reset: 1 until the 48 MHz clock is steady, in step with app_clk.
  reg [1:0] app_ready = 2'd0;
  always @(posedge app_clk or negedge pll_48mhz_locked) begin
    if (!pll_48mhz_locked) app_ready <= 2'd0;
    else app_ready <= {app_ready[0], 1'b1};
  end
  wire app_reset = !app_ready[1];

  // The USB serial port. 1209:0002 is pid.codes' shared USB ID for testing:
  // get an ID of your own before you give your design to others.
  wire [7:0] rx_data, tx_data;
  wire rx_valid, rx_ready, tx_valid, tx_ready, connected;
  usb_serial #(
      .VENDOR_ID (16'h1209),
      .PRODUCT_ID(16'h0002)
  ) usb_serial_i (
      .clk_48mhz  (pll_48mhz_clk_out),
      .ready      (pll_48mhz_locked),
      .app_clk    (app_clk),
      .usb_dp     (usb_dp),
      .usb_dn     (usb_dn),
      .usb_pull_up(usb_pull_up),
      .rx_data    (rx_data),
      .rx_valid   (rx_valid),
      .rx_ready   (rx_ready),
      .tx_data    (tx_data),
      .tx_valid   (tx_valid),
      .tx_ready   (tx_ready),
      .connected  (connected)
  );

  // Your design.
  wire [2:0] led;
  app app_i (
      .clk     (app_clk),
      .reset   (app_reset),
      .rx_data (rx_data),
      .rx_valid(rx_valid),
      .rx_ready(rx_ready),
      .tx_data (tx_data),
      .tx_valid(tx_valid),
      .tx_ready(tx_ready),
      .led     (led)
  );

  // The LED is very bright, so each lit color is on 1 cycle in 32.
  reg [4:0] dim = 5'd0;
  always @(posedge app_clk) dim <= dim + 5'd1;
  wire lit = dim == 5'd0;

  // Which colors are lit. Blue also shows "not recognized yet".
  wire red_on = lit && led[0];
  wire green_on = lit && led[1];
  wire blue_on = lit && (led[2] || !connected);

  // The RGB LED driver. The board wires the LED to the driver's pads:
  // red to RGB1, green to RGB0, blue to RGB2. A PWM input of 1 lights
  // its color.
`ifdef SYNTHESIZE
  SB_RGBA_DRV #(
      .CURRENT_MODE("0b1"),  // Half current: the lowest settings.
      .RGB0_CURRENT("0b000001"),
      .RGB1_CURRENT("0b000001"),
      .RGB2_CURRENT("0b000001")
  ) rgb_driver (
      .CURREN  (1'b1),  // Current reference on.
      .RGBLEDEN(1'b1),  // Driver on.
      .RGB0PWM (green_on),
      .RGB1PWM (red_on),
      .RGB2PWM (blue_on),
      .RGB0    (rgb_led[1]),
      .RGB1    (rgb_led[0]),
      .RGB2    (rgb_led[2])
  );
`else
  // Simulation only: the driver pulls a pad low to light its color.
  assign rgb_led = ~{blue_on, green_on, red_on};
`endif

endmodule
