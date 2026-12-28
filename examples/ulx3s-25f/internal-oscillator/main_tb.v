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
  reg clk_25mhz = 1'b0;
  wire [7:0] led;
  wire wifi_gpio0;

  // Tiny counts, so the simulation is short.
  main #(
      .OSCILLATOR_HALF(4),
      .CLOCK_HALF(4)
  ) dut (
      .clk_25mhz(clk_25mhz),
      .led(led),
      .wifi_gpio0(wifi_gpio0)
  );

  // The board's 25 MHz clock: a period of 40 ns.
  always #20 clk_25mhz = !clk_25mhz;

  // The light by the board's clock.
  reg clock_done = 1'b0;
  initial begin
    // LED 1 is off for 4 cycles of its clock, then on for 4, then off.
    #1;
    `EXPECT_EQ(led[1], 1'b0)
    repeat (4) @(posedge clk_25mhz);
    #1;
    `EXPECT_EQ(led[1], 1'b1)
    repeat (4) @(posedge clk_25mhz);
    #1;
    `EXPECT_EQ(led[1], 1'b0)
    clock_done = 1'b1;
  end

  initial begin
    $dumpvars(0, main_tb);

    // LED 0 is off for 4 cycles of its clock, then on for 4, then off.
    #1;
    `EXPECT_EQ(led[0], 1'b0)
    repeat (4) @(posedge dut.oscillator_clk);
    #1;
    `EXPECT_EQ(led[0], 1'b1)
    repeat (4) @(posedge dut.oscillator_clk);
    #1;
    `EXPECT_EQ(led[0], 1'b0)

    // Held at a fixed level.
    `EXPECT_EQ(wifi_gpio0, 1'b1)

    // Held at a fixed level.
    `EXPECT_EQ(wifi_gpio0, 1'b1)

    // The rest stays off.
    `EXPECT_EQ(led[7:2], 6'b000000)

    // Wait for the other light's checks, above.
    wait (clock_done);

    // Add your own checks here.

    // Run on for 16 more cycles of the oscillator.
    repeat (16) @(posedge dut.oscillator_clk);

    $display("End of simulation");
    $finish;
  end

endmodule
