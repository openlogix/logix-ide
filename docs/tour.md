# A tour of Logix IDE

A short walk through Logix IDE for new users: what it is, what's on the screen,
and the path from an idea to a programmed board. Each part links to the page
with the details.

## What Logix IDE is

**FPGA design, made easy.** If you've used a simple microcontroller IDE,
Logix IDE will feel familiar: you write code, click **Verify** to check it, and
click **Upload** to put it on your board. The difference is the language:
you write **Verilog**, which describes hardware, instead of C or C++.

## Why it's easy to start

- **One installer.** No Python, package managers or toolchain setup.
- **The FPGA tools come by themselves.** On its first start, Logix IDE downloads
  the open source FPGA tools it needs. You never have to learn or install
  them yourself.
- **Learn by example.** Hundreds of examples for over 80 boards.

To get it, see [Installing Logix IDE](installing.md).

## The window

![Logix IDE's window, its parts numbered as in the list below](images/main-numbered.png){ .numbered }

1. **Verify**: checks the design and builds it.
1. **Upload**: builds the design and programs the board.
1. **Debug**: builds the design with the debugger, programs the board and shows its signals as it runs.
1. **Add Wizard Module**: adds a module made by a Code Wizard, such as a PLL or a UART, to the project.
1. **Run Tests**: runs all the project's testbenches.
1. **Simulate**: shows the signals over time in the Waveforms window.
1. **Stop**: stops whatever is running.
1. **Board selector**: picks your board; the ones you used recently come first.
1. **Board Explorer**: shows the board's FPGA, pins and examples.
1. **Board options**: how the board is programmed.
1. **Detected** or **Not detected**: whether Upload can find the board.
1. **?**: opens the help for this window, in your browser. Other screens have one too.
1. **Tabs**: one for each file of the project.
1. **Editor**: your code. Mistakes in the grammar, like a missing `;`, are underlined as you type.
1. **Output**: what the FPGA tools print.
1. **Serial Monitor**: what your design prints over the board's serial port.
1. **Status bar**: what Logix IDE is doing, and the result when it's done.

[Using Logix IDE](using-logix.md#the-window) says more about each part.

## A project is a folder

The main file is `main.v` (or `main.sv`, in SystemVerilog), and its module is
named `main`. Other
Verilog files and the board's pin file (shown as [a form](using-logix.md#pin-file)) show up as tabs, and testbenches end
with `_tb.v`. New projects go to `~/Documents/OpenLogix/IDE`.

This is the idea of blinky, the first example to try. A counter counts clock
cycles, and its top bit drives the LED, so the LED blinks:

```verilog
module main (
    input sys_clk,
    output led
);
  reg [23:0] counter = 0;
  always @(posedge sys_clk) counter <= counter + 1;
  assign led = counter[23];
endmodule
```

More in [Using Logix IDE](using-logix.md#projects).

## Start from an example

**File > Examples…** lists the examples for each board, with a search box.
Every board's list starts with **bare-minimum**: the board's pins and a
design that does nothing yet, to start from scratch. Choosing a board never
changes your files.

![The Examples window: boards grouped by FPGA family on the left, the selected board's examples on the right](images/examples.png)

## Verify: check, build, report

The **Verify** button ![Verify button](images/icon-verify.png){ .toolbar-icon } checks the design for common mistakes, builds it for your board,
and reports how much of the FPGA it uses and how fast it can run
(**Project > Board Utilization…** has every resource). A mistake
is marked on its line; hover over the mark to read it, or click the
`file:line` link in the output to jump there.

![A syntax error marked in the editor, with the message shown on hover](images/error.png)

## Upload: put it on the board

Plug the board in by USB. Next to the board list, Logix IDE says **Detected**.
Click the **Upload** button ![Upload button](images/icon-upload.png){ .toolbar-icon }: Logix IDE builds the design, shows how much of the FPGA it
uses, and programs the board. If it can't find the board,
**Tools > Connected Devices…** shows what's plugged in, and
[Troubleshooting](troubleshooting.md#upload-cant-find-the-board) has tips.

![The board list: recently used boards first, then all boards by FPGA family](images/boards.png)

## Test without a board

A **testbench** drives your design's inputs and checks its outputs, with no
board needed. The **Run Tests** button ![Run Tests button](images/icon-test.png){ .toolbar-icon } runs them all and shows each result;
the **Simulate** button ![Simulate button](images/icon-simulate.png){ .toolbar-icon } shows the signals over time in the Waveforms window. Most examples come with
a testbench. More in [Testbenches and simulation](testbenches.md).

![Run Tests: the testbench's output and its result](images/tests.png)

## See what you built

**Project > Show Project Diagram** draws your design as a schematic in a window of
its own: its modules, registers, logic and the FPGA's own blocks, with the
wires between them. It's a good way to check that the hardware you described
is the hardware you meant. Double-click a module to open it, and hover any
other block to see where it is in your files.

![The diagram of the blinky design](images/diagram.png)

## Your first blink

1. Pick your board in the toolbar.
2. On the start screen, click **Examples…** (or **File > Examples…**),
   then open blinky.
3. Click the **Verify** button ![Verify button](images/icon-verify.png){ .toolbar-icon }.
4. Click the **Upload** button ![Upload button](images/icon-upload.png){ .toolbar-icon }. The LED blinks.

The [tutorial](tutorial.md) walks through it step by step.
