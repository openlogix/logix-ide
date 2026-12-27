<!-- The close button of a window's title bar, the same in every window. A
     drawn icon, not the character ✕, which fonts place below the middle of
     the line (the user's report, 2026-12-27). Its name is its own, since most
     windows also have a Close or Cancel button. -->
<script lang="ts">
  import Icon from "./Icon.svelte";

  let { title = "Close", onclick }: { title?: string; onclick: () => void } = $props();
</script>

<button class="close" {title} aria-label="Close window" {onclick}><Icon name="close" size={14} /></button>

<style>
  .close {
    display: flex;
    align-items: center;
    justify-content: center;
    flex: none;
    width: 24px;
    height: 24px;
    padding: 0;
    border: none;
    border-radius: 4px;
    background: none;
    color: var(--muted);
    cursor: pointer;
  }
  .close:hover {
    color: var(--fg);
  }
</style>
