# Pins of Alinx ARTIX-7 AX7035 used by main.v.

# clk: 50 MHz clock.
set_property -dict { PACKAGE_PIN Y18 IOSTANDARD LVCMOS33 } [get_ports {clk}]
create_clock -period 20.000 [get_ports {clk}]

# uart: the USB serial port.
set_property -dict { PACKAGE_PIN G16 IOSTANDARD LVCMOS33 } [get_ports {uart_tx}]
set_property -dict { PACKAGE_PIN G15 IOSTANDARD LVCMOS33 } [get_ports {uart_rx}]

# led: 4 LEDs (active low).
set_property -dict { PACKAGE_PIN F19 IOSTANDARD LVCMOS33 } [get_ports {led[0]}]
set_property -dict { PACKAGE_PIN E21 IOSTANDARD LVCMOS33 } [get_ports {led[1]}]
set_property -dict { PACKAGE_PIN D20 IOSTANDARD LVCMOS33 } [get_ports {led[2]}]
set_property -dict { PACKAGE_PIN C20 IOSTANDARD LVCMOS33 } [get_ports {led[3]}]
