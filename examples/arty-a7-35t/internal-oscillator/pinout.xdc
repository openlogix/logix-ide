# Pins of Arty A7-35T (Xilinx, Artix7) used by main.v.

# clk100mhz: 100 MHz clock.
set_property -dict {PACKAGE_PIN E3 IOSTANDARD LVCMOS33} [get_ports {clk100mhz}]
create_clock -period 10.000 [get_ports {clk100mhz}]

# ld: LEDs 0 to 3 (active high).
set_property -dict {PACKAGE_PIN H5 IOSTANDARD LVCMOS33} [get_ports {ld[0]}]
set_property -dict {PACKAGE_PIN J5 IOSTANDARD LVCMOS33} [get_ports {ld[1]}]
set_property -dict {PACKAGE_PIN T9 IOSTANDARD LVCMOS33} [get_ports {ld[2]}]
set_property -dict {PACKAGE_PIN T10 IOSTANDARD LVCMOS33} [get_ports {ld[3]}]

# oscillator_clk: the FPGA's oscillator, 65 MHz, at its fastest, 97.5 MHz.
create_clock -period 10.256 [get_nets {oscillator_clk}]
