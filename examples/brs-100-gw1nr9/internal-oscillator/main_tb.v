// Testbench for internal-oscillator: with 4 clock cycles in half a blink, each
// light is off for 4 cycles of its own clock, then on for 4.
//
// The oscillator comes from wizards.sv, which in simulation makes an ideal
// clock of its frequency. With so few cycles, the two blink at different
// speeds.

`timescale 1ns / 1ps

// Reports a failed check with the actual and expected values. Not fatal.
`define EXPECT_EQ(value, wanted) if ((value) !== (wanted)) $error( \
  "%s is %0h, expected %0h", `"value`", (value), (wanted));

module main_tb;

  // The design's ports.
  reg clk_27mhz = 1'b0;
  wire [5:0] led;

  // Tiny counts, so the simulation is short.
  main #(
      .OSCILLATOR_HALF(4),
      .CLOCK_HALF(4)
  ) dut (
      .clk_27mhz(clk_27mhz),
      .led(led)
  );

  // The board's 27 MHz clock: a period of 37.037 ns.
  always #18.519 clk_27mhz = !clk_27mhz;

  // The light by the board's clock.
  reg clock_done = 1'b0;
  initial begin
    // LED 1 is off for 4 cycles of its clock, then on for 4, then off.
    #1;
    `EXPECT_EQ(led[1], 1'b1)
    repeat (4) @(posedge clk_27mhz);
    #1;
    `EXPECT_EQ(led[1], 1'b0)
    repeat (4) @(posedge clk_27mhz);
    #1;
    `EXPECT_EQ(led[1], 1'b1)
    clock_done = 1'b1;
  end

  initial begin
    $dumpvars(0, main_tb);

    // LED 0 is off for 4 cycles of its clock, then on for 4, then off.
    #1;
    `EXPECT_EQ(led[0], 1'b1)
    repeat (4) @(posedge dut.oscillator_clk);
    #1;
    `EXPECT_EQ(led[0], 1'b0)
    repeat (4) @(posedge dut.oscillator_clk);
    #1;
    `EXPECT_EQ(led[0], 1'b1)

    // The rest stays off.
    `EXPECT_EQ(led[5:2], 4'b1111)

    // Wait for the other light's checks, above.
    wait (clock_done);

    // Add your own checks here.

    // Run on for 16 more cycles of the oscillator.
    repeat (16) @(posedge dut.oscillator_clk);

    $display("End of simulation");
    $finish;
  end

endmodule
