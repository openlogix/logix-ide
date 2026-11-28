// One decimal digit of the BCD counter: counts from 0 to 9, then starts
// again. Digits are chained by tick_out of one to tick_in of the next.

module bcd_digit (
  input sys_clk,           // The clock
  input tick_in,           // When 1, count one at the next clock edge
  output tick_out,         // When 1, the next digit counts one (9 to 0)
  output reg [3:0] count = 4'd0  // The digit, 0 to 9
);

  // The next digit counts when this one goes from 9 back to 0.
  assign tick_out = tick_in && count == 4'd9;

  always @(posedge sys_clk) begin
    if (tick_in) begin
      count <= (count == 4'd9) ? 4'd0 : count + 4'd1;
    end
  end

endmodule
