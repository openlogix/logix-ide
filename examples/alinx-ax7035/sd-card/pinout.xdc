# Pins of Alinx ARTIX-7 AX7035 used by main.v.

# clk: 50 MHz clock.
set_property -dict { PACKAGE_PIN Y18 IOSTANDARD LVCMOS33 } [get_ports {clk}]
create_clock -period 20.000 [get_ports {clk}]

# uart: the USB serial port.
set_property -dict { PACKAGE_PIN G16 IOSTANDARD LVCMOS33 } [get_ports {uart_tx}]

# sd: the SD card slot.
set_property -dict {PACKAGE_PIN N15 IOSTANDARD LVCMOS33} [get_ports {sd_clk}]
set_property -dict {PACKAGE_PIN P15 IOSTANDARD LVCMOS33} [get_ports {sd_cmd}]
set_property -dict {PACKAGE_PIN P16 IOSTANDARD LVCMOS33} [get_ports {sd_dat0}]
set_property -dict {PACKAGE_PIN N13 IOSTANDARD LVCMOS33} [get_ports {sd_dat3}]
