# A tour of Logix IDE

A short walk through Logix IDE for new users: what it is, what's on the screen,
and the path from an idea to a programmed board. Each part links to the page
with the details.

## What Logix IDE is

**FPGA design, made easy.** If you've used a simple microcontroller IDE,
Logix IDE will feel familiar: you write code, click **Verify** to check it, and
click **Upload** to put it on your board. The difference is the language:
you write **Verilog**, which describes hardware, instead of C or C++.

![The Logix IDE window after Verify: the design in the editor, and the build's usage report below](images/main.png)

## Why it's easy to start

- **One installer.** No Python, package managers or toolchain setup.
- **The FPGA tools come by themselves.** On its first start, Logix IDE downloads
  the open source FPGA tools it needs. You never have to learn or install
  them yourself.
- **Learn by example.** Almost 400 examples for over 80 boards.

To get it, see [Installing Logix IDE](installing.md).

## The toolbar

| Button | | What it does |
| :---: | :--- | :--- |
| ![Verify](images/icon-verify.png){ .toolbar-icon } | **Verify** | Checks the design and builds it |
| ![Upload](images/icon-upload.png){ .toolbar-icon } | **Upload** | Builds the design and programs the board |
| ![Debug](images/icon-debug.png){ .toolbar-icon } | **Debug** | Builds the design with the debugger, programs the board and shows its signals as it runs |
| ![Add Wizard Module](images/icon-wizard.png){ .toolbar-icon } | **Add Wizard Module** | Adds a module made by a Code Wizard, such as a PLL or a UART, to the project |
| ![Run Tests](images/icon-test.png){ .toolbar-icon } | **Run Tests** | Runs all the project's testbenches |
| ![Simulate](images/icon-simulate.png){ .toolbar-icon } | **Simulate** | Shows the signals over time in the Waveforms window |
| ![Stop](images/icon-stop.png){ .toolbar-icon } | **Stop** | Stops whatever is running |
| | Board list | Picks your board; the ones you used recently come first |
| | ⓘ | Shows the board in the Board Explorer: its FPGA, pins and examples |

Below the toolbar are a tab for each file, the editor and the output, and at
the bottom of the window a status line that says what Logix IDE is doing. Mistakes in the grammar, like a
missing `;`, are underlined as you type.

## A project is a folder

The main file is `main.v` (or `main.sv`, in SystemVerilog), and its module is
named `main`. Other
Verilog files and the board's pin file show up as tabs, and testbenches end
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
