// Turns on LED 15 and turns off the others.
module main (
    output [15:0] ld  // Active high.
);

  // Turn on ld[15] only.
  assign ld = 16'h8000;

endmodule
