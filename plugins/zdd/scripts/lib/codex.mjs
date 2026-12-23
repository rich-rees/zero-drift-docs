// Matt Pocock's skills as CODEX sees them (0.15.0, decision 0052). Codex has
// no plugin dependencies, so installing zdd there brings no copy of them, and
// it reads none of Claude Code's folders: a check that looked at Claude Code's
// plugin cache said "installed" about a copy Codex never runs. Here only
// Codex's own places are read:
//   - its plugins: `[plugins."<id>"]` in <codex home>/config.toml, and the
//     installed files under <codex home>/plugins/cache/<marketplace>/<plugin>/<version>/
//   - its plain skills: ~/.agents/skills, the repo's .agents/skills, and
//     <codex home>/skills (where older releases kept them).
// Codex does not merge two skills of one name: it lists both, so an older
// copy beside the pinned one can be the one that runs. Read-only: every
// remedy is said, never done. Paths and versions are printed by the callers.

import { lstatSync, opendirSync, readFileSync, statSync } from "node:fs";
import { join, dirname, basename, resolve } from "node:path";
import { homedir } from "node:os";
import { PLUGIN_ROOT, MAX_CONFIG_BYTES, pocockPin, compareReleases } from "./repo.mjs";

// The skills `grill` runs; a copy of either is what can go stale.
export const GRILL_SKILLS = ["domain-modeling", "grilling"];
const MAX_SKILL_BYTES = 256 * 1024;
const byVersion = (a, b) => compareReleases(a, b) || (a < b ? -1 : 1);
const VERSION = /^[0-9A-Za-z][0-9A-Za-z.+-]{0,63}$/;

function readText(path, cap) {
  try {
    const st = lstatSync(path);
    return st.isFile() && st.size <= cap ? readFileSync(path, "utf8") : null;
  } catch {
    return null;
  }
}
const isFile = (path) => {
  try {
    return lstatSync(path).isFile();
  } catch {
    return false;
  }
};
// The entries of a folder, at most MAX_ENTRIES of them read (a session start
// never waits on a damaged or enormous cache), sorted.
const MAX_ENTRIES = 200;
function entries(path) {
  const out = [];
  let dir;
  try {
    dir = opendirSync(path);
  } catch {
    return out;
  }
  try {
    for (let e; out.length < MAX_ENTRIES && (e = dir.readSync()) !== null; ) out.push(e);
  } catch {
    /* what was read stands */
  } finally {
    dir.closeSync();
  }
  return out.sort((a, b) => (a.name < b.name ? -1 : 1));
}
const dirsIn = (path) => entries(path).filter((e) => e.isDirectory()).map((e) => e.name);
// Codex's own config.toml may be a link (a dotfiles repo), so it is followed.
// "absent": Codex has never written one, so it has no plugins.
function readConfigToml(path) {
  try {
    const st = statSync(path);
    if (!st.isFile() || st.size > MAX_CONFIG_BYTES) return { state: "unreadable", text: "" };
    return { state: "read", text: readFileSync(path, "utf8") };
  } catch (e) {
    return { state: e.code === "ENOENT" ? "absent" : "unreadable", text: "" };
  }
}
const exists = (path) => {
  try {
    return Boolean(statSync(path));
  } catch {
    return false;
  }
};

// Codex's home for a caller that names a user's home (--home, ZDD_HOME: how
// the tests stage a machine), else CODEX_HOME, else ~/.codex.
export function codexDir(home) {
  const explicit = home || process.env.ZDD_HOME;
  if (explicit) return join(explicit, ".codex");
  return process.env.CODEX_HOME ? resolve(process.env.CODEX_HOME) : join(homedir(), ".codex");
}

// Codex's home when this copy of the plugin is one Codex installed, else null.
// Both hosts install to <home>/plugins/cache/<marketplace>/<plugin>/<version>;
// Codex's home holds a config.toml, and only Claude Code's plugins folder
// holds the records it writes there (so a stray config.toml in ~/.claude is
// not Codex). The files say it, not the environment: a Codex started from a
// Claude Code session inherits CLAUDECODE.
export function codexHomeOf(pluginRoot = PLUGIN_ROOT) {
  const cache = dirname(dirname(dirname(resolve(pluginRoot))));
  if (basename(cache) !== "cache" || basename(dirname(cache)) !== "plugins") return null;
  const top = dirname(dirname(cache));
  if (["installed_plugins.json", "known_marketplaces.json"].some((f) => exists(join(top, "plugins", f)))) return null;
  return exists(join(top, "config.toml")) ? top : null;
}

