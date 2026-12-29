# Pins of Nexys A7-100T / Nexys 4 DDR (Xilinx, Artix7) used by main.v.

# clk100mhz: 100 MHz clock.
set_property -dict {PACKAGE_PIN E3 IOSTANDARD LVCMOS33} [get_ports {clk100mhz}]
create_clock -period 10.000 [get_ports {clk100mhz}]

# uart: the USB serial port.
set_property -dict {PACKAGE_PIN D4 IOSTANDARD LVCMOS33} [get_ports {uart_tx}]

# sd: the SD card slot.
set_property -dict {PACKAGE_PIN B1 IOSTANDARD LVCMOS33} [get_ports {sd_clk}]
set_property -dict {PACKAGE_PIN C1 IOSTANDARD LVCMOS33} [get_ports {sd_cmd}]
set_property -dict {PACKAGE_PIN C2 IOSTANDARD LVCMOS33} [get_ports {sd_dat0}]
set_property -dict {PACKAGE_PIN D2 IOSTANDARD LVCMOS33} [get_ports {sd_dat3}]

# sd_reset: turns on the card slot's power.
set_property -dict {PACKAGE_PIN E2 IOSTANDARD LVCMOS33} [get_ports {sd_reset}]
