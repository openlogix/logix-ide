# Pins of Cmod A7-35T (Xilinx, Artix7) used by main.v.

# sysclk: 12 MHz clock.
set_property -dict { PACKAGE_PIN L17 IOSTANDARD LVCMOS33 } [get_ports {sysclk}]
create_clock -period 83.333 [get_ports {sysclk}]

# uart: the USB serial port.
set_property -dict { PACKAGE_PIN J18 IOSTANDARD LVCMOS33 } [get_ports {uart_tx}]
