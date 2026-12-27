# Pins of MicroPhase A7-Lite (Xilinx, Artix7) used by main.v.

# clk_50m: 50 MHz clock.
set_property -dict { PACKAGE_PIN J19 IOSTANDARD LVCMOS33 } [get_ports {clk_50m}]
create_clock -period 20.000 [get_ports {clk_50m}]

# uart: the USB serial port.
set_property -dict { PACKAGE_PIN V2 IOSTANDARD LVCMOS33 } [get_ports {uart_tx}]
set_property -dict { PACKAGE_PIN U2 IOSTANDARD LVCMOS33 } [get_ports {uart_rx}]

# led: 2 LEDs (active low).
set_property -dict { PACKAGE_PIN M18 IOSTANDARD LVCMOS33 } [get_ports {led[0]}]
set_property -dict { PACKAGE_PIN N18 IOSTANDARD LVCMOS33 } [get_ports {led[1]}]
