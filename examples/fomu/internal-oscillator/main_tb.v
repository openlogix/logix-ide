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
  reg clki = 1'b0;
  wire [2:0] rgb;
  wire usb_dp;
  wire usb_dn;
  wire usb_dp_pu;

  // Tiny counts, so the simulation is short.
  main #(
      .OSCILLATOR_HALF(4),
      .CLOCK_HALF(4)
  ) dut (
      .clki(clki),
      .rgb(rgb),
      .usb_dp(usb_dp),
      .usb_dn(usb_dn),
      .usb_dp_pu(usb_dp_pu)
  );

  // The board's 48 MHz clock: a period of 20.833 ns.
  always #10.417 clki = !clki;

  // The light by the board's clock.
  reg clock_done = 1'b0;
  initial begin
    // Red is off for 4 cycles of its clock, then on for 4, then off.
    #1;
    `EXPECT_EQ(rgb[0], 1'b1)
    repeat (4) @(posedge clki);
    #1;
    `EXPECT_EQ(rgb[0], 1'b0)
    repeat (4) @(posedge clki);
    #1;
    `EXPECT_EQ(rgb[0], 1'b1)
    clock_done = 1'b1;
  end

  initial begin
    $dumpvars(0, main_tb);

    // Green is off for 4 cycles of its clock, then on for 4, then off.
    #1;
    `EXPECT_EQ(rgb[1], 1'b1)
    repeat (4) @(posedge dut.oscillator_clk);
    #1;
    `EXPECT_EQ(rgb[1], 1'b0)
    repeat (4) @(posedge dut.oscillator_clk);
    #1;
    `EXPECT_EQ(rgb[1], 1'b1)

    // Held at a fixed level.
    `EXPECT_EQ(usb_dp, 1'b0)
    `EXPECT_EQ(usb_dn, 1'b0)
    `EXPECT_EQ(usb_dp_pu, 1'b0)

    // The rest stays off.
    `EXPECT_EQ(rgb[2], 1'b1)

    // Wait for the other light's checks, above.
    wait (clock_done);

    // Add your own checks here.

    // Run on for 16 more cycles of the oscillator.
    repeat (16) @(posedge dut.oscillator_clk);

    $display("End of simulation");
    $finish;
  end

endmodule
