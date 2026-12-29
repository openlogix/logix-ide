# Pins of Mimas A7 (Xilinx, Artix7) used by main.v.

# clk: 100 MHz clock.
set_property -dict { PACKAGE_PIN H4 IOSTANDARD LVCMOS33 } [get_ports {clk}]
create_clock -period 10.000 [get_ports {clk}]

# uart: the USB serial port.
set_property -dict { PACKAGE_PIN Y21 IOSTANDARD LVCMOS33 } [get_ports {uart_tx}]

# sd: the SD card slot.
set_property -dict {PACKAGE_PIN R16 IOSTANDARD LVCMOS33} [get_ports {sd_clk}]
set_property -dict {PACKAGE_PIN T18 IOSTANDARD LVCMOS33} [get_ports {sd_cmd}]
set_property -dict {PACKAGE_PIN P15 IOSTANDARD LVCMOS33} [get_ports {sd_dat0}]
set_property -dict {PACKAGE_PIN R18 IOSTANDARD LVCMOS33} [get_ports {sd_dat3}]
