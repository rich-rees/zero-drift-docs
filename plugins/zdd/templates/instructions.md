# Zero-Drift Docs (ZDD) — how this repo's documentation works

This repo uses ZDD: seven documentation artifacts in `<BUNDLE_DIR>/`, kept at most one
unit of work behind the code. A reason that matters at one place in the code is not one
of them: it is a comment there. Spoken verbs carry ZDD, and all work with any coding agent:

- **"load ZDD"** — before designing or building in an area. Read
  `<GLOSSARY>` whole, `<ADR_INDEX>` whole<HARNESS_ADR_LOAD>, and the ADRs your task
  cites; say what you loaded (`ZDD: loaded …`); then read the code fresh.
  Never trust the docs over the code. (Skill: `load`.)
- **"choose patterns"** — once the design is settled, before any code. First
  check for existing code to reuse, then read `<BLESSING_INDEX>` whole and open the blessings that
  match the work (one marked **high** is not to be reinvented: follow it, or say in the plan
  why not); commit `<PATTERNS_PLAN>`: per piece, reuse this code, follow a blessing, depart
  from one and why, none applies, or a new pattern to bless. (Skill: `patterns`.)
- **"update ZDD"** — before finishing a unit of work. Curate the artifacts the
  change touched (glossary / ADRs / feature map / blessings); before a new why-comment, offer a test, type or check where one would
  catch the mistake; reconcile the pattern plan (mint the blessings that survived, record the rest in the commit message, delete the plan);
  regenerate the generated ones; answer every gap the map check names; write the
  ZDD record (below) into the commit's message; commit them with the code. Run it
  in the working session — never hand it to a subagent. (Skill: `update`.)
- **"upgrade ZDD"** — to move this repo to a newer ZDD release: it shows every
  change before writing it. (Skill: `upgrade`. First-time setup or repair:
  `bootstrap`; a stack ZDD does not read yet, or a fix to an adapter: `extractor`.)

**Say it when ZDD changes a decision.** A use is the moment an artifact *turned* a
decision (you were about to do one thing; it sent you another way), *confirmed* one,
or showed code to *reuse*; reading is never a use. Print one line then and carry on
— no stop, no question — naming the artifact as ZDD's and saying what you would
otherwise have done: `ZDD: the ZDD ADR-0015 turned this — I was about to read jobs
straight from the database; the app goes through /api/jobs`. Name ZDD the same way —
"ZDD blessing", "ZDD ADR", "the ZDD glossary", "the ZDD map", "ZDD's codebase metadata",
"a ZDD-kept code comment" — when you find one that matters or create one ("I've found a
ZDD blessing for file uploads, so I'll read its exemplar", "I'm recording this as a ZDD
ADR"), so the reader can tell it came from ZDD, not your own judgement. "update ZDD"
writes these as the **ZDD record** (sections `glossary`, `adrs`, `blessings`, `map`,
`comments`; `turned` / `confirmed` / `reused` (map only) / `stored` lines in plain
sentences, or `- none`) into the update commit's message; the engine's `tally` counts them.

**A release or engine-skew line** from ZDD's session-start checks (or `load`) is the
**first line of your reply**, verbatim, and is fixed before the task. The fix depends on it:
- *this machine is behind the repo's lock* — run the commands the line prints, then restart;
- *this branch is behind main* (a teammate's PR moved the lock and this branch has not merged it) — merge main into the branch; nothing to install;
- *the repo is behind the newest ZDD release* — "upgrade ZDD", only if the team chooses to; it is not a fault.

**Never hand-edit the generated artifacts** — `<METADATA_DIR>/`, `<GRAPH>`, `<AGENT_INDEX>`
(and `<AGENT_INDEX_DIR>/` when it has two levels), `<ADR_INDEX>`,<HARNESS_ADR_INDEX_ITEM> `<BLESSING_INDEX>`,
`<HUMAN_INDEX>` — or this file (`<INSTRUCTIONS>`). A merge conflict in a generated file is
never resolved by hand, nor by checking out a side: with the merge open, run `derive` then
`render` (they overwrite it), `git add` the bundle and commit the merge; then `render` once
more and commit, as the human index reads the merge-base, which the merge moved. On a rebase,
at each stop: `derive`, `render`, `git add` the bundle, `git rebase --continue`; when it ends,
`render` once more and commit. The drift check fails otherwise, and while `<PATTERNS_PLAN>` exists.
**Two ADRs with one number** (parallel branches) fail `lint`: the later branch takes the next
free number — its file, its title and every citation (supersession stamps, glossary, map and blessing links,
code comments; a ZDD record already committed gets a `ZDD record (amended):` line) — then regenerates.

**If ZDD's skills are missing** in Claude Code, the developer has not installed ZDD for this
repo. Tell them to run, from the repo's folder: `claude plugin install mattpocock-skills@zero-drift-docs --scope project`,
then `claude plugin install zdd@zero-drift-docs --scope project`, then restart Claude Code. In Codex: `codex plugin add` for `zdd@zero-drift-docs`, then for
`mattpocock-skills@zero-drift-docs`, then a new session. ZDD's design interview is built on Matt Pocock's skills, so it is tested with one release of them:
in Claude Code ZDD brings it, and this repo switches other copies off on purpose; in Codex you add it, and ZDD names other copies. Setup, and joining a repo: https://github.com/rich-rees/zero-drift-docs#readme.

Optional: `grill` runs a design interview that writes glossary terms and ADRs into `<BUNDLE_DIR>/` as they crystallize (needs the `mattpocock-skills` plugin; without it,
work decisions out in plan mode and let "update ZDD" capture them). Matt Pocock's
skills read a root `GLOSSARY.md` and `docs/adr/` by default; this repo's are under `<BUNDLE_DIR>/`. See `docs/agents/domain.md`.

**A ZDD defect** — what ZDD itself got wrong, never this repo (its adapters, in `localExtractorDir`,
are its own code: fixed through `extractor`) — is explained to the developer first, in plain words,
then offered as a ready-written report for ZDD's Discussions, "Bug reports": https://github.com/rich-rees/zero-drift-docs/discussions (no Issues).
