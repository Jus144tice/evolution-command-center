// Pure, dependency-free Perl syntax highlighter used by the read-only source
// viewer (spec §4.4). Extracted from the component so it can be unit-tested.

export function escapeHtml(s: string): string {
  return s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c] as string);
}

const KEYWORDS =
  "my|our|local|sub|use|no|package|if|elsif|else|unless|while|until|for|foreach|return|last|next|redo|do|and|or|not|eq|ne|lt|gt|le|ge|cmp|qw|q|qq|exists|defined|undef|print|printf|sprintf|open|close|die|warn|binmode|chomp|split|join|push|pop|shift|unshift|keys|values|map|grep|sort|scalar|ref|bless|wantarray|caller";

const TOKEN = new RegExp(
  [
    "(#.*$)", // comment
    "('(?:\\\\.|[^'\\\\])*')", // single-quoted string
    '("(?:\\\\.|[^"\\\\])*")', // double-quoted string
    "([$@%][\\w:]+)", // sigil variable
    "\\b(\\d+(?:\\.\\d+)?)\\b", // number
    `\\b(?:${KEYWORDS})\\b`, // keyword
  ].join("|"),
  "g",
);

export const COLOR = {
  comment: "#6b7280",
  string: "#a3e635",
  variable: "#38bdf8",
  number: "#f59e0b",
  keyword: "#c084fc",
};

export function highlightLine(line: string): string {
  let out = "";
  let last = 0;
  let m: RegExpExecArray | null;
  TOKEN.lastIndex = 0;
  while ((m = TOKEN.exec(line)) !== null) {
    if (m.index > last) out += escapeHtml(line.slice(last, m.index));
    const text = escapeHtml(m[0]);
    let color: string;
    if (m[1]) color = COLOR.comment;
    else if (m[2] || m[3]) color = COLOR.string;
    else if (m[4]) color = COLOR.variable;
    else if (m[5]) color = COLOR.number;
    else color = COLOR.keyword;
    out += `<span style="color:${color}">${text}</span>`;
    last = m.index + m[0].length;
    if (m[0].length === 0) TOKEN.lastIndex++; // guard against zero-width matches
  }
  if (last < line.length) out += escapeHtml(line.slice(last));
  return out || "&nbsp;";
}
