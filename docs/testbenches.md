# Testbenches and simulation

A **testbench** is Verilog code that drives your design with inputs and
checks its outputs, without a board. Testbench files end with `_tb.v` (or
`_tb.sv`), e.g. `main_tb.v` for `main.v`. Most examples come with one.

## Run Tests

The **Run Tests** button ![Run Tests button](images/icon-test.png){ .toolbar-icon } runs all the project's
testbenches and shows the result of each:

![Run Tests: the testbench's output and its result](images/tests.png)

To run just one, right-click its tab, or right-click in it in the editor,
and choose **Run Test**. **Simulate Test** is there too. With the testbench
open, both are also in the **Project** menu.

A test fails when the testbench reports an error (`$error` or `$fatal`), or
when it doesn't end with `$finish`. Run Tests stops a testbench at its first
error, and the line that failed is marked in the editor.

## Simulate

The **Simulate** button ![Simulate button](images/icon-simulate.png){ .toolbar-icon } runs a testbench and shows its signals in the **Waveforms**
window. Which one: the testbench that's open; else the open file's own
testbench (`main_tb.v` for `main.v`); else the project's only one; else the
one you simulated last. If none of these picks one, Simulate asks which
testbench to run, and runs it again next time. Hover over the button to see
which one it will run. The testbench runs to the end even when a check fails, and the window
opens zoomed in around the first failure, with the check's message above the
signals, so you can see what led up to it.

![A testbench's signals in the Waveforms window, its parts numbered as in the list below](images/waveforms-numbered.png){ .numbered }

1. **Signal list**: hides or shows the list on the left (11).
1. **Undo** and **Redo**: for what you change in the window.
1. **Zoom** out and in, and **Fit**, which shows the whole simulation.
1. **Previous** and **next change** of the selected signal.
1. **Marker**: puts the marker at the cursor, to measure time from it.
1. **Time** or **Cycles**: what the time line counts. With **Cycles**, the clock
    whose cycles are counted shows next to it, to choose another one.
1. **Export**: copies or saves the waves, to share.
1. **View settings**, such as the grid lines and the height of the rows.
1. **Keyboard**: what the keys and the mouse do, as
    [below](#keys-and-mouse-in-the-waveforms-window).
1. **?**: opens this page, in your browser.
1. **Signals in the file**: tick a signal to show it, open a module to see its
    signals, or find one by its name.
1. **Signal**: the signals shown. Drag them to reorder them.
1. **Value**: each signal's value at the cursor.
1. **The waves** over time, with the time line above them and the cursor's
    line across them.
1. **Status**: the cursor's time and the time shown.

What you can do in it:

- **Zoom** with the mouse wheel or a pinch on the trackpad, around the
  pointer: zoom out, move the pointer to what you want to see, and zoom in.
  Drag to move along in time.
- **Click** to put the cursor there: the **Value** column shows every
  signal's value at that moment. Near a change, the cursor lands right on
  it. **Shift+click** puts a marker, to measure the time between the two.
- **Choose the signals** in the list on the left: tick a signal to show it,
  open a module to see its signals. Drag rows to reorder them, and add
  groups (right-click a row) to give signals a title; click a group to
  fold it.
- **Right-click** anything for what you can do with it, such as showing a
  bus's value in decimal, changing a signal's color, or saving the view as
  an image.
- **A failed check** is a red flag on the time line. **Previous** and
  **Next** go from one failure to the next, and clicking a failure's place,
  such as `main_tb.v:42`, shows that line in the editor.
- Double-click a signal's name to see where it's declared.

What you choose is kept: the window saves it as the testbench's view
(`main_tb.view` for `main_tb.v`), part of your project, and the next
simulation opens the same way. Undo goes back step by step. The view has no tab: you change it only in the Waveforms
window.

### Keys and mouse in the Waveforms window

The keyboard button, at the top right of the window, shows this list too.

| Keys or mouse | What it does |
| --- | --- |
| Click | Puts the cursor there; near an edge, on the edge |
| ++shift++ and click | Puts the marker there, the same way |
| ++alt++ and click | Puts the cursor anywhere, without going to an edge |
| Drag | Moves along in time |
| Wheel or pinch | Zooms around the pointer |
| ++shift++ and wheel, or swipe sideways | Moves along in time |
| Wheel over the names | Scrolls the rows |
| ++plus++ and ++minus++ | Zoom in and out |
| ++f++ | Shows the whole simulation |
| ++left++ and ++right++ | Previous and next change of the selected signal |
| ++up++ and ++down++ | Select the signal above and below |
| ++shift++ and click a name, or ++shift+up++ and ++shift+down++ | Selects several rows |
| ++alt+up++ and ++alt+down++, or drag them | Moves the selected rows |
| ++m++ | Puts the marker at the cursor |
| ++delete++ | Hides the selected rows |
| ++s++ | Hides or shows the signal list |
| Right-click | What you can do with what you clicked |
| Drag a column's border | Resizes the **Signal** or **Value** column |
| Click the narrow strip | Shows the **Value** column again, when it's hidden |
| ++ctrl+z++ (++cmd+z++ on a Mac) | Undo |
| ++ctrl+shift+z++ (++shift+cmd+z++ on a Mac) | Redo |

## Writing a testbench

Create a file whose name ends with `_tb.v` (the **+** at the end of the tabs).
Logix IDE fills it with a starting point:

```verilog
// Testbench. Run it with Project > Run Tests, or view its signals
// with Project > Simulate.

`timescale 1ns / 1ps

module counter_tb;

  initial begin
    $dumpvars(0, counter_tb);

    // Your test steps go here. To fail the test when a check fails:
    //   if (actual !== expected)
    //     $error("expected %h, got %h", expected, actual);
    // Run Tests stops at the first error; Simulate runs to the end and
    // shows the signals in the Waveforms window.

    #100;
    $finish;
  end

endmodule
```

Inside, create the module you test, drive its inputs, and check its outputs.
When a check fails, report it with `$error`, with the values in the message:

```verilog
if (actual !== expected)
  $error("expected %h, got %h", expected, actual);
```

Logix IDE finds the line and the time of each error. Don't call `$dumpfile`:
Logix IDE decides where the waveform goes. Use `$fatal` only when going on makes
no sense, such as a missing data file.
