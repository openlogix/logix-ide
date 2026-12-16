// Soan Papdi Mini "DFU shell" core (no vendor primitives, simulates with plain iverilog).
// USB composite device: interface 0 = DFU 1.1 run-time (class FE/01/01, bitWillDetach),
//                       interfaces 1/2 = CDC-ACM serial port (FIFO interface to the user design).
// A host DFU_DETACH (dfu-util -e) makes boot_o go high DETACH_DELAY clk48 cycles after the request's status
// stage was acknowledged; the wrapper connects boot_o/boot_sel_o to SB_WARMBOOT.
module spm_shell_core #(
    parameter [15:0] VID = 16'h1209,
    parameter [15:0] PID = 16'h0002,
    parameter [1:0]  BOOT_IMAGE = 2'd1,     // warmboot image of the bootloader (no2bootloader: 1 = DFU, 2 = app)
    parameter        DELAY_BITS = 20,
    parameter        USE_APP_CLK = 0         // 1: cdc_* ports run on app_clk (12 MHz), synchronised inside usb_cdc        // detach -> warmboot delay = 2^DELAY_BITS clk48 cycles (21.8 ms)
)(
    input        clk48,
    input        rstn,
    // USB pins (via SB_IO in the wrapper)
    input        dp_rx, dn_rx,
    output       dp_tx, dn_tx, tx_en, dp_pu,
    // user side
    output       configured,
    input        app_clk,         // cdc_* clock when USE_APP_CLK = 1 (tie 0 otherwise)
    input        req_dfu,         // user logic may request a reboot into the bootloader (level, >= 1 cycle)
    output [7:0] cdc_rx_data,     // bytes from the host
    output       cdc_rx_valid,
    input        cdc_rx_ready,
    input  [7:0] cdc_tx_data,     // bytes to the host
    input        cdc_tx_valid,
    output       cdc_tx_ready,
    // warmboot
    output       boot_o,
    output [1:0] boot_sel_o
);
    wire detach;
    wire [10:0] frame;

    usb_cdc #(
        .VENDORID(VID), .PRODUCTID(PID),
        .CHANNELS(1), .IN_BULK_MAXPACKETSIZE(8'd8), .OUT_BULK_MAXPACKETSIZE(8'd8),
        .BIT_SAMPLES(4), .USE_APP_CLK(USE_APP_CLK), .APP_CLK_FREQ(12),
        .DFU_RT(1),
        .STR_MANUF("Soan Papdi"),
        .STR_PRODUCT("Soan Papdi Mini (runtime)"),
        .STR_DFU("DFU runtime"),
        .BCD_DEVICE(16'h0100)
    ) u_usb_cdc (
        .clk_i(clk48), .rstn_i(rstn), .app_clk_i(app_clk),
        .out_data_o(cdc_rx_data), .out_valid_o(cdc_rx_valid), .out_ready_i(cdc_rx_ready),
        .in_data_i(cdc_tx_data),  .in_valid_i(cdc_tx_valid),  .in_ready_o(cdc_tx_ready),
        .frame_o(frame), .configured_o(configured), .dfu_detach_o(detach),
        .dp_pu_o(dp_pu), .tx_en_o(tx_en), .dp_tx_o(dp_tx), .dn_tx_o(dn_tx),
        .dp_rx_i(dp_rx), .dn_rx_i(dn_rx)
    );

    // detach -> delay -> warmboot request (select lines are constant, so they are stable before BOOT)
    reg [DELAY_BITS:0] cnt;
    always @(posedge clk48 or negedge rstn)
        if (!rstn)                      cnt <= 0;
        else if ((detach | req_dfu) & ~cnt[DELAY_BITS]) cnt <= cnt + 1'b1;
    assign boot_o     = cnt[DELAY_BITS];
    assign boot_sel_o = BOOT_IMAGE;
endmodule
