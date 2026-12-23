# 0054 — Before a why-comment is written, a check that would enforce it is offered

**Date:** 2026-12-23 · **Status:** accepted · **Origin:** 0.15.0, Rich's call
of 2026-12-22.

## Context

"Update ZDD" writes a comment for each new non-obvious constraint. Nothing
checks one, so it can go stale or go unread. In the ZDD records of two
production repos, 87 comments were stored and one was ever recorded as
confirming a decision, none as turning one, against 114 uses of an ADR. The
count is a floor: a use is counted only when the agent notices and says it.

## Decision

1. At "update ZDD", before writing a new why-comment, the agent asks whether a
   small test, type or check would **fail on the mistake itself**, has a place
   in the repo already, and costs less than the mistake.
2. Where one would, it offers it to the developer, one question per comment.
   On a yes it writes the check, sees it fail on the mistake, and keeps a short
   comment beside it with the reason. On a no it writes the comment.
3. Where none would, it writes the comment and asks nothing.
4. Comments already in the code are left alone.

## Why / rejected alternatives

- **Leave it as it was.** Comments keep accumulating with nothing behind them.
- **Always write the check.** More tests to keep, some of little value, added
  without the developer's say.
- **Replace the comment with the check.** A red test with no reason beside it
  invites the next agent to change the test.
- **Have lint demand it.** Whether a rule can be enforced is judgement; no
  script can tell.

## Consequences

- An occasional extra question at "update ZDD".
- The record's `comments` lines keep their meaning: `stored` for a comment
  written, with or without a check beside it.
