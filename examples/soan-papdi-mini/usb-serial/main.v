// USB serial for the Soan-Papdi-Mini: your design talks to the computer
// over the board's USB-C port, which is wired straight to the FPGA. The
// board's DFU bootloader uses the same port for uploads; once your design
// runs, the port is its serial port.
//
// Try it: Upload, with the board in its bootloader mode. Once the design
// runs, open the Serial Monitor and pick the board's port in its menu (any
// speed: the port is USB, not a real UART). What you type comes back in
// upper case, and r, g and b switch the LED's red, green and blue. The LED
// shows blue until the computer has recognized the port. To upload again,
// type Ctrl-D in the Serial Monitor: the board restarts in its bootloader,
// and Upload works without the button. (A design without this, such as
// blinky, needs the board's bootloader mode again.)
//
// Write your design in app.v. This file connects it to the board:
// - pll_48mhz (wizards.sv, made by the PLL Wizard) makes 48 MHz from the
//   board's 12 MHz clock, for the USB.
// - usb_serial (usb_serial.v) is the USB serial port, on the USB-C port's
//   pins, with the USB core it uses (ulixxe's usb_cdc).
// - SB_WARMBOOT restarts the FPGA from another image in the flash: the
//   board's DFU bootloader is image 1.
//
// The build report gives the 48 MHz clock a max clock of about 25 MHz,
// below the 48 MHz it runs at, and it still works. usb_cdc updates its
// protocol logic only once every 4 cycles of that clock (its clk_gate), so
// its slowest path, about 39 ns, has 4 cycles (83 ns) to settle. The timing
// analysis doesn't know that and counts it as one cycle.

module main (
    input        clk,          // 12 MHz clock
    inout        usb_dp,       // USB-C data lines
    inout        usb_dn,
    output       usb_pull_up,  // USB-C pull-up, active high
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
  wire restart;
  app app_i (
      .clk     (app_clk),
      .reset   (app_reset),
      .rx_data (rx_data),
      .rx_valid(rx_valid),
      .rx_ready(rx_ready),
      .tx_data (tx_data),
      .tx_valid(tx_valid),
      .tx_ready(tx_ready),
      .led     (led),
      .restart (restart)
  );

  // Restart in the bootloader, about 22 ms after Ctrl-D (2^18 cycles of
  // app_clk), so the computer has taken everything sent before it.
  reg [18:0] restart_count = 19'd0;
  always @(posedge app_clk) begin
    if (restart && !restart_count[18]) restart_count <= restart_count + 19'd1;
  end
  wire boot = restart_count[18];

`ifdef SYNTHESIZE
  SB_WARMBOOT warmboot (
      .BOOT(boot),  // 1: restart now
      .S1  (1'b0),  // From image 1, the board's DFU bootloader.
      .S0  (1'b1)
  );
`endif

  // Which colors are lit. Blue also shows "not recognized yet".
  wire red_on = led[0];
  wire green_on = led[1];
  wire blue_on = led[2] || !connected;

  // The RGB LED driver. The board wires the LED to the driver's pads:
  // red to RGB1, green to RGB2, blue to RGB0. A PWM input of 1 lights
  // its color, at the pads' lowest current.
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
      .RGB0    (rgb_led[2]),
      .RGB1    (rgb_led[0]),
      .RGB2    (rgb_led[1])
  );
`else
  // Simulation only: the driver pulls a pad low to light its color.
  assign rgb_led = ~{blue_on, green_on, red_on};
`endif

endmodule
