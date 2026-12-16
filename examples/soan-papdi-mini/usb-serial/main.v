// USB serial for the Soan-Papdi-Mini: a starting point for designs that talk
// to the PC over the board's own USB connector.
//
// Upload it, then open the board's serial port (any speed). What you type
// comes back in upper case, and r, g and b switch the LED's colors. The LED
// also shows a dim blue until the PC has recognized the board.
//
// Write your design in app.v. This file connects it to the board.
//
// The first upload needs the board's buttons, as usual. After that, this
// design can restart the board in its bootloader itself:
//   dfu-util -d 1209:0002 -e     (or type Ctrl-D in the serial terminal)
// A design without spm_shell in it needs the buttons again.
//
// spm_shell.v and spm_shell_core.v add the restart to usb_cdc, a USB serial
// port in Verilog by Ulixxe (MIT license, see LICENSE.usb_cdc). Together they
// use about a third of the FPGA. They run at 48 MHz, but most of their
// registers change only every fourth cycle, which the timing report doesn't
// know: it can show less than 48 MHz for clk48 although the design works.

module main (
    input        clk,     // 12 MHz clock
    inout        usb_dp,  // USB data lines
    inout        usb_dn,
    output       usb_pu,  // USB pull-up: tells the PC that a device is there
    output [2:0] rgb_led  // RGB LED, each color lit when 0: [0] blue, [1] red, [2] green
);

  wire app_clk, rst_n, connected, reboot;
  wire [7:0] rx_data, tx_data;
  wire rx_valid, rx_ready, tx_valid, tx_ready;
  wire [2:0] led;

  app app_i (
      .clk     (app_clk),
      .rst_n   (rst_n),
      .rx_data (rx_data),
      .rx_valid(rx_valid),
      .rx_ready(rx_ready),
      .tx_data (tx_data),
      .tx_valid(tx_valid),
      .tx_ready(tx_ready),
      .led     (led),
      .reboot  (reboot)
  );

  // Blue also shows "not connected yet".
  wire red_on = led[0];
  wire green_on = led[1];
  wire blue_on = led[2] || !connected;

`ifdef SYNTHESIZE
  // 12 MHz for app.v, made from the USB part's 48 MHz clock.
  wire clk48;
  reg [1:0] div = 0;
  always @(posedge clk48) div <= div + 1'b1;
  assign app_clk = div[1];

  spm_shell #(
      .USE_APP_CLK(1)
  ) shell (
      .clk12         (clk),
      .usb_dp        (usb_dp),
      .usb_dn        (usb_dn),
      .usb_pu        (usb_pu),
      .clk48         (clk48),
      .rst_n         (rst_n),
      .usb_configured(connected),
      .app_clk       (app_clk),
      .req_dfu       (reboot),
      .cdc_rx_data   (rx_data),
      .cdc_rx_valid  (rx_valid),
      .cdc_rx_ready  (rx_ready),
      .cdc_tx_data   (tx_data),
      .cdc_tx_valid  (tx_valid),
      .cdc_tx_ready  (tx_ready)
  );

  SB_RGBA_DRV #(
      .CURRENT_MODE("0b1"),       // half current mode
      .RGB0_CURRENT("0b000001"),  // 2 mA
      .RGB1_CURRENT("0b000001"),  // 2 mA
      .RGB2_CURRENT("0b000001")   // 2 mA
  ) led_driver (
      .CURREN  (1'b1),
      .RGBLEDEN(1'b1),
      .RGB0PWM (blue_on),
      .RGB1PWM (red_on),
      .RGB2PWM (green_on),
      .RGB0    (rgb_led[0]),
      .RGB1    (rgb_led[1]),
      .RGB2    (rgb_led[2])
  );
`else
  // Simulation only: no USB. The testbench plays the PC and drives these.
  reg [7:0] pc_data = 0;
  reg pc_valid = 0, pc_ready = 1, pc_connected = 0, pc_rst_n = 0;
  assign app_clk   = clk;
  assign rst_n     = pc_rst_n;
  assign connected = pc_connected;
  assign rx_data   = pc_data;
  assign rx_valid  = pc_valid;
  assign tx_ready  = pc_ready;
  assign usb_pu    = 1'b1;
  assign rgb_led   = ~{green_on, red_on, blue_on};
`endif

endmodule
