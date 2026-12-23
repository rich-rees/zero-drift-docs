---
name: load
description: "\"load ZDD\" — the declared load. Read the glossary whole, the ADR index whole, the ADRs your task cites, and the agent-index sections for the feature, say what you loaded, then read the code fresh, and point at the next step (choose patterns). First checks the adopter's engine pin against the plugin and warns on skew. Use before designing or building in a repo that uses Zero-Drift Docs; triggers on \"load ZDD\"."
---

# zdd:load — the declared load

Run this before building or designing in an area — the spoken form is
**"load ZDD"**. The SessionStart hook has already injected `zdd/agent-index.md`
(if the repo opted in); this skill does the deeper, task-scoped read the index
can't.

## Step 0 — engine skew (always first)

```
node "$PLUGIN/scripts/check-skew.mjs"
```

`$PLUGIN` is this plugin's root — two directories up from this SKILL.md. Set
it from the directory you read this file from, `<skill-dir>`:
POSIX `PLUGIN="$(cd "<skill-dir>/../.." && pwd)"`, PowerShell
`$PLUGIN = (Resolve-Path "<skill-dir>\..\..").Path`. (`$CLAUDE_PLUGIN_ROOT` /
`$env:CLAUDE_PLUGIN_ROOT` holds the same directory when the host sets it.)

It compares the plugin's version with every engine pin in the repo
(`zdd/config.json` `engine`, the CI workflow, the pre-push hook). If a pin is
behind, **its one line is the first line of your reply** — it names
"upgrade ZDD", which rewrites every pin. Silent when they match; do not
mention it then.

Then, the same way:

```
node "$PLUGIN/scripts/check-pocock.mjs"
```

ZDD brings in one pinned release of Matt Pocock's skills
(`mattpocock-skills@zero-drift-docs`), and Claude Code loads two enabled copies
of that plugin name as **one**, silently — the other copy can win. This prints
one line when another copy is switched on for this repo (a user or local
settings file, a marketplace bootstrap did not know), naming both versions,
where it is switched on, and the one-line fix (set it `false` in this repo's
`.claude/settings.json`; never uninstall). In Codex, add `--host=codex`: there
installing zdd does not bring his skills, and Codex lists every copy of a skill
rather than one, so it prints a line when the pinned release is missing, off or
at another version (with the `codex plugin` commands), and one naming any older
copy beside it (decision 0052). **Relay each verbatim as the next line of your
reply.** Silent when only ZDD's copy is on; do not mention it then.

Then, the same way:

```
node "$PLUGIN/scripts/check-release.mjs"
```

