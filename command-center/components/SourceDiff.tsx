import { diffLines } from "@/lib/diff";
import { highlightLine } from "@/lib/perl-highlight";

const ROW_BG: Record<string, string> = {
  add: "rgba(34,197,94,0.14)", // green tint
  del: "rgba(239,68,68,0.14)", // red tint
  same: "transparent",
};
const SIGN: Record<string, string> = { add: "+", del: "−", same: " " };
const SIGN_COLOR: Record<string, string> = { add: "#22c55e", del: "#ef4444", same: "#525252" };

export default function SourceDiff({
  base,
  current,
  baseName,
  currentName,
}: {
  base: string;
  current: string;
  baseName: string;
  currentName: string;
}) {
  const { rows, added, removed } = diffLines(base, current);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs">
        <span className="text-neutral-400">
          <span className="font-mono">{baseName}</span> <span className="text-neutral-600">→</span>{" "}
          <span className="font-mono">{currentName}</span>
        </span>
        <span className="tabular-nums">
          <span className="text-emerald-400">+{added}</span> <span className="text-red-400">−{removed}</span>
        </span>
      </div>
      {added === 0 && removed === 0 && (
        <div className="rounded border border-neutral-800 bg-neutral-900/40 px-3 py-2 text-xs text-neutral-500">
          Identical source (same bytes).
        </div>
      )}
      <div className="overflow-auto rounded border border-neutral-800 bg-neutral-950 text-xs leading-5">
        <table className="w-full border-collapse font-mono">
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} style={{ backgroundColor: ROW_BG[r.type] }}>
                <td className="select-none border-r border-neutral-900 px-2 text-right align-top text-neutral-600">
                  {r.aNum ?? ""}
                </td>
                <td className="select-none border-r border-neutral-800 px-2 text-right align-top text-neutral-600">
                  {r.bNum ?? ""}
                </td>
                <td className="select-none px-1 text-center align-top" style={{ color: SIGN_COLOR[r.type] }}>
                  {SIGN[r.type]}
                </td>
                <td
                  className="whitespace-pre px-2 align-top text-neutral-200"
                  dangerouslySetInnerHTML={{ __html: highlightLine(r.text) }}
                />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
