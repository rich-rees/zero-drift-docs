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

import { lstatSync, readFileSync, readdirSync } from "node:fs";
import { join, dirname, basename, resolve } from "node:path";
import { homedir } from "node:os";
import { PLUGIN_ROOT, MAX_CONFIG_BYTES, pocockPin } from "./repo.mjs";

// The skills `grill` runs; a copy of either is what can go stale.
export const GRILL_SKILLS = ["domain-modeling", "grilling"];
const MAX_SKILL_BYTES = 256 * 1024;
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
const dirsIn = (path) => {
  try {
    return readdirSync(path, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort();
  } catch {
    return [];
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
// only Codex's home holds a config.toml. The files say it, not the
// environment: a Codex started from a Claude Code session inherits CLAUDECODE.
export function codexHomeOf(pluginRoot = PLUGIN_ROOT) {
  const cache = dirname(dirname(dirname(resolve(pluginRoot))));
  if (basename(cache) !== "cache" || basename(dirname(cache)) !== "plugins") return null;
  const top = dirname(dirname(cache));
  return isFile(join(top, "config.toml")) ? top : null;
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

// What Codex has of his skills. `unreadable`: its config could not be read, so
// nothing is known of its plugins and nothing is said about them.
export function codexPocock(root, home, dir = codexHomeOf() ?? codexDir(home)) {
  const pin = pocockPin();
  const id = `${pin.plugin}@${pin.marketplace}`;
  const configPath = join(dir, "config.toml");
  const text = readText(configPath, MAX_CONFIG_BYTES);
  const unreadable = text === null;
  const plugins = unreadable ? new Map() : codexPlugins(text);
  // The installed version of one plugin id: the pinned one when it is there.
  const installed = (pluginId) => {
    const at = pluginId.lastIndexOf("@");
    const base = join(dir, "plugins", "cache", pluginId.slice(at + 1), pluginId.slice(0, at));
    const versions = dirsIn(base).filter((v) => VERSION.test(v) && skillIn(join(base, v), GRILL_SKILLS[0]));
    const version = versions.includes(pin.version) ? pin.version : (versions.at(-1) ?? null);
    return { version, dir: version === null ? null : join(base, version) };
  };
  const SAFE = /^[A-Za-z0-9][A-Za-z0-9._-]*@[A-Za-z0-9][A-Za-z0-9._-]*$/;
  const mine = plugins.has(id) ? installed(id) : { version: null, dir: null };
  const others = [...plugins]
    .filter(([p, on]) => on && p !== id && SAFE.test(p) && p.startsWith(`${pin.plugin}@`))
    .map(([p]) => ({ id: p, version: installed(p).version }))
    .sort((a, b) => (a.id < b.id ? -1 : 1));

  // A plain copy with the pinned release's own text is no trouble; compared
  // only when the pinned release is here to compare with.
  const same = (path, name) => {
    if (mine.version !== pin.version) return false;
    const pinned = skillIn(mine.dir, name);
    const [a, b] = [readText(path, MAX_SKILL_BYTES), pinned && readText(pinned, MAX_SKILL_BYTES)];
    return a !== null && typeof b === "string" && a.replace(/\r\n/g, "\n") === b.replace(/\r\n/g, "\n");
  };
  const userHome = home || process.env.ZDD_HOME || homedir();
  const folders = [join(userHome, ".agents", "skills"), join(root, ".agents", "skills"), join(dir, "skills")];
  const copies = [];
  for (const folder of new Set(folders)) {
    const names = GRILL_SKILLS.filter((n) => isFile(join(folder, n, "SKILL.md")));
    const differ = names.filter((n) => !same(join(folder, n, "SKILL.md"), n));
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
