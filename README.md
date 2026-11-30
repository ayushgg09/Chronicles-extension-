# Chronicle

**Preset-neutral background State Tracker, Lorebook Agent, World Progression, and Custom Module Wizard for Lumiverse.**

Chronicle is a streamlined, preset-neutral extension derived from [AdventureTime](https://github.com/MissusMeesecks/AdventureTime). It removes all narrator rulebooks, D&D directives, dice/RNG systems, CYOA choice injectors, persistent maps, portrait/scene generators, character/NPC creators, relationship bars, and companion chats so it can run quietly in the background alongside **any** Lumiverse preset without fighting your preset's style, POV, or instructions.

## What Chronicle Does

1. **State Tracker (`State Module`)** — Runs in the background after replies to maintain structured state blocks (customizable modules, card ordering, full-review mode, history rollback, and cards under messages). Injects only a neutral `[BACKGROUND STATE — REFERENCE ONLY]` summary into the next turn's context.
2. **Custom Module Wizard & Advanced Options (`Game Systems & Customisation`)** — Drafts custom tracking modules from plain-language descriptions, with full advanced context controls (message lookback, read every message, include tracker state, include active lore, use existing modules as format examples with selective picker, custom architect prompt, live card preview, revise/regenerate, and import/export).
3. **Lorebook Agent** — Periodically reads the story in the background and files characters, locations, factions, events, and custom tags into campaign Lumiverse World Books, with undo/redo, bloat cleanup, full-chat audit, NPC `[CORE]` section customization, and a Campaign Records browser.
4. **World Progression** — Advances off-screen locations on an in-world schedule (driven by the State Tracker's `[TIME]` block), supports an optional Day 0 World Skeleton, and injects only neutral `[BACKGROUND WORLD STATE — REFERENCE ONLY]` reports when enabled.

## Preset-Neutral Design

- **Zero narrator rulebook injection**: Chronicle never injects `<role>`, `<combat>`, `<narrative>`, `<constraints>`, dice queues, or CYOA rules into your main prompt.
- **Neutral reference framing**: Injected state memos and world reports are explicitly framed as factual background context that defers to your active preset's formatting, voice, and instructions.
- **Meta-block stripping**: When background passes read assistant replies, common preset meta-blocks (`<think>`, `<thinking>`, `<ooc>`, `<scene_plan>`, `<scratchpad>`, `<choices>`, `<cyoa>`) are stripped and `<prose>` wrappers are unwrapped automatically so your preset's internal tags never pollute state or lore extraction.

## Installation in Lumiverse

Install directly from this repository or archive in Lumiverse's Extensions panel. Lumiverse builds `src/backend.ts` and `src/frontend.ts` automatically on install.
