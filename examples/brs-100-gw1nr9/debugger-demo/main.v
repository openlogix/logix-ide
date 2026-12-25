// debugger-demo for the BrisbaneSilicon 9k: demonstrates the use of the
// debugger.
// LED 0 breathes; click Debug (the bug button) to watch the fade as it
// runs on the board and drive some of its nets.

module main #(
  // The fade's speed at start. The breath takes about 80 / speed seconds:
  // 22 gives about 4 seconds. The testbench uses other values to run
  // quickly.
  parameter integer SPEED = 22,
  // The fade's timer width, 8 or more.
  parameter integer TIMER_BITS = 22
) (
  input clk_27mhz,    // 27 MHz clock
  output [5:0] led    // LEDs 0 to 5, lit when 0
);

  // The fade's speed, 0 to 255: 0 stops it, a higher value makes it faster.
  // Nothing in the design changes it, but the Debugger can drive it.
  wire [7:0] speed = SPEED[7:0];

  // The timer adds speed every clock cycle. Each time it overflows, step
  // is high for one clock cycle, and the fade takes a step.
  reg [TIMER_BITS-1:0] timer = 0;
  wire [TIMER_BITS:0] sum = {1'b0, timer} + {{(TIMER_BITS - 7){1'b0}}, speed};
  wire step = sum[TIMER_BITS];

  // The fade: level goes from 0 up to 255 and back down to 0, one step at a
  // time. direction says which way it's going: 0 up (brighter), 1 down
  // (dimmer).
  reg [7:0] level = 8'd0;
  reg direction = 1'b0;

  // Turns the fade around at once while it's 1. Nothing in the design
  // sets it: the Debugger's Pulse sets it to 1 for one clock cycle.
  wire reverse = 1'b0;

  always @(posedge clk_27mhz) begin
    timer <= sum[TIMER_BITS-1:0];

    if (reverse) begin
      // Turned around by hand.
      direction <= !direction;
    end else if (step) begin
      if (direction == 1'b0 && level == 8'd255) begin
        // At the top: start getting dimmer.
        direction <= 1'b1;
      end else if (direction == 1'b1 && level == 8'd0) begin
        // At the bottom: start getting brighter.
        direction <= 1'b0;
      end else if (direction == 1'b0) begin
        level <= level + 1'b1;
      end else begin
        level <= level - 1'b1;
      end
    end
  end

  // The LED's top brightness, 0 to 255: 255 is full.
  wire [7:0] intensity = 8'd255;

  // The LED's brightness, 0 to 255: the level squared (and divided by
  // 256), because the eye sees small changes in dim light much more than
  // in bright light. A straight ramp looks like it rushes up and then
  // stays bright; the squared one looks even. It's then scaled by
  // intensity (and divided by 256 again). Each multiplication gets a
  // clock cycle of its own, squared and then brightness, since both in one
  // cycle would be too slow for a fast clock, such as 100 MHz: brightness
  // follows level two clock cycles later, far too soon to see.
  reg [15:0] squared = 16'd0;
  wire [15:0] scaled = squared[15:8] * intensity;
  reg [7:0] brightness = 8'd0;

  always @(posedge clk_27mhz) begin
    squared <= level * level;
    brightness <= scaled[15:8];
  end

  // Pulse width modulation (PWM): the LED is switched on for brightness
  // clock cycles out of every 256, about 105,000 times a second, far too
  // fast to see, so it looks dimmer or brighter. pwm is 1 while the LED
  // is on.
  reg [7:0] pwm_count = 8'd0;
  reg pwm = 1'b0;

  always @(posedge clk_27mhz) begin
    pwm_count <= pwm_count + 1'b1;
    pwm <= pwm_count < brightness;
  end

  // pwm lights LED 0. The LEDs light at 0, so pwm is inverted.
  assign led[0] = !pwm;

  // The other LEDs are held off.
  assign led[5:1] = 5'b11111;

endmodule
