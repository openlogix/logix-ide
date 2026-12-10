# Pins of Arty A7-100T (Xilinx, Artix7) used by main.v.

# clk100mhz: 100 MHz clock.
set_property -dict {PACKAGE_PIN E3 IOSTANDARD LVCMOS33} [get_ports {clk100mhz}]
create_clock -period 10.000 [get_ports {clk100mhz}]

# ld0: RGB LED (active high).
set_property -dict {PACKAGE_PIN G6 IOSTANDARD LVCMOS33} [get_ports {ld0[0]}]
set_property -dict {PACKAGE_PIN F6 IOSTANDARD LVCMOS33} [get_ports {ld0[1]}]
set_property -dict {PACKAGE_PIN E1 IOSTANDARD LVCMOS33} [get_ports {ld0[2]}]
