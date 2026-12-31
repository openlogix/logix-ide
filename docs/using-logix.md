# Using Logix IDE

## The window

![Logix IDE's window, its parts numbered as in the list below](images/main-numbered.png){ .numbered }

1. **Verify**: checks the design and builds it.
1. **Upload**: builds the design and programs the board.
1. **Debug**: builds the design with the debugger, programs the board and shows its signals as it runs.
1. **Add Wizard Module**: adds a module made by a Code Wizard, such as a PLL or a UART.
1. **Run Tests**: runs all the project's testbenches.
1. **Simulate**: shows the signals over time in the Waveforms window.
1. **Stop**: stops whatever is running.
1. **Board selector**: the board your project is for.
1. **Board Explorer**: the board's FPGA, pins and examples.
1. **Board options**: how the board is programmed, such as **USB · Flash**.
1. **Detected** or **Not detected**: whether Upload can find the board.
1. **?**: opens the help for this window, in your browser. Other screens have one too.
1. **Tabs**: one per file of the project. A dot marks unsaved changes
    (with auto save, only when saving failed). A
    flask marks testbenches, a chip marks the board's pin file (a pin file
    for another kind of board has no chip, since this board doesn't use it);
    hover over a tab to see what its file is for. When a project has more
    tabs than fit, scroll them with the mouse wheel or the trackpad, and
    **▾** at their right end lists all the files, the ones you looked at
    most recently first; type part of a name to find one. **Edit > Go to
    File…** opens the same
    list in any project.
1. **Editor**: Verilog and SystemVerilog with syntax colors. Mistakes in the
    grammar (a missing `;`, a misspelled keyword) are underlined as you type.
    Other problems, such as a name that isn't declared, are found by Verify
    and marked when you click it. Hover over a mark to read it. A tab with a
    problem has a red circle with "!" after its name (a yellow triangle for a
    warning), whether it's open or not; it goes when the problem is fixed, or
    for problems Verify found, when you edit the file. Hovering over a name shows how it's
    declared.
1. **Output**: what the FPGA tools print. References like `main.v:12` are
    links to that line. Select text in it and copy it as usual, or
    right-click for **Copy**, **Select All** and **Clear Output**. **Clear**
    (in the status bar) and **Clear Output** empty the output and the status
    line; the marks on files with problems stay. Opening, creating or
    closing a project clears the output too, so it shows only that
    project's lines. Drag the bar above it to resize it. To hide it, drag
    the bar all the way down, click **Hide**, or use **View > Toggle Bottom Pane** (it hides the Serial Monitor tab too);
    it comes back with **Show**, by dragging the bar up, and by default when
    a command starts, such as Verify or Upload (see **Show the output** in
    Settings).
1. **[Serial Monitor](#serial-monitor)**: what your design prints over the board's serial port.
1. **Status bar** (at the bottom of the window): while Logix IDE is busy (checking the tools, verifying,
    uploading, opening an example…), a spinning circle and what it's doing.
    When it's done, the result, e.g. "Build succeeded…", or **Ready.**

Not in the picture:

- **Right-click** in the editor for **Go to Definition** (jump to where the
  name you clicked is declared, in this file or another), **Go Back** and
  **Go Forward**, **Rename** (see [Rename](#rename)), Cut, Copy, Paste, Select All, **Comment/Uncomment**,
  Auto Format and **Add Wizard Module**, and for the open file: **Show Module Diagram** in a
  design file, **Run Test** and **Simulate Test** in a testbench.
  These act on that file, or on the module at the cursor; the menu bar's
  **Run Tests**, **Simulate** and **Show Project Diagram** act on the whole project.
  **Comment/Uncomment** also works in pin files, with their
  own comment mark (`#`, or `//` in `.cst` files); Auto Format is for
  Verilog files only.
- **Go Back** and **Go Forward** (the arrows at the right end of the file
  tabs, and in the **Edit** and right-click menus) return to where you were in the code, such
  as after **Go to Definition**. The arrows show once there's a place to
  return to.
- **Other windows**: Simulate, Show Project Diagram and Debug open the Waveforms,
  Diagram and Debugger windows. When one is hidden behind the main window,
  **View > Debugger**, **View > Waveforms** or **View > Diagram** brings it
  to the front.

## Projects

A project is a folder. Its main file is always `main.v` (or `main.sv` for
SystemVerilog), and the design's top module must be named `main`. Other
files in the folder show up as tabs:

- more Verilog or SystemVerilog files (`.v`, `.sv`, `.vh`, `.svh`),
- the board's pin file (`.pcf`, `.lpf`, `.cst` or `.xdc`, see [Pin file](#pin-file)),
- testbenches (`*_tb.v`, see [Testbenches and simulation](testbenches.md)).

Logix IDE also keeps a small `logix-ide.toml` with the project's settings, such
as its board and its [project settings](#project-settings). You don't need
to edit it, but you can, and you can add comments (lines starting with `#`);
Logix IDE keeps them.

Other files and subfolders in the project folder are kept as they are, and
data files (such as memory contents) go along to the build. Verilog and pin
files inside subfolders aren't part of the design: Logix IDE only builds the
ones at the top of the folder. Keep each project in its own folder, not
inside another project.

- **New project**: **File > New Project** gives the selected board's pin
  file and an empty design (the board's **bare-minimum**), ready to build.
  **File > Examples…** starts from one of the board's examples instead.
- **New file**: the **+** at the end of the tabs, or **File > New File…**.
  Double-click a tab to rename it; right-click it to
  rename or delete it (the main file, `main.v` or `main.sv`, keeps its name
  and can't be deleted), or for the commands that work on that file, such as
  **Auto Format**. Renaming a file such as `adder.v` asks whether to
  rename its testbench, `adder_tb.v`, too; a testbench's waveform view
  is renamed or deleted with it. Module names inside files don't change: use
  [Rename](#rename) for them.
  These changes, like edits, are saved when you save the project.
- **Open, close and save**: **File > Open Project…**, **Open Recent**,
  **Close Project**, **Save Project**, **Save Project As…**.
  Logix IDE reopens the last project when it starts, unless you closed it.
  With no project open, the start screen offers a new project, opening a
  project or an example, and your recent projects;
  the board in the toolbar is the one new projects use.
  **Save Project As…** over an existing project replaces it; the old one goes to
  the Trash (the Recycle Bin on Windows).
- **Auto save**: once a project is saved, your changes are saved by
  themselves, a second after you stop typing and when you switch to
  another app, so another editor or an AI agent working on the same
  project always sees them, and no dot marks unsaved changes unless a
  save fails. A new project or an example waits for its first **Save**.
  Turn it off in Settings.
- **Changes from other programs**: when another editor or an AI agent
  changes a saved project's folder, Logix IDE shows it at once, without
  asking: changed files reload in their tabs (**Undo** goes back past
  the change), new files get tabs, deleted files lose theirs, and a board
  chosen in `logix-ide.toml` shows in the toolbar.
- **Show Project Folder**: **Project > Show Project Folder** opens the
  folder in Finder (File Explorer on Windows). A new project gets its folder when it's first saved, so
  for a project not saved yet, it offers **Save As…** first.
  **Project > Copy Project Folder Path** puts the folder's path on the
  clipboard instead, to paste after `cd` in a terminal. A path with a
  space or another special character is copied in quotes, as the shell
  needs it.

## Boards and examples

Choose the board in the toolbar's board list; the project remembers it.
The keyboard works too.

![The board list, its parts numbered as in the list below](images/boards-numbered.png){ .numbered style="width: 20rem" }

1. **Your board**. Click it to open the list.
1. **Detected** or **Not detected**: whether Upload can find the selected
    board; Upload then checks. Click it to see the connected devices and the
    boards each may be.
1. **Search**: type part of a board's name.
1. **Recently used**: the boards you picked most recently.
1. **All boards**, grouped by FPGA family (such as Lattice iCE40, Gowin GW1N
    or Xilinx Artix-7). Click a group's name to open or close it; the group
    of the current board opens by itself.

Choosing a board opens **Project options** for it:

![Project options after choosing the iCEBreaker, its parts numbered as in the list below](images/project-options-numbered.png){ .numbered }

1. **Current project** changes the board of your current project, files
    unchanged. A note says what that means, such as when the new board has
    another FPGA and needs another pin file.
1. **New project** starts a new project from **bare-minimum** or one of the
    board's examples.
1. **Cancel** keeps the board you had.

Choosing the current board again is a quick way to get to its examples. On
the start screen, with no project open, it offers only the new projects, and
the board you chose stays selected for your next project.

### Board Explorer

**Tools > Board Explorer…** (or the **ⓘ** next to the board, which opens
it at the selected board) shows everything Logix IDE knows about FPGAs and
boards, your project's own boards included.

![The Board Explorer showing the iCESugar v1.5, its parts numbered as in the list below](images/board-explorer-numbered.png){ .numbered }

1. **Search**: type part of a name to find it in the list.
1. **What to list**: the FPGA families, the FPGAs Logix IDE supports (also
    those no board has yet), the boards or the examples.
1. **The list**, grouped by family like the board list. Click a group's name
    to fold it, or an entry to see its details.
1. **Details**: a board's FPGA, how to program it, its resources (clocks,
    LEDs, buttons and the pins they're on) and examples; an FPGA's family,
    its FPGA ID (what a board file of your own names) and the boards that
    use it; and so on. Everything named there is a link: click it to see its
    details, and **Back** returns.
1. **Close**, and **Select This Board**, which selects the board shown (or
    **Open Example**, which opens the example shown).

To find a board like yours, look at its FPGA's boards, or type the FPGA in
the board list's search, such as `up5k` or `xc7a35t`.

### Code Wizards

A Code Wizard adds design code to your project, made from a few values. Click
the **Add Wizard Module** button
![Add Wizard Module button](images/icon-wizard.png){ .toolbar-icon } in the
toolbar, or choose **Project > Add Wizard Module**, the editor's right-click
menu, or **Add Wizard Module** on the Code Wizards page. Code Wizards are grouped by
what they're for: point at a group to see its Code Wizards, such as
**Communication > UART…**. A Code Wizard the selected board can't use, such as
the PLL Wizard on a board whose FPGA has no PLL, is greyed out.

![The toolbar's Add Wizard Module menu, its Communication group open: I2C Controller, SPI Controller and UART](images/wizards-menu.png)

The PLL Wizard, for example, takes your board's clock and the frequency
you want, and gives the PLL code for the selected board's FPGA, with the
frequency you actually get, how far it is from the one you asked for, and
any warnings. When the PLL can't make your frequency exactly, **Exact
nearby** lists a few close ones that it can: click one to use it.

![The UART Wizard, its parts numbered as in the list below](images/wizard-numbered.png){ .numbered }

1. **The module as a block**, its inputs on the left and its outputs on the
    right (buses drawn thicker, with their bits). When the module has clear
    sides, such as your design and an SD card, each has a section of its own
    with its name. Hover over a port to read what it's for.
1. **Module name**: names the module, so a project can have several PLLs,
    such as `pll` and `pll_video`. Some Code Wizards fill it in with a name
    that says the values, such as `clock_divider_1khz`, until you type your
    own.
1. **Values**: what the module is made from. Hover over one to see what it's
    for and the numbers it can take. The arrows of a number, its own or the
    Up and Down keys, go to the next value it can take and stop at the
    highest and lowest: the next power of 2 for a value that must be one,
    such as a FIFO's depth. A longer form has its values in groups, such as
    **FIFOs** here.
1. **Results**: what you actually get, such as the exact baud rate and how
    far it is from the one you asked for. An error or a warning shows here
    too, and a short note at the top of the window, such as **1 warning**,
    takes you to it.
1. **Timing**: how the module's signals follow each other, a column per clock
    cycle, with **…** where cycles are skipped. Here **Send** shows a byte
    going out, and **Receive** one coming in. Inputs are read at the rising
    clock edge that ends a cycle, and outputs change right after it. Code
    Wizards whose timing doesn't fit in a small table have none.
1. **The code**, which follows your values as you type. Right-click it for
    **Select All**, which selects it all, and **Copy**, which copies what
    you've selected.
1. **Close**, and **Add to wizards.sv**, which puts the module in the
    project.

The code is a module of its own: **Add to wizards.sv** puts it in the
project's `wizards.sv`, the one file that holds all its Wizard modules, and
you use the module in your design by its ports. In the PLL Wizard, **In
simulation** says what the code does when it's simulated, where the FPGA's
PLL isn't there: by default it passes the input clock through.

#### Multiplier Wizard

The Multiplier Wizard, in the **Math** group, multiplies two numbers in the
FPGA's DSP blocks, its built-in multipliers. It can also add or subtract a
third number, or add up the products (**Operation**). **Optimize for** chooses
between a result in few clock cycles, a fast clock and few DSP blocks. On an
FPGA whose DSP blocks it can't use, it builds the multiplier from logic cells
and says so.

![The Multiplier Wizard: the module's block, the values in groups, the results, and the timing table](images/wizard-multiplier.png)

In **Timing**, **#1** is the first pair of numbers in the row of **a, b**, and
their product in the row of **p**, two cycles later.

To see it in a design, open your board's **mandelbrot** example, if it has
one: it draws a picture of the Mandelbrot set as text in the
[Serial Monitor](#serial-monitor), with one multiplier doing all the products.

#### The Code Wizards page

`wizards.sv`'s tab shows the **Code Wizards page**, with the project's
modules by name. A module you've just added or updated is highlighted.

![The Code Wizards page with a UART module, its parts numbered as in the list below](images/wizards-page-numbered.png){ .numbered }

1. **Add Wizard Module** adds another module.
1. **The arrow** shows the module's Code Wizard, after its group in the menu,
    such as **Communication > UART Wizard**, its status in words, and its values.
1. **The switch**: a module that's off stays in the file but isn't built.
    Only one module of a name is on, so turning one on turns off the others
    of its name: an easy way to try two versions of a PLL.
1. **Name**, and what the module makes, such as **12 MHz → 48 MHz, SB_PLL40_PAD**.
1. **Status**: **OK**, or what needs your attention, such as **Update
    available** or **Edited by hand**.
1. **Edit** opens its Code Wizard with its values; **Update** there puts the new
    code in place of the old. The Code Wizard's title names the module, and
    what it was named when you change its name, such as
    **Communication > UART Wizard: uart_b (was uart_a)**. Next to **Update**, the Code Wizard
    says what else happens: code that uses the old name needs the new one,
    and another module of the new name is turned off. **Add to wizards.sv**
    says so too when the project has a module of that name.
1. **View code** shows the lines that use the module (its instantiation), ready
    to paste into your design, and the module's code, each with **Copy**.
    The two scroll together. Right-click either for **Select All**, which selects just that part, and
    **Copy**, which copies what you've selected.
    To find something in the code, press Ctrl+F (⌘F on a Mac) or the magnifier next
    to the title: Enter goes to the next match, and Shift+Enter to the previous one.
    A Code Wizard's own window has the same search.
    Hover over a name in either window to see how it's declared and its comment's
    first sentence, as in the editor. Click the name there to go to its declaration.
1. **Diagram** draws the module, turned on or off and whether your design uses it or
    not. A **Required param** has no value of its own, so it's drawn with an
    example value, which the diagram window's title gives, such as
    `clock_divider (example DIVISOR = 1000)`. To see the module with the values
    you use, show the diagram of the module that uses it.
1. **Duplicate** adds a copy, turned off, to try other values.
1. **Delete** removes it.

When a newer Logix Catalog makes a Code Wizard's code better, the modules it
made earlier show **Update available**. A module's **Update** button, or
**Update all** at the top, makes its code again with the Code Wizard as it is
now and the module's own values. Nothing changes until you ask, and a
module you changed by hand is replaced only after you agree.

**Edit > Undo** undoes any change on this page.

The code a Code Wizard makes starts and ends with comment lines naming the
Code Wizard, and keeps the values it was made with. Logix IDE recognizes
that code only in `wizards.sv`: code copied from it into another file
is that file's own code, which Logix IDE doesn't open in a Code Wizard.
Logix IDE shows `wizards.sv` only as the Code Wizards page: to read the file
itself, open it in another editor or viewer. If you changed a module's
code by hand there, its row says so (**Edited by hand**), its Code Wizard does
too, and Update asks before dropping your changes.

### Board options

Next to the board, Logix IDE shows how it's programmed: the connection (such
as **USB**, the board's own USB port) and where the design goes (**Flash**
or **RAM**). Click it to see what each means. Many boards can be
programmed in more than one way: through different USB adapters (such as
the ColorLight i9 or the ButterStick), or into flash or RAM (such as the
iCESugar-Pro or the Arty A7); for these, choose the option there or in
**Tools > Board Connection** and **Tools > Board Memory**. The project
remembers it.

![The ButterStick's options, open next to the board, its parts numbered as in the list below](images/board-options-numbered.png){ .numbered style="width: 24rem" }

1. **The board's options** now. Click them to open the panel.
1. **Connection**: what programs the board. The text under the choices says
    what the chosen one is.
1. **Memory**: **Flash** keeps your design when the board is powered off.
    **RAM** uploads faster, but the design is lost when the board is powered
    off.
1. **Note**: what else to know about the choice, on boards that have a note.

If an option hasn't been tried on a real board yet, the panel says so under
**Note**. If you try it, please report whether it works.

Boards that can upload to flash do so unless you choose **RAM**. On many
boards, such as the Xilinx boards, flash hasn't been tried yet. A few
upload to RAM only, such as the Zybo and PYNQ boards and the ULX3S. After
**Upload**, the output says where the design went.

A new project starts with the board's default options. Changing them doesn't
count as a change to your project, but saving the project keeps them, so it
opens with them next time.

**File > Examples…** lists the examples for each board.

![The Examples window, its parts numbered as in the list below](images/examples-numbered.png){ .numbered }

1. **Search**: finds boards and examples by name.
1. **Boards**, grouped by FPGA family, each with its number of examples.
1. **Examples** of the selected board, with what each does.
1. **New Project** opens the selected example as a new, unsaved project;
    saving it asks where to put it.

Every board's list starts with **bare-minimum**: the board's pins and a design that does nothing yet: its LEDs are off. It leaves
the board's serial port out, so Debug can use it (the **serial** example shows
how a design uses it). Your design goes where its comment says.

## Pin file

The pin file says which of the FPGA's pins each signal of your design is on.
Its tab shows it as a form, with a row for each input and output of `main`:

![The pin file as a form, choosing a pin](images/pin-form.png)

- **Pin**: click it and choose a pin by its name on the board, such as an
  LED, a button or a place on a PMOD connector. Type to find one, such as
  `led`, `pmod 2` or a pin's number, and press Enter to take the first one
  found. The list says which signal uses a pin already. **No pin** takes the
  signal off its pin.
- **Attributes**: a pin's settings, such as its pull resistor, voltage,
  drive strength or clock speed. Click them to change them. A signal with
  none set shows **Add…** while you point at its row. The form offers only
  what the board's FPGA has: iCE40 UltraPlus boards have four strengths of
  pull-up, for example. **More settings** has the ones few designs need, such
  as how fast an output changes (slew rate). Point at a setting to see what it
  does.
- **FPGA startup**, on ECP5 boards, has the settings of the whole design, such
  as how fast the FPGA loads it.
- **What's wrong** is at the end of the row, such as a signal with no pin, or
  two on the same one. The top row sums it up, next to the board and its
  FPGA.
- **Renaming a signal**: right-click its name and choose **Rename…**, or click
  its row and press ++f2++. It's renamed [everywhere it's used](#rename), not
  only in the pin file. For one signal of a bus, the whole bus is renamed.
- **Buses** have a row for each signal. Click the arrow next to a bus's name
  to fold it into one row.

When you choose a pin, the form also sets the voltage the board uses there,
in the pin files that say it.

**Text** shows the file itself, and **Form** goes back; Logix IDE remembers
which you used last. Both show the same file: the form changes only what you
change in it, and your comments and everything else stay as you wrote them.
⌘Z (Ctrl+Z on Windows and Linux) takes back the last change. Lines that
the form can't change are listed at its end, under **Additional settings**:
click one to see it in the text.

## Verify and Upload

The **Verify** button ![Verify button](images/icon-verify.png){ .toolbar-icon }:

1. checks the design for common mistakes (lint): warnings are shown in
   yellow and don't stop the build,
2. builds it for the selected board,
3. shows how much of the FPGA's main resources it uses and how fast each
   clock can run, with a link to the full report,
   [Board Utilization](#board-utilization).

The **Upload** button ![Upload button](images/icon-upload.png){ .toolbar-icon } builds the design, shows the same summary, and
programs the board. If several connected devices could be the board (for
example two of the same board), Upload asks which one to use. (On Windows,
some boards need the WinUSB driver first, and on Linux a udev rule: Upload
offers to add it. See [Drivers on Windows](#drivers-on-windows) and
[udev rules on Linux](#udev-rules-on-linux).)

Both use the files as they are in the editor, saved or not. The **Stop**
button ![Stop button](images/icon-stop.png){ .toolbar-icon } stops a build or upload that takes too long.

### Board Utilization

For every resource the design uses, choose **Project > Board
Utilization…**. It builds the design first, as it is in the editor, so the
report is always up to date (when nothing changed, that's instant).

![The Board Utilization window, its parts numbered as in the list below](images/board-utilization-numbered.png){ .numbered }

1. **Show also unused resources**: the report lists the used ones; check this to
    see them all (an FPGA has many kinds, most unused).
1. **Filter**: type part of a name, such as `ram`.
1. **Resources**: the name the FPGA tools use, such as `ICESTORM_LC` or
    `SLICE_LUTX` (the name to search for), how many the design uses, how many
    the FPGA has, and a short description. **n/a** means the tools reported
    numbers that don't fit, so there's no percentage.
1. **Set clock targets** opens [Project Settings](#project-settings), where you
    change the clocks' speeds and the clock check. The text before it says
    whether the check is on.
1. **Clocks** of the design: the speed each should run at, the margin on top,
    and **Max speed**, the fastest it can run in this build. A max speed in
    red is too slow for its target.
1. **Copy** copies the report as text.

### Project Settings

**Project > Project Settings…** holds the settings of this project's builds.

![The Project Settings window, its parts numbered as in the list below](images/project-settings-numbered.png){ .numbered }

1. **Check clock speeds**: the build fails when a clock is too slow.
1. **Target speed**: how fast each clock should run.
1. **Margin**: how much faster than that it must be able to run.
1. **With margin** and **Last build**: the speed the build must reach, and the
    one it reached.
1. **Treat warnings as errors**: the build fails when it has any warning.
1. **Use DSP blocks for multiplication**: `*` uses the FPGA's built-in multipliers.
1. **Verbose synthesis**: shows everything the synthesis tool prints.
1. **Verbose place and route**: the same for the place and route tool.
1. **Indentation** and **Line length**: for the editor and Auto Format.
1. **Macros**: names the whole project sees.

**Clocks.** A design works only if the FPGA can run it as fast as its clocks
tick. Check **Check clock speeds** and the build fails when a clock is too
slow, so you find out before you upload. It's off in a new project; the
speeds are shown either way, in red when a clock is too slow.

Once the project is built, a table lists every clock of the last build:

- **Target speed** is how fast the clock should run. Logix IDE fills it in
  when it knows it: the board's clock, or one a PLL or the FPGA's oscillator
  makes. For any other, such as a clock your design divides, type it in.
  Empty the field to go back to the speed Logix IDE knows. The FPGA's
  oscillator is only approximate, so its target is the fastest it may run at,
  such as 14.4 MHz for a 12 MHz one.
- **Margin** is how much faster than that the clock must be able to run, to
  be on the safe side. 20% is a good choice.
- **With margin** is the speed the build must reach, and **Last build** the
  one it reached.

A speed in red is too slow. With the check on, the build also fails when a
clock has no target speed, or when you set one for a clock that's no longer in
the design (**Remove** takes it off the list).

If a clock is too slow, run it slower (such as with a PLL or a clock
divider), or split the work of its longest path over two clock cycles. A
smaller margin helps when the clock is just short. Debug builds aren't
checked, since the debugger adds logic of its own.

**Build.** With **Treat warnings as errors**, a build with any warning fails,
in Verify and Upload. It's off by default, and Debug ignores it.

**Use DSP blocks for multiplication** makes `*` use the FPGA's
built-in multipliers, which saves logic cells. It's shown only for FPGAs that
have them. It's on by default, except on the iCE40 UltraPlus, which has only
a few. For more control over a multiplier, such as its speed, use the
[Multiplier Wizard](#multiplier-wizard). On the iCE40 UltraPlus, its modules
use the built-in multipliers with this setting off. Keep it off in a project
that has one: with it on, the module's results come at the wrong time.

**Verbose synthesis** and **Verbose place and route** show everything these
two tools print, in the output pane, such as when you want to see what became
of a part of your design. It can be thousands of lines. The project is then
built each time, even with no changes.

**Auto Format.** **Indentation** is how many spaces Auto Format, and the Tab
key in the editor, indent by. **Line length** is the thin vertical line in the
editor, and where Auto Format wraps longer lines, where it can. Changing them leaves your files as they are until
you run **Tools > Auto Format**.

**Macros.** Names the whole project sees, as if every Verilog file started
with a `` `define ``: in builds, tests, simulations and diagrams. For example,
`WIDTH` with the value `8` is used in the code as `` `WIDTH ``, and a name
without a value works with `` `ifdef ``. **Enter** goes from the name to the
value, then to **Add a macro**. Drag a macro by its dots to change the order,
or choose **Sort by name**. The **macros** example shows how to use them: two
macros set how long its LED is on and off, and two more are only for its
testbench.

## Debug

The **Debug** button (the bug, after Upload) lets you watch and change
signals inside the design while it runs on the board, without adding any
code yourself. It builds the design with a small debugger added, programs
the board and opens the **Debugger** window, which shows the nets you chose
as the board runs, and lets you set the ones you drive.

The debugger talks to your computer over a serial port: the board's own USB
serial port, or a USB serial adapter wired to two of the FPGA's pins. It
keeps its settings and its choice of nets in the project's `debug.toml`,
saved with the project's other files.

Debug first asks what to debug, in three sections you can fold:

![Choosing the nets to debug, its parts numbered as in the list below](images/debug-nets-numbered.png){ .numbered }

1. **Debugger settings**: how the debugger runs and talks to your computer.
    They're open until they're set, then folded to one line.
1. **Chosen Nets**: the nets you chose.
1. **Drive**: nets to set from the Debugger window.
1. **Watch**: nets whose values the Debugger window shows.
1. **Test point**: nets to wire to free pins of the FPGA, for an
    oscilloscope or a logic analyzer. The button next to it shows and
    changes the pins.
1. **All Nets**: every net of the design, to choose from.
1. **Filter nets**: type part of a name to find a net among many.
1. **Cancel**, and **Debug**, which saves your choice, builds the design and
    programs the board.

### Debugger settings

- **Clock**: the clock the debugger runs on, a top-level input or a 1-bit
  net inside the design, such as a PLL's output.
- **Frequency**: the clock's frequency in MHz. On the board's clock the
  field shows the board's frequency in gray, which is used when it's
  empty: type another only if your design changes it. Any other clock
  needs it, and choosing another clock empties it, so you give the new
  clock's.
- **UART pins**: one of the board's UARTs (**Resource: uart**), its pins
  shown grayed, or **User
  specified**, for a USB serial adapter: then give the FPGA pins it's wired
  to (TX is the FPGA's output). Each pin field has a menu of the FPGA's
  pins, with what the board wires to each; type to narrow it to the pins,
  or the board's parts (such as `pmod2`), that start with what you typed.
  TX and RX must be different pins.
- **Baud rate**: the serial speed, 115200 when empty. Its menu has the
  standard rates up to 1000000; you can also type another.

Logix Engine checks your choice against the design and the board as you
change it. A field that is missing or wrong is marked in red, with what to
fix next to it, and Debug waits until it's fixed. The debugger's UART pins must be
free: if the design has a port on one (a design that uses the board's UART
itself, say), the picker says so as soon as it opens; choose another UART,
such as a USB serial adapter's pins, or take the port out of the design. A
test point's pin, likewise, can't be one the design or the debugger's UART
uses.

With a USB serial adapter, choose its serial port in the Debugger window's
**Port** menu. Debug starts on the port you chose last for the project, or
else on a USB serial port that isn't a board's, which Logix Engine guesses
(the output says so). The port isn't saved
in `debug.toml`, since it's this computer's.

The debugger can't share its UART with the design. If your design uses the
board's serial port, Debug stops, says so in the output, and opens Debugger
settings again with a note naming the UART's pins and the design's ports on
them: remove those ports from the design, or choose **User specified** for a
USB serial adapter on other pins.

### Choosing nets

Tick the nets to **Drive** (set from the Debugger window; only nets inside
the design, not its top module's ports) and the nets to **Watch**. What a net
can't be used for is grayed out; hold the pointer over it to see why. A
net that only the FPGA's pin may take, such as an RGB LED driver's output,
can be neither watched nor driven: choose the driver's input instead.

Tick **Test point** to wire a net to free pins of the FPGA, for an
oscilloscope or a logic analyzer. Under **Chosen Nets**, the net's pin
button opens a list with a pin field for each bit, like the UART's, titled with the bit's index (such as
`[23]`), most significant bit first, all empty at first: choose a pin
for each bit you want to see. To watch only some bits of a wide net, such
as its most significant bit, leave the others empty: at least one bit
needs a pin. The ✕ after a field takes its bit's pin away. The button then
shows the pins you chose. Each pin can be
in only one test point: a pin another test point has is marked with that
net's name, and choosing it is an error until you change one. The menus
list the pins of the board's headers and PMOD connectors first, the easiest
to reach, then the pins the board describes nothing on, then the pins of its
LEDs, buttons and other parts. A test point is an output, fixed when Debug
builds the design: make sure nothing else on the board drives its pin.

The nets you chose are listed under **Chosen Nets**. A net you untick there
stays listed until you close the picker, and a test point you untick and tick
again gets its pins back. Under **All Nets**, every
net is listed by the design's hierarchy: the top module's own nets first,
then its instances, closed, each with how many nets it holds (and how many
you chose). Click an instance to open it; an array of instances, such as
`bram_array[0..31]`, is one entry. To find a net among many, type part of
its name in the filter box (with several words, the nets whose path has
them all, such as `bram 3 addr`): only the instances with matches stay,
opened, and an instance whose own name matches stays closed, with its count.
Clear the filter to get the instances back as you had them open.

Your choice goes into `debug.toml`, and each later Debug opens the same
choice under **Chosen Nets**: change it, or just press Enter (or
click **Debug**) to debug with it as it is.
`debug.toml` can do more than this choice (several nets in one entry,
names, formats, triggers); for that, edit it in another editor (its format
is in [Logix Engine's docs](https://www.openlogix.org/logix-engine/debugger/)):
the choice changes only the settings above and the single-net entries, and
keeps the rest.

If something in `debug.toml` is wrong, Debug shows it on top of the window
before Logix Engine ever sees it. Anything Logix Engine would refuse, such
as a net the design no longer has (deleted or renamed), a setting it
doesn't know or a line that isn't valid TOML (such as `clock =` with no
value), is listed under **Problems in debug.toml**, each with **Drop** (or **Drop
all**); **Debug** is enabled once they're gone, and writes the file without
them. A setting the design or the board no longer has, such as a clock or a
UART, is marked in red in the settings, to choose again, and a test point
whose net changed width has its pins cleared, to choose again. The rest of
the file is kept: dropping a line that isn't valid TOML keeps the lines
around it. If no line of the file can be read, **Start over** writes a new
`debug.toml` from your choice (or Cancel, and fix it in another editor).

### The Debugger window

![The Debugger window with the debugger-demo example, its parts numbered as in the list below](images/debugger-numbered.png){ .numbered }

1. **Live**: the window is reading the board. Click it to pause the reads (it
    then says **Paused**), and again to go on.
1. **Read now**: reads the watched nets once, such as while paused.
1. **Choose nets…**: opens the choice of nets again.
1. **Port**: the debugger's serial port on your computer.
1. **?**: opens this page, in your browser.
1. **Drive**: the nets you can set. Give a net a value and click **Drive**
    (a 1-bit net has **0** and **1**), and it keeps that value until
    **Release** gives it back to the design. **Pulse** flips a 1-bit net for
    one clock.
    A menu next to a wider net's value chooses hex, decimal or binary.
1. **Read**, **Show** and **Clear**: how often the watched nets are read, how
    much time the chart shows, and starting the chart over.
1. **Watch**: each watched net's values over time, with the last one at the
    right. Point at the chart to see the values at that moment, and right-click a
    value to show it in hex, decimal or binary.
1. **Test points**: the nets wired to pins, and which pins.

Click a row's name to select it, and drag a Watch or Drive row by its name to
move it. Right-click a row's name to change its color. The order of the rows,
the read rate and the chart's span are saved in `debug.toml` too, so the next
Debug starts with them.

While the Debugger window is open, Debug again rebuilds, programs the board
and reconnects. **Stop**, closing the Debugger window, or **Upload** ends
debugging and releases the nets you drove. The board keeps running the
design with the debugger until the next Upload.

Debug builds into the project's `_build_debug` folder, so it doesn't slow
down the next Verify or Upload.

To try it, open the **debugger-demo** example (**debug-demo** in Logix IDE
2026.12.23 and earlier; on the boards with a USB serial port): an LED
breathes, and Debug shows the fade as it runs.
Drive `speed` to change it, or pulse `reverse` to turn it around.

## Find

**Edit > Find** and **Edit > Replace** work on the file you're in, and **Edit >
Find in Files** and **Edit > Replace in Files** on all the project's files. All
four open the **Find** tab of the bottom pane, where you can switch between
finding and replacing, and between the file and the project. If you select a
text in the editor first, it looks for that text.

![The Find tab, its parts numbered as in the list below](images/find-numbered.png){ .numbered }

1. **The arrow**: opens and closes the second row, for replacing. While it's
    closed, the tab only finds.
1. **Find**: the text to find. ++enter++ goes to the next match and
    ++shift+enter++ to the previous one. The editor marks every match in
    yellow, and the one you're at in blue.
1. **Match case** (**Aa**): capital and small letters differ. **Whole word**
    (**ab**): `clk` isn't found in `clk_out`. **Regular expression**
    (**.\***): finds a pattern, such as `led\d` for `led0` to `led9`.
1. **Find Previous** and **Find Next**: go from match to match, in the editor
    and in the list.
1. **This file** or **Project**: where to look. Switch at any time.
1. **Replace with**: the new text. Each match then shows its old text
    crossed out and the new one next to it. Nothing changes yet. With a
    regular expression, `$1` stands for its first group.
1. **Replace Next** replaces the match in blue in the editor and goes to
    the next one. If none is blue, it only goes to the next one.
    **Replace All** replaces every match, in this file or in the project.
    **Undo** takes back the last replacement, in every file, and each click
    after that the one before it, as long as those files haven't changed
    since. The status bar says what was replaced or undone. **Edit > Undo** works too, one file
    at a time.
1. **The matches**, one per row: a line with two matches is
    listed twice. Click one to go to it. To replace only that
    match, double-click it, or point at it and click **Replace**. To replace
    all of a file's, double-click the file's name or, in the project, click
    **Replace in file**.

To delete the matches, leave **Replace with** empty and replace
them the same way.

++escape++ closes the tab and goes back to what the bottom pane showed before.

It searches the files as they are in the editor, saved or not. The code in
`wizards.sv` is searched but never replaced here: change it on the
[Code Wizards page](#code-wizards).

## Rename

**Edit > Rename…** changes a name everywhere it's used: a signal, port,
parameter, module, instance, function or named block. Click the name in the
code, then choose it, press ++f2++, or right-click the name and choose
**Rename**. In the [pin file's form](#pin-file), do the same on a signal's row.
A small box opens at the name:

![The Rename box under a signal's name, with the places it changes](images/rename.png){ .shot }

- Type the new name in the box. The code shows it as you type, and the box says how many
  places change, and in how many files. If the name can't be used, such as one the
  module already has, it says why.
- If a box asks you to click the name first, the cursor wasn't on a name.
- ++enter++ or **Rename** changes it. ++escape++ changes nothing.

Unlike Replace, it follows what the name means. Another module's `clk` stays as
it is, while a port also changes where its module is used (`.clk(...)`), in
testbenches, in the pin file, in Debug's settings, in the saved waveform views
and in **Project Settings…**' clocks. Comments don't change; the box says
how many mention the name.

**Undo**, in the status bar or **Edit > Undo**, takes the whole rename back, in
every file.

Some names can't be renamed, and the box says why: the design's top module,
`main`, the names in a Code Wizard's module (change them on the
[Code Wizards page](#code-wizards)), and a name that a macro (`` `define ``) uses
in its text, since not all its uses can be told.

## Auto Format

**Tools > Auto Format** tidies up the indentation and spacing of
the open Verilog file. **Edit > Undo** restores the previous text. How many
spaces it indents by, and how long lines may be, are in **Project > Project
Settings…**.

## Diagram

**Project > Show Project Diagram** draws the design as a schematic,
in a window of its own that you can move and resize while you keep working.
Every module of the design is in it.

![The diagram of the blinky design, its parts numbered as in the list below](images/diagram-numbered.png){ .numbered }

1. **The module shown**, and the modules that lead to it: click one to go
    back to it.
1. **Zoom** out and in, and **Fit**, which shows the whole module.
1. **Find** (Ctrl+F, or ⌘F on a Mac): finds a name in the module shown, such
    as a signal's or a block's, and moves to it; Enter goes to the next one.
1. **Export**: copies or saves the diagram, to share.
1. **Keyboard**: what the keys and the mouse do, as
    [below](#keys-and-mouse-in-the-diagram-window).
1. **?**: opens this page, in your browser.
1. **A port** of the module, here an input.
1. **A register**, with its clock.
1. **A splitter**: takes some bits out of a bus, or joins bits into one.
1. **A bus's width**, in bits.
1. **A fixed value**, always 0 or 1.
1. **A block of the FPGA**, here the driver of the RGB LED.

What you can do in it:

- **Double-click a module** to open it; the bar at the top goes back.
- **Go to source** shows the module's source in the editor; a block's
  hover box says where it is. For a module made by a Code Wizard, the Code
  Wizards page opens its code at the line.
- **Right-click a block**: Expand a module, or Go to source to show a
  module's or a block's line in the editor.
- **Right-click a name** (a block, a port, a pin or a wire) and choose
  **Copy name** to paste it in your code.
- **Right-click, Up** goes one module up, anywhere in the drawing.
- **Hover** a block, a port, a wire or a pin for its details, such as a
  signal's name and width.
- **Drag** to move the drawing, and **scroll** to zoom.

Clocks and resets that go to many blocks are drawn as labels with their
name, instead of long wires, and fixed values as labels with the value.
After each **Verify**, the open diagram is drawn again.

To see one module, right-click in its code, or on its file's tab, and choose
**Show Module Diagram** (or, with the cursor in it, choose **Project > Show
Module Diagram**): the diagram starts at that module, with the modules it uses. A
diagram shows three levels of modules below where it starts. When you open a
deeper one, choose **Create diagram** there: the window then shows the
diagram that starts at that module, and the link at its top left goes back to
the one you came from.

### Keys and mouse in the Diagram window

The keyboard button, at the top right of the window, shows this list too.

| Keys or mouse | What it does |
| --- | --- |
| Point at a block, port, wire, pin or label | Shows its details |
| Double-click a module | Opens its diagram |
| Click the path at the top left | Goes back to a module above |
| Drag | Moves around |
| Wheel or pinch | Zooms around the pointer |
| ++plus++ and ++minus++ | Zoom in and out |
| ++f++ | Shows the whole module |
| ++ctrl+f++ (++cmd+f++ on a Mac) | Finds a name in the module |
| ++enter++ and ++shift+enter++ | Next and previous match, while finding |
| Right-click a block | Expands a module, or goes to its source |
| Right-click a name | Copies it |
| Right-click, **Up** | Goes one module up |

## Connected devices

**Tools > Connected Devices…** lists the USB devices connected to the
computer, which helps when Upload can't find the board.

![The Connected Devices window with an iCESugar v1.5 board, its parts numbered as in the list below](images/devices-numbered.png){ .numbered }

1. **Refresh** looks for the devices again.
1. **Device**, by the name it gives itself. Click it to open or close its details.
1. **USB values**: the values the device reports, in the standard USB
    terms: its vendor and product IDs (**idVendor**, **idProduct**), its release
    (**bcdDevice**) and the names it gives itself (**iManufacturer**,
    **iProduct**, **iSerialNumber**), then its serial ports.
1. **Matching boards**: the boards it most likely is. Click a board's name to
    select it. **Other possible boards**, when shown, are boards it could also be.
1. **Copy** puts all of it on the clipboard as text, to paste into a problem
    report. You can also select and copy any part, such as a serial number.

### Drivers on Windows

On Windows, boards whose programmer chip is an FTDI chip (such as the
iCEstick, the Alhambra II, the Arty and the Tang Nano), and boards in their
DFU bootloader, need the WinUSB driver before Logix IDE can program them.
Windows gives them another driver by itself, such as FTDI's. Boards like the
iCESugar need none.

- **Upload** offers to install it when the board needs it. Click **Install
  Driver**, then **Yes** when Windows asks whether Logix Engine may make
  changes. Installing takes a minute or two; the status bar says
  "Installing the board's driver, which may take a minute or two…"
  meanwhile.
- **Tools > Connected Devices…** shows each board's driver, with **Install
  Driver…** or **Remove Driver…**. While one runs, the bottom of the window
  says how it's going, then turns green when it's done (red if it failed);
  **Show log** shows the details. A board without its driver is listed as **no driver
  yet**, since Logix IDE can't read its name until then. Removing the
  driver restores the board's original Windows driver, if it had one, for
  example for the board maker's tools.

Only the USB interface the programmer uses gets WinUSB, so on most boards
the serial port keeps its driver. Windows gives drivers by USB IDs, not per board, so
other devices with the same USB IDs (such as another board with the same
FTDI chip) use the same driver. If one is connected while installing,
Logix IDE says so: unplug it, or continue for all.

If Windows asks you to restart, try unplugging the board and plugging it in
again first.

**Boards without a serial port while the driver is installed.** The ULX3S
boards, Icepi Zero, UPduino v3.0 and v3.1 and VSDSquadron FPGA Mini use the
same USB connection to program the FPGA and as their serial port. While
WinUSB is installed, Windows shows no serial port for them, so the Serial
Monitor and the debugger can't use it. To use the serial port, remove the
driver in **Tools > Connected Devices…**, then unplug the board and plug it
in again. Before the next upload, install the driver again.

### udev rules on Linux

On Linux, a board needs a udev rule that lets your user account use it
before Logix IDE can program it. Logix IDE adds one for you,
for that board only.

- **Upload** offers to add it when the board needs it. Click **Add udev Rule**,
  then enter your password when Linux asks for it. The status bar says
  "Adding the board's udev rule…" meanwhile, and then the upload goes on.
- **Tools > Connected Devices…** says whether each board can be
  programmed, with **Add udev Rule…**, or **Remove udev Rule…** for a rule
  Logix IDE added. A board without its rule is listed as **no udev rule
  yet**, since Logix IDE can't read its name until then. Removing the rule
  takes effect at once.

The rule is for the board's USB IDs, so other boards of the same kind can
be programmed too, and nothing else on your computer changes. If Linux
can't ask for your password (for example, when you're connected over SSH),
Logix IDE shows the commands to run in a terminal instead.

The rule also lets the [Serial Monitor](#serial-monitor) open the board's
serial port. A rule added before Logix IDE had the Serial Monitor doesn't
cover it: if the Serial Monitor can't open the port, choose **Remove udev
Rule…** and then **Add udev Rule…** in **Tools > Connected Devices…**.

## Serial Monitor

Many boards have a serial port to the computer over their USB cable: the
design sends text to it, and you can type back. Try it with the **serial** example of a board that has one (in
**Examples…**).

**Tools > Serial Monitor** (or the **Serial Monitor** tab of the bottom
pane) opens the board's serial port by itself: Logix IDE knows from the
board's data which port it is, even when the computer lists several for
the board (such as the two channels of an FTDI chip). What the board sends
shows as it arrives.

![The Serial Monitor with the serial example's greeting, its parts numbered as in the list below](images/serial-monitor-numbered.png){ .numbered }

1. **Port** always lists the serial ports there now, and chooses another
    one, for a board whose port Logix IDE
    doesn't know, or an external USB to serial adapter wired to the board.
    The menu lists every USB serial port: those Logix IDE can't tell the
    device of, such as one of two adapters that look the same, are under
    **Other serial ports**. The port you choose is remembered for the board
    you design for, by its USB device, and opens by itself next time it's
    there. While it isn't, the Serial Monitor opens the board's own port if
    that's there; otherwise it waits, and never opens another board's port.
    Choosing the board's own port again goes back
    to it.
1. **Baud** is the speed, 115200 by default. It's saved with the project.
    It must match the design's, or the text looks garbled.
1. **Connected** or **Disconnected** says whether the port
    is open; click it to change that. Disconnecting frees the port for
    another program. **Waiting…** means the board isn't there, or is being
    programmed: the port opens by itself when it's ready, and a click stops
    waiting.
1. **Text**, **Hex** or **Plot** is how what the board sends is shown.
    **Text** is for a design that sends text; **Hex** shows every byte, and
    sends bytes you type in hex (see [Bytes in hex](#bytes-in-hex));
    **Plot** draws numbers as curves (see
    [Numbers as curves](#numbers-as-curves)).
1. **Local echo** also shows what you send in the output, for a design
    that doesn't send it back. Leave it off for one that does, such as the
    **serial** example, or you'll see everything twice.
1. **Timestamps**: shows when each line arrived.
1. **Line buffer** (off by default): off, it works as in a terminal: click
    the output and type, and each key goes to the board as you press it.
    ++enter++ sends the **Enter sends** ending, ++backspace++ sends a
    backspace (0x08), and pasted text is sent too (**Paste** is also in the
    output's right-click menu). You can still select text in the output to
    copy it. Turn it on to type a whole line in a bar under
    the output first, and send it with ++enter++. There, ++up++ and
    ++down++ bring back the lines you sent before, as in a shell.
1. **Enter sends**: what's added at the end of what you type when you press
    ++enter++ (a newline by default).
1. **The output**: what the board sends. With **Line buffer** off, click it
    and type to send. **Clear**, at the bottom right of the window, empties the
    tab you're looking at: the Serial Monitor or the output.

Good to know:

- **Pasted lines** go one at a time: each waits until the board has
  answered the one before (or for a moment, if it doesn't answer), so a
  design with a small receive buffer, such as the Forth example, loses
  nothing. Each ends as ++enter++ does; **Stop** drops the rest.
- **Ctrl keys** and ++escape++ are characters like any other, such as
  Ctrl+C (byte 3), which stops a running word in the Forth example, or
  Ctrl+D (byte 4). With **Line buffer** off they go to the board as you
  press them. With it on they go in the line, each shown in a small box,
  such as `^C`, and are sent with the line. On Windows and Linux, the ones
  Logix IDE uses, such as Ctrl+S and Ctrl+V, keep doing what they do, and
  Ctrl+C copies when text is selected.
- **Upload** needs nothing from you: the Serial Monitor closes the port
  while the board is programmed, and opens it again after.
- **Unplugging** the board closes the port; it opens again when the
  board is back.
- **Lines** work as in a terminal: a line feed starts a new line, and a
  carriage return without one goes back to the line's start: what comes
  next overwrites it in place, and when that new line ends, whatever is
  left of the old one is erased (a value updated in place). Scrolled up to
  read, the monitor stays where you are; at the end, it follows new text.
- **Control characters** the board sends show in a small box each, such
  as `^D` for Ctrl+D or `^[` for Escape, so none is invisible; point at
  one to see its byte and name. Each is selected as one character, and
  copied as the character the board sent, which many programs don't show.
  Line feed, carriage return, backspace and
  tab act as in a terminal instead.
- **Right-click** the text for **Copy**, **Select All** and **Clear
  Output**, as in the output.

### Bytes in hex

A design may send bytes that aren't text, such as a sensor's packets. Click
**Hex**, in the bar above the output, to see each one:

![The Serial Monitor in Hex: two packets from the board, and bytes sent to it](images/serial-monitor-hex.png)

- Each line has up to 16 bytes, as two hex digits each, with their text
  beside them; a dot stands for a byte that isn't a printable character.
- A short pause starts a new line, so packets sent one at a time stand
  apart.
- To send bytes, type them in the bar under the output, one or two hex
  digits each with spaces between them, such as `41 0D FF` or `1 3 7a`, and
  press ++enter++. Only those bytes are sent, so **Enter sends**
  and **Line buffer** are hidden.
- With **Local echo**, the bytes you send show too, in another color.

Click **Text** to go back. Both show the same data, what came before the
click included.

### Numbers as curves

A design may print numbers that change, such as a sensor's readings. Click
**Plot**, in the bar above the output, to see them as curves. To try it,
upload your board's **serial-plot** example, if it has one.

![The Serial Monitor's Plot: a target that jumps and a value that follows it, with the values of the point under the pointer](images/serial-monitor-plot.png)

- Each line the board sends is one point of each curve. A line may be:
    - names and numbers, such as `target:200 value:143`: a curve for each
      name;
    - only numbers, with spaces, tabs or commas between them, such as
      `512 130`: the curves are called 1, 2 and so on.
- To name the curves of lines with only numbers, send a line with a name for
  each number, such as `target,value`, right before a line of numbers. Send it
  again now and then, so a plot opened later gets the names too: the
  **serial-plot** example sends it before every 10th line of numbers.
- Other lines, such as a greeting, are skipped. **Text** still shows them.
- Up to 8 curves are drawn, and the scale fits itself to what's shown.
- From left to right is points, not time: the newest one is at the right.
  **Show** is how many points fit.
- The names at the top have their latest values. Point at the plot to see
  another point's values there.
- **Pause** holds the picture still, and **Continue** goes on with the newest
  points. What the board sends meanwhile isn't lost.

Nothing is typed in **Plot**: click **Text** to send something to the board.

The Serial Monitor stays open while you look at the **Output** tab, so
nothing the board sends is missed. When a command starts (Verify, Upload,
Simulate and the others), the **Output** tab comes to the front by itself,
so you see what it writes; click **Serial Monitor** to go back.

## Your own boards

A board that isn't in Logix IDE's board list can be added to a project as a
custom board: a file per board in a **boards** folder in the project
folder, in the same format as the
[supported boards](https://www.openlogix.org/logix-catalog/boards/).
Its boards are listed first in the board list, under **Custom boards**,
marked **(custom)**, and the commands use them like any other board.
[Custom boards](custom-boards.md) says how to write one, step by step.

## Help

The round **?** at the top right of the main window and of each other window
opens the part of these pages about it, in your browser. In the Waveforms and Diagram windows, the
keyboard button next to it shows what the keys and the mouse do.

The **Help** menu links to these pages, the keyboard shortcuts and
troubleshooting.
**Report a Problem** opens a new report on GitHub, and **Show Log Folder**
opens this run's folder of logs, to attach to a report (see
[Troubleshooting](troubleshooting.md#still-stuck)).

**System Info** shows the version of Logix IDE and of everything it uses,
with a button to copy it all, such as for a report.

**Check for Updates** gets the newest FPGA tools and examples now (Logix
IDE also gets them by itself, at most once a day), and says whether a newer
Logix IDE is out. When one is, a banner under the toolbar also says so by
itself: **Download…** opens its page, with its installers and install
steps; the **✕** hides the banner for a week, or until you check for updates.

## Settings

**Logix IDE > Settings…** (on Windows and Linux, **File > Settings…**):

![The Settings window, its parts numbered as in the list below](images/settings-numbered.png){ .numbered }

1. **Projects folder location**: where new projects go.
1. **Editor font size**.
1. **Interface scale**: make everything bigger or smaller.
1. **Theme**: System, Light or Dark.
1. **Show the output**: when the hidden output comes back by itself: **When
    a command starts** (such as Verify or Upload; the default),
    **Only on errors**, or **Never automatically**.
1. **Save changes automatically**: on by default (see Auto save, above).
    Turn it off to keep changes until you choose **Save Project**.
1. **Show lint warnings on Verify**: turn off to skip the lint step.
1. **Check code while typing**: underline syntax errors as you type. On by
    default.
1. **Show info when hovering**: hovering over a name shows how it's
    declared, such as `localparam [4:0] LAST = LENGTH - 1`, and its comment's first sentence. Click
    the name there to go to its declaration. It
    works for every name your project declares, and in the code Code Wizards make. On by default,
    and only while **Check code while typing** is on.

## Keyboard shortcuts

| Action | macOS | Windows and Linux |
| :--- | :--- | :--- |
| New project | ++cmd+n++ | ++ctrl+n++ |
| Open project | ++cmd+o++ | ++ctrl+o++ |
| Close project | ++cmd+w++ | ++ctrl+w++ |
| New file | ++shift+cmd+n++ | ++ctrl+shift+n++ |
| Save / Save As | ++cmd+s++ / ++shift+cmd+s++ | ++ctrl+s++ / ++ctrl+shift+s++ |
| Verify | ++cmd+r++ | ++ctrl+r++ |
| Upload | ++cmd+u++ | ++ctrl+u++ |
| Debug | ++f5++ (on a Mac keyboard, ++fn+f5++) | ++f5++ |
| Run Tests | ++shift+cmd+t++ | ++ctrl+shift+t++ |
| Simulate | ++f6++ (on a Mac keyboard, ++fn+f6++) | ++f6++ |
| Stop | ++shift+f5++ (on a Mac keyboard, ++fn+shift+f5++) | ++shift+f5++ |
| Show Project Diagram | ++shift+cmd+d++ | ++ctrl+shift+d++ |
| Auto Format | ++cmd+t++ | ++ctrl+t++ |
| Toggle Bottom Pane | ++cmd+j++ | ++ctrl+j++ |
| Serial Monitor | ++shift+cmd+m++ | ++ctrl+shift+m++ |
| Comment/Uncomment lines | ++cmd+slash++ | ++ctrl+slash++ |
| Indent / Un-indent lines (to leave the editor: ++escape++, then ++tab++) | ++tab++ / ++shift+tab++ | ++tab++ / ++shift+tab++ |
| Select All (editor or output) | ++cmd+a++ | ++ctrl+a++ |
| Go to Definition | ++f12++ (on a Mac keyboard, ++fn+f12++) | ++f12++ |
| Go Back / Go Forward | ++ctrl+minus++ / ++ctrl+shift+minus++ | ++alt+arrow-left++ / ++alt+arrow-right++ |
| Rename | ++f2++ (on a Mac keyboard, ++fn+f2++) | ++f2++ |
| Go to File | ++cmd+p++ | ++ctrl+p++ |
| Find | ++cmd+f++ | ++ctrl+f++ |
| Next match / Previous match | ++f3++ / ++shift+f3++ | ++f3++ / ++shift+f3++ |
| Replace | ++option+cmd+f++ | ++ctrl+h++ |
| Find in Files | ++shift+cmd+f++ | ++ctrl+shift+f++ |
| Replace in Files | ++shift+cmd+h++ | ++ctrl+shift+h++ |
| Settings | ++cmd+comma++ | ++ctrl+comma++ |
| Close Window | ++shift+cmd+w++ | ++ctrl+shift+w++ |

In lists, ++arrow-up++ and ++arrow-down++ move from entry to entry: the
boards and the examples in **Examples…**, the **Board Explorer**, **Connected
Devices**, **System Info**, Upload's choice of device and a file tab's menu. ++tab++ goes on
to the next list, ++enter++ opens or chooses, and ++escape++ closes.
