# Sections are regions on the board, not columns

Superseded in direction by 0023 (git for your market). The code stays until docs/done.md replaces it.

ADR 0019 laid the five sections out as columns: Tidy put each kind of card in its section's lane,
stacked in order. That reads like a spreadsheet. A go-to-market isn't five equal columns, and a card
should belong to whatever area the person puts it in.

Decided:
- **A section is a region: a frame that is that section.** The frame is that section when it has
  the section's area (its colour), when Tidy made it (`lane-N`), or when it's named for the section.
  The colour is checked first. A card's section is the region it sits in, whatever its kind. A card
  outside every region goes by its kind. Section stats, the section's sheet and its asks all read
  this (`sectionOfFrame` and `sectionAt` in `views/ProductView.tsx`).
- **Any area can be a section.** Right-click a frame and choose "Make it the Market" (or any other
  section). "Not a section" turns that off. Pulling a region's corner makes it hold more of the
  board, or less. The corner sits above the links, so a link never takes the grab.
- **Tidy lays the sections out as a bento** (`bento` in `src/core/layout.ts`). It replaces the
  layered columns. Each region is sized by what's in it: its groups stack one under another, and each
  group is a loose cluster of a few columns, every other one set lower. The regions pack into rows
  that are stretched to one width. A card already inside a section's region stays in that section
  under the heading "Also here".
- **A region looks like a region.** It's a large-radius shape, faintly tinted with its section's
  pastel. Its name, question, count and band sit inside it, top left. Other frames stay dashed
  outlines with their name above them.

Why: the board should read as a few big areas of the go-to-market, shaped by what's in them, with the
person deciding what belongs where. The kind of card is a default, not a rule.

The cost: lining up linked cards across sections (0019's barycenter sweeps) is gone, so links
between regions cross more. And a pastel now tints a region. DESIGN.md keeps pastels off cards, and
a region isn't a card.

Decided 2026-12-07.
