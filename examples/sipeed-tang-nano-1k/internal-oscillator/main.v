// Internal oscillator, for the Sipeed Tang Nano 1k: the LED blinks once a
// second from the FPGA's own oscillator, with no clock from the board.
//
// The oscillator is only approximate, so a blink is a little shorter or longer
// than a second, depending on your FPGA.
//
// The oscillator is in wizards.sv, made by the Internal Oscillator Wizard. To
// change its frequency, open that file, then set OSCILLATOR_HALF below to
// match.

module main #(
    // Clock cycles in half a blink, half a second.
    parameter OSCILLATOR_HALF = 6_250_000  // At 12.5 MHz
) (
    output led_r  // LED, lit when 0
);

  // The FPGA's own oscillator.
  wire oscillator_clk;
  oscillator oscillator_i (.clk(oscillator_clk));

  // Changes every half second, by the oscillator.
  reg [22:0] oscillator_count = 23'd0;
  reg oscillator_blink = 1'b0;
  always @(posedge oscillator_clk) begin
    if (oscillator_count == OSCILLATOR_HALF - 1) begin
      oscillator_count <= 23'd0;
      oscillator_blink <= !oscillator_blink;
    end else begin
      oscillator_count <= oscillator_count + 1'b1;
    end
  end

  // The LED. It lights at 0, so the bit is inverted.
  assign led_r = !oscillator_blink;

endmodule
