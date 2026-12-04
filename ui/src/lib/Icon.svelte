<!-- Small line icons (toolbar, start screen), drawn in the current text color. -->
<script lang="ts">
  export type IconName =
    | "verify"
    | "upload"
    | "debug"
    | "test"
    | "simulate"
    | "stop"
    | "new"
    | "open"
    | "example"
    | "folder"
    | "chip"
    | "board"
    | "error"
    | "warning"
    | "edit"
    | "remove"
    | "delete"
    | "restore";

  let { name, size = 18 }: { name: IconName; size?: number } = $props();
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
>
  {#if name === "verify"}
    <!-- Check mark -->
    <polyline points="5 12.5 10 17.5 19 7" />
  {:else if name === "upload"}
    <!-- Arrow to the right -->
    <line x1="5" y1="12" x2="19" y2="12" />
    <polyline points="13 6 19 12 13 18" />
  {:else if name === "debug"}
    <!-- A bug -->
    <rect x="8" y="7" width="8" height="13" rx="4" />
    <path d="M9.5 7a2.5 2.5 0 0 1 5 0" />
    <line x1="12" y1="11" x2="12" y2="20" />
    <path d="M8 11H4M8 15H3M8 18.5H4.5M16 11h4M16 15h5M16 18.5h3.5" />
  {:else if name === "test"}
    <!-- Lab flask -->
    <path d="M9 3h6" />
    <path
      d="M10 3v6.5L4.8 18.2A1.8 1.8 0 0 0 6.4 21h11.2a1.8 1.8 0 0 0 1.6-2.8L14 9.5V3"
    />
    <path d="M7.2 15h9.6" />
  {:else if name === "stop"}
    <!-- Solid square -->
    <rect x="6" y="6" width="12" height="12" rx="1.5" fill="currentColor" />
  {:else if name === "simulate"}
    <!-- Digital waveform -->
    <polyline points="2 17 6 17 6 7 11 7 11 17 15 17 15 7 19 7 19 17 22 17" />
  {:else if name === "new"}
    <!-- Page with a plus -->
    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
    <polyline points="14 3 14 8 19 8" />
    <line x1="12" y1="11" x2="12" y2="17" />
    <line x1="9" y1="14" x2="15" y2="14" />
  {:else if name === "open"}
    <!-- Open folder -->
    <path d="M3 19V6a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v2" />
    <path d="M3 19l2.6-7.2A2 2 0 0 1 7.5 10.5H21l-2.8 7.7a2 2 0 0 1-1.9 1.3H3z" />
  {:else if name === "example"}
    <!-- A lit LED, what most first examples (Blinky) light up. Not a book,
         which reads as documentation. As wide as the other start screen
         icons, so it looks the same size. -->
    <path d="M6 15V9a6 6 0 0 1 12 0v6" />
    <line x1="4" y1="15" x2="20" y2="15" />
    <line x1="9.5" y1="15" x2="9.5" y2="22.5" />
    <line x1="14.5" y1="15" x2="14.5" y2="20.5" />
    <line x1="1" y1="9" x2="2.5" y2="9" />
    <line x1="21.5" y1="9" x2="23" y2="9" />
    <line x1="2.3" y1="2.3" x2="3.4" y2="3.4" />
    <line x1="21.7" y1="2.3" x2="20.6" y2="3.4" />
  {:else if name === "chip"}
    <!-- A chip with pins on both sides: a pin file (not a push pin, which
         reads as "pin this tab") -->
    <rect x="7" y="4" width="10" height="16" rx="1.5" />
    <line x1="3" y1="8" x2="7" y2="8" />
    <line x1="3" y1="12" x2="7" y2="12" />
    <line x1="3" y1="16" x2="7" y2="16" />
    <line x1="17" y1="8" x2="21" y2="8" />
    <line x1="17" y1="12" x2="21" y2="12" />
    <line x1="17" y1="16" x2="21" y2="16" />
  {:else if name === "board"}
    <!-- A circuit board: a chip on a board with mounting holes, for
         the project's own boards in the board picker (unlike the pin
         file's chip) -->
    <rect x="2.5" y="5" width="19" height="14" rx="2" />
    <rect x="9" y="9" width="6" height="6" rx="0.5" />
    <circle cx="5.5" cy="8" r="0.6" fill="currentColor" />
    <circle cx="18.5" cy="8" r="0.6" fill="currentColor" />
    <circle cx="5.5" cy="16" r="0.6" fill="currentColor" />
    <circle cx="18.5" cy="16" r="0.6" fill="currentColor" />
  {:else if name === "error"}
    <!-- Circle with "!": a file with an error (not an x, which reads as
         close or delete) -->
    <circle cx="12" cy="12" r="9" />
    <line x1="12" y1="7.5" x2="12" y2="13" />
    <circle cx="12" cy="16.5" r="0.6" fill="currentColor" />
  {:else if name === "warning"}
    <!-- Triangle with "!": a file with a warning -->
    <path d="M10.3 3.9 2.4 17.6A2 2 0 0 0 4.1 20.6h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
    <line x1="12" y1="9" x2="12" y2="13.5" />
    <circle cx="12" cy="17" r="0.6" fill="currentColor" />
  {:else if name === "edit"}
    <!-- Pencil -->
    <path d="M4 20h4L19 9l-4-4L4 16z" />
    <line x1="13" y1="7" x2="17" y2="11" />
  {:else if name === "remove"}
    <!-- Minus in a circle -->
    <circle cx="12" cy="12" r="8.5" />
    <line x1="8" y1="12" x2="16" y2="12" />
  {:else if name === "delete"}
    <!-- Trash can -->
    <polyline points="4 7 20 7" />
    <path d="M9 7V4.5h6V7" />
    <path d="M6.5 7l1 12.5h9l1-12.5" />
    <line x1="10.5" y1="11" x2="10.5" y2="16" />
    <line x1="13.5" y1="11" x2="13.5" y2="16" />
  {:else if name === "restore"}
    <!-- Arrow turning back -->
    <path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3" />
    <polyline points="4 4 4 9 9 9" />
  {:else if name === "folder"}
    <!-- Closed folder -->
    <path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
  {/if}
</svg>
