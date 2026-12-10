# Pins of Arty S7-50 (Xilinx, Spartan7) used by main.v.

# clk12mhz: 12 MHz clock.
set_property -dict {PACKAGE_PIN F14 IOSTANDARD LVCMOS33} [get_ports {clk12mhz}]
create_clock -period 83.333 [get_ports {clk12mhz}]

# ld0: RGB LED (active high).
set_property -dict {PACKAGE_PIN J15 IOSTANDARD LVCMOS33} [get_ports {ld0[0]}]
set_property -dict {PACKAGE_PIN G17 IOSTANDARD LVCMOS33} [get_ports {ld0[1]}]
set_property -dict {PACKAGE_PIN F15 IOSTANDARD LVCMOS33} [get_ports {ld0[2]}]
