// Turns on all the LEDs of the Go Board.
module main (
    output [3:0] led  // Active high.
);

  // Turn on all the LEDs.
  assign led = {4{1'b1}};

endmodule
