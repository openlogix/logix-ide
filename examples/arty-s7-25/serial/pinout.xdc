# Pins of Arty S7-25 (Xilinx, Spartan7) used by main.v.

# clk12mhz: 12 MHz clock.
set_property -dict { PACKAGE_PIN F14 IOSTANDARD LVCMOS33 } [get_ports {clk12mhz}]
create_clock -period 83.333 [get_ports {clk12mhz}]

# uart: the USB serial port.
set_property -dict { PACKAGE_PIN R12 IOSTANDARD LVCMOS33 } [get_ports {uart_tx}]
set_property -dict { PACKAGE_PIN V12 IOSTANDARD LVCMOS33 } [get_ports {uart_rx}]

# ld: 4 LEDs (active high).
set_property -dict { PACKAGE_PIN E18 IOSTANDARD LVCMOS33 } [get_ports {ld[0]}]
set_property -dict { PACKAGE_PIN F13 IOSTANDARD LVCMOS33 } [get_ports {ld[1]}]
set_property -dict { PACKAGE_PIN E13 IOSTANDARD LVCMOS33 } [get_ports {ld[2]}]
set_property -dict { PACKAGE_PIN H15 IOSTANDARD LVCMOS33 } [get_ports {ld[3]}]
