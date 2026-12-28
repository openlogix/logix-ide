# Pins of Cmod A7-35T (Xilinx, Artix7) used by main.v.

# sysclk: 12 MHz clock.
set_property -dict { PACKAGE_PIN L17 IOSTANDARD LVCMOS33 } [get_ports {sysclk}]
create_clock -period 83.333 [get_ports {sysclk}]

# ld: 2 LEDs (active high).
set_property -dict { PACKAGE_PIN A17 IOSTANDARD LVCMOS33 } [get_ports {ld[0]}]
set_property -dict { PACKAGE_PIN C16 IOSTANDARD LVCMOS33 } [get_ports {ld[1]}]

# oscillator_clk: the FPGA's oscillator, 65 MHz, at its fastest, 97.5 MHz.
create_clock -period 10.256 [get_nets {oscillator_clk}]
