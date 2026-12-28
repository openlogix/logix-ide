# Pins of Colorlight i9+ (Xilinx, Artix7) used by main.v.

# led: LED (active high).
set_property -dict { PACKAGE_PIN A18 IOSTANDARD LVCMOS33 } [get_ports {led}]

# oscillator_clk: the FPGA's oscillator, 65 MHz, at its fastest, 97.5 MHz.
create_clock -period 10.256 [get_nets {oscillator_clk}]
