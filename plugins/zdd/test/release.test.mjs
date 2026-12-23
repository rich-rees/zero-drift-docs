// 2.1.0 (from 2.1.0): the session-start release check. A repo locks one
// ZDD release tag in its project settings; this machine may hold another in
// its catalogue or have another installed for the project. One loud line
// names expected and found and the exact fix; silent when all match or when
// the repo locks nothing. Run: node --test "plugins/zdd/test/*.test.mjs"
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, rmSync, mkdtempSync, mkdirSync } from "node:fs";
import { dirname, resolve, join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const PLUGIN = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CHECK = join(PLUGIN, "scripts", "check-release.mjs");
const INJECT = join(PLUGIN, "scripts", "inject-agent-index.mjs");
const POCOCK = JSON.parse(readFileSync(join(PLUGIN, "pocock.json"), "utf8"));

let scratch, repo, home;
before(() => {
  scratch = mkdtempSync(join(tmpdir(), "zdd-release-"));
  repo = join(scratch, "repo");
  home = join(scratch, "home");
  mkdirSync(join(repo, "zdd"), { recursive: true });
  mkdirSync(join(repo, ".claude"), { recursive: true });
  mkdirSync(join(home, ".claude", "plugins", "marketplaces", "zero-drift-docs", ".claude-plugin"), { recursive: true });
  writeFileSync(join(repo, "zdd", "config.json"), JSON.stringify({ extractors: ["generic"] }));
});
after(() => scratch && rmSync(scratch, { recursive: true, force: true }));

const lock = (ref) => writeFileSync(join(repo, ".claude", "settings.json"), JSON.stringify(ref === null ? {} : { extraKnownMarketplaces: { "zero-drift-docs": { source: { source: "github", repo: "rich-rees/zero-drift-docs", ref }, autoUpdate: false } } }));
const catalogue = (ref, pocockVersion = POCOCK.version) => {
  writeFileSync(join(home, ".claude", "plugins", "known_marketplaces.json"), JSON.stringify(ref === null ? {} : { "zero-drift-docs": { source: { source: "github", repo: "rich-rees/zero-drift-docs", ref }, autoUpdate: false } }));
  writeFileSync(join(home, ".claude", "plugins", "marketplaces", "zero-drift-docs", ".claude-plugin", "marketplace.json"), JSON.stringify({ name: "zero-drift-docs", plugins: [{ name: "zdd", version: ref ? ref.slice(1) : "0.0.0" }, { name: "mattpocock-skills", version: pocockVersion }] }));
};
const installed = (zdd, pocock, projectPath = repo) => {
  const row = (v) => (v === null ? [] : [{ scope: "project", projectPath, version: v }]);
  writeFileSync(join(home, ".claude", "plugins", "installed_plugins.json"), JSON.stringify({ version: 2, plugins: { "zdd@zero-drift-docs": row(zdd), "mattpocock-skills@zero-drift-docs": row(pocock) } }));
};
// The check speaks only under Claude Code, which sets CLAUDECODE in its hooks
// and shells (2.2.0 CR-001); `host` lets a test stand in for Codex.
const run = (script = CHECK, ...args) => {
  const host = args[0] === "@codex" ? (args.shift(), {}) : { CLAUDECODE: "1" };
  const env = { ...process.env, ZDD_HOME: home, CLAUDE_PROJECT_DIR: repo, ...host };
  if (!host.CLAUDECODE) delete env.CLAUDECODE;
  const r = spawnSync(process.execPath, [script, `--root=${repo}`, `--home=${home}`, ...args], { encoding: "utf8", env });
  assert.equal(r.status, 0, `exit ${r.status}: ${r.stderr}`);
  assert.equal(r.stderr, "");
  return r.stdout;
};

test("everything at the lock: silent", () => {
  lock("v2.1.0");
  catalogue("v2.1.0", "1.3.1");
  installed("2.1.0", "1.3.1");
  assert.equal(run(), "");
});

test("the machine has an older zdd installed for this project: one line, expected and found, the update command, restart (2.1.1: an installed plugin is updated, never reinstalled)", () => {
  lock("v2.1.0");
  catalogue("v2.1.0", "1.3.1");
  installed("2.0.0", "1.3.1");
  const out = run();
  assert.equal(out.trimEnd().split("\n").length, 1, out);
  assert.match(out, /^ZDD release mismatch: zdd@zero-drift-docs expected 2\.1\.0, found 2\.0\.0\./, out);
  assert.match(out, new RegExp(`Fix, from this repo's folder: ${CMD}updates ${esc("zdd@zero-drift-docs")}${END}`), out);
  assert.doesNotMatch(out, /marketplace|plugin install|restart Claude Code \(/, "the catalogue is right: no catalogue step, no first restart");
  assert.match(out, /Installed is not loaded/, "names the known limit");
});

// 0.14.1 (decision 0050): the catalogue is one per machine, and a restart
// leaves one another repo set at a different tag where it is. The route re-points it with
// `marketplace add` at the project scope, which rewrites the repo's
// declaration without auto-update off, so `relock` puts that back; then the
// updates, then one restart.
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// CR-386/388/389: one command, single-quoted, that runs the plan and stops
// at the first step that fails; the restart in words after it.
const CMD = "node '[^']+bootstrap\\.mjs' move-machine \\(it ";
const END = ", and stops at the first step that fails\\), then restart Claude Code\\.";
const MOVE = (tag) => `re-points the catalogue to ${esc(tag)} with a project-scope marketplace add, puts auto-update off back on the lock, `;
const UPDATES = `updates ${esc("zdd@zero-drift-docs")} and updates ${esc("mattpocock-skills@zero-drift-docs")}${END}`;
const ONE_PER_MACHINE = /The catalogue is one per machine, shared by every repo on it: a restart may not move it once another repo has set it, so it is re-pointed here/;

test("the catalogue is at another tag: re-point it with a project-scope marketplace add, relock, update, one restart — never a restart that would not move it (0.14.1; decision 0050)", () => {
  lock("v2.1.0");
  catalogue("v1.3.1", "1.3.1");
  installed("1.3.1", "1.3.1");
  const out = run();
  assert.equal(out.trimEnd().split("\n").length, 1, out);
  assert.match(out, /the catalogue on this machine is at v1\.3\.1, this repo locks v2\.1\.0/, out);
  assert.match(out, new RegExp(`Fix, from this repo's folder: ${CMD}${MOVE("v2.1.0")}${UPDATES}`), out);
  assert.match(out, ONE_PER_MACHINE, out);
  assert.doesNotMatch(out, /removes the|installs|restart Claude Code again|follows this repo's lock/, out);
  // The bootstrap it names is this plugin's, beside the check.
  const named = /node '([^']+)' move-machine/.exec(out)[1];
  assert.equal(resolve(named), resolve(PLUGIN, "scripts", "bootstrap.mjs"));
  // The Pocock expectation falls back to the running plugin's pin when the catalogue is not at the lock.
  const j = JSON.parse(run(CHECK, "--json"));
  assert.equal(j.expected.pocock, POCOCK.version);
});

test("only the catalogue is behind: re-point it, then update every installed plugin, then restart — the locked release may move Pocock, which a stale catalogue cannot show (2.1.1 CR-006; 0.14.1)", () => {
  lock("v2.1.0");
  catalogue("v1.3.1", POCOCK.version);
  installed("2.1.0", POCOCK.version);
  const out = run();
  assert.match(out, new RegExp(`Fix, from this repo's folder: ${CMD}${MOVE("v2.1.0")}${UPDATES}`), out);
  assert.doesNotMatch(out, /installs|removes/, out);
});

// 0.15.0 (decision 0051): the catalogue is one per machine and Claude Code may
// move it just after this check reads it. When the plugin running the check is
// the locked release and both installs are right, nothing needs fixing, so a
// catalogue another repo left elsewhere is no line. The record keeps it.
const RUNNING = JSON.parse(readFileSync(join(PLUGIN, ".claude-plugin", "plugin.json"), "utf8")).version;
const onlyCatalogueOff = () => {
  lock(`v${RUNNING}`);
  catalogue("v0.11.0", "1.0.0");
  installed(RUNNING, POCOCK.version);
};

test("only the catalogue is elsewhere and the running plugin is the locked release: silent, in the check and in the session-start hook (decision 0051)", () => {
  onlyCatalogueOff();
  assert.equal(run(), "");
  assert.doesNotMatch(run(INJECT), /ZDD release mismatch/);
  catalogue(null);
  assert.equal(run(), "", "a machine with no recorded catalogue, both installs right");
});

test("the silent case still records the catalogue: --json lists it and the route still moves it (decision 0051)", async () => {
  onlyCatalogueOff();
  const j = JSON.parse(run(CHECK, "--json"));
  assert.deepEqual(j.mismatches, [{ what: "catalogue", expected: `v${RUNNING}`, found: "v0.11.0" }]);
  assert.equal(j.running, RUNNING);
  const { routePlan } = await import(new URL("../scripts/check-release.mjs", import.meta.url).href);
  assert.deepEqual(routePlan(j)[0].argv.slice(0, 3), ["plugin", "marketplace", "add"]);
});

test("the silent case stays silent beside a stray user or local declaration (decision 0051)", () => {
  onlyCatalogueOff();
  for (const decl of [userDecl, localDecl]) {
    decl("v0.11.0");
    try {
      assert.equal(run(), "");
    } finally {
      decl(null);
    }
  }
});

test("the running plugin is the locked release but an install is wrong or missing: the line prints with the full route (decision 0051)", () => {
  onlyCatalogueOff();
  installed("0.0.1", POCOCK.version);
  assert.match(run(), new RegExp(`${esc("zdd@zero-drift-docs")} expected ${esc(RUNNING)}, found 0\\.0\\.1\\. Fix, from this repo's folder: ${CMD}${MOVE(`v${RUNNING}`)}${UPDATES}`));
  installed(RUNNING, "0.0.1");
  assert.match(run(), new RegExp(`the catalogue on this machine is at v0\\.11\\.0.*${esc("mattpocock-skills@zero-drift-docs")} expected ${esc(POCOCK.version)}, found 0\\.0\\.1`));
  installed(RUNNING, null);
  assert.match(run(), /mattpocock-skills@zero-drift-docs expected [^,]+, not installed for this project/);
});

test("a machine that never fetched the catalogue gets the same route: the add declares it at the lock (0.14.1)", () => {
  lock("v2.1.0");
  catalogue(null);
  installed(null, null);
  const out = run();
  assert.match(out, /the catalogue on this machine is at no recorded ref, this repo locks v2\.1\.0/, out);
  assert.match(out, new RegExp(`Fix, from this repo's folder: ${CMD}${MOVE("v2.1.0")}installs ${esc("zdd@zero-drift-docs")} and installs ${esc("mattpocock-skills@zero-drift-docs")}${END}`), out);
});

test("neither plugin installed for this project (another project's install does not count): both named as not installed", () => {
  lock("v2.1.0");
  catalogue("v2.1.0", "1.3.1");
  installed("2.1.0", "1.3.1", join(scratch, "other-repo"));
  const out = run();
  assert.match(out, /zdd@zero-drift-docs expected 2\.1\.0, not installed for this project/, out);
  assert.match(out, /mattpocock-skills@zero-drift-docs expected 1\.3\.1, not installed for this project/, out);
  assert.match(out, new RegExp(`Fix, from this repo's folder: ${CMD}installs ${esc("zdd@zero-drift-docs")} and installs ${esc("mattpocock-skills@zero-drift-docs")}${END}`), out, "nothing to update: a missing install is installed");
});

test("the Pocock expectation comes from the catalogue's marketplace.json when the catalogue is at the lock", () => {
  lock("v2.1.0");
  catalogue("v2.1.0", "1.4.0");
  installed("2.1.0", "1.3.1");
  const out = run();
  assert.match(out, /mattpocock-skills@zero-drift-docs expected 1\.4\.0, found 1\.3\.1/, out);
  assert.doesNotMatch(out, /zdd@zero-drift-docs expected/, out);
  assert.match(out, new RegExp(`Fix, from this repo's folder: ${CMD}updates ${esc("mattpocock-skills@zero-drift-docs")}${END}`), out);
});

test("silent when the repo locks nothing, when the lock is not a tag, when the home files are missing or malformed", () => {
  lock(null);
  catalogue("v1.0.0");
  installed("1.0.0", "1.0.0");
  assert.equal(run(), "");
  writeFileSync(join(repo, ".claude", "settings.json"), JSON.stringify({ extraKnownMarketplaces: { "zero-drift-docs": { source: { ref: "main\u0007" } } } }));
  assert.equal(run(), "");
  lock("v2.1.0");
  rmSync(join(home, ".claude", "plugins", "installed_plugins.json"));
  writeFileSync(join(home, ".claude", "plugins", "known_marketplaces.json"), "{ nope");
  const out = run();
  assert.match(out, /the catalogue on this machine is at no recorded ref/, out);
  assert.match(out, /not installed for this project/, out);
  assert.doesNotMatch(out, /[\x00-\x09\x0b-\x1f]/, "control characters never reach the terminal");
});

test("the SessionStart hook prints the mismatch line even when the repo has opted out of the auto-load", () => {
  lock("v2.1.0");
  catalogue("v2.1.0", "1.3.1");
  installed("2.0.0", "1.3.1");
  writeFileSync(join(repo, "zdd", "config.json"), JSON.stringify({ extractors: ["generic"], hooks: { autoLoad: false } }));
  const out = run(INJECT);
  assert.match(out, /^ZDD release mismatch:/, out);
  assert.doesNotMatch(out, /<zdd-agent-index>/, "no index when autoLoad is off");
  installed("2.1.0", "1.3.1");
  assert.equal(run(INJECT), "");
});

// 2.2.0 (decision 0022): a plain `claude plugin marketplace add` also
// declares the marketplace in the user's settings, and that declaration pins
// the catalogue — a restart then never follows the repo's lock (reproduced on
// two clean profiles, Claude Code 2.1.289/2.1.295). The route removes the
// stray declaration first, by scope, and only where one exists.
const userDecl = (ref) => {
  const f = join(home, ".claude", "settings.json");
  if (ref === null) return rmSync(f, { force: true });
  writeFileSync(f, JSON.stringify({ theme: "dark", extraKnownMarketplaces: { "zero-drift-docs": { source: { source: "github", repo: "rich-rees/zero-drift-docs", ref } } } }));
};
const localDecl = (ref) => {
  const f = join(repo, ".claude", "settings.local.json");
  if (ref === null) return rmSync(f, { force: true });
  writeFileSync(f, JSON.stringify({ extraKnownMarketplaces: { "zero-drift-docs": { source: { source: "github", repo: "rich-rees/zero-drift-docs", ref } } } }));
};

test("a user-level declaration with the catalogue behind: remove it by scope first, then the pin-move route (decision 0022)", () => {
  lock("v2.1.0");
  catalogue("v1.3.1", "1.3.1");
  installed("1.3.1", "1.3.1");
  userDecl("v1.3.1");
  try {
    const out = run();
    assert.equal(out.trimEnd().split("\n").length, 1, out);
    assert.match(out, /your user settings \(~\/\.claude\/settings\.json\) also declare zero-drift-docs at v1\.3\.1, which holds the catalogue there/, out);
    assert.match(out, new RegExp(`Fix, from this repo's folder: ${CMD}removes the user declaration, ${MOVE("v2.1.0")}${UPDATES}`), out);
    assert.doesNotMatch(out, /marketplace update|--scope local/, out);
    const j = JSON.parse(run(CHECK, "--json"));
    assert.deepEqual(j.strayDeclarations, [{ scope: "user", ref: "v1.3.1", ours: true, source: "rich-rees/zero-drift-docs" }]);
  } finally {
    userDecl(null);
  }
});

test("a local declaration (any ref, or none) with the catalogue behind: removed with --scope local", () => {
  lock("v2.1.0");
  catalogue("v2.0.0", "1.3.1");
  installed("2.0.0", "1.3.1");
  localDecl("v2.1.0");
  try {
    const out = run();
    assert.match(out, /this repo's local settings \(\.claude\/settings\.local\.json\) also declare zero-drift-docs at v2\.1\.0/, out);
    assert.match(out, new RegExp(`Fix, from this repo's folder: ${CMD}removes the local declaration, ${MOVE("v2.1.0")}`), out);
  } finally {
    localDecl(null);
  }
});

test("a stray declaration while the catalogue is at the lock: silent — it is advisory about a mismatch, never noise", () => {
  lock("v2.1.0");
  catalogue("v2.1.0", "1.3.1");
  installed("2.1.0", "1.3.1");
  userDecl("v2.1.0");
  try {
    assert.equal(run(), "");
  } finally {
    userDecl(null);
  }
});

test("a malformed or oversized user settings file is no declaration", () => {
  lock("v2.1.0");
  catalogue("v1.3.1", "1.3.1");
  installed("1.3.1", "1.3.1");
  writeFileSync(join(home, ".claude", "settings.json"), "{ nope");
  try {
    const out = run();
    assert.doesNotMatch(out, /removes the/, out);
    assert.match(out, /^ZDD release mismatch: the catalogue on this machine is at v1\.3\.1/, out);
  } finally {
    userDecl(null);
  }
});

test("under Codex (no CLAUDECODE) the check is silent — Codex has no Claude catalogue or installs to compare, and the lock is Claude Code's (CR-001)", () => {
  lock("v2.1.0");
  catalogue(null);
  rmSync(join(home, ".claude", "plugins", "installed_plugins.json"), { force: true });
  assert.match(run(), /^ZDD release mismatch:/, "Claude Code: loud");
  assert.equal(run(CHECK, "@codex"), "", "Codex: silent");
  assert.equal(run(INJECT, "@codex").includes("ZDD release mismatch"), false, "the SessionStart hook under Codex: silent");
});

test("a stray declaration from a fork or mirror is named, never removed by the route — it is the user's, and other repos may use it (CR-007)", () => {
  lock("v2.1.0");
  catalogue("v1.3.1", "1.3.1");
  installed("1.3.1", "1.3.1");
  writeFileSync(join(home, ".claude", "settings.json"), JSON.stringify({ extraKnownMarketplaces: { "zero-drift-docs": { source: { source: "github", repo: "me/zdd-fork", ref: "v1.3.1" } } } }));
  try {
    const out = run();
    assert.match(out, /your user settings \(~\/\.claude\/settings\.json\) declare zero-drift-docs from me\/zdd-fork, not rich-rees\/zero-drift-docs — yours to resolve by hand before the rest/, out);
    assert.doesNotMatch(out, /removes the/, out);
    assert.match(out, new RegExp(`${CMD}${MOVE("v2.1.0")}`), out);
    assert.doesNotMatch(out, /removes the/, "a fork's declaration is never removed by the command");
  } finally {
    userDecl(null);
  }
});

test("a local declaration with no ref is still stray; an oversized user settings file is no declaration (CR-020: the cases the earlier names claimed)", () => {
  lock("v2.1.0");
  catalogue("v1.3.1", "1.3.1");
  installed("1.3.1", "1.3.1");
  writeFileSync(join(repo, ".claude", "settings.local.json"), JSON.stringify({ extraKnownMarketplaces: { "zero-drift-docs": { source: { source: "github", repo: "rich-rees/zero-drift-docs" } } } }));
  try {
    const out = run();
    assert.match(out, /this repo's local settings \(\.claude\/settings\.local\.json\) also declare zero-drift-docs, which holds the catalogue there/, out);
    assert.match(out, /removes the local declaration/, out);
  } finally {
    localDecl(null);
  }
  const huge = { extraKnownMarketplaces: { "zero-drift-docs": { source: { source: "github", repo: "rich-rees/zero-drift-docs", ref: "v1.3.1" } } }, pad: "x".repeat(2 * 1024 * 1024) };
  writeFileSync(join(home, ".claude", "settings.json"), JSON.stringify(huge));
  try {
    assert.doesNotMatch(run(), /removes the/, "over the size cap: not read");
  } finally {
    userDecl(null);
  }
});

// 2.2.1 (2.2.0 smoke): Claude Code keeps its plugins and user settings in
// CLAUDE_CONFIG_DIR when that is set; both checks read the folder Claude Code
// reads, so a custom profile never shows a false mismatch.
const runBare = (script, extraEnv) => {
  const env = { ...process.env, CLAUDECODE: "1", ...extraEnv };
  delete env.ZDD_HOME;
  const r = spawnSync(process.execPath, [script, `--root=${repo}`], { encoding: "utf8", env });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
};

test("CLAUDE_CONFIG_DIR is where the check reads the catalogue, the installs and the user settings (2.2.1)", () => {
  lock("v2.1.0");
  catalogue("v2.1.0", "1.3.1");
  installed("2.1.0", "1.3.1");
  const profile = join(home, ".claude");
  assert.equal(runBare(CHECK, { CLAUDE_CONFIG_DIR: profile }), "", "silent: the profile matches the lock");
  installed("2.0.0", "1.3.1");
  assert.match(runBare(CHECK, { CLAUDE_CONFIG_DIR: profile }), /zdd@zero-drift-docs expected 2\.1\.0, found 2\.0\.0/);
  // A stray declaration in the profile's own settings.json is found there too.
  catalogue("v1.3.1", "1.3.1");
  userDecl("v1.3.1");
  try {
    assert.match(runBare(CHECK, { CLAUDE_CONFIG_DIR: profile }), /removes the user declaration/);
  } finally {
    userDecl(null);
  }
});

// 2.2.1 review (CR-201, CR-202, CR-204): every run below has an EMPTY default
// home, so a silent or correct line proves the profile was found elsewhere.
const runProfile = (script, extraEnv, input) => {
  const empty = join(scratch, "empty-home");
  mkdirSync(empty, { recursive: true });
  const env = { ...process.env, CLAUDECODE: "1", HOME: empty, USERPROFILE: empty, CLAUDE_PROJECT_DIR: repo, ...extraEnv };
  for (const k of ["ZDD_HOME", "CLAUDE_CONFIG_DIR", "CLAUDE_CODE_PLUGIN_CACHE_DIR"]) if (!(k in extraEnv)) delete env[k];
  const r = spawnSync(process.execPath, [script, `--root=${repo}`], { encoding: "utf8", env, input: input ?? "" });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
};

test("CLAUDE_CODE_PLUGIN_CACHE_DIR moves the plugins folder on its own; the check reads it there (CR-201)", () => {
  lock("v2.1.0");
  catalogue("v2.1.0", "1.3.1");
  installed("2.1.0", "1.3.1");
  const profile = join(scratch, "bare-profile");
  mkdirSync(profile, { recursive: true });
  assert.match(runProfile(CHECK, { CLAUDE_CONFIG_DIR: profile }), /no recorded ref/, "plugins not under the profile: loud");
  assert.equal(runProfile(CHECK, { CLAUDE_CONFIG_DIR: profile, CLAUDE_CODE_PLUGIN_CACHE_DIR: join(home, ".claude", "plugins") }), "", "pointed at them: silent");
});

test("with CLAUDE_CONFIG_DIR scrubbed from the hook, the session-start hook finds the profile from its transcript_path (CR-202)", () => {
  lock("v2.1.0");
  catalogue("v2.1.0", "1.3.1");
  installed("2.1.0", "1.3.1");
  const transcript = join(home, ".claude", "projects", "C--repo", "0000-session.jsonl");
  assert.match(runProfile(INJECT, {}, ""), /ZDD release mismatch/, "no hint: the empty default is read, loud");
  assert.equal(runProfile(INJECT, {}, JSON.stringify({ hook_event_name: "SessionStart", transcript_path: transcript })).includes("ZDD release mismatch"), false, "transcript_path names the profile: silent");
  assert.equal(runProfile(INJECT, {}, "{ not json").includes("<zdd"), false, "a malformed payload is no payload");
});

test("under a custom profile the stray declaration is named by the file actually read (CR-204)", () => {
  lock("v2.1.0");
  catalogue("v1.3.1", "1.3.1");
  installed("1.3.1", "1.3.1");
  userDecl("v1.3.1");
  try {
    const profile = join(home, ".claude");
    const out = runProfile(CHECK, { CLAUDE_CONFIG_DIR: profile });
    assert.ok(out.includes(`your user settings (${join(profile, "settings.json")}) also declare zero-drift-docs at v1.3.1`), out);
  } finally {
    userDecl(null);
  }
});

// CR-399: release-status's not-ready text names move-machine and one restart,
// never the restart that "follows the lock". CR-401: inspect's lock override
// takes a release tag only; anything else falls back to the repo's lock.
// CR-389: a path holding a single quote has no literal spelling in every shell.
test("release-status names move-machine; inspect's override takes a tag only; shellArg refuses a quote", async () => {
  const { narrateReleaseStatus } = await import(new URL("../scripts/bootstrap.mjs", import.meta.url).href);
  const { inspect, shellArg } = await import(new URL("../scripts/check-release.mjs", import.meta.url).href);
  const line = narrateReleaseStatus({ newest: "v9.0.0", newer: false, running: "9.0.0", lock: "v8.0.0", lockBehind: true, ready: false, catalogue: "v8.0.0" });
  assert.match(line, /`upgrade --to=v9\.0\.0` writes it and names `bootstrap\.mjs move-machine`.*project-scope marketplace add.*auto-update off put back.*then one restart/, line);
  assert.doesNotMatch(line, /follows the lock|second restart/, line);
  lock("v2.1.0");
  catalogue("v2.1.0", "1.3.1");
  installed("2.1.0", "1.3.1");
  for (const bad of ["v2.1", "main", "v2.1.0; rm -rf ~", ""]) assert.equal(inspect(repo, home, { lock: bad, host: true }).lock, "v2.1.0", bad);
  assert.equal(inspect(repo, home, { lock: "v3.0.0", host: true }).lock, "v3.0.0");
  assert.equal(shellArg("C:/Users/a b/$x/`y`/bootstrap.mjs"), "'C:/Users/a b/$x/`y`/bootstrap.mjs'");
  // A single quote: double quotes, when nothing in the path expands inside them (verify pass 1).
  assert.equal(shellArg("/home/o'brien/bootstrap.mjs"), `"/home/o'brien/bootstrap.mjs"`);
  for (const p of ["/home/o'brien/$x/bootstrap.mjs", "/home/o'brien/`x`/bootstrap.mjs", `/home/o'b"x/bootstrap.mjs`, "C:\\o'b\\bootstrap.mjs"]) assert.equal(shellArg(p), null, p);
});
