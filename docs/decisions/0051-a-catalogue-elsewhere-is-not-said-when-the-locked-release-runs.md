# 0051 — A catalogue elsewhere is not said when the locked release is running

**Date:** 2026-12-23 · **Status:** accepted · **Origin:** 0.15.0, from a false
alarm on a machine with two adopter repos. **Supersedes in part**
[0050](0050-the-catalogue-is-one-per-machine-the-route-re-points-it.md):
point 1 only. Its route stands.

## What happened

One machine, two repos: one locks `v0.11.0`, the other `v0.14.1`. Working in
the first leaves the machine's one catalogue at `v0.11.0`. On 22 December 2026
two sessions in the second opened with "ZDD release mismatch: the catalogue on
this machine is at v0.11.0, this repo locks v0.14.1", while ZDD 0.14.1 and the
Pocock release it pins were installed and the check itself was running from
the 0.14.1 plugin. Nothing needed fixing: `move-machine`, run in one of them,
found nothing to move.

- 18:27:51.248 UTC: the session-start hook reports the catalogue at `v0.11.0`.
- 18:27:55.797 UTC: `lastUpdated` on the catalogue's record, now `v0.14.1`.

So a restart **was** followed by the catalogue moving, four seconds after the
hook read it. That Claude Code moved it as the session started is inferred,
not proven. 0050 saw the opposite on 2.1.312, twice; this machine was on
2.1.325 when checked later that day. The rule may have changed between them,
or be narrower than either sighting shows.

## Decision

1. **The line is not printed when all of these hold:** the catalogue is the
   only thing off the lock (so ZDD and the pinned Pocock release are both
   installed for this project at the expected versions), and the plugin
   running the check is itself the locked release.
2. **The second condition is what makes the first trustworthy.** With the
   catalogue elsewhere, the expected Pocock version is read from the running
   plugin's own `pocock.json`. That is the locked release's only when the
   running plugin is the locked release. Otherwise the line prints, as before.
3. **What is recorded does not change.** `inspect()` still lists the
   catalogue in `mismatches`, so `--json`, `move-machine` and the upgrade's
   `next:` note still see it and still move it.
4. **The printed line says a restart "may not" move the catalogue,** in place
   of "does not".

## Why / rejected alternatives

- **Wait, or read again, in the hook.** Every session start would pay for it,
  and the delay seen once is not a bound. The rule above needs no timing.
- **Never mention the catalogue.** With an install missing or behind, it is
  why `plugin update` finds nothing newer, so the route must still name it.
- **Drop it from `mismatches`.** The upgrade and `move-machine` would then
  leave a catalogue at another release while saying they had moved the machine.

## Consequences

- Switching between repos on different releases is quiet once each is
  installed at its own.
- A repo still on an older release prints the old line until it upgrades: a
  hook that has shipped cannot be changed.
- No config-schema or metadata-contract change.
