---
name: update
description: "\"update ZDD\" — the Zero-Drift Docs finish ritual. Curate the changed artifacts (glossary, ADRs, feature map, blessings) and the why-comments (offering a test, type or check first where one could enforce the rule), reconcile the branch's pattern plan (mint the blessings that survived, record the rest, delete the plan), regenerate the codebase metadata and the indexes, answer every gap in the map (it does not finish while one is open) and ask the starter library what fits now, write the ZDD record (what each artifact turned, confirmed, supplied for reuse, or stored) into the commit's message, and commit everything in the PR so docs and code merge atomically. Use before finishing any unit of work (a PR is one instantiation) in a repo that uses ZDD; triggers on \"update ZDD\"."
---

# zdd:update — the finish ritual

Run this as the definition of done for every unit of work — the spoken form is
**"update ZDD"**; a PR is the usual unit — in the session that did the work — it holds maximal context, and capturing at that moment is the whole trick.

## Steps

1. **Diff → curated artifacts.** Walk the diff and update, at the site — follow
   the discipline in [authoring.md](../authoring.md) (glossary/ADR formats, the
   ADR-worthiness three-test, supersession both ways):
   - **Glossary** — new or sharpened vocabulary.
   - **ADRs** — decisions crystallised (written when decided, not after merge);
     offer them only when hard-to-reverse *and* surprising *and* a real trade-off.
     When the repo has a harness ADR set (`paths.harnessAdrDir`), a new ADR
     goes in the **harness** set when it decides how the team builds (review,
     tests, CI, the tracker, ZDD itself) and in the **application** set when
     it decides what the product does; ask when it is not plain. Either way it
     takes the next free number across **both** folders.
   - **Why-comments** (a rule, not an artifact) — a new non-obvious constraint
     on one place in the code. **First ask whether a small test, type or check
     would fail on the mistake**; where one practically would, offer it to the
     developer before writing the comment, and on a yes write it, see it fail
     on the mistake, and keep a short comment with the reason beside it. Where
     none would, write the comment and ask nothing ([authoring.md](../authoring.md),
     "Code comments"). A gotcha spanning multiple sites becomes an ADR instead.
   - **Feature map** — feature and edge changes. **A unit of work
     that adds or changes user-facing behaviour adds a feature slice or
     extends one** (`zdd/map/features/<feature>.md`): the slice claims the
     routes, tables, functions and surfaces it owns by linking them. The
     lint's *unclaimed* list (step 5) is the checklist — every record on it
     is one no slice has placed yet.
   - **Blessings** — one file each in the blessing store (`zdd/blessings/`,
     `paths.blessingsDir`). A blessing's `where:` names the code to copy or
     extend; if this unit of work moved or deleted that file, point the
     blessing at the code as it is now, or drop it (lint fails a `where:`
     that names no file). If a decision was fully superseded in this unit of
     work, re-bless or drop every blessing that cited it (the lint fails
     otherwise; a partial supersession only warns). Blessings this unit of
     work proposed are decided in step 2.
