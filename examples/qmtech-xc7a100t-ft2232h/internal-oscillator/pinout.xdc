# Pins of QMTECH XC7A100T core board (Xilinx, Artix7) used by main.v.

# sys_clk: 50 MHz clock.
set_property -dict { PACKAGE_PIN U22 IOSTANDARD LVCMOS33 } [get_ports {sys_clk}]
create_clock -period 20.000 [get_ports {sys_clk}]

# led: 2 LEDs (active low).
set_property -dict { PACKAGE_PIN T23 IOSTANDARD LVCMOS33 } [get_ports {led[0]}]
set_property -dict { PACKAGE_PIN R23 IOSTANDARD LVCMOS33 } [get_ports {led[1]}]

# oscillator_clk: the FPGA's oscillator, 65 MHz, at its fastest, 97.5 MHz.
create_clock -period 10.256 [get_nets {oscillator_clk}]
