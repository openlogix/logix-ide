# Pins of Pynq-Z1 (Xilinx, Zynq7 PL) used by main.v.

# sysclk: 125 MHz clock.
set_property -dict { PACKAGE_PIN H16 IOSTANDARD LVCMOS33 } [get_ports {sysclk}]
create_clock -period 8.000 [get_ports {sysclk}]

# ld: 4 LEDs (active high).
set_property -dict { PACKAGE_PIN R14 IOSTANDARD LVCMOS33 } [get_ports {ld[0]}]
set_property -dict { PACKAGE_PIN P14 IOSTANDARD LVCMOS33 } [get_ports {ld[1]}]
set_property -dict { PACKAGE_PIN N16 IOSTANDARD LVCMOS33 } [get_ports {ld[2]}]
set_property -dict { PACKAGE_PIN M14 IOSTANDARD LVCMOS33 } [get_ports {ld[3]}]

# oscillator_clk: the FPGA's oscillator, 65 MHz, at its fastest, 97.5 MHz.
create_clock -period 10.256 [get_nets {oscillator_clk}]
