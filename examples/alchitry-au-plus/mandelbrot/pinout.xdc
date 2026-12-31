# Pins of Alchitry Au+ (Xilinx, Artix7) used by main.v.

# clk: 100 MHz clock.
set_property -dict { PACKAGE_PIN N14 IOSTANDARD LVCMOS33 } [get_ports {clk}]
create_clock -period 10.000 [get_ports {clk}]

# uart: the USB serial port.
set_property -dict { PACKAGE_PIN P16 IOSTANDARD LVCMOS33 } [get_ports {uart_tx}]
