# Pins of Arty S7-50 (Xilinx, Spartan7) used by main.v.

# clk12mhz: 12 MHz clock.
set_property -dict { PACKAGE_PIN F14 IOSTANDARD LVCMOS33 } [get_ports {clk12mhz}]
create_clock -period 83.333 [get_ports {clk12mhz}]

# clk100mhz: 100 MHz clock.
set_property -dict { PACKAGE_PIN R2 IOSTANDARD SSTL135 } [get_ports {clk100mhz}]
create_clock -period 10.000 [get_ports {clk100mhz}]

# ld: 4 LEDs (active high).
set_property -dict { PACKAGE_PIN E18 IOSTANDARD LVCMOS33 } [get_ports {ld[0]}]
set_property -dict { PACKAGE_PIN F13 IOSTANDARD LVCMOS33 } [get_ports {ld[1]}]
set_property -dict { PACKAGE_PIN E13 IOSTANDARD LVCMOS33 } [get_ports {ld[2]}]
set_property -dict { PACKAGE_PIN H15 IOSTANDARD LVCMOS33 } [get_ports {ld[3]}]
