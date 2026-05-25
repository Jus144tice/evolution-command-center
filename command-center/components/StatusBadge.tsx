import { statusHex, statusLabel } from "@/lib/status";

export default function StatusBadge({ status, dot = false }: { status: string; dot?: boolean }) {
  const hex = statusHex(status);
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-xs font-medium"
      style={{ color: hex, borderColor: hex + "55", backgroundColor: hex + "18" }}
    >
      {dot && <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: hex }} />}
      {statusLabel(status)}
    </span>
  );
}
