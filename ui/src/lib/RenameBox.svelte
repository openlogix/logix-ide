<!--
  Edit > Rename's box, at the name in the editor or in the pin file's form (the user's choice of two
  previews, 2026-12-25): the new name, what the rename changes, and why a
  name can't be used. With no `found`, only the reason the name can't be
  renamed. Go to Definition says in it, under its own title, why there's
  nowhere to go.
-->
<script lang="ts">
  import { onMount, tick } from "svelte";
  import type { NameUses } from "./backend";
  import { placesText } from "./rename";

  let {
    title = "Rename",
    found,
    reason,
    problem,
    place,
    onType,
    onRename,
    onClose,
  }: {
    /** What the box is called with no `found`. */
    title?: string;
    found: NameUses | null;
    /** Why the name can't be renamed. */
    reason: string;
    /** Why the new name can't be used; null when it can. */
    problem: string | null;
    /** The name's place in the window, now; null when it's out of view. */
    place: () => { left: number; top: number; bottom: number } | null;
    onType: (newName: string) => void;
    onRename: (newName: string) => void;
    /** `refocus`: back to the code (not after a click elsewhere). */
    onClose: (refocus: boolean) => void;
  } = $props();

  let box: HTMLElement;
  let field = $state<HTMLInputElement>();
  // svelte-ignore state_referenced_locally
  let newName = $state(found?.name ?? "");
  let left = $state(0);
  let top = $state(0);
  let visible = $state(false);

  const GAP = 6;

  /** Below the name, or above it with no room below; inside the window. */
  function put() {
    const at = place();
    visible = at !== null;
    if (!at) return;
    const { width, height } = box.getBoundingClientRect();
    left = Math.max(GAP, Math.min(at.left, window.innerWidth - width - GAP));
    const below = at.bottom + GAP;
    top = below + height > window.innerHeight - GAP ? Math.max(GAP, at.top - height - GAP) : below;
  }

  $effect(() => {
    void problem;
    put();
  });

  onMount(() => {
    put();
    // Once it's visible: what's hidden can't have the focus.
    tick().then(() => {
      (field ?? box).focus();
      field?.select();
    });
    // The code scrolls inside the window.
    window.addEventListener("scroll", put, true);
    window.addEventListener("resize", put);
    const outside = (e: PointerEvent) => {
      if (!box.contains(e.target as Node)) onClose(false);
    };
    window.addEventListener("pointerdown", outside, true);
    return () => {
      window.removeEventListener("scroll", put, true);
      window.removeEventListener("resize", put);
      window.removeEventListener("pointerdown", outside, true);
    };
  });

  function onKey(e: KeyboardEvent) {
    // Not the Enter that ends a word typed with an input method.
    if (e.isComposing) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onClose(true);
    } else if (e.key === "Enter" && e.target === field) {
      e.preventDefault();
      if (!problem) onRename(newName);
    }
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
  class="rename"
  role="dialog"
  tabindex="-1"
  aria-label={found ? `Rename ${found.name}` : title}
  bind:this={box}
  style:left="{left}px"
  style:top="{top}px"
  style:visibility={visible ? null : "hidden"}
  onkeydown={onKey}
>
  {#if found}
    <label for="rename-to">Rename <code>{found.name}</code> to:</label>
    <div class="row">
      <input
        id="rename-to"
        bind:this={field}
        bind:value={newName}
        aria-label="New name"
        placeholder="New name"
        aria-invalid={problem !== null}
        spellcheck="false"
        autocomplete="off"
        autocapitalize="off"
        oninput={() => onType(newName)}
      />
      <button disabled={problem !== null} onclick={() => onRename(newName)}>Rename</button>
    </div>
    {#if problem}
      <p class="problem" role="alert">{problem}</p>
    {:else}
      <p>
        Changes {placesText(found.uses)}.
        {#if found.comments}
          {found.comments === 1 ? "1 comment mentions" : `${found.comments} comments mention`}
          {found.name}: comments don't change.
        {/if}
      </p>
    {/if}
  {:else}
    <p class="problem" role="alert">{reason}</p>
  {/if}
</div>

<style>
  .rename {
    position: fixed;
    z-index: 20;
    width: 370px;
    max-width: calc(100vw - 12px);
    padding: 9px 10px;
    box-sizing: border-box;
    border: 1px solid var(--accent);
    border-radius: 7px;
    background: var(--bg);
    color: var(--fg);
    box-shadow: 0 6px 20px #0003;
    font-size: 13px;
    outline: none;
  }
  label {
    display: block;
    margin-bottom: 6px;
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  code,
  input {
    font-family: ui-monospace, Menlo, Consolas, monospace;
  }
  .row {
    display: flex;
    gap: 6px;
    margin-bottom: 6px;
  }
  input {
    flex: 1;
    min-width: 0;
    padding: 5px 8px;
    font-size: 14px;
  }
  p {
    margin: 0;
    overflow-wrap: anywhere;
    opacity: 0.85;
  }
  .problem {
    color: var(--ansi-1);
    opacity: 1;
  }
</style>
