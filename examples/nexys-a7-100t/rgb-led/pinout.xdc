# Pins of Nexys A7-100T / Nexys 4 DDR (Xilinx, Artix7) used by main.v.

# clk100mhz: 100 MHz clock.
set_property -dict {PACKAGE_PIN E3 IOSTANDARD LVCMOS33} [get_ports {clk100mhz}]
create_clock -period 10.000 [get_ports {clk100mhz}]

# ld16: RGB LED (active high).
set_property -dict {PACKAGE_PIN N15 IOSTANDARD LVCMOS33} [get_ports {ld16[0]}]
set_property -dict {PACKAGE_PIN M16 IOSTANDARD LVCMOS33} [get_ports {ld16[1]}]
set_property -dict {PACKAGE_PIN R12 IOSTANDARD LVCMOS33} [get_ports {ld16[2]}]
