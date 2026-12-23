# 0053 — The semantic map is the feature map, and ZDD has seven artifacts

**Date:** 2026-12-23 · **Status:** accepted · **Origin:** 0.15.0, Rich's calls
of 2026-12-02 (the count) and 2026-12-22 (the name). **Supersedes in part**
[0031](0031-blessings-live-in-a-store-of-their-own-one-file-each-with-a-where-and-a-kind.md)
point 2, which kept the old name.

## Decision

1. **The semantic map is called the feature map.** The words only: the folder
   stays `zdd/map/`, `paths.mapDir` and every config key stay, the record's
   `map` section stays, and no page moves.
2. **ZDD has seven artifacts:** glossary, ADRs, feature map and blessings
   (curated); metadata, agent index and human index (generated). All seven
   live in `zdd/`.
3. **A code comment is a rule about where a reason lives, not an artifact.** A
   constraint on one place goes as a comment there; one that spans several
   places is an ADR. Skills still write and announce a "ZDD-kept" comment, and
   the ZDD record keeps its `comments` section
   ([0028](0028-the-zdd-record-lives-in-the-update-commit-message-five-sections-in-plain-sentences.md)).
4. **"Upgrade ZDD" lists the old name in a team's own text and edits none of
   it.** ADRs, theirs and these, stay as written. ZDD's own workflow step is
   renamed in a workflow ZDD still manages.

## Why / rejected alternatives

- **Keep "semantic map".** It has to be explained each time. In the two
  production repos most pages are features (12 of 15, and 13 of 23).
- **"Product map".** Covers the app and third-party pages exactly, and sounds
  like a roadmap.
- **Rename the folder too.** Every link, claim and config in every adopter
  would move for no gain: the folder never carried the old name.
- **Keep comments as the eighth.** They are the one curated thing nothing
  stores, indexes or checks, and the one that lives outside `zdd/`.
- **Drop comments altogether.** A comment is read by whoever opens the file,
  ZDD loaded or not. A reason that matters in one place would have no home.

## Consequences

- The agent index's header line and the freshness report's words move, so
  `render --check` moves on the bump.
- The starter library's `generic` still says "semantic map" in a comment: its
  published bytes are pinned, and the sweep passes over that line.
