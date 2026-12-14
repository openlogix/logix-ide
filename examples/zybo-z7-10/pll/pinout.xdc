# Pins of Zybo Z7-10 (Xilinx, Zynq7 PL) used by main.v.

# sysclk: 125 MHz clock.
set_property -dict { PACKAGE_PIN K17 IOSTANDARD LVCMOS33 } [get_ports {sysclk}]
create_clock -period 8.000 [get_ports {sysclk}]

# ld: 4 LEDs (active high).
set_property -dict { PACKAGE_PIN M14 IOSTANDARD LVCMOS33 } [get_ports {ld[0]}]
set_property -dict { PACKAGE_PIN M15 IOSTANDARD LVCMOS33 } [get_ports {ld[1]}]
set_property -dict { PACKAGE_PIN G14 IOSTANDARD LVCMOS33 } [get_ports {ld[2]}]
set_property -dict { PACKAGE_PIN D18 IOSTANDARD LVCMOS33 } [get_ports {ld[3]}]