2. **Reconcile the pattern plan** — see [below](#reconciling-the-pattern-plan).
   The plan file (`paths.patternsPlan`, default `zdd/patterns-plan.md`) was
   written by "choose patterns" before the build. Judge it against the code
   *as it will merge*, mint the blessings that survived, and write the
   `blessings` section of the **ZDD record** you will put in the commit
   message (step 8); then `git rm` the plan, so lint in step 5 runs without
   it. No plan on the branch: say so in one line, and still read the diff
   for a new pattern or a copied precedent worth a blessing.
3. **Run the deriver.** Regenerates the codebase metadata from source:
   ```
   npx -y @rich-rees/zdd@0.15.0 derive
   ```
4. **Run the renderer.** Rebuilds the graph artifact (`zdd/graph.json`), the
   agent index, the ADR index (and the harness ADR index, when the repo has
   one), the blessing index, and the human index:
   ```
   npx -y @rich-rees/zdd@0.15.0 render
   ```
5. **Lint the stores.** Supersession symmetry, blessing citations, every
   blessing's trigger question, and every blessing and map-page header (a
   key written twice, or a quote that does not close the same way)
   (blocking); a blessing with no reason or over
   the length budget (warnings — shorten it, the detail belongs in the ADR);
   and the **claims**: every route, table, function and surface no feature
   slice links, and any record two slices claim. Read the list against the
   diff — a record this unit of work added or changed belongs in exactly one
   slice now. Four more lines can appear (ZDD 2.1 and 2.4.1), all warnings: **API
   calls lint could not place** (a `${variable}` segment matches only a
   route parameter — type the variable as a union of literals, or the edge
   stays missing); **background tasks with no stated mode** (set the
   `modes` option lint names, on the reader that read the task, or `mode` on a
   `background-declared` entry; a Railway file states only a schedule — its
   `cronSchedule` makes a task scheduled — and Railway applies that file over its dashboard, so never
   commit one just to state a mode); and, from `derive`, **an environment name no declared
   service covers** (add the service to
   `extractorOptions["external-services"].services`, or its prefix to
   `ignore`) and **a background task whose start command names no file in the repo**
   (build output: name its source file in `extractorOptions["background-declared"].entries`,
   as the warning shows). Each names the file; fix it in this unit of work
   where the diff caused it.
   - **A duplicate ADR number** fails lint after a merge from main: a
     parallel branch minted the same number and merged first. This branch
     renumbers: take the next free number, rename the ADR file, change the
     number in its title, and rewrite every citation of it — supersedes /
     superseded-by stamps, glossary and map links, code comments — then
     regenerate. Search for `ADR-<old number>` and the old filename before
     and after, so none is left. A `ZDD record` this branch already
     committed is never rewritten (no history rewrite): this update commit
     carries a `ZDD record (amended):` whose `adrs` section has the line
     `- stored: renumbered the ZDD ADR <old> to <new>, so the earlier record
     lines citing <old> mean <new>`.
   - `claims.strict` off (the default): the lists are warnings, and the rest
     is the backlog a repo carries from adoption.
   - `claims.strict` on (check `zdd/config.json`): each is a **failure**,
     along with a stale `allowUnclaimed` entry and any claim file lint could
     not read. The unit of work is not finished until lint is green: link the
     record from one slice, move a double claim to one owner, or allow-list
     genuine plumbing. A component, background task (kind `background-task`)
     or external service (kind `external-service`) is a failure only when `claims.strictKinds` names
     its kind; otherwise it is a warning, so that
     switching an extractor on never turns a green lint red by itself.
   - An `unread:` line is something an adapter saw and could not read
     (decision 0048). Under `unread.strict` it is a **failure**: fix the
     adapter through the extractor skill, or mark the item fine once, with
     the reason (`bootstrap.mjs unread --mark=<id> --why="…"`). Never mark
     one without asking the developer.
   ```
   npx -y @rich-rees/zdd@0.15.0 lint
   ```
