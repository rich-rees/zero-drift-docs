// 0.15.0 (decision 0052): Matt Pocock's skills as Codex has them. Codex
// brings no plugin's dependencies and reads none of Claude Code's folders, so
// its check reads Codex's own places, says when the pinned release is missing,
// off or old, and names another copy beside it. It deletes nothing.
// Run: node --test "plugins/zdd/test/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { codexPlugins, codexHomeOf } from "../scripts/lib/codex.mjs";

const PLUGIN = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const POCOCK = JSON.parse(readFileSync(join(PLUGIN, "pocock.json"), "utf8"));
const OURS = `${POCOCK.plugin}@${POCOCK.marketplace}`;
const ADD = `codex plugin add ${OURS}`;

function machine(t, { plugins = {}, config = null } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "zdd-codex-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const [repo, home] = [join(dir, "repo"), join(dir, "home")];
  const codex = join(home, ".codex");
  mkdirSync(join(repo, "zdd"), { recursive: true });
  mkdirSync(codex, { recursive: true });
  writeFileSync(join(repo, "zdd", "config.json"), JSON.stringify({ extractors: ["generic"] }));
  writeFileSync(join(repo, "zdd", "agent-index.md"), "# Agent index\n");
  const skill = (folder, name, text) => {
    mkdirSync(join(folder, name), { recursive: true });
    writeFileSync(join(folder, name, "SKILL.md"), text);
  };
  const toml = ['model = "x"', ""];
  for (const [id, p] of Object.entries(plugins)) {
    toml.push(`[plugins."${id}"]`, `enabled = ${p.enabled ?? true}`, "");
    const [name, market] = id.split("@");
    if (p.version) for (const [group, s] of [["engineering", "domain-modeling"], ["productivity", "grilling"]]) skill(join(codex, "plugins", "cache", market, name, p.version, "skills", group), s, `${s} ${p.version}\n`);
  }
  if (config !== false) writeFileSync(join(codex, "config.toml"), config ?? toml.join("\n"));
  const run = (script, args = [], env = {}) => {
    const e = { ...process.env, ZDD_HOME: home, CLAUDE_PROJECT_DIR: repo, ...env };
    const r = spawnSync(process.execPath, [script, `--root=${repo}`, ...args], { cwd: repo, encoding: "utf8", env: e, input: "" });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stderr, "");
    return r.stdout;
  };
  const check = (...args) => run(join(PLUGIN, "scripts", "check-pocock.mjs"), ["--host=codex", ...args]);
  return { dir, repo, home, codex, skill, run, check };
}
const pinned = { [OURS]: { version: POCOCK.version } };

test("the pinned release installed and nothing beside it: silent", (t) => {
  assert.equal(machine(t, { plugins: pinned }).check(), "");
});

test("not installed: one line with the one command; Claude Code's own copy never counts", (t) => {
  const m = machine(t);
  m.skill(join(m.home, ".claude", "plugins", "cache", POCOCK.marketplace, POCOCK.plugin, POCOCK.version, "skills", "engineering"), "domain-modeling", "x");
  m.skill(join(m.home, ".claude", "skills"), "domain-modeling", "x");
  const out = m.check();
  assert.equal(out.trimEnd().split("\n").length, 1, out);
  assert.ok(out.startsWith(`ZDD: mattpocock-skills ${POCOCK.version},`) && out.includes("is not installed in Codex") && out.includes(ADD), out);
});

test("a table in the config with no installed files is not installed; one switched off, or at another version, says so", (t) => {
  assert.match(machine(t, { plugins: { [OURS]: {} } }).check(), /is not installed in Codex/);
  const off = machine(t, { plugins: { [OURS]: { version: POCOCK.version, enabled: false } } }).check();
  assert.match(off, /is switched off in .*config\.toml\. Fix/);
  assert.ok(off.includes(ADD) && !off.includes("plugin remove"), off);
  // Off AND old is one line with one route (CR-410).
  const both = machine(t, { plugins: { [OURS]: { version: "1.0.0", enabled: false } } }).check();
  assert.equal(both.trimEnd().split("\n").length, 1, both);
  assert.ok(both.includes("1.0.0, switched off") && both.includes("marketplace upgrade") && both.includes(ADD), both);
  const old = machine(t, { plugins: { [OURS]: { version: "1.0.0" } } }).check();
  assert.ok(old.includes(`Codex has ${OURS} 1.0.0`) && old.includes(`tested with ${POCOCK.version}`), old);
  const order = ["codex plugin marketplace upgrade zero-drift-docs", `codex plugin remove ${OURS}`, ADD].map((c) => old.indexOf(c));
  assert.ok(order.every((at, i) => at > (order[i - 1] ?? -1)), old);
});

