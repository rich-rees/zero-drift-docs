---
name: grill
description: A relentless design interview that drives out the decisions behind a feature AND writes them down — glossary terms and ADRs — into this repo's zdd/ folder. Wraps Matt Pocock's grilling + domain-modeling skills; requires the mattpocock-skills plugin (self-checks and degrades gracefully if it's absent). Use before building, when you want to sharpen and record a design.
---

# zdd:grill — drive out decisions, land them in zdd/

A design interview that produces the curated half of ZDD as it goes. This skill is
a thin **adapter**: the interview technique is Matt Pocock's, and ZDD carries none
of it. All this wrapper does is (1) check that technique is installed and (2)
redirect where it writes — into `zdd/`, not the upstream defaults.

## Step 0 — precondition check (do this first, always)

This skill runs `mattpocock-skills:grilling` + `mattpocock-skills:domain-modeling`.
Confirm they're installed before anything else, **for the tool you are running
in**: Claude Code and Codex each load their own copies, and one's say nothing
about the other's.

**In Codex**, run `node "$PLUGIN/scripts/check-pocock.mjs" --host=codex` (`$PLUGIN`
is two directories up from this SKILL.md) and relay what it prints:

- *"is not installed in Codex"* → stop, as for "Found nowhere" below, with its
  command, `codex plugin add mattpocock-skills@zero-drift-docs`, in place of
  the Claude Code one. Where it also names another copy, offer that as the
  other choice, saying ZDD was not tested with it; run it only on a yes.
- *switched off*, *another version*, or *also has a copy* → say so and ask
  whether to fix it first or go on. Going on, run the skills of
  `mattpocock-skills@zero-drift-docs`, by the path Codex lists for them, not a
  same-named skill from another folder.
- *"could not be read"* → say so, and ask whether to go on with the copy Codex
  lists.
- silent → continue to Step 1.

**In Claude Code**, skills load from more than one place, so **check all of them — a hit in any one is enough** (the
`domain-modeling` skill is the one that must be present; it's the writer):

`<claude>` below is Claude Code's config folder: `$CLAUDE_CONFIG_DIR` when that
is set, else `~/.claude`. `<plugins>` is `$CLAUDE_CODE_PLUGIN_CACHE_DIR` when
that is set, else `<claude>/plugins`.

```
# 1. Plugin install (the usual route). Cached in the plugins folder regardless
#    of whether the plugin is enabled globally or per-project — so
#    global-vs-local enablement doesn't change this path.
<plugins>/cache/*/mattpocock-skills/*/skills/*/domain-modeling/SKILL.md

# 2. User-scoped skill (pre-plugin / manual install).
<claude>/skills/domain-modeling/SKILL.md

# 3. Project-scoped skill (vendored into this repo — note this one is
#    whatever the repo's last commit put there; say so when it is the hit).
<repo>/.claude/skills/domain-modeling/SKILL.md
```

- **Found in any location** → continue to Step 1 — except when the *only*
  hit is the project-scoped one (location 3): that file is whatever the repo's
  last commit put there, not a plugin you installed. Say so, show its path, and
  ask before running it; on a "no", treat it as not installed.
- **Found nowhere** → stop and tell the user, then do nothing else:
  > `zdd:grill` needs the **mattpocock-skills** plugin, which isn't installed.
  > Installing zdd brings the release ZDD is tested with: run
  > `/plugin install zdd@zero-drift-docs` (it installs
  > `mattpocock-skills@zero-drift-docs` beside it) and re-run me — or skip grilling
  > entirely: work the decisions out in plan mode, then "update ZDD". ZDD
  > works fine without grilling; `update` carries the same authoring
  > discipline (see [authoring.md](../authoring.md)).

  **Never improvise a substitute interview** — a hand-rolled grilling breaks the
  point of wrapping the real one.

## Step 1 — load before the first question

Run `load` ("load ZDD") first (or at minimum read `zdd/glossary.md` whole and the ADRs
cited by the agent-index sections you're about to touch). Grilling on top of an
unread glossary produces questions the stores already answer.

## Step 2 — grill, with the paths pinned to zdd/

Run `mattpocock-skills:grilling` using `mattpocock-skills:domain-modeling`, with
these overrides — Pocock defaults to a root `GLOSSARY.md` (`CONTEXT.md` before
his 1.3) + `docs/adr/`, and ZDD's homes are different. Bootstrap writes
`docs/agents/domain.md` saying so, which his skills honour; repeat it anyway:

- The glossary is **`zdd/glossary.md`** — never a root `GLOSSARY.md` or
  `CONTEXT.md`. If either appears, its content belongs in `zdd/glossary.md`
  (the engine's `lint` warns while one sits beside the real glossary).
- ADRs live in **`zdd/adr/`** — never `docs/adr/` — or, when the repo has a
  harness ADR set (`paths.harnessAdrDir` in `zdd/config.json`), a decision
  about how the team builds (review, tests, CI, the tracker, ZDD itself) goes
  there instead. Number them `NNNN-*.md`, continuing the sequence across both
  folders.
- Supersession is linted (the engine's `lint`): a new ADR that supersedes another
  must stamp the old one `Superseded [in part] by ADR-NNNN`, both directions.

The authoring discipline — when a decision is ADR-worthy, and the glossary/ADR
formats, **used here in place of Pocock's own format files** — is in
[authoring.md](../authoring.md), the *same* reference `update` uses, so grilled docs and PR-finish docs come out identical.

## After

The decisions now live in `zdd/`. Build the feature, then "update ZDD" at
the finish to capture anything else and regenerate the indexes.
