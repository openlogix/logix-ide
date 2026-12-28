# Pins of Basys3 (Xilinx, Artix7) used by main.v.

# clk: 100 MHz clock.
set_property -dict { PACKAGE_PIN W5 IOSTANDARD LVCMOS33 } [get_ports {clk}]
create_clock -period 10.000 [get_ports {clk}]

# uart: the USB serial port.
set_property -dict { PACKAGE_PIN A18 IOSTANDARD LVCMOS33 } [get_ports {uart_tx}]
