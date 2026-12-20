// The USB serial port, on the micro-USB port's pins: usb_cdc, a USB serial
// (CDC) device in Verilog by ulixxe, and the FPGA's I/O cells for its pins.
//
// usb_cdc's files (usb_cdc.v, sie.v, phy_rx.v, phy_tx.v, ctrl_endp.v,
// bulk_endp.v, in_fifo.v and out_fifo.v) are ulixxe's, unchanged, from
// https://github.com/ulixxe/usb_cdc at commit 6798bf4 (MIT license, see
// LICENSE.usb_cdc). This file follows its TinyFPGA-BX example.

module usb_serial #(
    parameter [15:0] VENDOR_ID  = 16'h1209,  // The computer tells devices
    parameter [15:0] PRODUCT_ID = 16'h0002   // apart by these.
) (
    input        clk_48mhz,  // 48 MHz, for the USB
    input        ready,      // 1 once clk_48mhz is steady
    input        app_clk,    // 12 MHz: the clock of the byte streams below
    inout        usb_dp,     // USB data lines
    inout        usb_dn,
    output       usb_pull_up, // USB pull-up, active high: tells the computer a device is there
    // From the computer, as in app.v.
    output [7:0] rx_data,
    output       rx_valid,
    input        rx_ready,
    // To the computer, as in app.v.
    input  [7:0] tx_data,
    input        tx_valid,
    output       tx_ready,
    output       connected   // 1 once the computer has set the port up
);

  wire dp_rx, dn_rx, dp_tx, dn_tx, tx_en, dp_pu;
  wire [10:0] frame;  // unused

  usb_cdc #(
      .VENDORID              (VENDOR_ID),
      .PRODUCTID             (PRODUCT_ID),
      .CHANNELS              (1),
      .IN_BULK_MAXPACKETSIZE (8),
      .OUT_BULK_MAXPACKETSIZE(8),
      .BIT_SAMPLES           (4),
      .USE_APP_CLK           (1),
      .APP_CLK_FREQ          (12)
  ) usb_cdc_i (
      .clk_i       (clk_48mhz),
      .rstn_i      (ready),
      .app_clk_i   (app_clk),
      .out_data_o  (rx_data),
      .out_valid_o (rx_valid),
      .out_ready_i (rx_ready),
      .in_data_i   (tx_data),
      .in_valid_i  (tx_valid),
      .in_ready_o  (tx_ready),
      .frame_o     (frame),
      .configured_o(connected),
      .dp_pu_o     (dp_pu),
      .tx_en_o     (tx_en),
      .dp_tx_o     (dp_tx),
      .dn_tx_o     (dn_tx),
      .dp_rx_i     (dp_rx),
      .dn_rx_i     (dn_rx)
  );

  // The data lines: driven while usb_cdc sends, read otherwise, with the
  // FPGA's own pull-up off. SB_IO, the iCE40's I/O cell, rather than plain
  // Verilog's 1'bz, which yosys builds only with a warning.
  SB_IO #(
      .PIN_TYPE(6'b101001),
      .PULLUP  (1'b0)
  ) io_dp (
      .PACKAGE_PIN      (usb_dp),
      .OUTPUT_ENABLE    (tx_en),
      .D_OUT_0          (dp_tx),
      .D_IN_0           (dp_rx),
      .D_OUT_1          (1'b0),
      .D_IN_1           (),
      .CLOCK_ENABLE     (1'b0),
      .LATCH_INPUT_VALUE(1'b0),
      .INPUT_CLK        (1'b0),
      .OUTPUT_CLK       (1'b0)
  );
  SB_IO #(
      .PIN_TYPE(6'b101001),
      .PULLUP  (1'b0)
  ) io_dn (
      .PACKAGE_PIN      (usb_dn),
      .OUTPUT_ENABLE    (tx_en),
      .D_OUT_0          (dn_tx),
      .D_IN_0           (dn_rx),
      .D_OUT_1          (1'b0),
      .D_IN_1           (),
      .CLOCK_ENABLE     (1'b0),
      .LATCH_INPUT_VALUE(1'b0),
      .INPUT_CLK        (1'b0),
      .OUTPUT_CLK       (1'b0)
  );

  // The pull-up: 1 while usb_cdc wants the computer to see the device.
  assign usb_pull_up = dp_pu;

endmodule
