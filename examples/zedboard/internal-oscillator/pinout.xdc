# Pins of ZedBoard (Xilinx, Zynq7 PL) used by main.v.

# gclk: 100 MHz clock.
set_property -dict { PACKAGE_PIN Y9 IOSTANDARD LVCMOS33 } [get_ports {gclk}]
create_clock -period 10.000 [get_ports {gclk}]

# ld: 8 LEDs (active high).
set_property -dict { PACKAGE_PIN T22 IOSTANDARD LVCMOS33 } [get_ports {ld[0]}]
set_property -dict { PACKAGE_PIN T21 IOSTANDARD LVCMOS33 } [get_ports {ld[1]}]
set_property -dict { PACKAGE_PIN U22 IOSTANDARD LVCMOS33 } [get_ports {ld[2]}]
set_property -dict { PACKAGE_PIN U21 IOSTANDARD LVCMOS33 } [get_ports {ld[3]}]
set_property -dict { PACKAGE_PIN V22 IOSTANDARD LVCMOS33 } [get_ports {ld[4]}]
set_property -dict { PACKAGE_PIN W22 IOSTANDARD LVCMOS33 } [get_ports {ld[5]}]
set_property -dict { PACKAGE_PIN U19 IOSTANDARD LVCMOS33 } [get_ports {ld[6]}]
set_property -dict { PACKAGE_PIN U14 IOSTANDARD LVCMOS33 } [get_ports {ld[7]}]

# oscillator_clk: the FPGA's oscillator, 65 MHz, at its fastest, 97.5 MHz.
create_clock -period 10.256 [get_nets {oscillator_clk}]
