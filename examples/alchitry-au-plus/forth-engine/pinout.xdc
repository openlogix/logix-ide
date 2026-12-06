# Pins of Alchitry Au+ (Xilinx, Artix7) used by main.v.

# sys_clk: 100 MHz clock.
set_property -dict { PACKAGE_PIN N14 IOSTANDARD LVCMOS33 } [get_ports {sys_clk}]
create_clock -period 10.000 [get_ports {sys_clk}]

# uart: the USB serial port.
set_property -dict { PACKAGE_PIN P16 IOSTANDARD LVCMOS33 } [get_ports {uart_tx}]
set_property -dict { PACKAGE_PIN P15 IOSTANDARD LVCMOS33 } [get_ports {uart_rx}]

# leds: 8 LEDs (active high).
set_property -dict { PACKAGE_PIN K13 IOSTANDARD LVCMOS33 } [get_ports {leds[0]}]
set_property -dict { PACKAGE_PIN K12 IOSTANDARD LVCMOS33 } [get_ports {leds[1]}]
set_property -dict { PACKAGE_PIN L14 IOSTANDARD LVCMOS33 } [get_ports {leds[2]}]
set_property -dict { PACKAGE_PIN L13 IOSTANDARD LVCMOS33 } [get_ports {leds[3]}]
set_property -dict { PACKAGE_PIN M16 IOSTANDARD LVCMOS33 } [get_ports {leds[4]}]
set_property -dict { PACKAGE_PIN M14 IOSTANDARD LVCMOS33 } [get_ports {leds[5]}]
set_property -dict { PACKAGE_PIN M12 IOSTANDARD LVCMOS33 } [get_ports {leds[6]}]
set_property -dict { PACKAGE_PIN N16 IOSTANDARD LVCMOS33 } [get_ports {leds[7]}]
