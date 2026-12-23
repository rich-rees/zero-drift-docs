// The one reader of a glossary entry's opening (0.15.0): `**Term**`, then
// optionally one parenthetical on the same line (`**Term** (aliases a, b):`),
// then the separator. The changed-terms highlight and `tally` each had a
// pattern of their own, and both missed every entry written with aliases.
//
// Returns null when the line opens no bold name, else { term, after }: the
// name, and the text that follows it (or that follows the parenthetical, when
// one is there and closes). Each caller decides which separators it accepts,
// as the viewer's titles want a colon at once and `tally` takes a dash too.
export function termOpener(line) {
  const m = /^\*\*([^*\n]+?)\*\*/.exec(line);
  if (!m || !m[1].trim()) return null;
  const rest = line.slice(m[0].length);
  const open = /^[ \t]*\(/.exec(rest);
  if (!open) return { term: m[1].trim(), after: rest };
  // Balanced, so a link inside the aliases ("[ADR-0092](adr/0092-x.md)") does
  // not end them. One that never closes is no parenthetical.
  let depth = 0;
  for (let i = open[0].length - 1; i < rest.length; i++) {
    if (rest[i] === "(") depth++;
    else if (rest[i] === ")" && --depth === 0) return { term: m[1].trim(), after: rest.slice(i + 1) };
  }
  return { term: m[1].trim(), after: rest };
}
