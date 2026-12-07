// Bare minimum for the ECP5-Evaluation-Board: the board's pins, ready for
// your design. It does nothing yet: the LEDs are held off.
//
// The 12 MHz clock from the board's FTDI chip reaches the FPGA only with
// jumper JP2 fitted and JP1 removed, so there's no clock pin here.

module main (
  output [7:0] led,       // 8 LEDs, lit when 0.
  input button_1,         // Button, 0 when pressed.
  input sw2,              // Button SW2, 0 when pressed; also the FPGA's GSRN reset.
  input [2:0] sw5_bank6,  // 3 switches, 0 when on.
  input [4:0] sw5_bank1   // 5 more switches, 0 when on.
);

  // Everything off for now.
  assign led = 8'b11111111;

  // Your design goes here.

endmodule