test("an older copy in each folder Codex reads is named, with the skills that differ, and never deleted", (t) => {
  for (const where of [(m) => join(m.home, ".agents", "skills"), (m) => join(m.repo, ".agents", "skills"), (m) => join(m.codex, "skills")]) {
    const m = machine(t, { plugins: pinned });
    m.skill(where(m), "grilling", "an old grilling\n");
    // The pinned release's own text, CRLF: the same copy, not an old one.
    m.skill(where(m), "domain-modeling", `domain-modeling ${POCOCK.version}\r\n`);
    const out = m.check();
    assert.equal(out.trimEnd().split("\n").length, 1, out);
    assert.ok(out.includes(`grilling in ${where(m)}.`), out);
    assert.doesNotMatch(out, /domain-modeling/, "a copy with the pinned text is no trouble");
    assert.match(out, /ZDD never removes it/);
    assert.ok(existsSync(join(where(m), "grilling", "SKILL.md")));
  }
});

test("another marketplace's copy switched on is named with its command; switched off, it is silent", (t) => {
  const other = "mattpocock-skills@mattpocock";
  const on = machine(t, { plugins: { ...pinned, [other]: { version: "1.2.3" } } }).check();
  assert.ok(on.includes(`the plugin ${other} 1.2.3`) && on.includes(`codex plugin remove ${other}`), on);
  assert.doesNotMatch(on, /remove those skill folders/);
  assert.equal(machine(t, { plugins: { ...pinned, [other]: { version: "1.2.3", enabled: false } } }).check(), "");
});

test("no config is no plugins; one that cannot be read is said, never silence (CR-414); --json carries what was found", (t) => {
  assert.match(machine(t, { config: false }).check(), /is not installed in Codex/);
  const m = machine(t, { config: false });
  mkdirSync(join(m.codex, "config.toml"));
  assert.match(m.check(), /^ZDD: .*config\.toml could not be read .* is unknown\. Check with: codex plugin list\n$/);
  const big = machine(t, { config: `# ${"x".repeat(1024 * 1024)}\n` });
  assert.match(big.check(), /could not be read/);
  const j = JSON.parse(machine(t, { plugins: pinned }).check("--json"));
  assert.equal(j.host, "codex");
  assert.deepEqual(j.pinned, { id: OURS, name: POCOCK.plugin, version: POCOCK.version, found: POCOCK.version, enabled: true });
});

test("codexPlugins reads the tables Codex writes, and only those", () => {
  const text = '\uFEFF[plugins."a@m"]\r\nenabled = false # off\r\n[plugins.\'b@m\']\n[plugins."c@m".extra]\nenabled = false\n[other]\nenabled = false\n[ plugins . "d@m" ] # note\nenabled = true\n';
  assert.deepEqual([...codexPlugins(text)], [["a@m", false], ["b@m", true], ["d@m", true]]);
});

test("the plugin Codex installed knows it from where it is, with CLAUDECODE inherited: the check, the session-start hook and detect all read Codex's places", (t) => {
  const m = machine(t);
  const at = join(m.codex, "plugins", "cache", "zero-drift-docs", "zdd", "9.9.9");
  cpSync(PLUGIN, at, { recursive: true, filter: (p) => !/[\\/]test([\\/]|$)/.test(p.slice(PLUGIN.length)) });
  assert.equal(codexHomeOf(at), m.codex);
  assert.equal(codexHomeOf(PLUGIN), null, "a checkout is neither host's install");
  const env = { CLAUDECODE: "1" };
  assert.ok(m.run(join(at, "scripts", "check-pocock.mjs"), [], env).includes(ADD));
  const hook = m.run(join(at, "scripts", "inject-agent-index.mjs"), [], env);
  assert.ok(hook.includes("<zdd-agent-index>") && hook.includes(ADD), hook);
  // The same layout under Claude Code's home has no config.toml: not Codex.
  const claude = join(m.home, ".claude", "plugins", "cache", "zero-drift-docs", "zdd", "9.9.9");
  mkdirSync(claude, { recursive: true });
  assert.equal(codexHomeOf(claude), null);
});

