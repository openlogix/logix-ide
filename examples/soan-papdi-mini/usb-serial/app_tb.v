// Testbench for app.v: plays the computer on its two byte streams.

// Checks that 'actual_val' equals 'expected_val'. On a mismatch, reports
// an error with both values. Run Tests stops at the first error; Simulate
// runs to the end so the signals can be viewed.
`define EXPECT_EQ(actual_val, expected_val) if ((actual_val) !== (expected_val)) $error("expected 'h%h, actual 'h%h", (expected_val), (actual_val));

`timescale 1ns / 1ps

module app_tb;

  // The clock: 12 MHz, as app.v gets it.
  reg clk = 1'b0;
  always #41.667 clk = ~clk;

  // What the computer drives.
  reg reset = 1'b1;
  reg [7:0] rx_data = 8'd0;
  reg rx_valid = 1'b0;
  reg tx_ready = 1'b1;

  // What app.v drives.
  wire rx_ready;
  wire [7:0] tx_data;
  wire tx_valid;
  wire [2:0] led;
  wire restart;

  app dut (
      .clk     (clk),
      .reset   (reset),
      .rx_data (rx_data),
      .rx_valid(rx_valid),
      .rx_ready(rx_ready),
      .tx_data (tx_data),
      .tx_valid(tx_valid),
      .tx_ready(tx_ready),
      .led     (led),
      .restart (restart)
  );

  // The computer sends one character, and checks the answer.
  task send(input [7:0] c, input [7:0] answer);
    begin
      @(negedge clk);
      rx_data  = c;
      rx_valid = 1'b1;
      while (!rx_ready) @(negedge clk);
      @(negedge clk);
      rx_valid = 1'b0;
      while (!tx_valid) @(negedge clk);
      `EXPECT_EQ(tx_data, answer)
    end
  endtask

  initial begin
    $dumpvars(0, app_tb);

    // Out of reset: nothing to send, the LED off.
    repeat (4) @(negedge clk);
    reset = 1'b0;
    @(negedge clk);
    `EXPECT_EQ(tx_valid, 1'b0)
    `EXPECT_EQ(led, 3'b000)
    `EXPECT_EQ(restart, 1'b0)

    // Letters come back in upper case, the rest as it is.
    send("a", "A");
    send("z", "Z");
    send("7", "7");

    // r, g and b switch the colors.
    send("r", "R");
    `EXPECT_EQ(led, 3'b001)
    send("g", "G");
    `EXPECT_EQ(led, 3'b011)
    send("r", "R");
    send("g", "G");
    send("b", "B");
    `EXPECT_EQ(led, 3'b100)

    // A computer that isn't reading: the answer waits and no new byte is taken.
    @(negedge clk);
    tx_ready = 1'b0;
    send("x", "X");
    repeat (5) @(negedge clk);
    `EXPECT_EQ(tx_valid, 1'b1)
    `EXPECT_EQ(tx_data, "X")
    `EXPECT_EQ(rx_ready, 1'b0)
    tx_ready = 1'b1;
    repeat (2) @(negedge clk);
    `EXPECT_EQ(tx_valid, 1'b0)

    // Other keys don't restart; Ctrl-D (byte 4) does, with no answer.
    `EXPECT_EQ(restart, 1'b0)
    @(negedge clk);
    rx_data  = 8'h04;
    rx_valid = 1'b1;
    @(negedge clk);
    rx_valid = 1'b0;
    repeat (3) @(negedge clk);
    `EXPECT_EQ(restart, 1'b1)
    `EXPECT_EQ(tx_valid, 1'b0)

    // Add your own checks here.

    $display("End of simulation");
    $finish;
  end

endmodule
