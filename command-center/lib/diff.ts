// Pure, dependency-free line diff (LCS) for the source diff viewer (spec §4.4).
// Files are small (~a few hundred lines), so the O(n*m) table is fine.

export interface DiffRow {
  type: "same" | "add" | "del";
  text: string;
  aNum: number | null; // 1-based line number in the base (target) source
  bNum: number | null; // 1-based line number in the current source
}

export interface DiffResult {
  rows: DiffRow[];
  added: number;
  removed: number;
}

function splitLines(s: string): string[] {
  return s.replace(/\r\n/g, "\n").split("\n");
}

export function diffLines(base: string, current: string): DiffResult {
  const a = splitLines(base);
  const b = splitLines(current);
  const n = a.length;
  const m = b.length;

  // dp[i][j] = LCS length of a[i:] and b[j:]
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const rows: DiffRow[] = [];
  let i = 0;
  let j = 0;
  let aNum = 1;
  let bNum = 1;
  let added = 0;
  let removed = 0;

  while (i < n && j < m) {
    if (a[i] === b[j]) {
      rows.push({ type: "same", text: a[i], aNum: aNum++, bNum: bNum++ });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      rows.push({ type: "del", text: a[i], aNum: aNum++, bNum: null });
      removed++;
      i++;
    } else {
      rows.push({ type: "add", text: b[j], aNum: null, bNum: bNum++ });
      added++;
      j++;
    }
  }
  while (i < n) {
    rows.push({ type: "del", text: a[i], aNum: aNum++, bNum: null });
    removed++;
    i++;
  }
  while (j < m) {
    rows.push({ type: "add", text: b[j], aNum: null, bNum: bNum++ });
    added++;
    j++;
  }

  return { rows, added, removed };
}