// The `[plugins."<id>"]` tables Codex writes: id → enabled (on unless false).
export function codexPlugins(text) {
  const out = new Map();
  let id = null;
  for (const line of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    if (/^\s*\[/.test(line)) {
      const m = /^\s*\[\s*plugins\s*\.\s*(?:"([^"]+)"|'([^']+)')\s*\]\s*(?:#.*)?$/.exec(line);
      id = m ? (m[1] ?? m[2]) : null;
      if (id !== null) out.set(id, true);
    } else if (id !== null) {
      const m = /^\s*enabled\s*=\s*(true|false)\s*(?:#.*)?$/.exec(line);
      if (m) out.set(id, m[1] === "true");
    }
  }
  return out;
}

// Where one installed plugin version keeps a skill, or null: <v>/skills/<name>
// or <v>/skills/<group>/<name>, the two layouts his releases have had.
function skillIn(versionDir, name) {
  const skills = join(versionDir, "skills");
  for (const p of [join(skills, name, "SKILL.md"), ...dirsIn(skills).map((g) => join(skills, g, name, "SKILL.md"))]) if (isFile(p)) return p;
  return null;
}

// The .md files under a skill's folder, by their path in it: what the agent is
// told to read (`domain-modeling` sends it to two format files beside
// SKILL.md). Two levels, bounded.
function skillTexts(dir) {
  const out = [];
  const add = (sub) => {
    for (const e of entries(join(dir, sub))) if (e.isFile() && /\.md$/i.test(e.name) && out.length < 20) out.push(join(sub, e.name));
  };
  add("");
  for (const d of dirsIn(dir).slice(0, 10)) add(d);
  return out;
}

// What Codex has of his skills. A home named by the caller wins over where
// this plugin sits. `unreadable`: its config is there and could not be read,
// so nothing is known of its plugins.
export function codexPocock(root, home, dir = home || process.env.ZDD_HOME ? codexDir(home) : (codexHomeOf() ?? codexDir())) {
  const pin = pocockPin();
  const id = `${pin.plugin}@${pin.marketplace}`;
  const configPath = join(dir, "config.toml");
  const { state, text } = readConfigToml(configPath);
  const unreadable = state === "unreadable";
  const plugins = codexPlugins(text);
  // The installed version of one plugin id. `codex plugin add` replaces the
  // folder, so there is one; should there be more, the pinned one, else the
  // newest.
  const installed = (pluginId) => {
    const at = pluginId.lastIndexOf("@");
    const base = join(dir, "plugins", "cache", pluginId.slice(at + 1), pluginId.slice(0, at));
    // The pinned one is asked for by name, so no number of others hides it.
    const has = (v) => VERSION.test(v) && skillIn(join(base, v), GRILL_SKILLS[0]) !== null;
    const version = has(pin.version) ? pin.version : (dirsIn(base).filter(has).sort(byVersion).at(-1) ?? null);
    return { version, dir: version === null ? null : join(base, version) };
  };
  const SAFE = /^[A-Za-z0-9][A-Za-z0-9._-]*@[A-Za-z0-9][A-Za-z0-9._-]*$/;
  const mine = plugins.has(id) ? installed(id) : { version: null, dir: null };
  const others = [...plugins]
    .filter(([p, on]) => on && p !== id && SAFE.test(p) && p.startsWith(`${pin.plugin}@`))
    .map(([p]) => ({ id: p, version: installed(p).version }))
    .sort((a, b) => (a.id < b.id ? -1 : 1));

  // A plain copy with the pinned release's own text, every file of it, is no
  // trouble; compared only when the pinned release is here to compare with.
  const plain = (path) => readText(path, MAX_SKILL_BYTES)?.replace(/\r\n/g, "\n") ?? null;
  const same = (folder, name) => {
    const pinned = mine.version === pin.version ? skillIn(mine.dir, name) : null;
    if (!pinned) return false;
    return skillTexts(dirname(pinned)).every((f) => {
      const text = plain(join(dirname(pinned), f));
      return text !== null && text === plain(join(folder, name, f));
    });
  };
  const userHome = home || process.env.ZDD_HOME || homedir();
  const folders = [join(userHome, ".agents", "skills"), join(root, ".agents", "skills"), join(dir, "skills")];
  const copies = [];
  for (const folder of new Set(folders)) {
    const names = GRILL_SKILLS.filter((n) => isFile(join(folder, n, "SKILL.md")));
    const differ = names.filter((n) => !same(folder, n));
    if (names.length) copies.push({ folder, names, differ });
  }
  return {
    host: "codex",
    config: configPath,
    unreadable,
    pinned: { id, name: pin.plugin, version: pin.version, found: mine.version, enabled: plugins.get(id) ?? null },
    others,
    copies,
  };
}
