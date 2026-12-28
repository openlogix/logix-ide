// Testbench for internal-oscillator: with 4 clock cycles in half a blink, the
// LED is off for 4 cycles of its own clock, then on for 4.
//
// The oscillator comes from wizards.sv, which in simulation makes an ideal
// clock of its frequency.

`timescale 1ns / 1ps

// Reports a failed check with the actual and expected values. Not fatal.
`define EXPECT_EQ(value, wanted) if ((value) !== (wanted)) $error( \
  "%s is %0h, expected %0h", `"value`", (value), (wanted));

module main_tb;

  // The design's ports.
  wire [2:0] rgb_led;

  // Tiny counts, so the simulation is short.
  main #(.OSCILLATOR_HALF(4)) dut (.rgb_led(rgb_led));

  initial begin
    $dumpvars(0, main_tb);

    // Green is off for 4 cycles of its clock, then on for 4, then off.
    #1;
    `EXPECT_EQ(rgb_led[1], 1'b1)
    repeat (4) @(posedge dut.oscillator_clk);
    #1;
    `EXPECT_EQ(rgb_led[1], 1'b0)
    repeat (4) @(posedge dut.oscillator_clk);
    #1;
    `EXPECT_EQ(rgb_led[1], 1'b1)

    // The rest stays off.
    `EXPECT_EQ(rgb_led[0], 1'b1)
    `EXPECT_EQ(rgb_led[2], 1'b1)

    // Add your own checks here.

    // Run on for 16 more cycles of the oscillator.
    repeat (16) @(posedge dut.oscillator_clk);

    $display("End of simulation");
    $finish;
  end

endmodule