6. **The map's gaps — this update does not finish while one is open**
   (decision 0049). Over the whole repo, every run, never only the diff:
   ```
   node "$PLUGIN/scripts/bootstrap.mjs" gaps
   ```
   (`$PLUGIN` is this plugin's root, two directories up from this SKILL.md,
   as the `load` skill sets it.) It lists every route, screen and background
   task that reaches nothing, every table nothing reaches, and any kind an
   adapter names in its `GAPS`. A gap usually means a reader is missing:
   the classic one is a library this work added that no adapter reads, so
   the routes that use it reach no table. Take each open gap **one at a
   time**, in plain words, with your recommendation, and answer it in one
   of three ways:
   - **fixed** — an adapter now reads the link: build or extend it through
     the **extractor** skill (its tests red, then green), derive, and the
     gap is gone. The pressure is towards this.
   - **fine**, with a reason — there is nothing to map (a health check
     touches no table): `gaps --fine=<id> --why="…"`.
   - **a known gap**, with a reason — it cannot be mapped (table names built
     at runtime): `gaps --known=<id> --why="…"`. It stays in the agent index
     and the human index as a part of the map not to trust. Never use
     `fine` to get past something that is really unmappable.

   Never answer one without asking the developer. Ids may be comma
   separated when one reason covers several. A gap answered before is not
   asked again; one a skipped update left behind is asked now. When every
   gap has an answer, this exits 0, and only then go on:
   ```
   node "$PLUGIN/scripts/bootstrap.mjs" gaps --check
   ```
   Under `gaps.strict` (a fresh install's default) lint also fails on an
   open gap; on an upgraded repo it warns until `gaps --raise`, which you
   offer once every gap has an answer.
7. **Ask the starter library, and judge what this work added** (decision
   0049 point 4):
   ```
   node "$PLUGIN/scripts/bootstrap.mjs" library
   ```
   It asks every starter in the library this ZDD release pins whether it fits
   the repo now, and names the ones that fit and are not among the repo's
   adapters, with their evidence and options. Offer each **once**, in plain
   words, as bootstrap did: on a yes, a repair `bootstrap.mjs apply` whose
   answer set lists `extractors` (the current list plus the starter) and
   that starter's `extractorOptions` copies it in with its tests — then
   derive and run the gaps again; on a no, `library --decline=<name>`, kept
   so it is not offered again. When the library is unreachable, or the
   developer declined it for this repo, it prints one line: say it, and go
   on — the gaps above hold without it.
   Then judge, yourself, the **libraries this unit of work added** — new
   dependencies in the package manifests the diff touches (a database
   client, a queue, an API client, a framework): for each, does any adapter
   read it? Open the adapters in `localExtractorDir` and check. One that no
   adapter reads, where its code reaches tables, routes or tasks the map
   should show, is a gap the list above may not catch (a route that keeps
   one link and quietly loses another): say so, and offer to extend or build
   the adapter through the extractor skill. Say plainly, in one line, when
   nothing was added.
8. **Write the ZDD record and commit all of it in the PR.** Code and docs
   merge atomically; the doc delta is reviewed alongside the code delta.
   **This commit carries the plan file's deletion** (staged in step 2) **and
   the ZDD record in its message** — see [below](#the-zdd-record). CI's
   `lint --merge` fails while the plan exists, and warns on a record it
   cannot fully read.

## The ZDD record

The record (decisions 0027–0029) is how ZDD builds evidence of which
artifacts earn their place. It gathers the `ZDD: …` lines the session said
during the work — each the moment an artifact **turned** a decision (you
were about to do one thing; it sent you another way), **confirmed** one (you
were going to do it; the artifact said yes), or showed code to **reuse** —
plus what this unit of work **stored** in each artifact. Reading is never a
use: a line that does not say what would otherwise have happened is a read,
and is left out.

Write it under a `ZDD record:` heading in the update commit's message, in
this shape — **five sections, always all five, in this order; `- none` when
a section has nothing**:

```
ZDD record:
glossary:
- confirmed: the ZDD glossary says an "offer" is a bid on a job, so the new table is called offers rather than bids
- stored: added the term "stall" (a job that stopped reporting progress) to the ZDD glossary
adrs:
- turned: ZDD ADR-0015 says the app never reads the database directly; I was about to query jobs from Supabase and went through /api/jobs instead
blessings:
- followed: the ZDD blessing "How do I add a scheduled job?" (adding-a-scheduled-job) for the stall sweeper
- minted: the ZDD blessing "How do I expose a table over the API?" (exposing-a-table), pointing at src/api/offers.ts
map:
- reused: ZDD's codebase metadata showed save_thing() in src/db.py already saves and logs a change, so I did not write a new helper
- stored: the ZDD map's offers feature page now lists the /offers route and the offers table as its own
comments:
- turned: the ZDD-kept comment at src/api/jobs.ts:42 says the upstream call must not be retried, so I kept the single call instead of adding a retry loop
- stored: wrote a ZDD-kept why-comment at src/api/offers.ts:17 explaining the 24-hour expiry
```

- **The verb is fixed, the sentence is a person's.** Every line opens with
  one verb — `turned`, `confirmed`, `stored` in any section; `reused` under
  `map` only (the agent index and the codebase metadata are credited
  through the map); under `blessings` the verbs from reconciling the plan
  (`followed`, `departed`, `minted`, `dropped candidate`, `precedent`, `no
  blessing applied`). After it, one sentence a reviewer who has never read
  ZDD's docs can follow: name the thing as ZDD's ("the ZDD glossary", "ZDD
  ADR-0015", "the ZDD blessing", "ZDD's codebase metadata", "the ZDD map", "a
  ZDD-kept comment") by something they can open (a term,
  an ADR number, a blessing's question, a path), then what happened to the
  decision. A `turned` or `confirmed` line says what would otherwise have
  happened, in those words — *would*, *about to*, *instead*, *otherwise*,
  *rather than*; a `stored` line says what was written and, in a few words,
  what it means.
- **The map section** takes each reuse once: the `ZDD: map reused` line
  said during "choose patterns" and the plan's *Reuse* line for the same
  code are one `reused` line here, never two. A slice added or extended is
  `stored`; the generated metadata gets no lines of its own.
- **The engine's `tally`** reads these out of git history and reports, per
  section, the counts and the ADRs, terms and blessings no record has ever
  named. CI's `lint --merge` warns (never fails) on a record it cannot fully
  read: a missing or empty section, an unknown verb, a `turned` or
  `confirmed` with no counterfactual. A refused line is left out of the
  tally; the rest of the record still counts. The verbs are what is counted;
  keep them exact.
- **A squash merge loses the record** unless the merger keeps the message;
  a merge commit keeps it.

## Reconciling the pattern plan

The plan proposed; update decides, against the final diff — the campaign can
kill a pattern, change it, or create one the plan never saw.

1. **Read the plan and the diff** (against the base branch). For each piece:
   - **follow** — confirm the code does follow the blessing. If it does not,
     it is a departure: ask why, or record the reason the build found.
   - **depart from** — confirm the reason still holds. If the departure shows
     the blessing itself is wrong or stale, re-bless or drop it now (with an
     ADR if the change passes the three-part test).
   - **new pattern, candidate blessing** — did it survive, and is its
     exemplar in the diff? Then **mint it**: one file in the blessing store,
     named for its question (`adding-an-upload.md`), in the shape
     [authoring.md](../authoring.md) gives and passing its test — a header
     with `where:` (**the existing, reusable code**: a shared helper or base
     layer before a pattern to imitate), `kind:` (`copy` or `extend`),
     `applies-to:` when it is a house rule for a whole app,
     `first-built-in:` (the slice this work built it for), `adr:` when an
     ADR blessed it, and `importance: high` **only** when the plan proposed
     it and the developer confirms it now (often needed and costly to
     reinvent; [authoring.md](../authoring.md)) — never by default; then the text, trigger question first, naming a *kind*
     of work, the one trap it refuses, and the reason (an ADR, or
     "because …"). A candidate whose substance is a
     rule with no code to point at becomes an ADR and a code comment at the
     site instead. Otherwise **drop it**, and record why.
   - **no blessing applies** — nothing to do, unless the build ended up
     copying something; then treat that as precedent.
   - **Proposed high** — for each existing blessing the plan proposed
     marking `importance: high`: confirm the reason still holds against the
     final diff and ask the developer; on their yes add the line to that
     blessing's header, otherwise record the proposal as dropped, with why.
     Never on silence (decision 0045).
   - **Retest** — for every piece that extended an `extend` blessing's code,
     confirm each user on its *Retest* line was retested (its tests ran, or
     it was checked by hand), or that the plan says why not. A user left
     unretested with no reason is a gap to close before the commit, not a
     line to write.
2. **Offer unblessed precedent.** Every precedent the plan declared, and any
   the diff shows the build copied without declaring, is offered to the
   developer as a candidate blessing. **Mint it only on their word** — a
   precedent the session merely copied is not yet a decision.
3. **Write the `blessings` section** of the ZDD record (the shape
   [above](#the-zdd-record)), one line per piece, in plain sentences:

   ```
   blessings:
   - followed: the ZDD blessing "<trigger question>" (<blessing>) for <piece>
   - departed: the ZDD blessing "<trigger question>" (<blessing>) for <piece>, because …
   - minted: the ZDD blessing "<trigger question>" (<blessing>), pointing at <path>
   - dropped candidate: "<question>", because …
   - precedent: <path>, minted as "<question>" (<blessing>) | declined, because …
   - no blessing applied: <piece>
   ```

4. **Delete the plan file** (`git rm <plan path>`), so the deletion lands in
   the update commit with the record. Never leave it for the merge: a merge
   runs no code, and a plan that reached the base branch would describe work
   that is already done.

**A later update on the same branch** (a fix after update ran): read the plan
and the first record from git history — the plan is in the parent of the
commit that deleted it (`git log --diff-filter=D -1 --format=%H -- <plan path>`,
then `git show <that>^:<plan path>` and `git log -1 --format=%B <that>`).
Reconcile the new diff against them and write an **amended record**
(`ZDD record (amended):`, the same five sections, only what changed) into
the new update commit.

A host harness may carry the plan and the record further — a build manifest
that states the plan, a build summary that carries the ZDD record. It copies
the record **out of the commit message**, never the other way round: the
message is the one source ZDD's tally relies on. (Before 2.4 the record was
`Pattern record:`, blessings only; the tally still reads that heading.)

## Notes

- The ritual is **diff-anchored, not memory-anchored** — a fresh session can run
  it from the PR diff, the touched code, and the artifacts checkpointed en route.
- **Never hand-edit the generated artifacts** (`zdd/metadata/`, `zdd/graph.json`,
  the agent index and its area folder when it has two levels, the ADR and
  blessing indexes, the human index; at the paths `zdd/config.json` sets) — regenerate. The fence hook (if opted in)
  refuses the edit; the CI check (if wired) fails otherwise.
- Read back any working file (`TEMPSTATE.md`) and delete it before merge —
  durable residue moves to an artifact first. The pattern plan is one such
  file, with its own step (2) above.
- The curated half is judgment CI can't gate — [authoring.md](../authoring.md) is
  the discipline that stands in for a gate. The Stop hook (if opted in) asks
  once per session when code changed and nothing in `zdd/` moved: run this
  ritual, or say plainly that nothing met the three-part test. Either answer,
  said out loud, is the point. Prefer to have driven the decisions out
  with `grill` (if the mattpocock-skills plugin is installed) or plan mode;
  by PR-finish this step is capture, not fresh design.
