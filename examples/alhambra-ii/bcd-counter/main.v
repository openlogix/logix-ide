// BCD counter for the Alhambra II: counts from 00 to 99 once a second, in
// decimal, and shows the count on the 8 LEDs.
//
// LEDs 0 to 3 show the units digit and LEDs 4 to 7 the tens digit, each in
// binary (binary-coded decimal, BCD): after 9 (1001) a digit goes back to 0
// and the next digit counts one. The design is three modules in their own
// files: a ticker (ticker.v) that tells the units digit when to count, and
// two digits (bcd_digit.v), chained so the units digit tells the tens digit.

module main #(
  // Clock cycles per count. 12_000_000 gives one count a second with the
  // 12 MHz clock. The testbench uses a small value to run quickly.
  parameter integer DIV = 12_000_000
) (
  input sys_clk,      // 12 MHz clock
  output [7:0] leds   // The two digits: units on 3:0, tens on 7:4, lit when 1
);

  // Count pulses, each high for one clock cycle.
  wire tick_units;  // From the ticker: the units digit counts one.
  wire tick_tens;   // From the units digit, when it goes from 9 to 0.

  // The ticker: tick_units is high for one clock cycle every DIV.
  ticker #(
    .DIV(DIV)
  ) ticker (
    .sys_clk(sys_clk),
    .tick(tick_units)
  );

  // The units digit.
  bcd_digit units_digit (
    .sys_clk(sys_clk),
    .tick_in(tick_units),
    .tick_out(tick_tens),
    .count(leds[3:0])
  );

  // The tens digit. After 99 it goes back to 0, and there's no next digit
  // to tell.
  bcd_digit tens_digit (
    .sys_clk(sys_clk),
    .tick_in(tick_tens),
    .tick_out(),
    .count(leds[7:4])
  );

endmodule
