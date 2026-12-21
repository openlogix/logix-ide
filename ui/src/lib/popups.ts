// Closes the open lists and menus (the board list, the variant panel, the
// Wizards menu, All files, the right-click menus) on what the page gets no
// mouse event for: the native menu bar (a menu opening, or an item's
// shortcut) and a click in another window. A click elsewhere in this window is each one's own to handle.

const CLOSE = "logix-close-popups";

/** Closes every open list and menu. */
export function closePopups() {
  window.dispatchEvent(new Event(CLOSE));
}

/** Calls `close` when lists and menus should close. Returns its undo, so
 *  `$effect(() => onClosePopups(...))` listens while the component lives. */
export function onClosePopups(close: () => void): () => void {
  window.addEventListener(CLOSE, close);
  window.addEventListener("blur", close);
  return () => {
    window.removeEventListener(CLOSE, close);
    window.removeEventListener("blur", close);
  };
}
