#!/usr/bin/env node
// Pocock-copy check (1.3.1, decision 0014), run beside the engine skew check
// as `load`'s step 0 and appended by the SessionStart hook. ZDD pins one
// release of mattpocock-skills and brings it in from its own marketplace as
// a dependency. Claude Code loads two enabled plugins of the same name as
// ONE, silently — and in the 1.3.1 experiment the other copy won (the
// user-scope official-marketplace copy, 1.2.3, loaded; the dependency's
// 1.3.1 did not). Bootstrap switches the other copies off in the repo's
// project settings; this check catches what that cannot reach — a local
// settings file, a marketplace nobody foresaw — and names the fix.
//
// In Codex (0.15.0, decision 0052) none of that applies: Codex reads no
// Claude Code settings, and installing zdd there brings no copy of his
// skills. So a check that runs from Codex's own install of this plugin reads
// Codex's places instead (lib/codex.mjs) and says when the pinned release is
// missing, off or at another version, and when another copy sits beside it.
// `--host=codex` asks for that from anywhere else.
//
//   node check-pocock.mjs [--root=<dir>] [--home=<dir>] [--host=codex] [--json]
//
// Exit 0 always, silent unless there is something to say (CR-020 shape, the
// same as check-skew). Settings files and install records are untrusted
// text: ids and versions are printed through `printable`, capped.

import { parseArgs, adopterRoot, pocockCopies } from "./lib/repo.mjs";
import { codexPocock, codexHomeOf } from "./lib/codex.mjs";

// Everything that can reorder, hide or forge a line, as the engine's own
// `printable` does (controls, format characters, line separators).
const printable = (s) => String(s).replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, "?").slice(0, 200);

export function narrate(r) {
  const lines = [];
  if (r.others.length) {
    const named = r.others.map((o) => `${printable(o.id)} ${o.version ? printable(o.version) : "unknown version"} (enabled in ${o.label})`).join(", ");
    const fix = r.others.map((o) => `"${printable(o.id)}": false`).join(", ");
    lines.push(
      `ZDD: another copy of ${r.pinned.name} is switched on in this repo — ${named} — beside the copy ZDD pins, ${r.pinned.id} ${r.pinned.version}. ` +
        `Only one copy's skills load, and it may be the other one. Fix: in this repo's .claude/settings.json set ${fix} under enabledPlugins ` +
        `("upgrade ZDD" writes it). Never uninstall it: it still works in your other repos.`,
    );
  }
  if (!r.pinned.enabled) {
    lines.push(`ZDD: ${r.pinned.id} is switched off in ${r.pinned.label} — zdd does not load while its dependency is off. Set it to true there, or remove the line.`);
  }
  return lines;
}

// The same, for Codex. Each remedy is a command or a folder to look at, for
// the person: other tools read ~/.agents/skills too, so nothing is deleted.
export function narrateCodex(r) {
  const lines = [];
  const { id, version, found, enabled } = r.pinned;
  if (r.unreadable) {
    lines.push(`ZDD: ${printable(r.config)} could not be read (not a plain file, over 1 MiB, or no permission), so whether Codex has ${id} ${version}, the release of Matt Pocock's skills ZDD is tested with, is unknown. Check with: codex plugin list`);
  } else if (enabled === null || found === null) {
    lines.push(
      `ZDD: ${r.pinned.name} ${version}, the release of Matt Pocock's skills ZDD is tested with, is not installed in Codex — installing zdd does not bring it there. ` +
        `Fix, from a terminal: codex plugin add ${id} — then start a new session.`,
    );
  } else if (found !== version) {
    lines.push(
      `ZDD: Codex has ${id} ${printable(found)}${enabled ? "" : ", switched off"}, and this ZDD release is tested with ${version}. Fix, from a terminal, one at a time: codex plugin marketplace upgrade zero-drift-docs, ` +
        `codex plugin remove ${id}, codex plugin add ${id} — then start a new session.`,
    );
  } else if (!enabled) {
    lines.push(`ZDD: ${id} is switched off in ${printable(r.config)}. Fix, from a terminal: codex plugin add ${id}, which switches it on again — then start a new session.`);
  }
  const folders = r.copies.filter((c) => c.differ.length).map((c) => `${c.differ.join(" and ")} in ${printable(c.folder)}`);
  const plugins = r.others.map((o) => `the plugin ${printable(o.id)} ${o.version ? printable(o.version) : "(unknown version)"}`);
  if (folders.length || plugins.length) {
    const fixes = [
      ...(folders.length ? ["remove those skill folders"] : []),
      ...r.others.map((o) => `codex plugin remove ${printable(o.id)}`),
    ];
    lines.push(
      `ZDD: Codex also has a copy of Matt Pocock's skills that is not the release ZDD pins (${version}): ${[...folders, ...plugins].join("; ")}. ` +
        `Codex lists every copy of a skill and may run that one. If nothing else of yours uses it: ${fixes.join(", then ")}. ZDD never removes it: other tools may read it.`,
    );
  }
  return lines;
}

// The lines for the host this plugin was installed by. `host`: "codex" asks
// for Codex's from anywhere.
export function pocockLines(root, home, host = null) {
  if (host === "codex" || codexHomeOf()) return narrateCodex(codexPocock(root, home));
  return narrate(pocockCopies(root, home));
}

function main() {
  const { flags } = parseArgs(process.argv.slice(2));
  const root = adopterRoot(flags);
  if (flags.host === "codex" || codexHomeOf()) {
    const c = codexPocock(root, flags.home);
    const said = narrateCodex(c);
    process.stdout.write(flags.json ? JSON.stringify(c) + "\n" : said.length ? said.join("\n") + "\n" : "");
    return;
  }
  const r = pocockCopies(root, flags.home);
  if (flags.json) {
    process.stdout.write(
      JSON.stringify({
        pinned: { id: r.pinned.id, version: r.pinned.version, enabled: r.pinned.enabled, source: r.pinned.source },
        others: r.others.map((o) => ({ id: o.id, version: o.version, source: o.source })),
      }) + "\n",
    );
    return;
  }
  const lines = narrate(r);
  if (lines.length) process.stdout.write(lines.join("\n") + "\n");
}

if (process.argv[1] && process.argv[1].split(/[\\/]/).join("/").endsWith("/scripts/check-pocock.mjs")) {
  try {
    main();
  } catch {
    // Advisory by design: never stops `load` or a session start.
  }
  process.exitCode = 0;
}
