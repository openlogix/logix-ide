// Soan Papdi Mini DFU shell: instantiate this in every user design.
// Provides clk48 (PLL from the 12 MHz pad), the USB device on pins 42/38/43 and warmboot-to-bootloader on DFU_DETACH.
//   set_io clk12 35 / usb_dp 42 / usb_dn 38 / usb_pu 43   (see shell/pins_shell.pcf)
// The 12 MHz pad is consumed by the PLL; user logic runs on clk48 (divide it down for slow logic) and should
// use rst_n (low until the PLL has locked, then synchronous to clk48).
module spm_shell #(
    parameter [15:0] VID = 16'h1209,
    parameter [15:0] PID = 16'h0002,
    parameter [1:0]  BOOT_IMAGE = 2'd1,
    parameter        DELAY_BITS = 20,
    parameter        USE_APP_CLK = 0         // 1: cdc_* ports run on app_clk (12 MHz), synchronised inside usb_cdc
)(
    input        clk12,           // pin 35
    inout        usb_dp,          // pin 42
    inout        usb_dn,          // pin 38
    output       usb_pu,          // pin 43
    output       clk48,
    output       rst_n,
    output       usb_configured,
    input        app_clk,         // cdc_* clock when USE_APP_CLK = 1 (tie 0 otherwise)
    input        req_dfu,         // optional: level request "reboot into the bootloader" from user logic
    output [7:0] cdc_rx_data,
    output       cdc_rx_valid,
    input        cdc_rx_ready,
    input  [7:0] cdc_tx_data,
    input        cdc_tx_valid,
    output       cdc_tx_ready
);
    wire lock;
    SB_PLL40_PAD #(
        .DIVR(4'd0), .DIVF(7'd63), .DIVQ(3'd4), .FILTER_RANGE(3'd1),
        .FEEDBACK_PATH("SIMPLE"), .PLLOUT_SELECT("GENCLK"),
        .DELAY_ADJUSTMENT_MODE_FEEDBACK("FIXED"), .DELAY_ADJUSTMENT_MODE_RELATIVE("FIXED"),
        .FDA_FEEDBACK(4'd0), .FDA_RELATIVE(4'd0), .SHIFTREG_DIV_MODE(2'd0), .ENABLE_ICEGATE(1'b0)
    ) pll (
        .PACKAGEPIN(clk12), .PLLOUTGLOBAL(clk48), .PLLOUTCORE(),
        .EXTFEEDBACK(1'b0), .DYNAMICDELAY(8'd0), .BYPASS(1'b0), .RESETB(1'b1),
        .LATCHINPUTVALUE(1'b0), .LOCK(lock), .SDO(), .SDI(1'b0), .SCLK(1'b0)
    );
    assign rst_n = lock;

    wire dp_rx, dn_rx, dp_tx, dn_tx, tx_en, dp_pu, boot;
    wire [1:0] boot_sel;

    spm_shell_core #(.VID(VID), .PID(PID), .BOOT_IMAGE(BOOT_IMAGE), .DELAY_BITS(DELAY_BITS), .USE_APP_CLK(USE_APP_CLK)) core (
        .app_clk(app_clk),
        .clk48(clk48), .rstn(lock),
        .dp_rx(dp_rx), .dn_rx(dn_rx), .dp_tx(dp_tx), .dn_tx(dn_tx), .tx_en(tx_en), .dp_pu(dp_pu),
        .configured(usb_configured), .req_dfu(req_dfu),
        .cdc_rx_data(cdc_rx_data), .cdc_rx_valid(cdc_rx_valid), .cdc_rx_ready(cdc_rx_ready),
        .cdc_tx_data(cdc_tx_data), .cdc_tx_valid(cdc_tx_valid), .cdc_tx_ready(cdc_tx_ready),
        .boot_o(boot), .boot_sel_o(boot_sel)
    );

    SB_IO #(.PIN_TYPE(6'b101001), .PULLUP(1'b0)) io_dp (
        .PACKAGE_PIN(usb_dp), .OUTPUT_ENABLE(tx_en), .D_OUT_0(dp_tx), .D_IN_0(dp_rx),
        .D_OUT_1(1'b0), .D_IN_1(), .CLOCK_ENABLE(1'b0), .LATCH_INPUT_VALUE(1'b0),
        .INPUT_CLK(1'b0), .OUTPUT_CLK(1'b0));
    SB_IO #(.PIN_TYPE(6'b101001), .PULLUP(1'b0)) io_dn (
        .PACKAGE_PIN(usb_dn), .OUTPUT_ENABLE(tx_en), .D_OUT_0(dn_tx), .D_IN_0(dn_rx),
        .D_OUT_1(1'b0), .D_IN_1(), .CLOCK_ENABLE(1'b0), .LATCH_INPUT_VALUE(1'b0),
        .INPUT_CLK(1'b0), .OUTPUT_CLK(1'b0));
    SB_IO #(.PIN_TYPE(6'b101001), .PULLUP(1'b0)) io_pu (
        .PACKAGE_PIN(usb_pu), .OUTPUT_ENABLE(dp_pu), .D_OUT_0(1'b1), .D_IN_0(),
        .D_OUT_1(1'b0), .D_IN_1(), .CLOCK_ENABLE(1'b0), .LATCH_INPUT_VALUE(1'b0),
        .INPUT_CLK(1'b0), .OUTPUT_CLK(1'b0));

    // Warmboot into the bootloader image (select lines constant, BOOT held high)
    SB_WARMBOOT warmboot (.BOOT(boot), .S0(boot_sel[0]), .S1(boot_sel[1]));
endmodule
