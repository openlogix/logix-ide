# Pins of MicroPhase A7-Lite (Xilinx, Artix7) used by main.v.

# clk_50m: 50 MHz clock.
set_property -dict { PACKAGE_PIN J19 IOSTANDARD LVCMOS33 } [get_ports {clk_50m}]
create_clock -period 20.000 [get_ports {clk_50m}]

# uart: the USB serial port.
set_property -dict { PACKAGE_PIN V2 IOSTANDARD LVCMOS33 } [get_ports {uart_tx}]

# sd: the SD card slot.
set_property -dict {PACKAGE_PIN U7 IOSTANDARD LVCMOS33} [get_ports {sd_clk}]
set_property -dict {PACKAGE_PIN AA8 IOSTANDARD LVCMOS33} [get_ports {sd_cmd}]
set_property -dict {PACKAGE_PIN W9 IOSTANDARD LVCMOS33} [get_ports {sd_dat0}]
set_property -dict {PACKAGE_PIN Y8 IOSTANDARD LVCMOS33} [get_ports {sd_dat3}]
