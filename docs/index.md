# Logix IDE Docs

These are Logix IDE's docs. Its **main page**, what it is and how to get
it, is [www.openlogix.org/ide](https://www.openlogix.org/ide/); the code is
on [GitHub](https://github.com/openlogix/logix-ide).

**FPGA design, made easy.**

Logix IDE is a simple IDE for FPGAs, made for beginners. Write your
design in Verilog, click **Verify** to check it and **Upload** to program your
board.

![The Logix IDE window after Verify: the design in the editor, and the build's usage report below](images/main.png)

Behind the scenes, Logix IDE uses open source FPGA tools, through
[Logix Engine](https://www.openlogix.org/engine/). You don't
need to know them or install anything else: Logix IDE downloads what it needs on
its first start.

## What Logix IDE does

- **Edit** Verilog and SystemVerilog, with syntax colors, mistakes
  underlined as you type, tabs for the project's files, and Auto Format.
- **Find** and replace text in the whole project, rename a name everywhere
  it's used, and go to where it's declared.
- **Choose** the design's pins in a form.
- **Verify** a design: lint it for common mistakes, build it, and see how much
  of the FPGA it uses and how fast it can run.
- **Upload** it to your board; Logix IDE shows when it's connected.
- **Test** it with testbenches, and **simulate** it to see the signals over
  time.
- **Learn** from hundreds of examples for over 80 boards.
- **See** your design as a diagram.
- **Add** ready-made modules, such as a PLL, a UART or a multiplier, with Code Wizards.
- **Debug** the design on the board: watch and set its signals as it runs.
- **Talk** to the design over the board's serial port in the Serial Monitor.

## Platforms

Logix IDE runs on **macOS with Apple Silicon**, **Windows (x64)** and
**Linux (x64)**.

## Next steps

- [A tour of Logix IDE](tour.md): what's on the screen and how it all fits together.
- [Install Logix IDE](installing.md)
- [Tutorial](tutorial.md): from nothing to your own design running on your board.