test("detect --host=codex answers from Codex, and bootstrap gives the command when the repo is used from Codex", (t) => {
  const m = machine(t);
  const BOOT = join(PLUGIN, "scripts", "bootstrap.mjs");
  assert.ok(m.run(BOOT, ["detect", "--host=codex"]).includes(ADD));
  const good = machine(t, { plugins: pinned });
  assert.match(good.run(BOOT, ["detect", "--host=codex"]), /mattpocock-skills: installed in Codex/);
  const answers = join(m.dir, "answers.json");
  for (const codex of [false, true]) {
    writeFileSync(answers, JSON.stringify({ extractors: ["generic"], codex }));
    const target = join(m.dir, `fresh-${codex}`);
    mkdirSync(target);
    execFileSync("git", ["init", "-q"], { cwd: target });
    const r = spawnSync(process.execPath, [BOOT, "apply", `--root=${target}`, `--home=${m.home}`, `--answers=${answers}`, "--json"], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(JSON.parse(r.stdout).notes.some((n) => n.includes(ADD)), codex);
  }
});

test("a named home wins over where the plugin sits; the newest of several versions is by number, not by letter (CR-408, CR-409)", (t) => {
  const here = machine(t);
  const at = join(here.codex, "plugins", "cache", "zero-drift-docs", "zdd", "9.9.9");
  cpSync(PLUGIN, at, { recursive: true, filter: (p) => !/[\\/]test([\\/]|$)/.test(p.slice(PLUGIN.length)) });
  const other = machine(t, { plugins: pinned });
  const script = join(at, "scripts", "check-pocock.mjs");
  assert.equal(here.run(script, [`--home=${other.home}`]), "", "--home");
  assert.equal(here.run(script, [], { ZDD_HOME: other.home }), "", "ZDD_HOME");
  const two = machine(t, { plugins: { [OURS]: { version: "1.10.0" } } });
  two.skill(join(two.codex, "plugins", "cache", POCOCK.marketplace, POCOCK.plugin, "1.9.0", "skills", "engineering"), "domain-modeling", "x");
  assert.match(two.check(), /Codex has \S+ 1\.10\.0,/);
});

test("a stray config.toml in Claude Code's home does not make it Codex (CR-412)", (t) => {
  const m = machine(t);
  const claude = join(m.home, ".claude");
  const at = join(claude, "plugins", "cache", "zero-drift-docs", "zdd", "9.9.9");
  mkdirSync(at, { recursive: true });
  writeFileSync(join(claude, "config.toml"), "");
  writeFileSync(join(claude, "plugins", "installed_plugins.json"), "{}");
  assert.equal(codexHomeOf(at), null);
});

test("a copy whose SKILL.md is the pinned one but whose format file is not is still another copy (CR-415)", (t) => {
  const m = machine(t, { plugins: pinned });
  const own = join(m.codex, "plugins", "cache", POCOCK.marketplace, POCOCK.plugin, POCOCK.version, "skills", "engineering", "domain-modeling");
  writeFileSync(join(own, "ADR-FORMAT.md"), "new\n");
  const folder = join(m.home, ".agents", "skills");
  m.skill(folder, "domain-modeling", `domain-modeling ${POCOCK.version}\n`);
  assert.match(m.check(), /domain-modeling in /, "the file is missing there");
  writeFileSync(join(folder, "domain-modeling", "ADR-FORMAT.md"), "old\n");
  assert.match(m.check(), /domain-modeling in /);
  writeFileSync(join(folder, "domain-modeling", "ADR-FORMAT.md"), "new\r\n");
  assert.equal(m.check(), "");
});

test("a folder with thousands of entries is read up to a cap, and a name that reorders text is printed plain (CR-413, CR-416)", async (t) => {
  const { narrateCodex } = await import(new URL("../scripts/check-pocock.mjs", import.meta.url).href);
  const m = machine(t, { plugins: { [OURS]: {} } });
  const base = join(m.codex, "plugins", "cache", POCOCK.marketplace, POCOCK.plugin);
  for (let i = 0; i < 400; i++) mkdirSync(join(base, `0.0.${i}`), { recursive: true });
  const { codexPocock } = await import(new URL("../scripts/lib/codex.mjs", import.meta.url).href);
  assert.equal(codexPocock(m.repo, m.home).pinned.found, null);
  m.skill(join(base, POCOCK.version, "skills", "engineering"), "domain-modeling", "x");
  assert.equal(codexPocock(m.repo, m.home).pinned.found, POCOCK.version, "the pinned version is found among any number (CR-428)");
  const line = narrateCodex({ config: "x", unreadable: false, pinned: { id: OURS, name: POCOCK.plugin, version: POCOCK.version, found: POCOCK.version, enabled: true }, others: [], copies: [{ folder: "/a\u202Eb\u2028c\u0085", names: ["grilling"], differ: ["grilling"] }] })[0];
  assert.ok(line.includes("/a?b?c?"), line);
});

test("the session-start hook says it with the auto-load off and with no index, and stays quiet where ZDD is not adopted (CR-407)", (t) => {
  const HOOK = ["scripts", "inject-agent-index.mjs"];
  const m = machine(t);
  const at = join(m.codex, "plugins", "cache", "zero-drift-docs", "zdd", "9.9.9");
  cpSync(PLUGIN, at, { recursive: true, filter: (p) => !/[\\/]test([\\/]|$)/.test(p.slice(PLUGIN.length)) });
  const config = join(m.repo, "zdd", "config.json");
  // A Claude Code lock this machine does not meet: never Codex's to be told
  // about, CLAUDECODE inherited or not (CR-422).
  mkdirSync(join(m.repo, ".claude"));
  writeFileSync(join(m.repo, ".claude", "settings.json"), JSON.stringify({ extraKnownMarketplaces: { "zero-drift-docs": { source: { source: "github", repo: "rich-rees/zero-drift-docs", ref: "v0.1.2" } } } }));
  const hook = () => m.run(join(at, ...HOOK), [], { CLAUDECODE: "1" });
  assert.doesNotMatch(hook(), /release mismatch|claude plugin/);
  writeFileSync(config, JSON.stringify({ extractors: ["generic"], hooks: { autoLoad: false } }));
  assert.ok(hook().includes(ADD) && !hook().includes("<zdd-agent-index>"));
  writeFileSync(config, JSON.stringify({ extractors: ["generic"] }));
  rmSync(join(m.repo, "zdd", "agent-index.md"));
  assert.ok(hook().includes(ADD));
  rmSync(config);
  assert.equal(hook(), "");
});
