# Pins of Arty S7-25 (Xilinx, Spartan7) used by main.v.

# clk12mhz: 12 MHz clock.
set_property -dict {PACKAGE_PIN F14 IOSTANDARD LVCMOS33} [get_ports {clk12mhz}]
create_clock -period 83.333 [get_ports {clk12mhz}]

# uart: the USB serial port.
set_property -dict {PACKAGE_PIN R12 IOSTANDARD LVCMOS33} [get_ports {uart_tx}]
