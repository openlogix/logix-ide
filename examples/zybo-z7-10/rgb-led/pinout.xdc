# Pins of Zybo Z7-10 (Xilinx, Zynq7 PL) used by main.v.

# sysclk: 125 MHz clock.
set_property -dict {PACKAGE_PIN K17 IOSTANDARD LVCMOS33} [get_ports {sysclk}]
create_clock -period 8.000 [get_ports {sysclk}]

# ld6: RGB LED (active high).
set_property -dict {PACKAGE_PIN V16 IOSTANDARD LVCMOS33} [get_ports {ld6[0]}]
set_property -dict {PACKAGE_PIN F17 IOSTANDARD LVCMOS33} [get_ports {ld6[1]}]
set_property -dict {PACKAGE_PIN M17 IOSTANDARD LVCMOS33} [get_ports {ld6[2]}]
