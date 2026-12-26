# Troubleshooting

## macOS or Windows won't open Logix IDE

Follow the steps for your system on the
[**Latest** release](https://github.com/openlogix/logix-ide/releases/latest)
again, from the download. While Logix IDE isn't signed yet, they include a
step that tells your computer you chose to open it. See
[Installing](installing.md).

## The FPGA tools don't download

On its first start, Logix IDE needs an internet connection to download the FPGA
tools. If it fails, a red bar shows the problem; check your connection and
click **Retry**.

## Upload can't find the board

- Check that the board is plugged in and powered.
- Try another USB cable: some cables only charge and don't carry data.
- Look next to the board list: **Detected** means a connected
  device fits the selected board. If it says **Not detected**, click it to
  see the connected devices and the boards each may be.
- Some boards, such as the Soan-Papdi-Mini, are programmed through their own
  bootloader, and the computer doesn't find them while a design runs, though
  they're plugged in. Put the board in its bootloader, then upload.
- Open **Tools > Connected Devices…** to see what the computer finds, and
  which boards each device looks like. If the board is listed, check that
  the board selected in the toolbar matches it. Boards come first in the
  list. A device marked **no driver yet** (on Linux, **no udev rule yet**) needs
  a driver or a udev rule first: Logix IDE can't read its name until then, so it says which board
  it may be, and what to do.
- On Windows: if the board needs the WinUSB driver, Upload offers it, and
  **Tools > Connected Devices…** shows each board's driver. See
  [Drivers on Windows](using-logix.md#drivers-on-windows).

## Windows didn't install the driver

- When Windows asks whether Logix Engine may make changes, choose **Yes**:
  without it nothing changes, and Upload offers the driver again next time.
- Unplug the board, plug it in again, and choose **Upload** again.
- If it still fails, the output shows why. Report it (see
  [Still stuck?](#still-stuck)) with the Logix IDE log.

## My design is gone after unplugging the board

The board uploads to RAM, which loses the design when the board is powered
off; when it powers up, it runs whatever design is in its flash. The output
says "Programmed the RAM of the …" after such an upload. If the board can also upload to
flash, choose **Flash** next to the board (see
[Board options](using-logix.md#board-options)); if not, upload again after
powering it up.

## "The project has no pin file"

A design needs a pin file (e.g. `pinout.pcf`) that tells which FPGA pins
connect to what on the board. Start a new project with the board selected
(**File > New Project**), or open one of the board's examples
(**File > Examples…**), and use its pin file. Then choose the pins in
[the pin file's form](using-logix.md#pin-file).

## A mistake isn't underlined while typing

Live checking catches mistakes in the grammar, such as a missing `;`. Other
mistakes, such as a name that isn't declared or a wrong type, are found when
you click **Verify**. If nothing is underlined at all, check that **Check
code while typing** is on in **Settings**.

## My board isn't in the list

Logix IDE's build engine, Logix Engine, has 81 [supported boards](https://www.openlogix.org/logix-catalog/boards/) so far, with
iCE40, ECP5, Gowin and Xilinx 7-series FPGAs (the [supported FPGAs](https://www.openlogix.org/logix-catalog/fpgas/)), programmed with
openFPGALoader, iceprog, dfu-util or icesprog. More boards are added as their programmers are
supported. A project for a board that isn't supported yet opens, but
Verify and Upload ask you to choose another board.

If your board uses one of these programmers, you can add it yourself, in a
file in your project: see [Custom boards](custom-boards.md).

A board that can be programmed through different USB adapters, or into
flash or RAM, is listed once: choose the adapter or memory next to the
board (see
[Board options](using-logix.md#board-options)).

## An example isn't in the list

Logix IDE comes with examples for the boards it supports; boards it doesn't
support yet have none (see above).

## A build or simulation doesn't finish

Click the **Stop** button ![Stop button](images/icon-stop.png){ .toolbar-icon }. A simulation that never ends usually means
the testbench doesn't reach `$finish`.

## Starting over

To download the FPGA tools again and reset the settings, quit Logix IDE and delete the
`~/.logix/ide` folder. Your projects aren't affected. The next start downloads
the tools again.

## Still stuck?

Please report a problem with **Help > Report a Problem**, or
[on GitHub](https://github.com/openlogix/logix-ide/issues/new). Include what you did
and what Logix IDE showed (the output area has the details), and attach the
Logix IDE logs: **Help > Show Log Folder** opens this run's log folder in
Finder (File Explorer on Windows); drag the `.log` files in it into the report.
If it can't be opened, the output area shows its path. **Help > System
Info…** lists the versions of everything Logix IDE uses; click **Copy** and
paste them into the report too.
Each run of Logix IDE has a folder of its own, in `~/.logix/ide/logs`, named by
the date and time it started, so for a run that has ended, pick its folder
there. The folder has Logix IDE's log, `ide.log`, and the logs of the
programs it started, such as `ide.engine.log` for the FPGA tools.
Logix IDE keeps the folders of its last 10 runs. The
logs have what the output area showed and what Logix IDE did, including the paths
of your projects; it stays on your computer unless you attach it.
