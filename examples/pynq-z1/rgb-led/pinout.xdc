# Pins of Pynq-Z1 (Xilinx, Zynq7 PL) used by main.v.

# sysclk: 125 MHz clock.
set_property -dict {PACKAGE_PIN H16 IOSTANDARD LVCMOS33} [get_ports {sysclk}]
create_clock -period 8.000 [get_ports {sysclk}]

# ld4: RGB LED (active high).
set_property -dict {PACKAGE_PIN N15 IOSTANDARD LVCMOS33} [get_ports {ld4[0]}]
set_property -dict {PACKAGE_PIN G17 IOSTANDARD LVCMOS33} [get_ports {ld4[1]}]
set_property -dict {PACKAGE_PIN L15 IOSTANDARD LVCMOS33} [get_ports {ld4[2]}]
