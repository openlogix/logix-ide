# Pins of ZedBoard (Xilinx, Zynq7 PL) used by main.v.

# gclk: 100 MHz clock.
set_property -dict { PACKAGE_PIN Y9 IOSTANDARD LVCMOS33 } [get_ports {gclk}]
create_clock -period 10.000 [get_ports {gclk}]

# ld: 4 LEDs (active high).
set_property -dict { PACKAGE_PIN T22 IOSTANDARD LVCMOS33 } [get_ports {ld[0]}]
set_property -dict { PACKAGE_PIN T21 IOSTANDARD LVCMOS33 } [get_ports {ld[1]}]
set_property -dict { PACKAGE_PIN U22 IOSTANDARD LVCMOS33 } [get_ports {ld[2]}]
set_property -dict { PACKAGE_PIN U21 IOSTANDARD LVCMOS33 } [get_ports {ld[3]}]
