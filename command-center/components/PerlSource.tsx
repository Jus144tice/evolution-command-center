// Read-only Perl source viewer with line numbers + lightweight highlighting
// (spec §4.4). Deliberately dependency-free; never editable. The highlighter
// lives in lib/perl-highlight.ts so it can be unit-tested.
import { highlightLine } from "@/lib/perl-highlight";

export default function PerlSource({ source }: { source: string }) {
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  return (
    <div className="overflow-auto rounded border border-neutral-800 bg-neutral-950 text-xs leading-5">
      <table className="w-full border-collapse font-mono">
        <tbody>
          {lines.map((line, i) => (
            <tr key={i}>
              <td className="select-none border-r border-neutral-800 px-2 text-right align-top text-neutral-600">
                {i + 1}
              </td>
              <td
                className="whitespace-pre px-3 align-top text-neutral-200"
                dangerouslySetInnerHTML={{ __html: highlightLine(line) }}
              />
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
