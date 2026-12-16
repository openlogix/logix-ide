// Checks that 'actual_val' equals 'expected_val'. On a mismatch, reports
// an error with both values. Run Tests stops at the first error; Simulate
// runs to the end so the signals can be viewed.
`define EXPECT_EQ(actual_val, expected_val) if ((actual_val) !== (expected_val)) $error("expected 'h%h, actual 'h%h", (expected_val), (actual_val));

`timescale 1ns / 1ps

module main_tb;

  // The clock: 12 MHz, as on the board.
  reg clk = 0;
  always #41.667 clk = ~clk;

  wire usb_dp, usb_dn, usb_pu;
  wire [2:0] rgb_led;  // lit when 0: [0] blue, [1] red, [2] green

  main dut (
      .clk    (clk),
      .usb_dp (usb_dp),
      .usb_dn (usb_dn),
      .usb_pu (usb_pu),
      .rgb_led(rgb_led)
  );

  // The PC sends one character, and checks the answer.
  task send(input [7:0] c, input [7:0] answer);
    begin
      @(negedge clk);
      dut.pc_data  = c;
      dut.pc_valid = 1;
      while (!dut.rx_ready) @(negedge clk);
      @(negedge clk);
      dut.pc_valid = 0;
      while (!dut.tx_valid) @(negedge clk);
      `EXPECT_EQ(dut.tx_data, answer)
    end
  endtask

  initial begin
    $dumpvars(0, main_tb);

    // Not connected: blue alone.
    repeat (4) @(negedge clk);
    dut.pc_rst_n = 1;
    @(negedge clk);
    `EXPECT_EQ(rgb_led, 3'b110)

    // Connected: off.
    dut.pc_connected = 1;
    @(negedge clk);
    `EXPECT_EQ(rgb_led, 3'b111)

    // Letters come back in upper case, the rest as it is.
    send("a", "A");
    send("z", "Z");
    send("7", "7");

    // r, g and b switch the colors.
    send("r", "R");
    `EXPECT_EQ(rgb_led, 3'b101)
    send("g", "G");
    `EXPECT_EQ(rgb_led, 3'b001)
    send("r", "R");
    send("g", "G");
    send("b", "B");
    `EXPECT_EQ(rgb_led, 3'b110)

    // A PC that isn't reading: the answer waits and no new byte is taken.
    @(negedge clk);
    dut.pc_ready = 0;
    send("x", "X");
    repeat (5) @(negedge clk);
    `EXPECT_EQ(dut.tx_valid, 1'b1)
    `EXPECT_EQ(dut.tx_data, "X")
    `EXPECT_EQ(dut.rx_ready, 1'b0)
    dut.pc_ready = 1;
    repeat (2) @(negedge clk);
    `EXPECT_EQ(dut.tx_valid, 1'b0)

    // Ctrl-D asks for the bootloader.
    `EXPECT_EQ(dut.reboot, 1'b0)
    send(8'h04, 8'h04);
    `EXPECT_EQ(dut.reboot, 1'b1)

    // Add your own checks here.

    $display("End of simulation");
    $finish;
  end

endmodule
