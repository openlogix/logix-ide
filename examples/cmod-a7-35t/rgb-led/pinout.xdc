# Pins of Cmod A7-35T (Xilinx, Artix7) used by main.v.

# sysclk: 12 MHz clock.
set_property -dict {PACKAGE_PIN L17 IOSTANDARD LVCMOS33} [get_ports {sysclk}]
create_clock -period 83.333 [get_ports {sysclk}]

# rgb_led: RGB LED (active low).
set_property -dict {PACKAGE_PIN C17 IOSTANDARD LVCMOS33} [get_ports {rgb_led[0]}]
set_property -dict {PACKAGE_PIN B16 IOSTANDARD LVCMOS33} [get_ports {rgb_led[1]}]
set_property -dict {PACKAGE_PIN B17 IOSTANDARD LVCMOS33} [get_ports {rgb_led[2]}]
