// The LEDs show a counter and a button: led[5:0] show the counter's top
// bits, led[6] shows button FIRE1, and led[7] is always on.

// N is the counter width. led[5:0] show its top 6 bits, so led[0]
// toggles every 2^(N-6) clocks. With the default N = 24 and a 25MHz
// clock, that's about every 0.01 seconds. The testbench uses a small N to
// run quickly.
module main #(
    parameter integer N = 24
) (
    input        clk_25mhz,  // 25MHz clock
    input        btn,        // Button FIRE1, active high.
    output [7:0] led,        // Active high.
    output       wifi_gpio0  // Held high, see below.
);

  // Hold the ESP32's GPIO0 high, so it doesn't reset the board.
  assign wifi_gpio0 = 1'b1;

  // Pass the button through a two flip-flop synchronizer.
  reg [1:0] btn_sync = 2'b00;
  always @(posedge clk_25mhz) btn_sync <= {btn_sync[0], btn};

  // The counter. It starts at 0 when the FPGA is configured.
  reg [N-1:0] counter = 0;

  // Count up on every clock.
  always @(posedge clk_25mhz) counter <= counter + 1;

  // Show the counter's top bits, the button, and an always-on LED.
  assign led = {1'b1, btn_sync[1], counter[N-1:N-6]};

endmodule
