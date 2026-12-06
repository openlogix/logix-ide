// Running lights: one of the 6 LEDs is on at a time, and it moves to the
// next LED every DIV clocks.
module main #(
    // Clocks between steps. 4_500_000 makes 6 steps per second with the
    // 27MHz clock. The testbench uses a small value to run quickly.
    parameter integer DIV = 4_500_000
) (
    input        clk_27mhz,  // 27MHz clock
    output [5:0] leds_n      // Active low.
);

  // Power-on reset: sys_rst is high for the first 3 clocks.
  reg [1:0] rst_cnt = 0;
  wire sys_rst = ~&rst_cnt;
  always @(posedge clk_27mhz) if (sys_rst) rst_cnt <= rst_cnt + 1;

  // Counts clocks from 0 to DIV-1.
  reg [31:0] counter = 32'd0;

  // The LEDs, one-hot. led[0] is on after reset.
  reg [ 5:0] led = 6'd0;

  // Move the lit LED to the next one every DIV clocks.
  always @(posedge clk_27mhz)
    if (sys_rst) begin
      counter <= 32'd0;
      led <= 6'b00_0001;
    end else if (counter == DIV - 1) begin
      counter <= 32'd0;
      led <= {led[4:0], led[5]};
    end else begin
      counter <= counter + 1;
    end

  // The LEDs are active low, so invert them.
  assign leds_n = ~led;

endmodule
