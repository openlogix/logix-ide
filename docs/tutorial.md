# Tutorial

This page takes you from nothing to your own design running on an FPGA
board. You'll install Logix IDE, open an example that blinks an LED, look at
what the tools tell you about it, upload it to your board, and then change it
and save it as your own project.

The steps use the **iCESugar v1.5** board as the example. They're the same for
every one of the [supported boards](https://www.openlogix.org/logix-catalog/boards/); only the example's details differ.

## What you need

- **A computer:**

    === "macOS"

        A Mac with **Apple Silicon** (M1 or newer) and macOS 11 or newer.

    === "Windows"

        A 64-bit (x64) PC with Windows 10 or 11.

    === "Linux"

        A 64-bit (x64) PC with Linux: Ubuntu 22.04 or newer, Debian, or a
        system based on them. For other Linux systems, the release also has
        an AppImage: the least preferred option, which may need some manual
        setup.

- **An FPGA board:** one of the [supported boards](https://www.openlogix.org/logix-catalog/boards/), and the USB
  cable that connects it to your computer. You can follow most of this page
  without a board; only the upload needs one. You can also add a board that
  isn't on the list ([Custom boards](custom-boards.md)), but
  that's outside this tutorial.
- **An internet connection:** the first time you start Logix IDE.

The steps that differ between macOS, Windows and Linux have a tab for each:
choose yours once, and every tab on these pages follows.

There's nothing else to install: Logix IDE downloads the FPGA tools it needs.

## 1. Install Logix IDE

Open the [**Latest** release](https://github.com/openlogix/logix-ide/releases/latest)
and follow the steps for your system on that page. [Installing](installing.md)
says more.

## 2. Start Logix IDE

=== "macOS"

    Open **Finder**, click **Applications** in the sidebar and double-click
    **Logix IDE** (or press Command-Space, type `Logix IDE` and press
    Return). Dragging it into Applications only copied it, so this is its
    first start.

=== "Windows"

    Open the **Start** menu and click **Logix IDE** (or press the Windows
    key, type `Logix IDE` and press Enter).

=== "Linux"

    On Ubuntu, click **Show Applications** (the grid of dots at the bottom
    of the dock, on the left of the screen), type `Logix IDE` and click its
    icon.

    If you installed the AppImage, start it from a terminal, as the
    release's steps say: it adds no icon to your applications.

The first time, Logix IDE downloads its FPGA tools, which takes a few minutes. The status bar at the
bottom of the window shows the progress, and the output area above it shows
what's happening:

```
Downloading logix-ide-examples 2026.11.12...
Downloaded logix-ide-examples 2026.11.12.
Downloading Logix Engine 2026.11.12...
Downloaded Logix Engine 2026.11.12.
Downloading logix-core 2026.11.11...
Downloaded logix-core 2026.11.11.
475 examples available.
Ready.
```

When the output says **Ready.**, you can start. Later starts take only a
few seconds and work without internet. Logix IDE checks for newer releases
of Logix Engine, its FPGA tools and the examples once a day, when you use it, and downloads
them by itself; **Help > Check for Updates** checks now.

The window shows the start screen, with buttons for a new project, an existing
project and the examples:

![The start screen: New Project, Open Project, Examples and recent projects](images/start.png)

## 3. Connect your board and select it

Connect the board to your computer with its USB cable. Then select it in the board
list in the toolbar: type part of its name to find it. The list starts with
the boards you've used recently, followed by every board grouped by FPGA
family. The iCESugar v1.5 is selected at first.

Next to the board list, **Not detected** changes to **Detected** when Logix
IDE finds your board on USB.

## 4. Open the Blinky example

Click **Examples…** on the start screen. The window lists the examples for
your board: select **blinky** and click **New Project**.

Blinky opens as a new project. Its files are in tabs above the editor:

- `main.v` is the design, written in Verilog. On the iCESugar v1.5 it blinks
  the RGB LED in green, about once a second. Its comments explain each part.
- `pinout.pcf` is the pin file: it says which FPGA pins connect to what on the
  board, such as the clock and the LED. Its tab shows it as
  [a form](using-logix.md#pin-file); **Text** shows the file itself.
- `main_tb.v` is a testbench: it checks the design on your computer, without
  a board.

## 5. Verify the design

Click **Verify** ![Verify button](images/icon-verify.png){ .toolbar-icon },
the first button in the toolbar. Logix IDE checks the design for common
errors and builds it. The status bar then says how much of the FPGA the
design uses:

```
Build succeeded in 1.2 s. Uses 1% of logic cells.
```

The output also says how fast the design's clock can run.

If there's an error, Logix IDE marks its line in the editor, the status
bar says **Build failed.** and the output says what's wrong; hover over the
mark to read the message. Syntax errors
are marked as you type, before you click Verify:

![A syntax error marked on line 20, with the message shown on hover](images/error.png)

## 6. Look at the board utilization

Verify's message gives the totals. For the details, choose **Project > Board
Utilization…**: it lists each FPGA resource the design uses, such as logic
cells, RAM blocks and I/O pins, with how many the FPGA has, and the design's
clocks: here `clk` runs at 12 MHz and could run at almost 80.

![The Board Utilization window: the used resources with their descriptions, then the clock](images/board-utilization.png)

## 7. See the design as a diagram

Choose **Project > Show Project Diagram**. Logix IDE draws the design as a schematic
in a window of its own: the counter's register, the RGB LED's driver and the
pins.

![The diagram of the blinky design: the clock, the counter, the RGB LED's driver and its pins](images/diagram.png)

Try it:

- **Hover** over a block or a wire to see its details, such as a signal's
  name and width.
- **Hover** over the counter to see its line in `main.v`.
- **Drag** to move the drawing, **scroll** to zoom, and click **Fit** to see
  all of it again.

You can keep the window open while you work: it's drawn again after each
Verify. [Diagram](using-logix.md#diagram) has more.

## 8. Run the tests

Click **Run Tests** ![Run Tests button](images/icon-test.png){ .toolbar-icon }.
Logix IDE runs the testbench, `main_tb.v`, which drives the design with a
clock and checks that the LED turns on and off when it should. The output says
whether each test passed. Run the tests after every change, to make sure the
design still works.

## 9. Simulate the design

Click **Simulate** ![Simulate button](images/icon-simulate.png){ .toolbar-icon }.
Logix IDE runs the testbench too, but instead of a pass or fail result it opens
the design's signals in the **Waveforms** window.

![The Waveforms window showing a testbench's signals over time: the clock, the LEDs, and the design's counter](images/waveforms.png)

Try it:

- **Read the waves:** each row is one signal over time, from left to right:
  the clock ticking and the LEDs changing.
- **Zoom** with the mouse wheel or a pinch on the trackpad, around the
  pointer, to see single clock cycles or the whole simulation.
- **Click** on the waves to put the cursor there: the **Value** column shows
  every signal's value at that moment.
- **Add a signal:** open **dut** (the design) in the list on the left and
  tick **counter**: the counter counting up, and **green_on** following its
  top bit.

The window keeps what you chose: the next simulation opens the same way.
Close it when you're done.

[Testbenches and simulation](testbenches.md) explains both.

## 10. Upload it to the board

With the board connected, click **Upload**
![Upload button](images/icon-upload.png){ .toolbar-icon }, next to Verify.
Logix IDE builds the design if it changed and programs the board. A few
seconds later the LED starts blinking: on the iCESugar v1.5, the RGB LED
blinks green.

=== "macOS"

    No driver is needed: macOS lets Logix IDE program every board as it is.

=== "Windows"

    The iCESugar v1.5 needs no driver. Many other boards, such as those with
    an FTDI chip, need the WinUSB driver first: the first time, Upload asks
    to install it. Click **Install Driver**, then **Yes** when Windows asks
    whether Logix Engine may make changes to your device. Installing takes a
    minute or two, then the upload goes on. See
    [Drivers on Windows](using-logix.md#drivers-on-windows).

=== "Linux"

    On Linux, a board needs a udev rule that lets your user account use it
    before Logix IDE can program it. The first time,
    Upload asks to add it: click **Add udev Rule**, then enter your password when
    Linux asks for it, and the upload goes on. See
    [udev rules on Linux](using-logix.md#udev-rules-on-linux).

The design is stored in the board's flash memory, so it runs again whenever
the board gets power, even without your computer.

## 11. Modify the design

Now make it yours. In `main.v`, the counter's width `N` sets how fast the LED
blinks: each step down doubles the speed. Find this line:

```verilog
parameter N = 24
```

Change `24` to `22` and click **Upload**. The LED now blinks four times as
fast.

## 12. Save it as your project

Choose **File > Save Project** and give the project a name. Logix IDE creates
a folder for it in your projects folder and lists it under **Recent
projects** on the start screen. The projects folder is, by default:

=== "macOS"

    `~/Documents/OpenLogix/IDE`

=== "Windows"

    `Documents\OpenLogix\IDE` in your user folder

=== "Linux"

    `~/Documents/OpenLogix/IDE`

## 13. Look inside with the debugger

A simulation shows every signal, but only on your computer. The debugger
shows them on the board itself: Logix IDE adds a small debugger to the
design, which reads the signals you choose while the design runs and lets
you set some of them. It talks to your computer over the board's USB serial
port, on the same cable, and your code doesn't change.

1. Choose **File > Examples…**, select **debugger-demo** (**debug-demo** in
   Logix IDE 2026.12.23 and earlier) and click **New Project**. Its LED
   breathes: it fades in and out, about every 4 seconds.
2. Click **Debug**
   ![Debug button](images/icon-debug.png){ .toolbar-icon }, next to Upload.
   It first shows its choice of signals: debugger-demo has chosen its own, so
   click **Debug**.
3. Logix IDE builds the design with the debugger, programs the board and
   opens the **Debugger** window. Under **Watch**, the fade's signals change
   as the LED breathes, and the chart draws them over time.
4. Under **Drive**, type `0` in **speed**'s field and click **Drive**: the
   fade stops, and the LED stays as it is. Type `44` and click **Drive**:
   it breathes twice as fast as at the start.
5. Click **Pulse** on **reverse**: the fade turns around at once.
6. Click **Release** on **speed** to give it back to the design.
7. Click **Stop** ![Stop button](images/icon-stop.png){ .toolbar-icon } to
   end debugging.

To debug your own design, click **Debug** in its project and choose the
signals to watch and to drive. See [Debug](using-logix.md#debug).

## 14. Explore the boards

Open the board list in the toolbar to see the [supported boards](https://www.openlogix.org/logix-catalog/boards/),
81 so far, and any boards of your own ([Custom boards](custom-boards.md)). The **ⓘ** button next to the list opens the **Board Explorer**, with
the selected board's facts: its FPGA, what its pins connect to (the clock, LEDs,
buttons), how it's programmed, and its examples.

## 15. Explore the settings

Open the settings to change how Logix IDE works:

=== "macOS"

    Choose **Logix IDE > Settings…**.

=== "Windows"

    Choose **File > Settings…**.

=== "Linux"

    Choose **File > Settings…**.

The settings are:

- **Projects folder location**: where new projects are saved.
- **Editor font size**, **Interface scale** and **Theme** (System, Light or
  Dark).
- **Show the output**: when the output area comes back by itself after you
  hide it.
- **Show lint warnings on Verify**: turn it off to skip the design check.
- **Check code while typing**: mark syntax errors as you type.
- **Show info when hovering**: show how a name is declared when you hover over it.
  It works only while **Check code while typing** is on.
- **Save changes automatically**: on by default; once a project is saved,
  your changes are saved as you work.

## If something goes wrong

| Problem | What to do |
| :--- | :--- |
| macOS or Windows won't open Logix IDE | Follow the steps for your system on the [**Latest** release](https://github.com/openlogix/logix-ide/releases/latest) again: they include the step that allows a release that isn't signed yet. |
| On Windows, Upload says the board needs a driver | Click **Install Driver**, then **Yes** in Windows' prompt. See [Drivers on Windows](using-logix.md#drivers-on-windows). |
| The FPGA tools don't download | A red bar says what went wrong and what to do, such as checking your internet connection. Then click **Retry**. |
| Upload can't find the board | Check that **Detected** shows next to the board list, and try another USB cable: some cables only charge. |
| Your board isn't in the list | It isn't supported yet. To ask for it, choose **Help > Report a Problem**, or add it yourself: see [Custom boards](custom-boards.md). |

[Troubleshooting](troubleshooting.md) covers these and more.

## Next steps

- Take the [tour](tour.md) of the window: the toolbar, the files of a project
  and what each part does.
- Open more examples with **File > Examples…**, such as **rgb-led** on the
  iCESugar v1.5.
- Look up menus, keyboard shortcuts and settings in
  [Using Logix IDE](using-logix.md).
