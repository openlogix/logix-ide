// Your design goes here: it gets a 12 MHz clock and a serial port to the PC.
//
// As it stands, it sends back each character you type, letters in upper case,
// and r, g and b switch the LED's red, green and blue on and off. Ctrl-D
// restarts the board in its bootloader, ready for an upload.
//
// The serial port is two byte streams. A byte moves in a clock cycle in which
// valid and ready are both 1:
//   rx: from the PC. rx_data holds a byte while rx_valid is 1; set rx_ready to take it.
//   tx: to the PC. Put a byte on tx_data, set tx_valid, and hold both until tx_ready is 1.

module app (
    input            clk,       // 12 MHz clock
    input            rst_n,     // 0 until the clocks are stable
    input      [7:0] rx_data,
    input            rx_valid,
    output           rx_ready,
    output reg [7:0] tx_data,
    output reg       tx_valid,
    input            tx_ready,
    output reg [2:0] led,       // [0] red, [1] green, [2] blue, each lit when 1
    output reg       reboot     // 1: restart in the bootloader
);

  // Take a new byte only when the last answer has gone.
  assign rx_ready = !tx_valid;

  wire lower = (rx_data >= "a") && (rx_data <= "z");

  always @(posedge clk) begin
    if (!rst_n) begin
      tx_data  <= 8'd0;
      tx_valid <= 1'b0;
      led      <= 3'b000;
      reboot   <= 1'b0;
    end else begin
      if (tx_valid && tx_ready) tx_valid <= 1'b0;
      if (rx_valid && rx_ready) begin
        tx_data  <= lower ? rx_data - 8'h20 : rx_data;
        tx_valid <= 1'b1;
        case (rx_data)
          "r": led[0] <= !led[0];
          "g": led[1] <= !led[1];
          "b": led[2] <= !led[2];
          8'h04: reboot <= 1'b1;  // Ctrl-D
          default: ;
        endcase
      end
    end
  end

endmodule
