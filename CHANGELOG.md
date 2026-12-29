# Changelog

## 1.2.0

- Resolve modern session rows by ID and handle ambiguous titles conservatively on classic clients.
- Support workspace navigation alongside the original session opener.
- Preserve the host scroller, stop idle re-rendering and clean up queued work on unload.
- Re-read local pins before changing one item. Offer a choice when missing pins occupy the last available slots.
- Check the generated browser file against its shared source and exercise both sidebar generations with synthetic data.

## 1.1.3

- Put the session-row pin to the left of the ··· menu, including running sessions.

## 1.1.2

- Drop the pin icon beside the Pinned heading so it lines up with Recents.

## 1.1.1

- Pin accent color is Harness blue (`#3884ff`) instead of amber.

## 1.1.0

- Split the sidebar into a Pinned pane and a Recents pane.
- Pinned sessions no longer also appear in Recents.
- Each pane scrolls on its own.

## 1.0.0

- First release: pin sessions from a row or the conversation header.
- Persist pins in `localStorage`, with a one-time import from `dsh-session-pin`.
