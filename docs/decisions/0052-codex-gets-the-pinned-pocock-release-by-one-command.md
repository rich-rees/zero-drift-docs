# 0052 — Codex gets the pinned Pocock release by one command, and its check reads Codex's own folders

**Date:** 2026-12-23 · **Status:** accepted · **Origin:** 0.15.0, from taking
mattpocock/skills v1.3.2, whose fix for Codex (a skill's sub-agent starts with
a fresh context window) would not have reached a Codex user. **Supersedes in
part** [0014](0014-a-zdd-release-pins-and-brings-in-one-pocock-release.md):
its consequence that a Codex adopter installs Pocock by hand.

## What was found

On codex-cli 0.145.0, in throwaway profiles:

- Installing `zdd` brings nothing else. But Codex reads the same marketplace
  file, and `codex plugin add mattpocock-skills@zero-drift-docs` installs the
  pinned release from it, by tag and commit.
- Codex reads plain skills from `~/.agents/skills` and the repo's
  `.agents/skills`. It does not merge two skills of one name: a session with a
  copy in each listed `domain-modeling` twice.
- ZDD's lookup read `~/.codex/skills`, and counted a copy in Claude Code's
  plugin cache as installed whichever tool was asking. A machine with ZDD
  0.14.1 in Codex and five-month-old copies of the skills was told nothing.

## Decision

1. **The route for Codex is one command more,** said by the README, by
   bootstrap when the repo is used from Codex, by "upgrade ZDD" and by ZDD's
   instructions.
2. **In Codex the check reads Codex's places only:** its `config.toml` and
   plugin cache, `~/.agents/skills`, the repo's `.agents/skills`, and
   `<codex home>/skills`. It says when the pinned release is missing, switched
   off or at another version, and names any other copy of the two skills
   `grill` runs whose files differ from the pinned release's. A `config.toml`
   it cannot read is said, never taken for "all is well".
3. **Which tool is asking is read from where the plugin is installed.** Both
   tools install to `<home>/plugins/cache/<marketplace>/<plugin>/<version>`;
   Codex's home holds a `config.toml`, and only Claude Code's `plugins/` holds
   `installed_plugins.json`. `CLAUDECODE` does not settle it: a Codex started
   from a Claude Code session inherits it. The release check, which is Claude
   Code's, is silent in a copy Codex installed for the same reason. `--host=codex` asks
   from anywhere else.
4. **Nothing is deleted or switched off.** Other tools read
   `~/.agents/skills`, and Codex has no per-repo switch as Claude Code has, so
   the remedy is said and the person does it.

## Why / rejected alternatives

- **Only give the command.** An older copy beside the pinned one can still be
  the one that runs, silently, which is what 0014 exists to stop.
- **Only move the pin.** The fix the new release carries is for Codex, and no
  Codex user would get it.
- **Say nothing at the session start when the skills are missing**, since
  `grill` is optional. In Claude Code a missing copy stops zdd loading, so
  silence in Codex would hide the one difference between them.

## Consequences

- A Codex user of ZDD without the pinned release sees one line per session
  until they run the command.
- A plugin table written in `config.toml` in a form Codex does not write
  itself (an inline table) is not seen, and reads as not installed.
- No config-schema or metadata-contract change.
