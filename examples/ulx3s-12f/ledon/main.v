// Turns on LED 0 and turns off the others.
module main (
    output [7:0] led  // Active high.
);

  // Turn on led[0] only.
  assign led = 8'b0000_0001;

endmodule