A repo locks one ZDD release (`.claude/settings.json` →
`extraKnownMarketplaces.zero-drift-docs.source.ref`), and nothing updates
itself: when a PR moves the lock, this machine keeps running the old release
until the catalogue and the install are refreshed. This prints one line when
the catalogue, `zdd@zero-drift-docs` or `mattpocock-skills@zero-drift-docs`
installed for this project differs from the lock, naming expected and found
(a catalogue elsewhere on its own is not said when this plugin is the locked
release and both installs are right: nothing needs fixing, decision 0051)
and the one command that moves the machine, `bootstrap.mjs move-machine`:
when the catalogue is elsewhere it runs `claude plugin marketplace add
"rich-rees/zero-drift-docs#<lock>" --scope project` (the catalogue is one per
machine, shared by every repo on it, and a restart may not move it once
another repo has set it — decision 0050) and `relock` (that add drops
`"autoUpdate": false` from the repo's settings); then `claude plugin update`
for each plugin, stopping at the first step that fails; then one restart.
It runs first, only where one exists, the removal of a stray
declaration of the marketplace from the user's or local settings, which a
plain `marketplace add` leaves and which holds the catalogue back (decision
0022). **Relay it verbatim as the next line of your reply.** It reads Claude
Code's profile from `CLAUDE_CONFIG_DIR` (and `CLAUDE_CODE_PLUGIN_CACHE_DIR`);
under `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB` your shell has neither, so trust the
session-start line over this run when they disagree. Silent when they match or the repo locks nothing;
do not mention it then. (The session-start hook prints the same line.)

Then, the same way:

```
node "$PLUGIN/scripts/bootstrap.mjs" check --status
```

The first map check (decision 0039) is owed from bootstrap until it is done
together; on a greenfield repo it waits for code. This prints one line when
it is owed and derive now finds records. **Relay it as the next line of your
reply** and offer to run it — the bootstrap skill's step 5, "Check it
together". Silent otherwise; do not mention it then.

Then, the same way:

```
node "$PLUGIN/scripts/check-starters.mjs"
```

The adapters a repo copied from ZDD's starter library record the library
version each came from (decision 0048 point 7). When the version this ZDD
release pins notes fixes for a copy that the developer has neither taken
nor declined, this prints one line naming the copies. **Relay it as the next
line of your reply**, then read the fixes against this repo
(`node "$PLUGIN/scripts/bootstrap.mjs" starters` lists what each changes and
who it affects) and recommend, once: on a yes `starters --move`, on a no
`starters --decline`, which is kept so it is not asked again. Offline it
says nothing, and it is silent when nothing is on offer; do not mention it
then. (The session-start hook prints the same line.)

## Steps

The paths below are the defaults. The repo's `zdd/config.json` may move any of
them under `paths.*` — `paths.glossary`, `paths.adrIndex`, `paths.adrDir`,
`paths.agentIndex` — so read that block first when it exists and use what it
names; the `zdd/…` names apply only where a key is absent.

1. **Read the glossary whole** (`paths.glossary`, default `zdd/glossary.md`). A
   grep is never orientation — the whole vocabulary is small and cheap, and the
   point is to start with the right words.
2. **Read the ADR index whole** (`paths.adrIndex`, default `zdd/adr-index.md`).
   One line per decision; this is the map of what has been decided and what
   supersedes what. When the repo has a **harness ADR set**
   (`paths.harnessAdrIndex` in `zdd/config.json`, decision 0033), read that
   index whole too whenever the work touches how the team builds — review,
   tests, CI, the tracker, ZDD itself. The two sets share one number line,
   so `ADR-0019` is one decision whichever index lists it.
3. **Drill into the ADR bodies your task cites** — plus the glossary entries for
   the prompt's terms, and the agent-index sections for the feature you're
   touching.
4. **Declare your selection aloud**, on one line with the `ZDD:` prefix
   every ZDD line in a session carries, e.g.
   *"ZDD: loaded the ZDD glossary, the ZDD ADR index, ZDD ADR-0007 and
   ADR-0009 — cited by the task."* A wrong selection is then visible
   immediately. Loading is a **read, never a use**: this line claims no
   benefit and goes into no record. A use is said later, at the moment an
   artifact turns or confirms a decision (`ZDD: the ZDD ADR-0009 turned
   this — …`, see `zdd/instructions.md`), and "update ZDD" writes those into
   the ZDD record. **Name every artifact as ZDD's** — "ZDD blessing", "ZDD
   ADR", "the ZDD glossary", "the ZDD map", "ZDD's codebase metadata", "a
   ZDD-kept code comment" — there and whenever you act on one ("I've found a
   ZDD blessing for uploading a file, so I'll read its exemplar to see if it
   can be reused"), so the person reading along can tell the decision came
   from ZDD rather than from your own judgement.
5. **Read the code fresh.** The artifacts orient you; they never replace reading
   the source. Where prose and code disagree, the code wins — and the prose is a
   ritual finding to fix (see `update`).
6. **End with the next step, in one line:** *"Next: once the design is settled,
   and before any code, choose patterns."* That is the `patterns` skill — it
   reads the blessing index (`paths.blessingIndex`, default
   `zdd/blessing-index.md`) against the design and commits a pattern plan.
   Do not run it now unless the design is already settled.

## Why this is a skill, not just the hook

The hook keeps every session lightly oriented (the ~2k-token index). The full
load — whole glossary, whole ADR index, cited ADR bodies — is heavier and
task-shaped, so it runs on demand here rather than being forced into every
session's context. Both work with any coding agent: the skill is a convenience,
the reading is the contract.
