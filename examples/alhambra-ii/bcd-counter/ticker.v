// The ticker of the BCD counter: tick is high for one clock cycle every DIV
// clock cycles.

module ticker #(
  // Clock cycles per tick. main.v sets it.
  parameter integer DIV = 12_000_000
) (
  input sys_clk,      // The clock
  output reg tick = 1'b0  // High for one clock cycle every DIV
);

  // Counts clock cycles, from 0 to DIV - 1, then starts again.
  reg [31:0] counter = 32'd0;

  always @(posedge sys_clk) begin
    if (counter == DIV - 1) begin
      counter <= 32'd0;
      tick <= 1'b1;
    end else begin
      counter <= counter + 1'b1;
      tick <= 1'b0;
    end
  end

endmodule
