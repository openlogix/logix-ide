//! Where Logix IDE opens its other windows (Logix Diagram, the Debugger,
//! Logix Waveforms): over the main window, but sticking out past one of its
//! sides by PEEK, so a click on the main window never hides them completely
//! and they're easy to bring back (the user's request, 2026-12-20). The
//! right side first, then the left, then the bottom, whichever fits on the
//! main window's screen; with no room (the main window fills the screen),
//! the OS places them. Each kind has its own slot, a little lower than the
//! one before, so windows opened together don't cover each other.

use tauri::{AppHandle, Manager};

/// How far a window sticks out past the main window, in logical pixels.
pub const PEEK: f64 = 80.0;
/// How far below the main window's top the first slot is, and the step
/// between slots.
const TOP: f64 = 40.0;
const STEP: f64 = 40.0;

/// The slots, one per kind of window.
pub const WAVEFORMS: usize = 0;
pub const DIAGRAM: usize = 1;
pub const DEBUGGER: usize = 2;

/// A rectangle in logical pixels.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Rect {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

/// Where a window of `w` by `h` opens in `slot`, beside `main` on the
/// screen area `area`, or None when it can't stick out anywhere.
pub fn place(main: Rect, area: Rect, w: f64, h: f64, slot: usize) -> Option<(f64, f64)> {
    let fits_x = |x: f64| x >= area.x && x + w <= area.x + area.w;
    let fits_y = |y: f64| y >= area.y && y + h <= area.y + area.h;
    let down = TOP + STEP * slot as f64;
    // Its top below the main window's, kept on the screen.
    let y = (main.y + down).min(area.y + area.h - h).max(area.y);
    let right = main.x + main.w - w + PEEK;
    if fits_x(right) && fits_y(y) {
        return Some((right, y));
    }
    let left = main.x - PEEK;
    if fits_x(left) && fits_y(y) {
        return Some((left, y));
    }
    let bottom = main.y + main.h - h + PEEK;
    let x = (main.x + down).min(area.x + area.w - w).max(area.x);
    if fits_x(x) && fits_y(bottom) {
        return Some((x, bottom));
    }
    None
}

/// `builder` at `place` (logical pixels), or where the OS puts it.
pub fn at<'a, R: tauri::Runtime, M: Manager<R>>(
    place: Option<(f64, f64)>,
    builder: tauri::WebviewWindowBuilder<'a, R, M>,
) -> tauri::WebviewWindowBuilder<'a, R, M> {
    match place {
        Some((x, y)) => builder.position(x, y),
        None => builder,
    }
}

/// Where a new window of `w` by `h` opens in `slot`, from the main window
/// as it is now; None to let the OS place it.
pub fn beside_main(app: &AppHandle, w: f64, h: f64, slot: usize) -> Option<(f64, f64)> {
    let main = app.get_webview_window("main")?;
    let scale = main.scale_factor().ok()?;
    let pos = main.outer_position().ok()?.to_logical::<f64>(scale);
    let size = main.outer_size().ok()?.to_logical::<f64>(scale);
    let monitor = main.current_monitor().ok()??;
    let area = monitor.work_area();
    let (ap, asz) = (
        area.position.to_logical::<f64>(scale),
        area.size.to_logical::<f64>(scale),
    );
    place(
        Rect {
            x: pos.x,
            y: pos.y,
            w: size.width,
            h: size.height,
        },
        Rect {
            x: ap.x,
            y: ap.y,
            w: asz.width,
            h: asz.height,
        },
        w,
        h,
        slot,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    const SCREEN: Rect = Rect {
        x: 0.0,
        y: 25.0,
        w: 1920.0,
        h: 1055.0,
    };

    #[test]
    fn sticks_out_on_the_right_when_it_fits() {
        let main = Rect {
            x: 100.0,
            y: 100.0,
            w: 1200.0,
            h: 800.0,
        };
        assert_eq!(
            place(main, SCREEN, 1000.0, 700.0, DIAGRAM),
            Some((380.0, 180.0))
        );
        // Past the main window's right edge by PEEK.
        assert_eq!(380.0 + 1000.0, main.x + main.w + PEEK);
    }

    #[test]
    fn each_slot_is_lower() {
        let main = Rect {
            x: 100.0,
            y: 100.0,
            w: 1200.0,
            h: 800.0,
        };
        let ys: Vec<f64> = [WAVEFORMS, DIAGRAM, DEBUGGER]
            .iter()
            .map(|&s| place(main, SCREEN, 800.0, 600.0, s).unwrap().1)
            .collect();
        assert_eq!(ys, [140.0, 180.0, 220.0]);
    }

    #[test]
    fn the_left_when_the_right_has_no_room() {
        let main = Rect {
            x: 700.0,
            y: 100.0,
            w: 1220.0,
            h: 800.0,
        };
        assert_eq!(
            place(main, SCREEN, 1000.0, 700.0, WAVEFORMS),
            Some((620.0, 140.0))
        );
    }

    #[test]
    fn the_bottom_when_neither_side_has_room() {
        let main = Rect {
            x: 0.0,
            y: 25.0,
            w: 1920.0,
            h: 800.0,
        };
        assert_eq!(
            place(main, SCREEN, 1000.0, 700.0, DIAGRAM),
            Some((80.0, 205.0))
        );
    }

    #[test]
    fn kept_on_the_screen_vertically() {
        let main = Rect {
            x: 100.0,
            y: 600.0,
            w: 1200.0,
            h: 400.0,
        };
        let (_, y) = place(main, SCREEN, 1000.0, 700.0, DEBUGGER).unwrap();
        assert_eq!(y, 1080.0 - 700.0);
    }

    #[test]
    fn none_when_the_main_window_fills_the_screen() {
        assert_eq!(place(SCREEN, SCREEN, 1000.0, 700.0, DIAGRAM), None);
    }
}
