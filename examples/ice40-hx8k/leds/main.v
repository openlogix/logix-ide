// Turns on all the LEDs of the iCE40-HX8K Breakout board.
module main (
    output [7:0] led  // Active high.
);

  // Turn on all the LEDs.
  assign led = {8{1'b1}};

endmodule
