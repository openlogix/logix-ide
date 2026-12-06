// Hello world example for the Alhambra II board. Turns on
// led[0] and turns off the other LEDs.

module main (
    output [7:0] led  // led[0] is on, the rest are off. Active high.
);

  // led[0] on, the other LEDs off.
  assign led = 8'b0000_0001;

endmodule
